import { createHash } from 'node:crypto'
import path from 'node:path'
import sharp from 'sharp'
import type { OcrProgress, OcrResult } from '../../shared/built-in-ocr'
import { LOCAL_PARSER_FILE_TOO_LARGE_ERROR, LOCAL_PARSER_MAX_PDF_FILE_SIZE } from '../../shared/file-parse-errors'
import { readRegularFileBytesBounded } from '../bounded-file-read'
import { readOcrPixels } from './image'
import type { OcrReply, OcrRequest } from './protocol'

const MAX_IMAGE_BYTES = 24 * 1024 * 1024
const MAX_CACHE_BYTES = 8 * 1024 * 1024
const cache = new Map<string, { result: OcrResult; size: number }>()
let cacheBytes = 0
let activeEngine: { key: string; engine: import('rapidocr-node').RapidOCR } | undefined

async function getEngine({ modelDir, config }: OcrRequest) {
  const key = JSON.stringify([modelDir, config.language])
  if (activeEngine?.key === key) return activeEngine.engine
  const previous = activeEngine
  activeEngine = undefined
  await previous?.engine.close()

  const { RapidOCR } = await import('rapidocr-node')
  const english = config.language === 'en'
  const engine = await RapidOCR.create({
    autoDownloadModels: false,
    modelDirectory: modelDir,
    detectionModelPath: path.join(modelDir, 'ch_PP-OCRv4_det_mobile.onnx'),
    classifierModelPath: path.join(modelDir, 'ch_ppocr_mobile_v2.0_cls_mobile.onnx'),
    recognitionModelPath: path.join(
      modelDir,
      english ? 'en_PP-OCRv4_rec_mobile.onnx' : 'latin_PP-OCRv5_rec_mobile.onnx'
    ),
    dictionaryPath: path.join(modelDir, english ? 'en_dict.txt' : 'ppocrv5_latin_dict.txt'),
    useClassifier: true,
    intraOpNumThreads: 1,
    batchSize: 4,
  })
  activeEngine = { key, engine }
  return engine
}

async function recognize(request: OcrRequest, onProgress: (progress: OcrProgress) => void): Promise<OcrResult> {
  const { input, config } = request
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
    .update(JSON.stringify([input.kind, config.language, config.mode, config.pdfDpi]))
    .update(imageBytes)
    .digest('hex')
  const cached = cache.get(key)
  if (cached) {
    cache.delete(key)
    cache.set(key, cached)
    onProgress({ completed: 1, total: 1 })
    return cached.result
  }

  const recognizeImage = async (bytes: Uint8Array) => {
    const engine = await getEngine(request)
    const { lines } = await engine.recognize(await readOcrPixels(bytes))
    return { text: lines.map((line) => line.text).join('\n'), lines }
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
      onProgress
    )
  } else {
    onProgress({ completed: 0, total: 1 })
    result = await recognizeImage(imageBytes)
    onProgress({ completed: 1, total: 1 })
  }

  const size = Buffer.byteLength(JSON.stringify(result))
  if (size <= MAX_CACHE_BYTES) {
    for (const [oldKey, oldEntry] of cache) {
      if (cacheBytes + size <= MAX_CACHE_BYTES && cache.size < 64) break
      cache.delete(oldKey)
      cacheBytes -= oldEntry.size
    }
    cache.set(key, { result, size })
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
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
})
