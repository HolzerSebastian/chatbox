const fs = require('node:fs')
const { createHash } = require('node:crypto')
const path = require('node:path')
const { Arch } = require('builder-util')
const { statFile } = require('@electron/asar')
const tesseractModels = require('../../src/main/ocr/providers/tesseract-models.json')

function patchRapidOcr(appDir) {
  const moduleDir = path.join(appDir, 'node_modules', 'rapidocr-node')
  const { version } = JSON.parse(fs.readFileSync(path.join(moduleDir, 'package.json'), 'utf8'))
  if (version !== '0.1.1') throw new Error(`Review the RapidOCR patch for version ${version}`)
  const patch = fs.readFileSync(path.join(__dirname, '../../patches/rapidocr-node@0.1.1.patch'), 'utf8')
  const source = path.join(moduleDir, 'dist', 'index.mjs')
  const contents = fs.readFileSync(source, 'utf8')
  const [before, after] = patch.split(/\r?\n/).filter((line) => /^[+-]\t/.test(line)).map((line) => line.slice(1))
  if (contents.includes(after)) return
  if (!contents.includes(before)) throw new Error('Could not patch RapidOCR dynamic recognition input')
  fs.writeFileSync(source, contents.replace(before, after))
}

function getTarget(context) {
  return { platform: context.electronPlatformName, arch: Arch[context.arch] ?? context.arch }
}

function selectOcrBinaries(appDir, context) {
  const { platform, arch } = getTarget(context)
  const bin = path.join(appDir, 'node_modules', 'onnxruntime-node', 'bin', 'napi-v6')
  if (!fs.existsSync(path.join(bin, platform, arch, 'onnxruntime_binding.node'))) {
    throw new Error(`ONNX Runtime CPU binaries are missing for ${platform}-${arch}`)
  }
  for (const os of fs.readdirSync(bin)) {
    if (os !== platform) fs.rmSync(path.join(bin, os), { recursive: true, force: true })
  }
  for (const cpu of fs.readdirSync(path.join(bin, platform))) {
    if (cpu !== arch) fs.rmSync(path.join(bin, platform, cpu), { recursive: true, force: true })
  }
}

function verifyOcrRuntime(context) {
  const { platform, arch } = getTarget(context)
  const resources = context.packager.getResourcesDir(context.appOutDir)
  const modules = path.join(resources, 'app.asar.unpacked', 'node_modules')
  const ort = path.join(modules, 'onnxruntime-node', 'bin', 'napi-v6', platform, arch)
  const canvas = platform === 'win32' ? `win32-${arch}-msvc`
    : platform === 'linux' ? `linux-${arch}-gnu` : `darwin-${arch}`
  const required = [
    path.join(ort, 'onnxruntime_binding.node'),
    path.join(ort, platform === 'win32' ? 'onnxruntime.dll' : platform === 'linux' ? 'libonnxruntime.so.1' : 'libonnxruntime.1.23.2.dylib'),
    path.join(modules, '@napi-rs', `canvas-${canvas}`, `skia.${canvas}.node`),
    path.join(resources, 'ocr-pdfjs', 'standard_fonts', 'LiberationSans-Regular.ttf'),
    path.join(resources, 'ocr-pdfjs', 'wasm', 'openjpeg.wasm'),
  ]
  const sharp = path.join(modules, '@img', `sharp-${platform}-${arch}`, 'lib')
  if (!fs.existsSync(sharp) || !fs.readdirSync(sharp).some((file) => file.endsWith('.node'))) {
    throw new Error(`Missing packaged sharp binding: ${sharp}`)
  }
  if (platform === 'win32') required.push(path.join(modules, '@img', `sharp-win32-${arch}`, 'lib', 'libvips-42.dll'))
  if (platform !== 'win32') required.push(path.join(modules, '@img', `sharp-libvips-${platform}-${arch}`, 'lib'))
  const models = path.join(resources, 'assets', 'ocr')
  for (const line of fs.readFileSync(path.join(models, 'SHA256SUMS'), 'utf8').trim().split(/\r?\n/)) {
    const [digest, file] = line.split(/\s+/)
    const actual = createHash('sha256').update(fs.readFileSync(path.join(models, file))).digest('hex')
    if (actual !== digest) throw new Error(`Incorrect built-in OCR asset checksum: ${file}`)
  }
  for (const file of required) {
    if (!fs.existsSync(file)) throw new Error(`Missing packaged built-in OCR resource: ${file}`)
  }

  for (const [file, digest] of Object.entries(tesseractModels)) {
    const actual = createHash('sha256').update(fs.readFileSync(path.join(models, 'tesseract', file))).digest('hex')
    if (actual !== digest) throw new Error(`Incorrect packaged Tesseract model checksum: ${file}`)
  }

  const archive = path.join(resources, 'app.asar')
  statFile(archive, path.join('node_modules', 'tesseract.js', 'src', 'worker-script', 'node', 'index.js'))
  for (const features of ['', '-simd', '-relaxedsimd']) {
    for (const model of ['', '-lstm']) {
      for (const extension of ['js', 'wasm']) {
        statFile(archive, path.join('node_modules', 'tesseract.js-core', `tesseract-core${features}${model}.${extension}`))
      }
    }
  }
}

function copyOcrNotices(context) {
  const { platform, arch } = getTarget(context)
  const resources = context.packager.getResourcesDir(context.appOutDir)
  const output = path.join(resources, 'assets', 'ocr', 'third-party')
  const installed = path.join(__dirname, '../../release/app/node_modules')
  const packages = [
    'rapidocr-node', '@techstark/opencv-js', '@napi-rs/canvas', 'sharp',
    'tesseract.js', 'tesseract.js-core', 'bmp-js', 'idb-keyval', 'is-url', 'zlibjs',
    'regenerator-runtime', 'wasm-feature-detect', 'opencollective-postinstall',
    'tesseract.js/node_modules/node-fetch',
    `@img/sharp-${platform}-${arch}`,
    ...(platform !== 'win32' ? [`@img/sharp-libvips-${platform}-${arch}`] : []),
  ]
  for (const name of packages) {
    const source = path.join(installed, name)
    const destination = path.join(output, ...name.split('/'))
    fs.mkdirSync(destination, { recursive: true })
    for (const file of fs.readdirSync(source)) {
      if (/^(?:license|copying|notice|model-licenses|readme|versions)(?:[.-]|$)/i.test(file)) {
        fs.copyFileSync(path.join(source, file), path.join(destination, file))
      }
    }
  }
}

exports.copyOcrNotices = copyOcrNotices
exports.getTarget = getTarget
exports.patchRapidOcr = patchRapidOcr
exports.selectOcrBinaries = selectOcrBinaries
exports.verifyOcrRuntime = verifyOcrRuntime
