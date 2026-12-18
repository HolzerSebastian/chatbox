import { createCanvas, loadImage } from '@napi-rs/canvas'
import sharp from 'sharp'

const MAX_INPUT_PIXELS = 36_000_000
const MAX_SIDE = 4096

export async function readOcrPixels(bytes: Uint8Array) {
  const input = bytes[0] === 0x42 && bytes[1] === 0x4d ? await convertBitmap(bytes) : bytes
  const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' })
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true })
  return {
    data: new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength),
    width: info.width,
    height: info.height,
  }
}

async function convertBitmap(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.byteLength < 26) throw new Error('Invalid bitmap header')
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const coreHeader = header.getUint32(14, true) === 12
  const width = coreHeader ? header.getUint16(18, true) : header.getInt32(18, true)
  const height = coreHeader ? header.getUint16(20, true) : Math.abs(header.getInt32(22, true))
  if (width <= 0 || height <= 0 || width * height > MAX_INPUT_PIXELS) {
    throw new Error('Bitmap dimensions exceed the OCR input limits')
  }
  const image = await loadImage(Buffer.from(bytes))
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height))
  const canvas = createCanvas(
    Math.max(1, Math.round(image.width * scale)),
    Math.max(1, Math.round(image.height * scale))
  )
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  const png = await canvas.encode('png')
  return new Uint8Array(png.buffer as ArrayBuffer, png.byteOffset, png.byteLength)
}
