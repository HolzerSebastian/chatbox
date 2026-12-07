const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

// Evaluate the same defaults used by the application; never maintain a second
// settings template in the installer. Undefined optional values stay omitted.
async function buildInstallerDefaultSettings() {
  const projectRoot = path.resolve(__dirname, '..')
  const esbuild = require(require.resolve('esbuild', { paths: [projectRoot] }))
  const result = await esbuild.build({
    stdin: {
      contents: `import { createDefaultSettings, getDefaultDocumentParser } from './packages/chatbox-core/src/domain/settings/settings-defaults'
        const settings = createDefaultSettings()
        settings.extension.documentParser = getDefaultDocumentParser({ isDesktopLike: true })
        export default settings`,
      resolveDir: projectRoot,
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    loader: { '.txt': 'text', '.md': 'text' },
    plugins: [{
      name: 'raw-default-assets',
      setup(build) {
        build.onResolve({ filter: /\?raw$/ }, (args) => ({
          path: path.resolve(args.resolveDir, args.path.replace(/\?raw$/, '')),
        }))
      },
    }],
  })
  const module = { exports: {} }
  vm.runInNewContext(result.outputFiles[0].text, { module, exports: module.exports })
  const target = path.join(projectRoot, 'release/build/installer-default-settings.json')
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, `${JSON.stringify(module.exports.default, null, 2)}\n`)
  return target
}

module.exports = { buildInstallerDefaultSettings }
if (require.main === module) {
  buildInstallerDefaultSettings().then(console.log).catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
