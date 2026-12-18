import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BUILT_IN_OCR } from '../../../shared/built-in-ocr'
import { parseFile } from '../../file-parser'
import { getOcrSettings, parseFileWithBuiltInOcr } from '../../ocr/local-parser'
import { runBuiltInOcr } from '../../ocr/process'
import { getVisionProvider } from '../model-providers'
import { LocalParser } from './local-parser'

vi.mock('../../file-parser', () => ({ parseFile: vi.fn() }))
vi.mock('../../ocr/local-parser', () => ({ getOcrSettings: vi.fn(), parseFileWithBuiltInOcr: vi.fn() }))
vi.mock('../../ocr/process', () => ({ runBuiltInOcr: vi.fn() }))
vi.mock('../model-providers', () => ({ getVisionProvider: vi.fn() }))

const image = { fileId: 1, filename: 'scan.png', mimeType: 'image/png' }
const pdf = { fileId: 2, filename: 'scan.pdf', mimeType: 'application/pdf' }
const config = { ...DEFAULT_BUILT_IN_OCR, provider: 'tesseract' as const }

describe('knowledge-base Local parser', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getOcrSettings).mockReturnValue(config)
  })

  it('passes Tesseract text from image attachments into the parser result', async () => {
    vi.mocked(runBuiltInOcr).mockResolvedValue({ text: 'Überprüfung', lines: [] })
    const options = { signal: new AbortController().signal, onProgress: vi.fn() }
    await expect(new LocalParser(1).parse(image.filename, image, options)).resolves.toBe('Überprüfung')
    expect(runBuiltInOcr).toHaveBeenCalledWith({ kind: 'image', filePath: image.filename }, config, options)
    expect(getVisionProvider).not.toHaveBeenCalled()
  })

  it('preserves existing PDF text extraction for legacy indexing without an OCR snapshot', async () => {
    vi.mocked(parseFile).mockResolvedValue('Prior PDF text')
    await expect(new LocalParser(1).parse(pdf.filename, pdf)).resolves.toBe('Prior PDF text')
    expect(parseFileWithBuiltInOcr).not.toHaveBeenCalled()
  })

  it('reports Tesseract failures and respects disabled mode without calling a vision model', async () => {
    vi.mocked(runBuiltInOcr).mockRejectedValue(new Error('Corrupt Tesseract model'))
    await expect(new LocalParser(1).parse(image.filename, image, {})).rejects.toThrow('Corrupt Tesseract model')
    vi.mocked(getOcrSettings).mockReturnValue({ ...config, mode: 'disabled' })
    await expect(new LocalParser(1).parse(image.filename, image, {})).rejects.toThrow('OCR is disabled')
    expect(runBuiltInOcr).toHaveBeenCalledTimes(1)
    expect(getVisionProvider).not.toHaveBeenCalled()
  })
})
