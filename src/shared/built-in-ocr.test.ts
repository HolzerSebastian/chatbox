import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BUILT_IN_OCR,
  DEFAULT_DOCLING_SETTINGS,
  doclingBaseUrl,
  hasReusableImageOcr,
  imageOcrCacheKey,
  isLocalOcrConfig,
  pdfOcrCacheKey,
  resolveBuiltInOcr,
} from './built-in-ocr'
import { BuiltInOcrConfigSchema } from './types/settings'

describe('desktop OCR configuration', () => {
  it('defaults to Tesseract and preserves earlier saved or managed settings', () => {
    expect(resolveBuiltInOcr({}).provider).toBe('tesseract')
    const old = {
      ...DEFAULT_BUILT_IN_OCR,
      provider: 'built-in',
      language: 'en',
      mode: 'forced',
      pdfDpi: 220,
      maxWorkers: 2,
    }
    expect(resolveBuiltInOcr({ builtInOcr: BuiltInOcrConfigSchema.parse(old) })).toEqual(old)
    expect(resolveBuiltInOcr({ ocrModel: { provider: 'existing', model: 'model' } }).provider).toBe('configured-model')
    const managed = { ...old, provider: 'tesseract' }
    expect(BuiltInOcrConfigSchema.parse(managed)).toEqual(managed)
  })

  it('separates image and PDF caches by provider and relevant settings', () => {
    const tess = DEFAULT_BUILT_IN_OCR
    const rapid = { ...tess, provider: 'built-in' as const }
    expect(imageOcrCacheKey(rapid)).not.toBe(imageOcrCacheKey(tess))
    expect(pdfOcrCacheKey(rapid)).not.toBe(pdfOcrCacheKey(tess))
    expect(imageOcrCacheKey(tess)).not.toBe(imageOcrCacheKey({ ...tess, language: 'en' }))
    expect(pdfOcrCacheKey(tess)).not.toBe(pdfOcrCacheKey({ ...tess, pdfDpi: 200, mode: 'forced' }))
    expect(pdfOcrCacheKey(tess)).toBe(pdfOcrCacheKey({ ...tess, maxWorkers: 4 }))
  })

  it('retains legacy image text and recognizes a provider change for keyed results', () => {
    expect(hasReusableImageOcr({ ocrResult: 'Saved before the upgrade' }, 'new-key')).toBe(true)
    expect(hasReusableImageOcr({ ocrResult: 'Saved', ocrResultCacheKey: 'old-key' }, 'new-key')).toBe(false)
    expect(hasReusableImageOcr({ ocrResult: '', ocrResultCacheKey: 'new-key' }, 'new-key')).toBe(true)
  })

  it('requires an explicit server address and treats Docling as remote', () => {
    expect(DEFAULT_DOCLING_SETTINGS.baseUrl).toBe('')
    expect(isLocalOcrConfig({ ...DEFAULT_BUILT_IN_OCR, provider: 'docling' })).toBe(false)
    expect(doclingBaseUrl('https://example.org/service/ui/')).toBe('https://example.org/service/')
    for (const invalid of [
      '',
      'file:///tmp/server',
      'https://user:secret@example.org',
      'https://example.org/?secret=1',
    ]) {
      expect(() => doclingBaseUrl(invalid)).toThrow()
    }
  })
})
