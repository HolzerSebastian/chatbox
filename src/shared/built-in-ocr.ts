import type { BuiltInOcrConfig, Settings } from './types/settings'

export const DEFAULT_BUILT_IN_OCR: BuiltInOcrConfig = {
  provider: 'built-in',
  mode: 'automatic',
  language: 'latin',
  pdfDpi: 180,
  maxWorkers: 1,
}

export function resolveBuiltInOcr(settings: Pick<Settings, 'builtInOcr' | 'ocrModel'>): BuiltInOcrConfig {
  return (
    settings.builtInOcr ?? {
      ...DEFAULT_BUILT_IN_OCR,
      provider: settings.ocrModel?.provider && settings.ocrModel.model ? 'configured-model' : 'built-in',
    }
  )
}

export interface OcrProgress {
  completed: number
  total: number
}

export interface OcrOperation {
  signal?: AbortSignal
  onProgress?: (progress: OcrProgress) => void
}

export interface OcrLine {
  text: string
  confidence: number
  box: readonly { x: number; y: number }[]
}

export interface OcrImageResult {
  text: string
  lines: OcrLine[]
}

export interface OcrResult extends OcrImageResult {
  pages?: { page: number; width: number; height: number; lines: OcrLine[] }[]
}
