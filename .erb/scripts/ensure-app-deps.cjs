/**
 * Stages the target's production dependencies from release/app/package-lock.json.
 * electron-builder copies this tree via the files configuration.
 */
const { execSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const { verifyInstalledRuntimeDeps } = require('./runtime-deps.cjs')
const { patchRapidOcr, selectOcrBinaries } = require('./ocr-runtime.cjs')

exports.default = async function ensureAppDeps({ appDir, platform: { nodeName: platform }, arch }) {
  const projectDir = path.join(appDir, '..', '..')
  const nodeModulesDir = path.join(appDir, 'node_modules')
  const registry = getProjectRegistry(projectDir)

  // Remove pnpm's incomplete hoisted node_modules if it exists
  if (fs.existsSync(nodeModulesDir)) {
    fs.rmSync(nodeModulesDir, { recursive: true, force: true })
  }

  console.log('[ensure-app-deps] Installing production dependencies in release/app/ ...')
  const target = `--os=${platform} --cpu=${arch}${platform === 'linux' ? ' --libc=glibc' : ''}`
  execSync(`npm ci --omit=dev --ignore-scripts ${target}`, {
    cwd: appDir,
    stdio: 'inherit',
    env: { ...process.env, npm_config_registry: registry },
  })

  verifyInstalledRuntimeDeps(appDir)
  patchRapidOcr(appDir)
  selectOcrBinaries(appDir, { platform, arch })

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
  // Disable electron-builder's rebuild and dependency collector for this staged tree.
  return false
}

function readProjectRegistry(projectDir) {
  return execSync('npm config get registry', {
    cwd: projectDir,
    stdio: ['ignore', 'pipe', 'inherit'],
    encoding: 'utf8',
  })
}

function getProjectRegistry(projectDir, { readRegistry = readProjectRegistry } = {}) {
  const registry = readRegistry(projectDir).trim()
  if (!registry) {
    throw new Error('[ensure-app-deps] npm returned an empty default registry')
  }
  return registry
}

exports.getProjectRegistry = getProjectRegistry
