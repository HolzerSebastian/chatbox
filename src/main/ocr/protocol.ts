import type { OcrProgress, OcrResult } from '../../shared/built-in-ocr'
import type { BuiltInOcrConfig } from '../../shared/types/settings'

export type OcrInput = { kind: 'pdf' | 'image'; filePath: string } | { kind: 'image'; bytes: Uint8Array }

export interface OcrRequest {
  input: OcrInput
  config: BuiltInOcrConfig
  modelDir: string
  pdfResources: string
}

export type OcrReply =
  | { type: 'progress'; progress: OcrProgress }
  | { type: 'done'; result: OcrResult }
  | { type: 'error'; message: string }
