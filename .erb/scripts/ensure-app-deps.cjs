/**
 * beforePack hook for electron-builder.
 *
 * With pnpm's node-linker=hoisted, dependencies declared in
 * release/app/package.json get hoisted to the workspace root
 * node_modules/ instead of release/app/node_modules/.
 * electron-builder only packages release/app/node_modules/,
 * so transitive deps like detect-libc, node-fetch, zod end up
 * missing from the asar.
 *
 * This script runs `npm ci --omit=dev` in release/app/
 * to create a complete, flat node_modules/ before packaging,
 * then removes dev-only artifacts that shouldn't ship. It uses the effective
 * registry from the workspace root so local and CI installs follow the same
 * registry selection as the root pnpm install.
 */
const { execSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const { verifyInstalledRuntimeDeps } = require('./runtime-deps.cjs')
const { getTarget, patchRapidOcr, selectOcrBinaries } = require('./ocr-runtime.cjs')

exports.default = async function ensureAppDeps(context) {
  if (context.electronPlatformName === 'win32') {
    await require('../../scripts/build-installer-default-settings.cjs').buildInstallerDefaultSettings()
  }
  const appDir = path.join(__dirname, '..', '..', 'release', 'app')
  const projectDir = path.join(appDir, '..', '..')
  // Keep packaging tools in the checkout, away from incomplete or locked
  // entries in the shared user cache. Preserve an explicitly configured cache.
  process.env.ELECTRON_BUILDER_CACHE ||= path.join(projectDir, '.cache', 'electron-builder')
  const nodeModulesDir = path.join(appDir, 'node_modules')
  const registry = getProjectRegistry(projectDir)

  // Remove pnpm's incomplete hoisted node_modules if it exists
  if (fs.existsSync(nodeModulesDir)) {
    fs.rmSync(nodeModulesDir, { recursive: true, force: true })
  }

  console.log('[ensure-app-deps] Installing production dependencies in release/app/ ...')
  const { platform, arch } = getTarget(context)
  const target = platform && arch ? ` --os=${platform} --cpu=${arch}${platform === 'linux' ? ' --libc=glibc' : ''}` : ''
  execSync(`npm ci --omit=dev --ignore-scripts${target}`, {
    cwd: appDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      npm_config_registry: registry,
    },
  })

  verifyInstalledRuntimeDeps(appDir)
  verifyVersionsMatchPnpmWorkspace(appDir)
  patchRapidOcr(appDir)
  selectOcrBinaries(appDir, context)

  // Remove type-only packages that are not needed at runtime.
  // @anthropic-ai/sandbox-runtime incorrectly lists @types/lodash-es
  // in production dependencies, pulling in @types/* and undici-types.
  const packagesToRemove = ['@types', 'undici-types']
  for (const pkg of packagesToRemove) {
    const pkgPath = path.join(nodeModulesDir, pkg)
    if (fs.existsSync(pkgPath)) {
      fs.rmSync(pkgPath, { recursive: true, force: true })
      console.log(`[ensure-app-deps] Removed dev-only package: ${pkg}`)
    }
  }

  console.log('[ensure-app-deps] Done.')
}

function readProjectRegistry(projectDir) {
  return execSync('npm config get registry', {
    cwd: projectDir,
    stdio: ['ignore', 'pipe', 'inherit'],
  }).toString()
}

function getProjectRegistry(projectDir, options = {}) {
  // Resolve from the workspace root: npm ci runs in release/app, where npm
  // would otherwise miss the root .npmrc. npm handles defaults, environment
  // overrides, user configuration and .npmrc interpolation for us.
  const readRegistry = options.readRegistry || readProjectRegistry
  const registry = readRegistry(projectDir).trim()
  if (!registry) {
    throw new Error('[ensure-app-deps] npm returned an empty default registry')
  }
  return registry
}

/**
 * Guard against version skew between release/app/package-lock.json (used by
 * `npm ci` to materialize node_modules) and the root pnpm-lock.yaml.
 *
 * electron-builder detects this repo as a pnpm workspace and resolves the
 * packaged dependency tree via `pnpm list`, while the physical node_modules is
 * created by npm. If the two lockfiles resolve a package to different versions,
 * the collector cannot find the expected version on disk and silently drops the
 * package from the asar — e.g. ws@8.20.0 on disk vs ws@8.19.0 expected caused
 * `Cannot find module 'ws'` at app startup. Keep the versions aligned (e.g.
 * via "overrides" in release/app/package.json); this check makes any future
 * skew fail the build loudly instead of shipping a broken app.
 *
 * release/app is an npm-managed staging directory, not a pnpm workspace
 * package. Query the workspace root with --lockfile-only, then select only
 * the staging manifest's runtime dependencies and their transitive trees.
 * Include root devDependencies: sandbox-runtime is a development dependency
 * at the root but a runtime dependency in the packaged app.
 *
 * Type-only packages (@types/*, undici-types) are excluded: they are removed
 * from disk before packaging and never needed at runtime.
 */
function readPnpmWorkspaceDependencyTree(projectDir) {
  return execSync(
    'pnpm list --json --depth Infinity --silent --loglevel=error --lockfile-only',
    {
      cwd: projectDir,
      stdio: ['ignore', 'pipe', 'inherit'],
      // The full root tree includes build dependencies and exceeds 1 MiB.
      maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, COREPACK_ENABLE_STRICT: '0' },
    },
  ).toString()
}

function verifyVersionsMatchPnpmWorkspace(appDir, options = {}) {
  const readPnpmList = options.readPnpmList || readPnpmWorkspaceDependencyTree
  const projectDir = path.resolve(appDir, '..', '..')
  let pnpmList
  try {
    const output = readPnpmList(projectDir)
    pnpmList = JSON.parse(output)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(
      `[ensure-app-deps] failed to verify versions against pnpm workspace lockfile: ${message}`,
    )
  }

  const npmLock = JSON.parse(fs.readFileSync(path.join(appDir, 'package-lock.json'), 'utf8'))
  const npmPackages = new Map()
  for (const [key, entry] of Object.entries(npmLock.packages)) {
    const name = key.split('node_modules/').at(-1)
    if (!key.startsWith('node_modules/')) continue
    if (!npmPackages.has(name)) npmPackages.set(name, [])
    npmPackages.get(name).push(entry)
  }
  const pnpmVersions = new Map()
  const walk = (name, node) => {
    if (!node?.version) return
    if (!pnpmVersions.has(name)) pnpmVersions.set(name, new Set())
    pnpmVersions.get(name).add(node.version)
    const pkg = npmPackages.get(name)?.find((entry) => entry.version === node.version)
    for (const [depName, dep] of Object.entries({ ...node.dependencies, ...node.optionalDependencies })) {
      if (pkg?.peerDependenciesMeta?.[depName]?.optional && !npmPackages.has(depName)) continue
      walk(depName, dep)
    }
  }
  const workspaceTree = Array.isArray(pnpmList) ? pnpmList[0] : pnpmList
  const workspaceDependencies = {
    ...workspaceTree?.devDependencies,
    ...workspaceTree?.optionalDependencies,
    ...workspaceTree?.dependencies,
  }
  const appManifest = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'))
  const runtimeNames = Object.keys({ ...appManifest.dependencies, ...appManifest.optionalDependencies })
  for (const name of runtimeNames) walk(name, workspaceDependencies[name])
  // The speech worker loads Sherpa from the packaged app's npm install.
  const missing = runtimeNames.filter((name) => name !== 'sherpa-onnx-node' && !pnpmVersions.has(name))
  if (missing.length > 0) {
    throw new Error(
      `[ensure-app-deps] runtime dependencies missing from the root pnpm workspace lockfile: ${missing.join(', ')}. ` +
        'Declare these dependencies in the workspace root and update pnpm-lock.yaml.',
    )
  }
  if (pnpmVersions.size === 0) {
    // Fail closed: an empty tree means the check saw nothing to compare, which
    // would silently report every skew as verified. Better to fail the build
    // than to ship a package with missing runtime dependencies again.
    throw new Error(
      '[ensure-app-deps] pnpm list returned no production dependencies — cannot verify version alignment with the pnpm workspace lockfile. ' +
        'Check release/app/package.json and run `pnpm list --json --lockfile-only` in the workspace root to debug.',
    )
  }

  const mismatches = []
  for (const [name, versions] of pnpmVersions) {
    if (name.startsWith('@types/') || name === 'undici-types') {
      continue
    }
    const npmVersions = npmPackages.get(name)?.map((entry) => entry.version) ?? []
    for (const version of versions) {
      if (!npmVersions.includes(version)) {
        mismatches.push(`  ${name}: npm lock ${npmVersions.join(', ') || '(missing)'} != pnpm lock ${version}`)
      }
    }
  }

  if (mismatches.length > 0) {
    throw new Error(
      `[ensure-app-deps] version skew between release/app/package-lock.json and the pnpm workspace lockfile:\n${mismatches.join('\n')}\n` +
        'Align the versions (e.g. via "overrides" in release/app/package.json), otherwise the packaged app will silently miss runtime dependencies.',
    )
  }

  console.log('[ensure-app-deps] verified dependency versions match pnpm workspace lockfile')
}

exports.verifyVersionsMatchPnpmWorkspace = verifyVersionsMatchPnpmWorkspace
exports.getProjectRegistry = getProjectRegistry
