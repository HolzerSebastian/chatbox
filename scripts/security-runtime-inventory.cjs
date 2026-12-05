const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const root = process.cwd()
const git = process.platform === 'win32' ? 'C:\\Program Files\\Git\\cmd\\git.exe' : 'git'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const records = []
function record(file, kind, trigger) {
  const absolute = path.resolve(root, file)
  if (!absolute.startsWith(root + path.sep)) throw new Error('Inventory path outside workspace')
  if (!fs.existsSync(absolute)) return
  const resolved = fs.realpathSync(absolute)
  if (!resolved.startsWith(root + path.sep)) throw new Error('Inventory target outside workspace')
  const bytes = fs.readFileSync(resolved)
  records.push({ file: path.relative(root, resolved).replaceAll(path.sep, '/'), kind, trigger, bytes: bytes.length, sha256: hash(bytes) })
}
record('node_modules/electron/dist/electron.exe', 'native executable', 'Electron application runtime')
for (const name of ['chrome_elf.dll', 'libEGL.dll', 'libGLESv2.dll', 'ffmpeg.dll']) record(`node_modules/electron/dist/${name}`, 'native library', 'Electron/Chromium graphics or media runtime')
record(require.resolve('@libsql/win32-x64-msvc'), 'native database module', 'local knowledge-base/session database initialization')
record(require.resolve('@shikijs/engine-oniguruma/wasm-inlined'), 'JavaScript containing encoded WebAssembly', 'Shiki syntax highlighting initialization')
const quickjs = path.dirname(require.resolve('@jitl/quickjs-singlefile-browser-release-sync'))
for (const name of fs.readdirSync(quickjs).filter(name => /^emscripten-module\.browser.*\.mjs$/.test(name))) {
  record(path.join(quickjs, name), 'minified loader containing encoded WebAssembly', 'user-requested mobile local code execution')
}
record('src/shared/mobile-work/generated/worker-source.ts', 'generated JavaScript source string with bundled WASM', 'isolated mobile execution iframe/worker')
record('src/main/mcp/shell-env.cjs', 'readable vendored JavaScript bundle', 'explicit stdio MCP connection')
const files = execFileSync(git, ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const blobOutput = execFileSync(git, ['cat-file', '--batch'], { input: files.map(file => `HEAD:${file}\n`).join(''), maxBuffer: 512 * 1024 * 1024 })
const assets = []
let offset = 0
for (const file of files) {
  const end = blobOutput.indexOf(10, offset)
  const header = blobOutput.subarray(offset, end).toString('utf8')
  offset = end + 1
  if (header.endsWith(' missing')) continue
  const size = Number(header.split(' ').at(-1))
  const bytes = blobOutput.subarray(offset, offset + size)
  offset += size + 1
  if (bytes.includes(0)) assets.push({ file, kind: /\.(?:png|jpg|jpeg|gif|ico|icns|webp|ttf|woff2?|pdf)$/i.test(file) ? 'binary asset' : 'other binary candidate', bytes: size, sha256: hash(bytes) })
}
const output = {
  scope: 'Selected locally installed runtime loaders/binaries and tracked HEAD binary assets. Hashes are fingerprints, not independent source or signature verification. No native/WASM decompilation or remote query was performed.',
  runtime: records,
  trackedBinaryAssets: assets,
}
fs.writeFileSync(path.join(root, 'docs/security-runtime-inventory.json'), JSON.stringify(output, null, 2) + '\n')
console.log(`${records.length} selected runtime records; ${assets.length} tracked binary assets`)
