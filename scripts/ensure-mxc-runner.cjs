const { spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const defaultRoot = path.resolve(__dirname, '..')
const manifestName = '.kid-chat-build.json'
function developmentArchitecture(root) {
  const binary = path.join(root, 'node_modules/electron/dist/electron.exe')
  if (!fs.existsSync(binary)) return process.arch
  const descriptor = fs.openSync(binary, 'r')
  try {
    const header = Buffer.alloc(64)
    if (fs.readSync(descriptor, header, 0, header.length, 0) !== header.length || header.readUInt16LE(0) !== 0x5a4d) throw new Error('Invalid Electron executable; reinstall Electron before building MXC.')
    const pe = Buffer.alloc(6)
    if (fs.readSync(descriptor, pe, 0, pe.length, header.readUInt32LE(60)) !== pe.length || pe.readUInt32LE(0) !== 0x4550) throw new Error('Invalid Electron PE header; reinstall Electron before building MXC.')
    const machine = pe.readUInt16LE(4)
    if (machine === 0x8664) return 'x64'
    if (machine === 0xaa64) return 'arm64'
    throw new Error('The installed Electron architecture is not supported by MXC (x64/ARM64 required).')
  } finally { fs.closeSync(descriptor) }
}
function filesIn(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap((entry) => {
    if (['bin', 'obj', '.git'].includes(entry.name)) return []
    const file = path.join(directory, entry.name)
    return entry.isDirectory() ? filesIn(file) : [file]
  })
}
function fingerprint(root, architecture) {
  const hash = createHash('sha256').update(`mxc-build-v1:${architecture}`)
  const inputs = [...filesIn(path.join(root, 'native/mxc-runner')), path.join(root, 'scripts/build-mxc-runner.ps1')]
  for (const name of ['global.json', 'NuGet.Config', 'nuget.config', 'Directory.Build.props', 'Directory.Build.targets', 'Directory.Packages.props']) {
    const file = path.join(root, name)
    if (fs.existsSync(file)) inputs.push(file)
  }
  for (const file of inputs) hash.update(path.relative(root, file)).update('\0').update(fs.readFileSync(file)).update('\0')
  return hash.digest('hex')
}
function ensureMxcRunner({ root = defaultRoot, architecture, platform = process.platform, env = process.env, run = spawnSync, log = console } = {}) {
  if (platform !== 'win32' || env.CHATBOX_BUILD_PLATFORM === 'web' || env.DEV_WEB_ONLY === 'true') return { built: false, skipped: true }
  architecture ??= developmentArchitecture(root)
  if (!['x64', 'arm64'].includes(architecture)) throw new Error(`MXC does not support Windows ${architecture}`)
  const output = path.join(root, `native/mxc-runner/bin/Release/net10.0-windows/win-${architecture}/publish`)
  const stamp = path.join(output, manifestName)
  const key = fingerprint(root, architecture)
  let previous
  if (fs.existsSync(stamp)) {
    try { previous = JSON.parse(fs.readFileSync(stamp, 'utf8')) } catch (error) {
      log.warn(`MXC build manifest is invalid; rebuilding (${error.message})`)
    }
  }
  if (previous?.fingerprint === key && Array.isArray(previous.files) && previous.files.length && previous.files.every((file) => {
    const target = path.resolve(output, file.path)
    if (!target.startsWith(`${path.resolve(output)}${path.sep}`) || !fs.existsSync(target)) return false
    return fs.statSync(target).isFile() && fs.statSync(target).size === file.size
  }) && fs.existsSync(path.join(output, 'KidChat.MxcRunner.exe'))) {
    log.info(`MXC ${architecture} helper is current.`)
    return { built: false, skipped: false }
  }
  const sdk = run('dotnet', ['--list-sdks'], { cwd: root, env, encoding: 'utf8', windowsHide: true })
  if (sdk.error || sdk.status !== 0 || !/^10\.\d+\.\d+\s/m.test(sdk.stdout || ''))
    throw new Error('Building the Windows MXC helper requires the .NET 10 SDK. Install it, then rerun this command.')
  log.info(`Building MXC ${architecture} helper (missing or changed native inputs/output).`)
  const result = run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'scripts/build-mxc-runner.ps1'), '-Architecture', architecture], { cwd: root, env, stdio: 'inherit', windowsHide: true })
  if (result.error || result.status !== 0) throw new Error(`MXC ${architecture} build failed; application startup/packaging stopped.`)
  if (!fs.existsSync(path.join(output, 'KidChat.MxcRunner.exe'))) throw new Error('MXC publish did not produce its native helper.')
  const files = filesIn(output).filter((file) => path.basename(file) !== manifestName).map((file) => ({ path: path.relative(output, file), size: fs.statSync(file).size }))
  fs.writeFileSync(stamp, JSON.stringify({ fingerprint: key, files }))
  return { built: true, skipped: false }
}
module.exports = { ensureMxcRunner, fingerprint, developmentArchitecture }
if (require.main === module) {
  try { ensureMxcRunner({ architecture: process.argv[2] }) }
  catch (error) { console.error(error.message); process.exitCode = 1 }
}
