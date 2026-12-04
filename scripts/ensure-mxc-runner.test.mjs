import { strict as assert } from 'node:assert'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const { ensureMxcRunner, developmentArchitecture } = createRequire(import.meta.url)('./ensure-mxc-runner.cjs')

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kid-chat-build-check-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'native/mxc-runner'), { recursive: true })
  fs.mkdirSync(path.join(root, 'scripts'))
  fs.writeFileSync(path.join(root, 'native/mxc-runner/Program.cs'), '// fixture')
  fs.writeFileSync(path.join(root, 'scripts/build-mxc-runner.ps1'), '# fixture')
  let builds = 0
  const options = { root, platform: 'win32', architecture: 'x64', env: {}, log: { info() {}, warn() {} }, run(cmd, args) {
    if (cmd === 'dotnet') return { status: 0, stdout: '10.0.100 [local fixture]\n' }
    builds++
    const architecture = args.at(-1)
    const output = path.join(root, `native/mxc-runner/bin/Release/net10.0-windows/win-${architecture}/publish`)
    fs.mkdirSync(output, { recursive: true })
    fs.writeFileSync(path.join(output, 'KidChat.MxcRunner.exe'), 'fixture')
    fs.writeFileSync(path.join(output, 'dependency.dll'), 'dependency')
    return { status: 0 }
  } }
  return { options, builds: () => builds }
}
test('builds missing output, skips current output, and rebuilds changed sources or missing dependencies', (t) => {
  const { options, builds } = fixture(t)
  assert.equal(ensureMxcRunner(options).built, true)
  assert.equal(ensureMxcRunner(options).built, false)
  fs.writeFileSync(path.join(options.root, 'native/mxc-runner/Program.cs'), '// changed')
  assert.equal(ensureMxcRunner(options).built, true)
  fs.unlinkSync(path.join(options.root, 'native/mxc-runner/bin/Release/net10.0-windows/win-x64/publish/dependency.dll'))
  assert.equal(ensureMxcRunner(options).built, true)
  assert.equal(builds(), 3)
})
test('selects packaging architecture independently of the development architecture', (t) => {
  const { options } = fixture(t)
  ensureMxcRunner(options)
  assert.equal(ensureMxcRunner({ ...options, architecture: 'arm64' }).built, true)
  assert.equal(ensureMxcRunner(options).built, false)
})
test('development follows the installed Electron binary architecture', (t) => {
  const { options } = fixture(t)
  const directory = path.join(options.root, 'node_modules/electron/dist')
  fs.mkdirSync(directory, { recursive: true })
  const binary = Buffer.alloc(128)
  binary.writeUInt16LE(0x5a4d, 0); binary.writeUInt32LE(64, 60); binary.writeUInt32LE(0x4550, 64); binary.writeUInt16LE(0xaa64, 68)
  fs.writeFileSync(path.join(directory, 'electron.exe'), binary)
  assert.equal(developmentArchitecture(options.root), 'arm64')
  assert.equal(ensureMxcRunner({ ...options, architecture: undefined }).built, true)
  assert.ok(fs.existsSync(path.join(options.root, 'native/mxc-runner/bin/Release/net10.0-windows/win-arm64/publish/KidChat.MxcRunner.exe')))
})
test('skips non-Windows and web builds without reading native sources', () => {
  assert.equal(ensureMxcRunner({ root: 'nonexistent', platform: 'linux' }).skipped, true)
  assert.equal(ensureMxcRunner({ root: 'nonexistent', platform: 'win32', env: { CHATBOX_BUILD_PLATFORM: 'web' } }).skipped, true)
})
test('reports missing SDK and failed publish; never marks failed builds current', (t) => {
  const { options } = fixture(t)
  assert.throws(() => ensureMxcRunner({ ...options, run: () => ({ status: 0, stdout: '8.0.100\n' }) }), /\.NET 10 SDK/)
  assert.throws(() => ensureMxcRunner({ ...options, run: (cmd) => cmd === 'dotnet' ? { status: 0, stdout: '10.0.100\n' } : { status: 1 } }), /build failed/)
  assert.equal(ensureMxcRunner(options).built, true)
})
