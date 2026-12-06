import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
const { windowsPackageConfig } = createRequire(import.meta.url)('./package-config.cjs')
const source = fileURLToPath(new URL('../../', import.meta.url))
const base = { beforePack: '.erb/scripts/ensure-app-deps.cjs', afterPack: '.erb/scripts/after-pack.cjs',
  win: { target: [{ target: 'nsis', arch: ['x64', 'arm64'] }], verifyUpdateCodeSignature: true,
    signtoolOptions: { sign: './custom_win_sign.js' } }, publish: [{ provider: 's3' }] }
const options = { readBaseConfig: () => base }

for (const architecture of ['x64', 'arm64']) {
  test(`signed and unsigned Windows packaging replace both inherited architectures with ${architecture} only`, async () => {
    for (const qa of [false, true]) {
      const config = await windowsPackageConfig(source, architecture, qa, options)
      assert.deepEqual(config.win.target, [{ target: 'nsis', arch: [architecture] }])
      assert.equal(config.extends, null)
      assert.equal(config.beforePack, base.beforePack)
    }
    assert.deepEqual(base.win.target[0].arch, ['x64', 'arm64'], 'the original source configuration is preserved')
  })
}
test('QA configuration carries the embedded update lock and separate identity while retaining update signature verification', async () => {
  const config = await windowsPackageConfig(source, 'x64', true, options)
  assert.equal(config.appId, 'xyz.kidchat.qa')
  assert.equal(config.extraMetadata.kidChatQaOnly, true)
  assert.equal(config.publish, null)
  assert.equal(config.win.verifyUpdateCodeSignature, true)
  assert.equal(config.win.signtoolOptions.sign, null)
  assert.equal(config.win.signAndEditExecutable, false)
})
test('release configuration retains signing, ownership and hooks without a QA downgrade', async () => {
  const config = await windowsPackageConfig(source, 'x64', false, options)
  assert.equal(config.extraMetadata, undefined)
  assert.deepEqual(config.publish, base.publish)
  assert.deepEqual(config.win.signtoolOptions, base.win.signtoolOptions)
  assert.equal(config.win.signAndEditExecutable, undefined)
  assert.equal(config.afterPack, base.afterPack)
})
test('invalid architecture or relative source refuses packaging', async () => {
  await assert.rejects(windowsPackageConfig(source, 'ia32', true, options), /architecture/)
  await assert.rejects(windowsPackageConfig('relative', 'x64', true, options), /absolute/)
})

test('actual electron-builder loading retains only the requested architecture and all dependency hooks', async () => {
  const { getConfig } = createRequire(import.meta.url)(path.join(source, 'node_modules/app-builder-lib/out/util/config/config.js'))
  const temporaryRoot = path.resolve(os.tmpdir())
  const fixture = fs.mkdtempSync(path.join(temporaryRoot, 'KidChatSandbox-config-'))
  try {
    for (const architecture of ['x64', 'arm64']) for (const qa of [false, true]) {
      const configPath = path.join(fixture, 'candidate.json')
      fs.writeFileSync(configPath, JSON.stringify(await windowsPackageConfig(source, architecture, qa)))
      const effective = await getConfig(source, configPath)
      assert.deepEqual(effective.win.target, [{ target: 'nsis', arch: [architecture] }])
      assert.equal(effective.win.verifyUpdateCodeSignature, true)
      assert.equal(effective.beforePack, base.beforePack)
      assert.equal(effective.afterPack, base.afterPack)
      if (qa) {
        assert.equal(effective.publish, null)
        assert.equal(effective.extraMetadata.kidChatQaOnly, true)
        assert.equal(effective.win.signtoolOptions.sign, null)
      } else assert.equal(effective.win.signtoolOptions.sign, './custom_win_sign.js')
    }
  } finally {
    if (!path.resolve(fixture).startsWith(temporaryRoot + path.sep)) throw new Error('Fixture cleanup escaped its owned temporary root')
    fs.rmSync(fixture, { recursive: true })
  }
})
