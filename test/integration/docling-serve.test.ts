import { createRequire } from 'node:module'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { type DoclingCapabilities, DoclingClient } from '../../src/main/ocr/providers/docling'
import { DEFAULT_DOCLING_SETTINGS, doclingBaseUrl } from '../../src/shared/built-in-ocr'

const enabled = process.env.RUN_DOCLING_SERVE_TESTS === '1'
const requireFixture = createRequire(import.meta.url)
// Tesseract can read the umlaut in the sample as two narrow Latin glyphs.
const germanSample = /berpr(?:ü|u|ii)fung/i

describe.skipIf(!enabled)('Docling Serve live conversion with generated fixtures', () => {
  let client: DoclingClient
  let capabilities: DoclingCapabilities
  let png: Uint8Array<ArrayBuffer>
  let pdf: (kind: 'text' | 'scanned' | 'mixed') => Uint8Array<ArrayBuffer>
  const settings = { ...DEFAULT_DOCLING_SETTINGS, timeoutSeconds: 120 }

  beforeAll(async () => {
    const endpoint = doclingBaseUrl(process.env.DOCLING_TEST_URL ?? '')
    client = new DoclingClient(fetch, endpoint, process.env.DOCLING_TEST_API_KEY)
    const signal = AbortSignal.timeout(20_000)
    capabilities = await client.discover(signal)
    await client.testConnection(capabilities, signal)

    const { createCanvas } = createRequire(path.resolve('release/app/package.json'))('@napi-rs/canvas')
    const { drawScan, makePdf } = requireFixture('../../scripts/ocr-test-fixtures.cjs')
    const canvas = drawScan(createCanvas, ['Überprüfung für Köln', 'Invoice total EUR 123.45'])
    png = Uint8Array.from(canvas.toBuffer('image/png'))
    const jpeg = canvas.toBuffer('image/jpeg')
    pdf = (kind) => Uint8Array.from(makePdf(jpeg, kind))
  }, 25_000)

  it('converts digital, scanned and mixed PDFs without duplicating native text', async () => {
    for (const kind of ['text', 'scanned', 'mixed'] as const) {
      const result = await client.convert(
        { bytes: pdf(kind), format: 'pdf', extension: 'pdf' },
        settings,
        kind === 'text' ? 'disabled' : 'automatic',
        capabilities,
        { signal: AbortSignal.timeout(120_000) },
        true
      )
      expect(result.text).toContain('==== Page 1 ====')
      if (kind !== 'scanned') expect(result.text.match(/Born digital page/g)).toHaveLength(1)
      if (kind !== 'text') {
        expect(result.text).toMatch(/Invoice total/i)
        expect(result.text).toMatch(germanSample)
      }
      if (kind === 'mixed') {
        expect(result.text).toContain('==== Page 2 ====')
        expect(result.text.match(/Native heading/g)).toHaveLength(1)
      }
    }
  }, 360_000)

  it('recognizes a bilingual image and preserves a Markdown table in synchronous conversion', async () => {
    const { text } = await client.convert(
      { bytes: png, format: 'image', extension: 'png' },
      settings,
      'forced',
      capabilities,
      { signal: AbortSignal.timeout(120_000) },
      false
    )
    expect(text).toMatch(germanSample)
    expect(text).toMatch(/Invoice total/i)

    const table = new TextEncoder().encode('# Table\n\n| Value | Wert |\n| --- | --- |\n| One | Eins |')
    const structured = await client.convert(
      { bytes: table, format: 'md', extension: 'md' },
      settings,
      'disabled',
      capabilities,
      { signal: AbortSignal.timeout(20_000) },
      false
    )
    expect(structured.text).toMatch(/\|\s+Value\s+\|\s+Wert\s+\|/)
    expect(structured.text).toMatch(/\|\s+One\s+\|\s+Eins\s+\|/)
  }, 145_000)
})
