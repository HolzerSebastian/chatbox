import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_DOCLING_SETTINGS } from '../../../shared/built-in-ocr'
import type { FetchImplementation } from '../../../shared/request/request'
import { DoclingClient, type DoclingCapabilities, type DoclingInput } from './docling'

const endpoint = 'https://docling.example.org/internal/'
const options = () => ({ signal: new AbortController().signal, onProgress: vi.fn() })
const capabilities: DoclingCapabilities = {
  version: '1.16.1',
  revision: '1.16.1',
  async: true,
  sync: true,
  tesseractPreset: { sync: true, async: true },
}
const fields = Object.fromEntries(
  [
    'files',
    'from_formats',
    'to_formats',
    'target_type',
    'do_ocr',
    'force_ocr',
    'ocr_engine',
    'ocr_preset',
    'ocr_lang',
    'do_table_structure',
    'include_images',
    'image_export_mode',
    'document_timeout',
    'md_page_break_placeholder',
  ].map((name) => [name, {}])
)
const upload = {
  post: { requestBody: { content: { 'multipart/form-data': { schema: { $ref: '#/components/schemas/Upload' } } } } },
}
const spec = {
  info: { title: 'Docling Serve', version: '1.16.1' },
  paths: {
    '/version': {},
    '/v1/convert/file': upload,
    '/v1/convert/file/async': upload,
    '/v1/status/poll/{task_id}': { get: {} },
    '/v1/result/{task_id}': { get: {} },
  },
  components: {
    schemas: { Upload: { properties: fields } },
    securitySchemes: { APIKeyAuth: { type: 'apiKey', in: 'header', name: 'X-Api-Key' } },
  },
}
const document = (text: string, status = 'success') => Response.json({ status, document: { md_content: text } })
const reply = (status: string, id = 'job-123') =>
  Response.json({
    task_id: id,
    task_type: 'convert',
    task_status: status,
  })
const input = (format: DoclingInput['format'] = 'pdf', extension: string = format): DoclingInput => ({
  bytes: new Uint8Array([1, 2, 3]),
  format,
  extension,
})

describe('Docling Serve API', () => {
  it('discovers the API and checks readiness and authentication using no document', async () => {
    const fetch = vi
      .fn<FetchImplementation>()
      .mockResolvedValueOnce(Response.json(spec))
      .mockResolvedValueOnce(Response.json({ 'docling-serve': '1.16.1', 'docling-ibm-models': '3.13.0' }))
      .mockResolvedValueOnce(Response.json({ status: 'ok' }))
      .mockResolvedValueOnce(Response.json({ detail: [{ loc: ['body', 'files'] }] }, { status: 422 }))
    const client = new DoclingClient(fetch, endpoint, 'test-key')
    const { signal } = options()
    const discovered = await client.discover(signal)
    expect(discovered).toMatchObject({
      version: '1.16.1',
      async: true,
      sync: true,
      tesseractPreset: { sync: true, async: true },
    })
    expect(discovered.revision).toContain('3.13.0')
    await expect(client.testConnection(discovered, signal)).resolves.toBe('ok')
    expect(fetch.mock.calls.map(([url]) => String(url).slice(endpoint.length))).toEqual([
      'openapi.json',
      'version',
      'ready',
      'v1/convert/file',
    ])
    const [, request] = fetch.mock.calls[3]
    expect(request).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' })
    expect(new Headers(request?.headers).get('X-Api-Key')).toBe('test-key')
    expect((request?.body as FormData).get('files')).toBeNull()
  })

  it('supports a synchronous-only server and rejects an incompatible contract', async () => {
    const fetch = vi
      .fn<FetchImplementation>()
      .mockResolvedValueOnce(Response.json({ ...spec, paths: { '/v1/convert/file': upload } }))
      .mockResolvedValueOnce(Response.json({ ...spec, paths: { '/v1/chat/completions': {} } }))
    const client = new DoclingClient(fetch, endpoint, undefined)
    await expect(client.discover(options().signal)).resolves.toMatchObject({ sync: true, async: false })
    await expect(client.discover(options().signal)).rejects.toMatchObject({ code: 'docling_incompatible' })
  })

  it.each([
    ['digital', 'disabled', false, false, '# Digital document'],
    ['scanned', 'forced', true, true, '# Überprüfung'],
    ['mixed', 'automatic', true, false, '# German und English\n\n| Name | Wert |\n| --- | --- |\n| Table | eins |'],
  ] as const)(
    'submits the original %s PDF and preserves the server’s Markdown',
    async (_, mode, doOcr, forceOcr, text) => {
      const fetch = vi
        .fn<FetchImplementation>()
        .mockResolvedValueOnce(document(`${text}\n<!-- chatbox-page-break -->\n- Page two`))
      const client = new DoclingClient(fetch, endpoint, undefined)
      const current = options()
      const result = await client.convert(
        input(),
        {
          ...DEFAULT_DOCLING_SETTINGS,
          engine: 'tesseract',
          languages: ['deu', 'eng'],
        },
        mode,
        capabilities,
        current,
        false
      )
      const [url, request] = fetch.mock.calls[0]
      expect(String(url)).toBe(`${endpoint}v1/convert/file`)
      const form = request?.body as FormData
      expect(form.get('do_ocr')).toBe(String(doOcr))
      expect(form.get('force_ocr')).toBe(String(forceOcr))
      expect(form.get('ocr_preset')).toBe(doOcr ? 'tesseract' : null)
      expect(form.get('from_formats')).toBe('pdf')
      expect(form.get('do_table_structure')).toBe('true')
      expect(form.get('include_images')).toBe('false')
      expect(form.getAll('ocr_lang')).toEqual(doOcr ? ['deu', 'eng'] : [])
      expect(form.getAll('to_formats')).toEqual(['md', 'json'])
      const file = form.get('files') as File
      expect(file.name).toBe('document.pdf')
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(input().bytes)
      expect(result.text).toBe(`==== Page 1 ====\n\n${text}\n\n==== Page 2 ====\n\n- Page two`)
      expect(current.onProgress.mock.calls).toEqual([[{ stage: 'processing' }], [{ stage: 'complete' }]])
    }
  )

  it('drops image placeholders and preserves omitted headers, footnotes and footers on the original pages', async () => {
    const fetch = vi.fn<FetchImplementation>().mockResolvedValueOnce(
      Response.json({
        status: 'success',
        document: {
          md_content:
            '<!-- image -->\n\n## Title\n\nNote already **included**.\n\n<!-- chatbox-page-break -->\n\n| Fee |\n| --- |\n| 32 € |',
          json_content: {
            pages: { 2: {}, 4: {} },
            texts: [
              { label: 'page_header', text: 'Reference C2', prov: [{ page_no: 2 }] },
              { label: 'footnote', text: 'Note already included.', prov: [{ page_no: 2 }] },
              { label: 'page_footer', text: 'Office number 14', prov: [{ page_no: 4 }] },
              { label: 'page_footer', text: 'Office number 14', prov: [{ page_no: 4 }] },
            ],
          },
        },
      })
    )
    const client = new DoclingClient(fetch, endpoint, undefined)
    const result = await client.convert(input(), DEFAULT_DOCLING_SETTINGS, 'automatic', capabilities, options(), false)
    expect(result.text).toBe(
      '==== Page 2 ====\n\nReference C2\n\n## Title\n\nNote already **included**.\n\n==== Page 4 ====\n\n| Fee |\n| --- |\n| 32 € |\n\nOffice number 14'
    )
  })

  it('treats PDFs with only image placeholders as empty and limits layout JSON to smaller inputs', async () => {
    const fetch = vi.fn<FetchImplementation>().mockResolvedValueOnce(document('<!-- image -->'))
    const client = new DoclingClient(fetch, endpoint, undefined)
    const file = { ...input(), bytes: new Uint8Array(8 * 1024 * 1024 + 1) }
    const result = await client.convert(file, DEFAULT_DOCLING_SETTINGS, 'automatic', capabilities, options(), false)
    expect(result.text).toBe('')
    expect((fetch.mock.calls[0][1]?.body as FormData).getAll('to_formats')).toEqual(['md'])
  })

  it('submits images and reports partial or invalid conversions without exposing server content', async () => {
    const fetch = vi
      .fn<FetchImplementation>()
      .mockResolvedValueOnce(document('Sprachen und language\u0000'))
      .mockResolvedValueOnce(document('sensitive partial result', 'partial_success'))
      .mockResolvedValueOnce(Response.json({ status: 'success', document: { md_content: { unexpected: true } } }))
    const client = new DoclingClient(fetch, endpoint, undefined)
    const convert = () =>
      client.convert(input('image', 'png'), DEFAULT_DOCLING_SETTINGS, 'automatic', capabilities, options(), false)
    await expect(convert()).resolves.toEqual({ text: 'Sprachen und language', lines: [] })
    const form = fetch.mock.calls[0][1]?.body as FormData
    expect((form.get('files') as File).name).toBe('document.png')
    await expect(convert()).rejects.toThrow('docling_conversion')
    await expect(convert()).rejects.toThrow('docling_invalid_response')
  })

  it('polls a job through a temporary outage without repeating the upload', async () => {
    const fetch = vi
      .fn<FetchImplementation>()
      .mockResolvedValueOnce(reply('pending'))
      .mockResolvedValueOnce(reply('started'))
      .mockRejectedValueOnce(new Error('network interrupted'))
      .mockResolvedValueOnce(reply('success'))
      .mockResolvedValueOnce(document('Completed'))
    const client = new DoclingClient(fetch, endpoint, undefined, 1)
    const current = options()
    await expect(
      client.convert(input(), DEFAULT_DOCLING_SETTINGS, 'automatic', capabilities, current, true)
    ).resolves.toMatchObject({ text: expect.stringContaining('Completed') })
    expect(fetch.mock.calls.map(([url]) => String(url).slice(endpoint.length))).toEqual([
      'v1/convert/file/async',
      'v1/status/poll/job-123?wait=2',
      'v1/status/poll/job-123?wait=2',
      'v1/status/poll/job-123?wait=2',
      'v1/result/job-123',
    ])
    expect(current.onProgress.mock.calls.flat()).toEqual([
      { stage: 'uploading' },
      { stage: 'queued' },
      { stage: 'processing' },
      { stage: 'downloading' },
      { stage: 'complete' },
    ])
  })

  it('rejects job IDs that try to change the poll path or identify another task', async () => {
    const fetch = vi
      .fn<FetchImplementation>()
      .mockResolvedValueOnce(reply('pending', '../clear/results'))
      .mockResolvedValueOnce(reply('pending'))
      .mockResolvedValueOnce(reply('success', 'different-job'))
    const client = new DoclingClient(fetch, endpoint, undefined, 1)
    const convert = () => client.convert(input(), DEFAULT_DOCLING_SETTINGS, 'automatic', capabilities, options(), true)
    await expect(convert()).rejects.toThrow('docling_invalid_response')
    await expect(convert()).rejects.toThrow('docling_invalid_response')
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it.each([
    [401, 'docling_authentication'],
    [403, 'docling_authentication'],
    [413, 'docling_input'],
    [429, 'docling_busy'],
    [503, 'docling_busy'],
    [504, 'docling_timeout'],
  ])('sanitizes a %i failure', async (status, code) => {
    const fetch = vi
      .fn<FetchImplementation>()
      .mockResolvedValueOnce(Response.json({ detail: 'private details' }, { status }))
    const client = new DoclingClient(fetch, endpoint, 'key')
    await expect(
      client.convert(input(), DEFAULT_DOCLING_SETTINGS, 'automatic', capabilities, options(), false)
    ).rejects.toThrow(code)
  })

  it('stops polling after cancellation and rejects an unavailable server', async () => {
    const controller = new AbortController()
    const fetch = vi
      .fn<FetchImplementation>()
      .mockResolvedValueOnce(reply('pending'))
      .mockRejectedValueOnce(new Error('offline'))
    const client = new DoclingClient(fetch, endpoint, undefined)
    const promise = client.convert(
      input(),
      DEFAULT_DOCLING_SETTINGS,
      'automatic',
      capabilities,
      {
        signal: controller.signal,
      },
      true
    )
    controller.abort()
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetch).toHaveBeenCalledTimes(1)
    await expect(client.discover(options().signal)).rejects.toThrow('docling_unavailable')
  })
})
