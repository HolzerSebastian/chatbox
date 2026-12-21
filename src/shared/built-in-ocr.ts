import type { AttachmentReadProgress } from '@chatbox/core/application/attachments'
import type { BuiltInOcrConfig, Settings } from './types/settings'

export type LocalOcrProvider = 'built-in' | 'tesseract'
export type LocalOcrConfig = BuiltInOcrConfig & { provider: LocalOcrProvider }
export type DesktopOcrProvider = LocalOcrProvider | 'docling'
export type DoclingSettings = NonNullable<BuiltInOcrConfig['docling']>

export const LOCAL_OCR_NAMES: Record<LocalOcrProvider, string> = {
  'built-in': 'RapidOCR (local)',
  tesseract: 'Tesseract (local)',
}

export const DESKTOP_OCR_NAMES: Record<DesktopOcrProvider, string> = {
  ...LOCAL_OCR_NAMES,
  docling: 'Docling (remote)',
}

export const DEFAULT_DOCLING_SETTINGS: DoclingSettings = {
  baseUrl: '',
  engine: 'tesseract',
  languages: ['deu', 'eng'],
  tables: true,
  timeoutSeconds: 300,
}

export const DOCLING_CACHE_PREFIX = 'docling-v2-'

export function isDoclingCacheKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.startsWith(DOCLING_CACHE_PREFIX) &&
    /^[a-f0-9]{64}$/.test(value.slice(DOCLING_CACHE_PREFIX.length))
  )
}

const OCR_REVISIONS = {
  'built-in': 'rapidocr-node-0.1.1-ort-1.23.2-models-3.10.0',
  tesseract: 'tesseract-js-7.0.0-core-7.0.0-fast-4.1.0',
  'configured-model': 'text-layer',
}

export function isLocalOcrConfig(config: BuiltInOcrConfig | undefined): config is LocalOcrConfig {
  return config?.provider === 'built-in' || config?.provider === 'tesseract'
}

export function isDesktopOcrConfig(
  config: BuiltInOcrConfig | undefined
): config is BuiltInOcrConfig & { provider: DesktopOcrProvider } {
  return isLocalOcrConfig(config) || config?.provider === 'docling'
}

export function isDoclingDocument(filePath: string) {
  return /\.(pdf|docx|pptx|xlsx)$/i.test(filePath)
}

export function doclingBaseUrl(value: string): string {
  const url = new URL(value.trim())
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Enter an HTTP or HTTPS Docling Serve base URL without credentials, a query or a fragment.')
  }
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/ui$/, '') + '/'
  return url.href
}

export function imageOcrCacheKey(config: LocalOcrConfig): string {
  return `${config.provider}-${OCR_REVISIONS[config.provider]}-${config.language}-format-v2`
}

export function pdfOcrCacheKey(
  config: BuiltInOcrConfig & { provider: Exclude<BuiltInOcrConfig['provider'], 'docling'> }
): string {
  return `ocr-v3-${config.provider}-${OCR_REVISIONS[config.provider]}-${config.mode}-${config.language}-${config.pdfDpi}`
}

export function hasReusableImageOcr(
  part: { ocrResult?: string; ocrResultCacheKey?: string },
  cacheKey?: string
): boolean {
  if (!cacheKey || !part.ocrResultCacheKey) return Boolean(part.ocrResult)
  return part.ocrResult !== undefined && part.ocrResultCacheKey === cacheKey
}

export const DEFAULT_BUILT_IN_OCR: LocalOcrConfig = {
  provider: 'tesseract',
  mode: 'automatic',
  language: 'latin',
  pdfDpi: 180,
  maxWorkers: 1,
}

export function resolveBuiltInOcr(settings: Pick<Settings, 'builtInOcr' | 'ocrModel'>): BuiltInOcrConfig {
  return (
    settings.builtInOcr ?? {
      ...DEFAULT_BUILT_IN_OCR,
      provider:
        settings.ocrModel?.provider && settings.ocrModel.model ? 'configured-model' : DEFAULT_BUILT_IN_OCR.provider,
    }
  )
}

export type OcrProgress = AttachmentReadProgress

export interface OcrOperation {
  signal?: AbortSignal
  onProgress?: (progress: OcrProgress) => void
  doclingCacheKey?: string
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
