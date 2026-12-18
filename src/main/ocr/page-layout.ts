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

const listItem = /^(?:[-*•–—]|\(?[\p{L}\p{N}]{1,4}[.)])\s/u

function isProse(region: TextRegion) {
  const height = region.bottom - region.top
  return (
    height > 0 &&
    region.right - region.left >= height * 14 &&
    (region.text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) >= 7 &&
    !listItem.test(region.text) &&
    !/[\t|]/.test(region.text)
  )
}

function formatRows(rows: TextRegion[]): string {
  let text = ''
  let previous: TextRegion | undefined
  for (const entry of rows) {
    const line = entry.text.trim()
    if (!line) continue
    const current = { ...entry, text: line }
    if (!previous) {
      text = line
    } else {
      const previousHeight = previous.bottom - previous.top
      const currentHeight = current.bottom - current.top
      const height = Math.max(previousHeight, currentHeight)
      const advance = current.top - previous.top
      const previousProse = isProse(previous)
      const currentProse = isProse(current)
      const wrap =
        previousProse &&
        !/[:;]$/.test(previous.text) &&
        (currentProse || !/[.!?]$/.test(previous.text)) &&
        !listItem.test(line) &&
        !/[\t|]/.test(line) &&
        /^(?:[\p{L}\p{N}]|[("'„])/u.test(line) &&
        advance >= height * 0.7 &&
        advance <= height * 1.6 &&
        Math.min(previousHeight, currentHeight) >= height * 0.7 &&
        Math.abs(current.left - previous.left) <= height * 1.3 &&
        (current.right - current.left >= height * 5 || /\p{Ll}$/u.test(line))

      if (wrap) {
        if (previous.text.endsWith('\u00ad')) text = text.slice(0, -1) + line
        else text += previous.text.endsWith('-') && /^\p{Ll}/u.test(line) ? line : ' ' + line
      } else {
        const paragraphGap = height > 0 && current.top - previous.bottom >= height * 0.8
        text += (paragraphGap && (previousProse || currentProse) ? '\n\n' : '\n') + line
      }
    }
    previous = current
  }
  return text
}

export function formatOcrLines(lines: OcrLine[]): string {
  return formatRows(lines.map(lineRegion))
}

export function mergePageText(nativeText: string, native: TextRegion[], lines: OcrLine[]): string {
  if (!native.length) return formatOcrLines(lines) || nativeText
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
  return formatRows(
    rows.map(({ items }) => {
      items.sort((a, b) => a.left - b.left)
      let text = ''
      let right = items[0].left
      for (const item of items) {
        if (text) text += item.left - right >= (item.bottom - item.top) * 3 ? '\t' : ' '
        text += item.text.trim()
        right = Math.max(right, item.right)
      }
      return {
        left: items[0].left,
        right,
        top: Math.min(...items.map((item) => item.top)),
        bottom: Math.max(...items.map((item) => item.bottom)),
        text,
      }
    })
  )
}
