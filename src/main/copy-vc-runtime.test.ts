import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'

interface PackContext {
  arch: number
  electronPlatformName: string
  appOutDir: string
  packager: { getResourcesDir: (appOutDir: string) => string }
}

interface CopyVcRuntimeModule {
  default: (context: PackContext, options?: { redistDir?: string }) => void
}

const require = createRequire(import.meta.url)
const copyVcRuntime = require('../../.erb/scripts/copy-vc-runtime.cjs') as CopyVcRuntimeModule

const archX64 = 1
const archArm64 = 3
const temporaryDirectories: string[] = []
const additionalCrtFiles = ['msvcp140.dll', 'msvcp140_1.dll']

function makeTemporaryDirectory() {
  const directory = mkdtempSync(path.join(tmpdir(), 'chatbox-vc-runtime-'))
  temporaryDirectories.push(directory)
  return directory
}

function makeRedist(arches: string[]) {
  const redistDir = makeTemporaryDirectory()
  for (const arch of arches) {
    const crtDir = path.join(redistDir, arch, 'Microsoft.VC143.CRT')
    mkdirSync(crtDir, { recursive: true })
    writeFileSync(path.join(crtDir, 'vcruntime140.dll'), `vcruntime-${arch}`)
    for (const dll of additionalCrtFiles) {
      writeFileSync(path.join(crtDir, dll), `${dll}-${arch}`)
    }
    if (arch === 'x64') writeFileSync(path.join(crtDir, 'vcruntime140_1.dll'), 'vcruntime140_1.dll-x64')
  }
  return redistDir
}

function makePackContext(arch: number, electronPlatformName = 'win32'): PackContext {
  const appOutDir = makeTemporaryDirectory()
  return {
    arch,
    electronPlatformName,
    appOutDir,
    packager: { getResourcesDir: (outDir: string) => path.join(outDir, 'resources') },
  }
}

function placeNativeBinary(directory: string, fileName: string) {
  mkdirSync(directory, { recursive: true })
  writeFileSync(path.join(directory, fileName), 'binary')
}

function placeOnnxBinding(context: PackContext, arch: string) {
  const directory = path.join(
    context.appOutDir,
    'resources',
    'app.asar.unpacked',
    'node_modules',
    'onnxruntime-node',
    'bin',
    'napi-v6',
    'win32',
    arch
  )
  placeNativeBinary(directory, 'onnxruntime_binding.node')
  return directory
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe('copy-vc-runtime', () => {
  test('places the x64 runtime next to the libsql and ONNX Runtime bindings', () => {
    const context = makePackContext(archX64)
    const libsqlDir = path.join(
      context.appOutDir,
      'resources',
      'app.asar.unpacked',
      'node_modules',
      '@libsql',
      'win32-x64-msvc'
    )
    placeNativeBinary(libsqlDir, 'index.node')
    const ortDir = placeOnnxBinding(context, 'x64')

    copyVcRuntime.default(context, { redistDir: makeRedist(['x64', 'arm64']) })

    expect(readFileSync(path.join(libsqlDir, 'vcruntime140.dll'), 'utf8')).toBe('vcruntime-x64')
    expect(readFileSync(path.join(ortDir, 'vcruntime140.dll'), 'utf8')).toBe('vcruntime-x64')
    for (const dll of [...additionalCrtFiles, 'vcruntime140_1.dll']) {
      expect(readFileSync(path.join(ortDir, dll), 'utf8')).toBe(`${dll}-x64`)
    }
  })

  test('places the ARM64 runtime next to the vendored libsql and ONNX Runtime bindings', () => {
    const context = makePackContext(archArm64)
    const libsqlDir = path.join(context.appOutDir, 'resources', 'libsql')
    placeNativeBinary(libsqlDir, 'win32-arm64-msvc.node')
    const ortDir = placeOnnxBinding(context, 'arm64')

    copyVcRuntime.default(context, { redistDir: makeRedist(['x64', 'arm64']) })

    expect(readFileSync(path.join(libsqlDir, 'vcruntime140.dll'), 'utf8')).toBe('vcruntime-arm64')
    expect(readFileSync(path.join(ortDir, 'vcruntime140.dll'), 'utf8')).toBe('vcruntime-arm64')
    for (const dll of additionalCrtFiles) {
      expect(readFileSync(path.join(ortDir, dll), 'utf8')).toBe(`${dll}-arm64`)
    }
    expect(existsSync(path.join(ortDir, 'vcruntime140_1.dll'))).toBe(false)
  })

  test('fails when the libsql native module is missing from the package', () => {
    const context = makePackContext(archX64)

    expect(() => copyVcRuntime.default(context, { redistDir: makeRedist(['x64']) })).toThrow(/libsql/)
  })

  test('fails when the redistributable has no runtime for the target architecture', () => {
    const context = makePackContext(archArm64)
    placeNativeBinary(path.join(context.appOutDir, 'resources', 'libsql'), 'win32-arm64-msvc.node')

    expect(() => copyVcRuntime.default(context, { redistDir: makeRedist(['x64']) })).toThrow(/vcruntime140\.dll/)
  })

  test('skips non-Windows packages', () => {
    const context = makePackContext(archX64, 'darwin')

    copyVcRuntime.default(context, { redistDir: makeRedist(['x64']) })

    expect(existsSync(path.join(context.appOutDir, 'resources'))).toBe(false)
  })
})
