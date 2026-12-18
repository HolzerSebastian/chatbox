import { describe, expect, it } from 'vitest'
import type { OcrLine } from '../../shared/built-in-ocr'
import { hasUsableText, mergePageText } from './page-layout'

function line(text: string, x: number, y: number, width: number): OcrLine {
  return {
    text,
    confidence: 0.97,
    box: [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + 12 },
      { x, y: y + 12 },
    ],
  }
}

describe('OCR PDF text merge', () => {
  it('detects missing or unusable native text', () => {
    expect(hasUsableText('  \n')).toBe(false)
    expect(hasUsableText('Hello \uFFFD')).toBe(false)
    expect(hasUsableText('Über Köln')).toBe(true)
  })

  it('deduplicates aligned OCR using distinct adjacent native fragments and preserves real repeated text elsewhere', () => {
    const native = [
      { text: 'Invoice', left: 40, right: 92, top: 20, bottom: 32 },
      { text: 'total', left: 96, right: 133, top: 20, bottom: 32 },
    ]
    const lines = [line('Invoice total', 38, 19, 97), line('Invoice total', 38, 55, 97), line('123.45', 140, 20, 55)]
    expect(mergePageText('Invoice total', native, lines)).toBe('Invoice total 123.45\nInvoice total')
  })
})
