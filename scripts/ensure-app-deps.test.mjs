import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const hookPath = require.resolve('../.erb/scripts/ensure-app-deps.cjs')
const { getProjectRegistry } = require(hookPath)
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
