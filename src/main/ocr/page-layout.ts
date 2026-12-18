import type { OcrLine } from '../../shared/built-in-ocr'

export interface TextRegion {
  left: number
  top: number
  right: number
  bottom: number
  text: string
}

export function hasUsableText(text: string): boolean {
  const visible = text.replace(/\s/gu, '')
  return /[\p{L}\p{N}]/u.test(visible) && !/[\uFFFD\uE000-\uF8FF]/u.test(visible)
}

function lineRegion(line: OcrLine): TextRegion {
  const xs = line.box.map(({ x }) => x)
  const ys = line.box.map(({ y }) => y)
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
    text: line.text,
  }
}

function isCovered(line: TextRegion, native: TextRegion[]): boolean {
  const intervals: [number, number][] = []
  for (const region of native) {
    const overlapY = Math.min(line.bottom, region.bottom) - Math.max(line.top, region.top)
    const height = Math.min(line.bottom - line.top, region.bottom - region.top)
    const left = Math.max(line.left, region.left)
    const right = Math.min(line.right, region.right)
    if (overlapY >= height * 0.45 && right > left) intervals.push([left, right])
  }
  let end = line.left
  let covered = 0
  for (const [left, right] of intervals.sort((a, b) => a[0] - b[0])) {
    covered += Math.max(0, right - Math.max(end, left))
    end = Math.max(end, right)
  }
  return covered >= (line.right - line.left) * 0.6
}

export function mergePageText(nativeText: string, native: TextRegion[], lines: OcrLine[]): string {
  if (!native.length) return lines.map((line) => line.text).join('\n') || nativeText
  const additions = lines.map(lineRegion).filter((line) => !isCovered(line, native))
  if (!additions.length) return nativeText

  const rows: { center: number; height: number; items: TextRegion[] }[] = []
  for (const region of [...native, ...additions].sort((a, b) => a.top - b.top)) {
    const center = (region.top + region.bottom) / 2
    const height = region.bottom - region.top
    const row = rows.at(-1)
    if (row && Math.abs(row.center - center) <= Math.min(row.height, height) / 2) {
      row.items.push(region)
    } else {
      rows.push({ center, height, items: [region] })
    }
  }
  return rows
    .map(({ items }) =>
      items
        .sort((a, b) => a.left - b.left)
        .map(({ text }) => text.trim())
        .join(' ')
    )
    .join('\n')
}
