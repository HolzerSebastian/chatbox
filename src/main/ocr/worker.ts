import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { imageOcrCacheKey, pdfOcrCacheKey, type OcrProgress, type OcrResult } from '../../shared/built-in-ocr'
import { LOCAL_PARSER_FILE_TOO_LARGE_ERROR, LOCAL_PARSER_MAX_PDF_FILE_SIZE } from '../../shared/file-parse-errors'
import { readRegularFileBytesBounded } from '../bounded-file-read'
import { readOcrPixels } from './image'
import { formatOcrLines } from './page-layout'
import type { OcrReply, OcrRequest } from './protocol'
import { type OcrEngine, OcrEngineStartupError } from './providers/types'

const MAX_IMAGE_BYTES = 24 * 1024 * 1024
const MAX_CACHE_BYTES = 8 * 1024 * 1024
const cache = new Map<string, { result: OcrResult; size: number; progress: OcrProgress }>()
let cacheBytes = 0
let activeEngine: { key: string; engine: OcrEngine } | undefined

async function getEngine({ modelDir, config }: OcrRequest, key: string) {
  if (activeEngine?.key === key) return activeEngine.engine

  const create =
    config.provider === 'tesseract'
      ? (await import('./providers/tesseract')).createTesseract
      : (await import('./providers/rapidocr')).createRapidOcr
  const engine = await create(modelDir, config.language)
  activeEngine = { key, engine }
  return engine
}

async function recognize(request: OcrRequest, onProgress: (progress: OcrProgress) => void): Promise<OcrResult> {
  const { input, config } = request
  const engineKey = JSON.stringify([request.modelDir, imageOcrCacheKey(config)])
  if (activeEngine && activeEngine.key !== engineKey) {
    const previous = activeEngine
    activeEngine = undefined
    await previous.engine.close()
  }
  let imageBytes: Uint8Array<ArrayBuffer>
  if ('filePath' in input) {
    const read = await readRegularFileBytesBounded(
      input.filePath,
      input.kind === 'pdf' ? LOCAL_PARSER_MAX_PDF_FILE_SIZE : MAX_IMAGE_BYTES
    )
    if (!read.success) {
      if (read.reason === 'not-regular-file') throw new Error('OCR requires a regular file')
      throw new Error(
        input.kind === 'pdf' ? LOCAL_PARSER_FILE_TOO_LARGE_ERROR : 'Image exceeds the 24 MiB OCR input limit'
      )
    }
    imageBytes = new Uint8Array(read.bytes.buffer as ArrayBuffer, read.bytes.byteOffset, read.bytes.byteLength)
  } else {
    if (input.bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('Image exceeds the 24 MiB OCR input limit')
    imageBytes = new Uint8Array(input.bytes)
  }

  const key = createHash('sha256')
    .update(
      JSON.stringify([
        request.modelDir,
        input.kind,
        input.kind === 'pdf' ? pdfOcrCacheKey(config) : imageOcrCacheKey(config),
      ])
    )
    .update(imageBytes)
    .digest('hex')
  const cached = cache.get(key)
  if (cached) {
    cache.delete(key)
    cache.set(key, cached)
    onProgress(cached.progress)
    return cached.result
  }

  const recognizeImage = async (bytes: Uint8Array) => {
    const engine = await getEngine(request, engineKey)
    return engine.recognize(await readOcrPixels(bytes))
  }

  let progress: OcrProgress = { completed: 1, total: 1 }
  const report = (update: OcrProgress) => {
    progress = update
    onProgress(update)
  }
  let result: OcrResult
  if (input.kind === 'pdf') {
    const { recognizePdf } = await import('./pdf')
    result = await recognizePdf(
      imageBytes,
      request.pdfResources,
      config.pdfDpi,
      config.mode === 'forced',
      recognizeImage,
      report
    )
  } else {
    report({ completed: 0, total: 1 })
    result = await recognizeImage(imageBytes)
    result.text = formatOcrLines(result.lines) || result.text
    report({ completed: 1, total: 1 })
  }

  const size = Buffer.byteLength(JSON.stringify(result))
  if (size <= MAX_CACHE_BYTES) {
    for (const [oldKey, oldEntry] of cache) {
      if (cacheBytes + size <= MAX_CACHE_BYTES && cache.size < 64) break
      cache.delete(oldKey)
      cacheBytes -= oldEntry.size
    }
    cache.set(key, { result, size, progress })
    cacheBytes += size
  }
  return result
}

const port = process.parentPort
if (!port) throw new Error('OCR must run in an Electron utility process')

const send = (message: OcrReply) => port.postMessage(message)
port.on('message', async ({ data }: { data: OcrRequest }) => {
  try {
    sharp.cache(false)
    const result = await recognize(data, (progress) => send({ type: 'progress', progress }))
    send({ type: 'done', result })
  } catch (error) {
    send({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
      retire:
        error instanceof OcrEngineStartupError ||
        (error instanceof Error && error.cause instanceof OcrEngineStartupError),
    })
  }
})
