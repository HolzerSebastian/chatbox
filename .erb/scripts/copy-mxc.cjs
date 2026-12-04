const fs = require('node:fs')
const path = require('node:path')
const { Arch } = require('builder-util')

exports.default = async function copyMxc(context) {
  if (context.electronPlatformName !== 'win32') return
  const architecture = typeof context.arch === 'number' ? Arch[context.arch] : context.arch
  if (!['x64', 'arm64'].includes(architecture)) throw new Error(`MXC does not support Windows ${architecture}`)
  require('../../scripts/ensure-mxc-runner.cjs').ensureMxcRunner({ architecture })
  const source = path.resolve(__dirname, '../../native/mxc-runner/bin/Release/net10.0-windows', `win-${architecture}`, 'publish')
  if (!fs.existsSync(path.join(source, 'KidChat.MxcRunner.exe'))) throw new Error(`Build the Windows ${architecture} MXC helper before packaging: scripts/build-mxc-runner.ps1`)
  const destination = path.join(context.appOutDir, 'resources', 'mxc')
  fs.cpSync(source, destination, { recursive: true })
  fs.copyFileSync(path.resolve(__dirname, '../../native/mxc-runner/THIRD-PARTY-NOTICES.md'), path.join(destination, 'THIRD-PARTY-NOTICES.md'))
}
