import type { BuiltInOcrConfig, Settings } from './types/settings'

export type LocalOcrProvider = Exclude<BuiltInOcrConfig['provider'], 'configured-model'>
export type LocalOcrConfig = BuiltInOcrConfig & { provider: LocalOcrProvider }

export const LOCAL_OCR_NAMES: Record<LocalOcrProvider, string> = {
  'built-in': 'RapidOCR (built-in)',
  tesseract: 'Tesseract (built-in)',
}

const OCR_REVISIONS: Record<BuiltInOcrConfig['provider'], string> = {
  'built-in': 'rapidocr-node-0.1.1-ort-1.23.2-models-3.10.0',
  tesseract: 'tesseract-js-7.0.0-core-7.0.0-fast-4.1.0',
  'configured-model': 'text-layer',
}

export function isLocalOcrConfig(config: BuiltInOcrConfig | undefined): config is LocalOcrConfig {
  return config !== undefined && config.provider !== 'configured-model'
}

export function imageOcrCacheKey(config: LocalOcrConfig): string {
  return `${config.provider}-${OCR_REVISIONS[config.provider]}-${config.language}`
}

export function pdfOcrCacheKey(config: BuiltInOcrConfig): string {
  return `ocr-v2-${config.provider}-${OCR_REVISIONS[config.provider]}-${config.mode}-${config.language}-${config.pdfDpi}`
}

export function hasReusableImageOcr(
  part: { ocrResult?: string; ocrResultCacheKey?: string },
  cacheKey?: string
): boolean {
  if (!cacheKey || !part.ocrResultCacheKey) return Boolean(part.ocrResult)
  return part.ocrResult !== undefined && part.ocrResultCacheKey === cacheKey
}

export const DEFAULT_BUILT_IN_OCR: LocalOcrConfig = {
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
