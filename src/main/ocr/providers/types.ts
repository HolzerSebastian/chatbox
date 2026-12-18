import type { OcrImageResult } from '../../../shared/built-in-ocr'
import type { readOcrPixels } from '../image'

export type OcrPixels = Awaited<ReturnType<typeof readOcrPixels>>

export interface OcrEngine {
  recognize(image: OcrPixels): Promise<OcrImageResult>
  close(): Promise<void>
}

/** The utility process must be stopped to release a worker that failed during startup. */
export class OcrEngineStartupError extends Error {}
