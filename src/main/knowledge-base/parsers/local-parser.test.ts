import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BUILT_IN_OCR } from '../../../shared/built-in-ocr'
import { parseFile } from '../../file-parser'
import { runDocling } from '../../ocr/docling-service'
import { getOcrSettings, parseFileWithBuiltInOcr } from '../../ocr/local-parser'
import { runBuiltInOcr } from '../../ocr/process'
import { getVisionProvider } from '../model-providers'
import { LocalParser } from './local-parser'

vi.mock('../../file-parser', () => ({ parseFile: vi.fn() }))
vi.mock('../../ocr/docling-service', () => ({ runDocling: vi.fn() }))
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

  it('converts the original PDF and image through Docling and surfaces failures', async () => {
    const remote = { ...config, provider: 'docling' as const }
    vi.mocked(getOcrSettings).mockReturnValue(remote)
    vi.mocked(runDocling)
      .mockResolvedValueOnce({ text: '# Heading\n\n| Table |', lines: [] })
      .mockRejectedValueOnce(new Error('docling_unavailable'))
    const options = { signal: new AbortController().signal, onProgress: vi.fn() }
    await expect(new LocalParser(1).parse(pdf.filename, pdf, options)).resolves.toBe('# Heading\n\n| Table |')
    await expect(new LocalParser(1).parse(image.filename, image, options)).rejects.toThrow('docling_unavailable')
    expect(runDocling).toHaveBeenNthCalledWith(1, { filePath: pdf.filename }, remote, options)
    expect(runDocling).toHaveBeenNthCalledWith(2, { filePath: image.filename }, remote, options)
    expect(parseFileWithBuiltInOcr).not.toHaveBeenCalled()
    expect(getVisionProvider).not.toHaveBeenCalled()
  })

  it('still converts digital documents when Docling OCR is disabled', async () => {
    const remote = { ...config, provider: 'docling' as const, mode: 'disabled' as const }
    vi.mocked(getOcrSettings).mockReturnValue(remote)
    vi.mocked(runDocling).mockResolvedValue({ text: 'Digital text layer', lines: [] })
    await expect(new LocalParser(1).parse(pdf.filename, pdf, {})).resolves.toBe('Digital text layer')
    await expect(new LocalParser(1).parse(image.filename, image, {})).rejects.toThrow('OCR is disabled')
    expect(runDocling).toHaveBeenCalledTimes(1)
  })
})
