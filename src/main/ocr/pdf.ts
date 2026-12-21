import path from 'node:path'
import { createCanvas, DOMMatrix, ImageData, Path2D } from '@napi-rs/canvas'
import type { OcrImageResult, OcrProgress, OcrResult } from '../../shared/built-in-ocr'
import { type PdfParseOptions, parsePdf } from '../pdf-text'
import { hasUsableText, mergePageText, type TextRegion } from './page-layout'

type ReadPage = NonNullable<PdfParseOptions['readPage']>
type Page = Parameters<ReadPage>[0]
type Operators = Parameters<ReadPage>[3]
type Matrix = [number, number, number, number, number, number]
type Canvas = ReturnType<typeof createCanvas>

const identity: Matrix = [1, 0, 0, 1, 0, 0]
const MAX_PAGE_PIXELS = 12_000_000
const MAX_LAYOUT_LINES = 20_000

function multiply([a, b, c, d, x, y]: Matrix, [e, f, g, h, u, v]: Matrix): Matrix {
  return [a * e + c * f, b * e + d * f, a * g + c * h, b * g + d * h, a * u + c * v + x, b * u + d * v + y]
}

async function hasLargeRaster(page: Page, ops: Operators): Promise<boolean> {
  const viewport = page.getViewport({ scale: 1 })
  const minimumArea = viewport.width * viewport.height * 0.08
  const list = await page.getOperatorList()
  const stack: Matrix[] = []
  let matrix = identity
  let rasterArea = 0
  for (let i = 0; i < list.fnArray.length; i++) {
    const operator = list.fnArray[i]
    const args = list.argsArray[i]
    if (operator === ops.save || operator === ops.paintFormXObjectBegin) {
      stack.push(matrix)
      if (operator === ops.paintFormXObjectBegin && args?.[0]) matrix = multiply(matrix, args[0])
    } else if (operator === ops.restore || operator === ops.paintFormXObjectEnd) {
      matrix = stack.pop() ?? identity
    } else if (operator === ops.transform) {
      matrix = multiply(matrix, args as Matrix)
    } else if (operator === ops.paintImageXObject || operator === ops.paintInlineImageXObject) {
      rasterArea += Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2])
    } else if (operator === ops.paintImageXObjectRepeat && args) {
      const [, scaleX, scaleY, positions] = args
      rasterArea += (Math.abs((matrix[0] * matrix[3] - matrix[1] * matrix[2]) * scaleX * scaleY) * positions.length) / 2
    } else if (operator === ops.paintInlineImageXObjectGroup) {
      for (const entry of args?.[1] ?? []) {
        const [a, b, c, d] = multiply(matrix, entry.transform)
        rasterArea += Math.abs(a * d - b * c)
      }
    }
    if (rasterArea >= minimumArea) return true
  }
  return false
}

function getNativeRegions(items: Parameters<ReadPage>[2], viewport: ReturnType<Page['getViewport']>): TextRegion[] {
  const regions: TextRegion[] = []
  for (const item of items) {
    if (!('str' in item) || !item.str.trim()) continue
    const [a, b, c, d, x, y] = multiply(viewport.transform as Matrix, item.transform as Matrix)
    const direction = Math.hypot(a, b) || 1
    const height = Math.hypot(c, d) || item.height * viewport.scale || 1
    const width = item.width * viewport.scale
    const dx = (a / direction) * width
    const dy = (b / direction) * width
    const upX = (b / direction) * height
    const upY = (-a / direction) * height
    const xs = [x, x + dx, x + upX, x + dx + upX]
    const ys = [y, y + dy, y + upY, y + dy + upY]
    regions.push({
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
      text: item.str,
    })
  }
  return regions
}

class OcrCanvasFactory {
  create(width: number, height: number) {
    const canvas = createCanvas(width, height)
    return { canvas, context: canvas.getContext('2d') }
  }

  reset(target: { canvas: Canvas }, width: number, height: number) {
    target.canvas.width = width
    target.canvas.height = height
  }

  destroy(target: { canvas: Canvas | null; context: unknown }) {
    if (target.canvas) this.reset({ canvas: target.canvas }, 0, 0)
    target.canvas = null
    target.context = null
  }
}

function resourcePath(root: string, name: string) {
  return path.join(root, name).replaceAll('\\', '/') + '/'
}

export async function recognizePdf(
  data: Uint8Array<ArrayBuffer>,
  resources: string,
  dpi: number,
  forced: boolean,
  recognize: (image: Uint8Array) => Promise<OcrImageResult>,
  onProgress: (progress: OcrProgress) => void
): Promise<OcrResult> {
  Object.assign(globalThis, { DOMMatrix, ImageData, Path2D })
  const pages: NonNullable<OcrResult['pages']> = []
  let layoutLines = 0
  const text = await parsePdf(data, {
    documentOptions: {
      cMapUrl: resourcePath(resources, 'cmaps'),
      standardFontDataUrl: resourcePath(resources, 'standard_fonts'),
      wasmUrl: resourcePath(resources, 'wasm'),
      useWorkerFetch: false,
      isImageDecoderSupported: false,
      canvasMaxAreaInBytes: MAX_PAGE_PIXELS * 4,
      maxImageSize: 36_000_000,
      CanvasFactory: OcrCanvasFactory,
    },
    onProgress: (completed, total) => onProgress({ completed, total }),
    readPage: async (page, nativeText, items, ops) => {
      const usableText = hasUsableText(nativeText)
      if (!forced && usableText && !(await hasLargeRaster(page, ops))) return nativeText

      const base = page.getViewport({ scale: 1 })
      const scale = Math.min(
        dpi / 72,
        Math.sqrt(MAX_PAGE_PIXELS / (base.width * base.height)),
        4096 / Math.max(base.width, base.height)
      )
      const viewport = page.getViewport({ scale })
      const canvas = createCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)))
      try {
        await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport, background: '#fff' }).promise
        const image = await canvas.encode('png')
        const { lines } = await recognize(
          new Uint8Array(image.buffer as ArrayBuffer, image.byteOffset, image.byteLength)
        )
        layoutLines += lines.length
        if (lines.length && layoutLines <= MAX_LAYOUT_LINES) {
          pages.push({ page: page.pageNumber, width: canvas.width, height: canvas.height, lines })
        }
        return mergePageText(nativeText, usableText ? getNativeRegions(items, viewport) : [], lines)
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    },
  })
  return { text, lines: [], pages }
}
