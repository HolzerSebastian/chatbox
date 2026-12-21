import type { OcrImageResult, OcrLine } from '../../../shared/built-in-ocr'

interface TextLine {
  words: string[]
  confidence: number
  left: number
  top: number
  right: number
  bottom: number
}

/** Tesseract emits word confidences and layout hierarchy in reading order. */
export function readTesseractTsv(tsv: string): OcrImageResult {
  const groups = new Map<string, TextLine>()
  for (const row of tsv.split('\n')) {
    const fields = row.split('\t')
    const word = fields[11]?.trim()
    if (fields[0] !== '5' || !word) continue

    const [left, top, width, height, confidence] = fields.slice(6, 11).map(Number)
    if (![left, top, width, height, confidence].every(Number.isFinite) || width <= 0 || height <= 0 || confidence < 0) {
      continue
    }
    const key = fields.slice(1, 5).join('/')
    const line = groups.get(key)
    if (!line) {
      groups.set(key, { words: [word], confidence, left, top, right: left + width, bottom: top + height })
      continue
    }
    line.words.push(word)
    line.confidence += confidence
    line.left = Math.min(line.left, left)
    line.top = Math.min(line.top, top)
    line.right = Math.max(line.right, left + width)
    line.bottom = Math.max(line.bottom, top + height)
  }

  const lines: OcrLine[] = Array.from(groups.values(), ({ words, confidence, left, top, right, bottom }) => ({
    text: words.join(' '),
    confidence: Math.min(1, confidence / (words.length * 100)),
    box: [
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom },
    ],
  }))
  return { text: lines.map((line) => line.text).join('\n'), lines }
}
