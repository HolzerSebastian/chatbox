import { describe, expect, it } from 'vitest'
import type { OcrLine } from '../../shared/built-in-ocr'
import { formatOcrLines, hasUsableText, mergePageText } from './page-layout'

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

  it('joins visually wrapped prose while retaining headings, paragraphs, list items, and literal hyphens', () => {
    expect(
      formatOcrLines([
        line('Vertragsdauer', 30, 30, 95),
        line('Der Vertrag gilt für alle im Angebot beschriebenen Software-', 30, 56, 405),
        line('lizenzen, die dem Kunden ausdrücklich zur Verfügung gestellt werden.', 31, 71, 415),
        line('Das Recht endet automatisch mit Ablauf des vereinbarten Zeitraums.', 30, 100, 405),
        line('1. Erste Lizenz', 32, 115, 95),
        line('2. Zweite Lizenz', 32, 130, 95),
      ])
    ).toBe(
      [
        'Vertragsdauer',
        '',
        'Der Vertrag gilt für alle im Angebot beschriebenen Software-lizenzen, die dem Kunden ausdrücklich zur Verfügung gestellt werden.',
        '',
        'Das Recht endet automatisch mit Ablauf des vereinbarten Zeitraums.',
        '1. Erste Lizenz',
        '2. Zweite Lizenz',
      ].join('\n')
    )
  })

  it('keeps separate cells and lines from different columns', () => {
    expect(
      mergePageText(
        'Betrag',
        [{ text: 'Betrag', left: 20, top: 20, right: 70, bottom: 32 }],
        [line('32,00 EUR', 270, 20, 80), line('Steuer', 20, 34, 50), line('6,40 EUR', 275, 34, 80)]
      )
    ).toBe('Betrag\t32,00 EUR\nSteuer\t6,40 EUR')
  })
})
