import { createHash } from 'node:crypto'
import path from 'node:path'
import sharp from 'sharp'
import type { LocalOcrConfig } from '../../../shared/built-in-ocr'
import { readRegularFileBytesBounded } from '../../bounded-file-read'
import modelHashes from './tesseract-models.json'
import { readTesseractTsv } from './tesseract-tsv'
import { type OcrEngine, OcrEngineStartupError } from './types'

const MAX_TRAINEDDATA_BYTES = 8 * 1024 * 1024

export async function createTesseract(modelDir: string, language: LocalOcrConfig['language']): Promise<OcrEngine> {
  const directory = path.resolve(modelDir, 'tesseract')
  const languages = {
    en: ['eng'],
    de: ['deu'],
    latin: ['eng', 'deu'],
  } as const
  const models = languages[language]
  // Verify the model before starting the thread. The Node worker only reads these
  // local files, and disabling its cache prevents writes or a stale model overriding them.
  for (const lang of models) {
    const file = `${lang}.traineddata` as const
    const model = await readRegularFileBytesBounded(path.join(directory, file), MAX_TRAINEDDATA_BYTES).catch(
      (error) => {
        throw new Error(`Tesseract language file is unavailable (${file}). Reinstall the application.`, {
          cause: error,
        })
      }
    )
    if (
      !model.success ||
      createHash('sha256')
        .update(new Uint8Array(model.bytes.buffer, model.bytes.byteOffset, model.bytes.byteLength))
        .digest('hex') !== modelHashes[file]
    ) {
      throw new Error(`Tesseract language file is corrupt (${file}). Reinstall the application.`)
    }
  }

  const { createWorker, OEM, PSM } = await import('tesseract.js')
  let rejectStartup: (reason: Error) => void = () => undefined
  const startupError = new Promise<never>((_resolve, reject) => {
    rejectStartup = reject
  })
  const worker = await Promise.race([
    createWorker(models.join('+'), OEM.LSTM_ONLY, {
      langPath: directory,
      gzip: false,
      cacheMethod: 'none',
      errorHandler: (reason: unknown) => {
        // Tesseract.js reports some startup failures here without rejecting createWorker.
        rejectStartup(new OcrEngineStartupError(`Tesseract could not initialize: ${String(reason)}`))
      },
    }),
    startupError,
  ])
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
  } catch (error) {
    await worker.terminate()
    throw error
  }

  return {
    async recognize({ data, width, height }) {
      const png = await sharp(data, { raw: { width, height, channels: 3 } })
        .png({ compressionLevel: 1 })
        .toBuffer()
      const { data: result } = await worker.recognize(png, {}, { tsv: true, text: false })
      return readTesseractTsv(result.tsv ?? '')
    },
    async close() {
      await worker.terminate()
    },
  }
}
