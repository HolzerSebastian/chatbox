import { createHash, randomUUID } from 'node:crypto'
import { open } from 'node:fs/promises'
import { extname } from 'node:path'
import { safeStorage } from 'electron'
import Store from 'electron-store'
import {
  DEFAULT_DOCLING_SETTINGS,
  DOCLING_CACHE_PREFIX,
  doclingBaseUrl,
  type OcrOperation,
  type OcrResult,
} from '../../shared/built-in-ocr'
import { DOCLING_ERRORS, LOCAL_PARSER_MAX_PDF_FILE_SIZE } from '../../shared/file-parse-errors'
import type { BuiltInOcrConfig } from '../../shared/types/settings'
import { desktopSessionFetch } from '../main-fetch'
import { DoclingClient, type DoclingCapabilities, DoclingError, type DoclingInput } from './providers/docling'

const IMAGE_LIMIT = 24 * 1024 * 1024
const CACHE_LIMIT = 8 * 1024 * 1024
const CAPABILITY_TTL = 60_000
const ASYNC_THRESHOLD = 1024 * 1024
const FORMATS = {
  pdf: 'pdf',
  docx: 'docx',
  pptx: 'pptx',
  xlsx: 'xlsx',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  tiff: 'image',
  tif: 'image',
  bmp: 'image',
  webp: 'image',
} as const

type Credential = { endpoint: string; ciphertext: string; revision: string }
let secrets: Store<{ docling?: Credential }> | undefined
const secretStore = () => (secrets ??= new Store<{ docling?: Credential }>({ name: 'docling-credentials' }))
const cache = new Map<string, { result: OcrResult; size: number }>()
let cachedBytes = 0
let discovered: { identity: string; expires: number; capabilities: DoclingCapabilities } | undefined
let converting = false
let queuedBytes = 0
const waiting = new Set<() => void>()

function canStoreKey() {
  return (
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
  )
}

function endpointFor(config: BuiltInOcrConfig) {
  try {
    return doclingBaseUrl(config.docling?.baseUrl ?? '')
  } catch {
    throw new DoclingError('docling_configuration')
  }
}

function credentialFor(endpoint: string) {
  const credential = secretStore().get('docling')
  return credential?.endpoint === endpoint ? credential : undefined
}

export function hasDoclingKey(config: BuiltInOcrConfig) {
  try {
    return Boolean(credentialFor(endpointFor(config)))
  } catch (error) {
    if (error instanceof DoclingError) return false
    throw error
  }
}

export function saveDoclingKey(config: BuiltInOcrConfig, expectedEndpoint: string, value: unknown) {
  const endpoint = endpointFor(config)
  if (expectedEndpoint !== endpoint) throw new Error(DOCLING_ERRORS.docling_settings_changed)
  if (typeof value !== 'string' || value.length > 2048 || !/^[\x20-\x7e]*$/.test(value)) {
    throw new Error('Enter a valid Docling API key.')
  }
  const key = value.trim()
  if (!key) {
    if (credentialFor(endpoint)) secretStore().delete('docling')
    return
  }
  if (!canStoreKey()) {
    throw new Error('Secure storage is unavailable. Unlock your operating system keyring to save a Docling API key.')
  }
  secretStore().set('docling', {
    endpoint,
    ciphertext: safeStorage.encryptString(key).toString('base64'),
    revision: randomUUID(),
  })
}

async function connect(config: BuiltInOcrConfig, signal: AbortSignal, refresh = false) {
  const endpoint = endpointFor(config)
  const credential = credentialFor(endpoint)
  let key: string | undefined
  if (credential) {
    try {
      if (!canStoreKey()) {
        throw new DoclingError('docling_authentication')
      }
      key = safeStorage.decryptString(Buffer.from(credential.ciphertext, 'base64'))
    } catch {
      throw new DoclingError('docling_authentication')
    }
  }
  const identity = JSON.stringify([endpoint, credential?.revision])
  const client = new DoclingClient(desktopSessionFetch, endpoint, key)
  const capabilities =
    !refresh && discovered?.identity === identity && discovered.expires > Date.now()
      ? discovered.capabilities
      : await client.discover(signal)
  if (capabilities !== discovered?.capabilities) {
    discovered = { identity, capabilities, expires: Date.now() + CAPABILITY_TTL }
  }
  const settings = config.docling ?? DEFAULT_DOCLING_SETTINGS
  const cacheKey =
    DOCLING_CACHE_PREFIX +
    createHash('sha256')
      .update(
        JSON.stringify([
          identity,
          capabilities.revision,
          config.mode,
          settings.engine,
          settings.languages,
          settings.tables,
          settings.timeoutSeconds,
        ])
      )
      .digest('hex')
  return { client, capabilities, settings, cacheKey }
}

async function withTimeout<T>(
  seconds: number,
  signal: AbortSignal | undefined,
  fn: (signal: AbortSignal) => Promise<T>
) {
  const timeout = AbortSignal.timeout(seconds * 1000)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
  try {
    combined.throwIfAborted()
    return await fn(combined)
  } catch (error) {
    signal?.throwIfAborted()
    if (timeout.aborted) throw new DoclingError('docling_timeout')
    throw error
  }
}

export async function doclingCacheKey(config: BuiltInOcrConfig, signal?: AbortSignal) {
  return withTimeout(15, signal, async (combined) => (await connect(config, combined)).cacheKey)
}

export async function testDocling(
  config: BuiltInOcrConfig,
  endpoint: string,
  processDocument: boolean,
  signal?: AbortSignal
) {
  if (endpoint !== endpointFor(config)) throw new DoclingError('docling_settings_changed')
  return withTimeout(30, signal, async (combined) => {
    const { client, capabilities, settings } = await connect(config, combined, true)
    await client.testConnection(capabilities, combined)
    if (processDocument) {
      await waitForSlot(combined, 0)
      try {
        const result = await client.convert(
          {
            bytes: new TextEncoder().encode('# Chatbox Docling test\n\nDokumentverarbeitung'),
            format: 'md',
            extension: 'md',
          },
          settings,
          'disabled',
          capabilities,
          { signal: combined },
          false
        )
        if (!result.text.includes('Dokumentverarbeitung')) throw new DoclingError('docling_invalid_response')
      } finally {
        releaseSlot()
      }
    }
    return capabilities.version
  })
}

function extensionFormat(extension: string) {
  if (!Object.hasOwn(FORMATS, extension)) throw new DoclingError('docling_input')
  return FORMATS[extension as keyof typeof FORMATS]
}

function imageExtension(mime: string | undefined) {
  switch (mime) {
    case 'image/png':
      return 'png'
    case 'image/jpeg':
      return 'jpg'
    case 'image/webp':
      return 'webp'
    case 'image/bmp':
      return 'bmp'
    case 'image/tiff':
      return 'tiff'
    default:
      throw new DoclingError('docling_input')
  }
}

type Input =
  | { filePath: string }
  | { bytes: Uint8Array; fileName: string }
  | { bytes: Uint8Array; mime: string | undefined }

async function readInput(input: Input, signal: AbortSignal): Promise<DoclingInput> {
  const extension =
    'mime' in input
      ? imageExtension(input.mime)
      : extname('filePath' in input ? input.filePath : input.fileName)
          .slice(1)
          .toLowerCase()
  const format = extensionFormat(extension)
  const limit = format === 'image' ? IMAGE_LIMIT : LOCAL_PARSER_MAX_PDF_FILE_SIZE
  if ('bytes' in input) {
    if (input.bytes.byteLength === 0 || input.bytes.byteLength > limit) throw new DoclingError('docling_input')
    return { bytes: Uint8Array.from(input.bytes), extension, format }
  }
  const handle = await open(input.filePath, 'r').catch(() => {
    throw new DoclingError('docling_input')
  })
  try {
    const { size } = await handle.stat()
    if (!size || size > limit) throw new DoclingError('docling_input')
    const bytes = new Uint8Array(size)
    let offset = 0
    while (offset < size) {
      signal.throwIfAborted()
      const { bytesRead } = await handle.read(bytes, offset, size - offset, offset)
      if (!bytesRead) throw new DoclingError('docling_input')
      offset += bytesRead
    }
    return { bytes, extension, format }
  } finally {
    await handle.close()
  }
}

async function waitForSlot(signal: AbortSignal, bytes: number) {
  signal.throwIfAborted()
  if (!converting) {
    converting = true
    return
  }
  if (waiting.size >= 8 || queuedBytes + bytes > 100 * 1024 * 1024) throw new DoclingError('docling_busy')
  await new Promise<void>((resolve, reject) => {
    const enter = () => {
      waiting.delete(enter)
      queuedBytes -= bytes
      signal.removeEventListener('abort', abort)
      resolve()
    }
    const abort = () => {
      waiting.delete(enter)
      queuedBytes -= bytes
      reject(signal.reason)
    }
    queuedBytes += bytes
    waiting.add(enter)
    signal.addEventListener('abort', abort, { once: true })
  })
}

function releaseSlot() {
  const next = waiting.values().next().value
  if (next) next()
  else converting = false
}

export async function runDocling(input: Input, config: BuiltInOcrConfig, options: OcrOperation = {}) {
  return withTimeout(
    config.docling?.timeoutSeconds ?? DEFAULT_DOCLING_SETTINGS.timeoutSeconds,
    options.signal,
    async (signal) => {
      const bytes = 'bytes' in input ? input.bytes.byteLength : 0
      if (bytes > LOCAL_PARSER_MAX_PDF_FILE_SIZE) throw new DoclingError('docling_input')
      await waitForSlot(signal, bytes)
      try {
        const { client, capabilities, settings, cacheKey } = await connect(config, signal)
        if (options.doclingCacheKey && options.doclingCacheKey !== cacheKey) {
          throw new DoclingError('docling_settings_changed')
        }
        const file = await readInput(input, signal)
        const key =
          cacheKey +
          '-' +
          file.format +
          '-' +
          file.extension +
          '-' +
          createHash('sha256').update(file.bytes).digest('hex')
        const stored = cache.get(key)
        if (stored) {
          cache.delete(key)
          cache.set(key, stored)
          options.onProgress?.({ completed: 1, total: 1 })
          return stored.result
        }
        // PDF layout and OCR may take appreciable time even when the encoded file is small.
        const preferAsync = file.format === 'pdf' || file.bytes.byteLength >= ASYNC_THRESHOLD
        const result = await client.convert(
          file,
          settings,
          config.mode,
          capabilities,
          { ...options, signal },
          preferAsync
        )
        const size = Buffer.byteLength(result.text)
        if (size > 0 && size <= CACHE_LIMIT) {
          cache.set(key, { result, size })
          cachedBytes += size
          while (cache.size > 64 || cachedBytes > CACHE_LIMIT) {
            const oldest = cache.keys().next().value!
            cachedBytes -= cache.get(oldest)!.size
            cache.delete(oldest)
          }
        }
        return result
      } finally {
        releaseSlot()
      }
    }
  )
}

export function doclingErrorMessage(error: unknown) {
  return error instanceof DoclingError ? DOCLING_ERRORS[error.code] : DOCLING_ERRORS.docling_unavailable
}
