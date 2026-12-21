import { access, cp, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packager } from '@electron/packager'
import afterPack from '../.erb/scripts/after-pack.cjs'
import ensureAppDeps from '../.erb/scripts/ensure-app-deps.cjs'

const projectDir = fileURLToPath(new URL('..', import.meta.url))
const appDir = join(projectDir, 'release', 'app')
const appRequire = createRequire(join(appDir, 'package.json'))
const { version: electronVersion } = appRequire('electron/package.json')
const pdfjsDir = dirname(appRequire.resolve('pdfjs-dist/package.json'))
const name = 'KID-Chat'

for (const arch of ['arm64', 'x64']) {
  const target = { arch, electronPlatformName: 'darwin' }
  await ensureAppDeps.default(target)

  const clientRequire = createRequire(appRequire.resolve('@libsql/client'))
  const libsqlEntry = clientRequire.resolve('libsql')
  const libsqlRequire = createRequire(libsqlEntry)
  const nativeModule = libsqlRequire.resolve(`@libsql/darwin-${arch}`)
  const unpackDirs = [
    relative(appDir, dirname(libsqlEntry)).replaceAll('\\', '/'),
    'node_modules/onnxruntime-node/bin',
    'node_modules/@napi-rs/canvas-*',
    'node_modules/@img/sharp*',
    'node_modules/sherpa-onnx-darwin-*',
  ]

  const [appOutDir] = await packager({
    dir: appDir,
    name,
    platform: 'darwin',
    arch,
    electronVersion,
    out: join(projectDir, 'release', 'mac'),
    overwrite: true,
    asar: { unpack: '*.{node,dylib}', unpackDir: `{${unpackDirs.join(',')}}` },
    prune: false, // The staging install already contains only production dependencies.
    extraResource: join(projectDir, 'assets'),
    appBundleId: 'KidChatDesktop',
    protocols: [{ name: 'KID-Chat-Desktop', schemes: ['kidchatdesktop'] }],
    icon: join(projectDir, 'assets', 'icon.icns'),
  })

  if (!appOutDir) {
    throw new Error(`No macOS ${arch} bundle produced. On Windows, check permission to create symlinks.`)
  }

  const resources = join(appOutDir, `${name}.app`, 'Contents', 'Resources')
  const pdfjsResources = join(resources, 'ocr-pdfjs')
  await mkdir(pdfjsResources, { recursive: true })
  for (const entry of ['LICENSE', 'cmaps', 'standard_fonts', 'wasm']) {
    await cp(join(pdfjsDir, entry), join(pdfjsResources, entry), { recursive: true })
  }
  await access(join(resources, 'app.asar'))
  await access(join(resources, 'app.asar.unpacked', relative(appDir, nativeModule)))
  await afterPack.default({
    ...target,
    appDir,
    appOutDir,
    packager: { appInfo: { productFilename: name }, getResourcesDir: () => resources },
  })
}
