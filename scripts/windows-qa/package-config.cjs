const fs = require('node:fs')
const path = require('node:path')

async function windowsPackageConfig(source, architecture, unsignedQa, options = {}) {
  if (!path.isAbsolute(source)) throw new Error('Packaging source must be absolute')
  if (!['x64', 'arm64'].includes(architecture)) throw new Error('Unsupported Windows architecture')
  const readBaseConfig = options.readBaseConfig || (() => require(path.join(source,
    'node_modules/app-builder-lib/out/util/config/config.js')).getConfig(source, path.join(source, 'electron-builder.yml')))
  const config = structuredClone(await readBaseConfig())
  // electron-builder concatenates inherited target arrays. Emit a complete
  // resolved config and disable further inheritance instead of layering an override.
  config.extends = null
  config.win = { ...config.win, target: [{ target: 'nsis', arch: [architecture] }] }
  if (unsignedQa) {
    Object.assign(config, {
      appId: 'xyz.kidchat.qa', productName: 'KID-Chat-QA', publish: null,
      extraMetadata: { kidChatQaOnly: true, name: 'kid-chat-qa', productName: 'KID-Chat-QA' },
    })
    Object.assign(config.win, {
      signAndEditExecutable: false, signtoolOptions: { sign: null }, verifyUpdateCodeSignature: true,
    })
  }
  return config
}

exports.windowsPackageConfig = windowsPackageConfig
if (require.main === module) {
  const [source, architecture, output, mode, ...extra] = process.argv.slice(2)
  if (!output || !['qa', 'release'].includes(mode) || extra.length) throw new Error('Expected source architecture output qa|release')
  windowsPackageConfig(source, architecture, mode === 'qa').then(config => {
    fs.writeFileSync(output, JSON.stringify(config, null, 2) + '\n')
  }).catch(error => { console.error(error); process.exitCode = 1 })
}
