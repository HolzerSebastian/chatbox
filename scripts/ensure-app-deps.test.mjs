import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const hookPath = require.resolve('../.erb/scripts/ensure-app-deps.cjs')
const { getProjectRegistry, verifyVersionsMatchPnpmWorkspace } = require(hookPath)
const scriptsDir = path.dirname(fileURLToPath(import.meta.url))

function resolveRegistry(t, { projectConfig, userConfig = '', environment = {} } = {}) {
  const projectDir = mkdtempSync(path.join(scriptsDir, '.ensure-app-deps-test-'))
  t.after(() => {
    assert.equal(path.dirname(projectDir), scriptsDir)
    rmSync(projectDir, { recursive: true, force: true })
  })
  writeFileSync(path.join(projectDir, 'package.json'), '{}\n')
  writeFileSync(path.join(projectDir, 'user.npmrc'), userConfig)
  writeFileSync(path.join(projectDir, 'global.npmrc'), '')
  if (projectConfig !== undefined) {
    writeFileSync(path.join(projectDir, '.npmrc'), projectConfig)
  }

  // Isolate npm configuration; these checks only read local files and never install.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.toLowerCase().startsWith('npm_config_')),
  )
  const result = spawnSync(
    process.execPath,
    [
      '-e',
      'process.stdout.write(require(process.argv[1]).getProjectRegistry(process.argv[2]))',
      hookPath,
      projectDir,
    ],
    {
      cwd: projectDir,
      encoding: 'utf8',
      env: {
        ...env,
        npm_config_userconfig: path.join(projectDir, 'user.npmrc'),
        npm_config_globalconfig: path.join(projectDir, 'global.npmrc'),
        npm_config_cache: path.join(projectDir, 'cache'),
        ...environment,
      },
    },
  )
  assert.equal(result.status, 0, result.stderr || result.error?.message)
  return result.stdout
}

test('uses npm default when the workspace .npmrc has no registry', (t) => {
  assert.equal(
    resolveRegistry(t, { projectConfig: 'node-linker=hoisted\n' }),
    'https://registry.npmjs.org/',
  )
})

test('uses npm default when the workspace .npmrc is absent', (t) => {
  assert.equal(resolveRegistry(t), 'https://registry.npmjs.org/')
})

test('uses the workspace registry ahead of user configuration', (t) => {
  assert.equal(
    resolveRegistry(t, {
      projectConfig: 'registry=https://workspace.example/\n',
      userConfig: 'registry=https://user.example/\n',
    }),
    'https://workspace.example/',
  )
})

test('uses the user registry when the workspace does not specify one', (t) => {
  assert.equal(
    resolveRegistry(t, {
      projectConfig: 'node-linker=hoisted\n',
      userConfig: 'registry=https://user.example/\n',
    }),
    'https://user.example/',
  )
})

test('respects environment registry overrides', (t) => {
  assert.equal(
    resolveRegistry(t, {
      projectConfig: 'registry=https://workspace.example/\n',
      environment: { npm_config_registry: 'https://environment.example/' },
    }),
    'https://environment.example/',
  )
})

test('expands environment variables in the workspace registry', (t) => {
  assert.equal(
    resolveRegistry(t, {
      projectConfig: 'registry=${TEST_PACKAGE_REGISTRY}\n',
      environment: { TEST_PACKAGE_REGISTRY: 'https://interpolated.example/' },
    }),
    'https://interpolated.example/',
  )
})

test('rejects empty registry output', () => {
  assert.throws(
    () => getProjectRegistry(scriptsDir, { readRegistry: () => ' \r\n' }),
    /empty default registry/,
  )
})

test('propagates npm configuration failures', () => {
  const error = new Error('npm config failed')
  assert.throws(
    () => getProjectRegistry(scriptsDir, {
      readRegistry: () => { throw error },
    }),
    (actual) => actual === error,
  )
})

function makeAppFixture(t, dependencies = { runtime: '^1.0.0' }, versions = { runtime: '1.0.0' }) {
  const projectDir = mkdtempSync(path.join(scriptsDir, '.ensure-app-deps-test-'))
  t.after(() => {
    assert.equal(path.dirname(projectDir), scriptsDir)
    rmSync(projectDir, { recursive: true, force: true })
  })
  const appDir = path.join(projectDir, 'release', 'app')
  mkdirSync(appDir, { recursive: true })
  writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({ dependencies }))
  writeFileSync(
    path.join(appDir, 'package-lock.json'),
    JSON.stringify({
      packages: Object.fromEntries(
        Object.entries(versions).map(([name, version]) => [`node_modules/${name}`, { version }])
      ),
    })
  )
  return { projectDir, appDir }
}

test('checks staged runtime trees from root production and development dependencies', (t) => {
  const { projectDir, appDir } = makeAppFixture(
    t,
    { runtime: '^1', sandbox: '^2' },
    {
      runtime: '1.0.0',
      sandbox: '2.0.0',
      zod: '3.0.0',
    }
  )
  verifyVersionsMatchPnpmWorkspace(appDir, {
    readPnpmList: (cwd) => {
      assert.equal(cwd, projectDir)
      return JSON.stringify([
        {
          dependencies: { runtime: { version: '1.0.0' } },
          devDependencies: {
            sandbox: { version: '2.0.0', dependencies: { zod: { version: '3.0.0' } } },
            zod: { version: '4.0.0' },
            buildTool: { version: '5.0.0' },
          },
        },
      ])
    },
  })
})

test('rejects direct runtime version skew', (t) => {
  const { appDir } = makeAppFixture(t)
  assert.throws(
    () =>
      verifyVersionsMatchPnpmWorkspace(appDir, {
        readPnpmList: () => JSON.stringify([{ dependencies: { runtime: { version: '1.1.0' } } }]),
      }),
    /runtime: npm lock 1\.0\.0 != pnpm lock 1\.1\.0/
  )
})

test('rejects transitive version skew inside a root development dependency', (t) => {
  const { appDir } = makeAppFixture(t, { runtime: '^1' }, { runtime: '1.0.0', child: '2.0.0' })
  assert.throws(
    () =>
      verifyVersionsMatchPnpmWorkspace(appDir, {
        readPnpmList: () =>
          JSON.stringify([
            {
              devDependencies: { runtime: { version: '1.0.0', dependencies: { child: { version: '2.1.0' } } } },
            },
          ]),
      }),
    /child: npm lock 2\.0\.0 != pnpm lock 2\.1\.0/
  )
})

test('rejects a runtime dependency missing from a nonempty root tree', (t) => {
  const { appDir } = makeAppFixture(t, { runtime: '^1', missingRuntime: '^1' })
  assert.throws(
    () =>
      verifyVersionsMatchPnpmWorkspace(appDir, {
        readPnpmList: () => JSON.stringify([{ dependencies: { runtime: { version: '1.0.0' } } }]),
      }),
    /runtime dependencies missing.*missingRuntime/
  )
})

test('rejects an empty pnpm tree rather than silently skipping verification', (t) => {
  const { appDir } = makeAppFixture(t)
  assert.throws(
    () =>
      verifyVersionsMatchPnpmWorkspace(appDir, {
        readPnpmList: () => '[]',
      }),
    /runtime dependencies missing.*runtime/
  )
})

test('rejects an empty staging runtime manifest', (t) => {
  const { appDir } = makeAppFixture(t, {})
  assert.throws(
    () =>
      verifyVersionsMatchPnpmWorkspace(appDir, {
        readPnpmList: () => '[{}]',
      }),
    /no production dependencies/
  )
})

test('ignores type-only package differences', (t) => {
  const { appDir } = makeAppFixture(t)
  verifyVersionsMatchPnpmWorkspace(appDir, {
    readPnpmList: () =>
      JSON.stringify([
        {
          dependencies: {
            runtime: {
              version: '1.0.0',
              dependencies: {
                '@types/node': { version: '20.0.0' },
                'undici-types': { version: '6.0.0' },
              },
            },
          },
        },
      ]),
  })
})

test('checks optional transitive dependencies', (t) => {
  const { appDir } = makeAppFixture(t)
  assert.throws(
    () =>
      verifyVersionsMatchPnpmWorkspace(appDir, {
        readPnpmList: () =>
          JSON.stringify([
            {
              dependencies: { runtime: { version: '1.0.0', optionalDependencies: { native: { version: '2.0.0' } } } },
            },
          ]),
      }),
    /native: npm lock \(missing\) != pnpm lock 2\.0\.0/
  )
})

test('reports pnpm command failures', (t) => {
  const { appDir } = makeAppFixture(t)
  assert.throws(
    () =>
      verifyVersionsMatchPnpmWorkspace(appDir, {
        readPnpmList: () => {
          throw new Error('pnpm command failed')
        },
      }),
    /failed to verify versions.*pnpm command failed/
  )
})

test('reports invalid pnpm JSON output', (t) => {
  const { appDir } = makeAppFixture(t)
  assert.throws(
    () =>
      verifyVersionsMatchPnpmWorkspace(appDir, {
        readPnpmList: () => 'invalid json',
      }),
    /failed to verify versions/
  )
})
