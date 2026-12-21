import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import type { DoclingSettings, OcrOperation, OcrResult } from '../../../shared/built-in-ocr'
import type { DoclingErrorCode } from '../../../shared/file-parse-errors'
import type { FetchImplementation } from '../../../shared/request/request'

const SYNC = 'v1/convert/file'
const ASYNC = 'v1/convert/file/async'
const POLL = 'v1/status/poll/'
const RESULT = 'v1/result/'
const PAGE_BREAK = '<!-- chatbox-page-break -->'
const REQUIRED_FIELDS = [
  'files',
  'from_formats',
  'to_formats',
  'target_type',
  'do_ocr',
  'force_ocr',
  'ocr_engine',
  'ocr_lang',
  'do_table_structure',
  'include_images',
  'image_export_mode',
  'document_timeout',
  'md_page_break_placeholder',
]
const MAX_JSON_BYTES = 24 * 1024 * 1024
const MAX_PDF_LAYOUT_INPUT_BYTES = 8 * 1024 * 1024

export class DoclingError extends Error {
  constructor(readonly code: DoclingErrorCode) {
    super(code)
  }
}

const object = z.record(z.string(), z.unknown())
const task = z.object({
  task_id: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  task_type: z.literal('convert'),
  task_status: z.enum(['pending', 'started', 'success', 'failure']),
})
const pdfLayout = z.object({
  pages: object.optional(),
  texts: z
    .array(
      z.object({
        label: z.string(),
        text: z.string(),
        prov: z.array(z.object({ page_no: z.number().int().positive() })).optional(),
      })
    )
    .optional(),
})
const conversion = z.object({
  status: z.enum(['success', 'partial_success', 'failure', 'skipped', 'started', 'pending']),
  document: z.object({
    md_content: z.string().nullish(),
    json_content: pdfLayout.nullish(),
  }),
})

export type DoclingInputFormat = 'pdf' | 'image' | 'docx' | 'pptx' | 'xlsx' | 'md'
export interface DoclingInput {
  bytes: Uint8Array<ArrayBuffer>
  extension: string
  format: DoclingInputFormat
}

function validate<T>(schema: z.ZodType<T>, data: unknown): T {
  const parsed = schema.safeParse(data)
  if (!parsed.success) throw new DoclingError('docling_invalid_response')
  return parsed.data
}

function statusError(status: number) {
  if (status === 401 || status === 403) return new DoclingError('docling_authentication')
  if (status === 429 || status === 503) return new DoclingError('docling_busy')
  if (status === 408 || status === 504) return new DoclingError('docling_timeout')
  if (status >= 500) return new DoclingError('docling_unavailable')
  if ([400, 413, 415, 422].includes(status)) return new DoclingError('docling_input')
  if (status === 404 || status === 405) return new DoclingError('docling_incompatible')
  return new DoclingError('docling_invalid_response')
}

async function readJson(response: Response): Promise<unknown> {
  if (
    !response.headers.get('content-type')?.toLowerCase().startsWith('application/json') ||
    Number(response.headers.get('content-length')) > MAX_JSON_BYTES ||
    !response.body
  ) {
    await response.body?.cancel()
    throw new DoclingError('docling_invalid_response')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const chunks: string[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw new DoclingError('docling_unavailable')
      })
      if (done) break
      size += value.byteLength
      if (size > MAX_JSON_BYTES) throw new DoclingError('docling_invalid_response')
      chunks.push(decoder.decode(value, { stream: true }))
    }
    chunks.push(decoder.decode())
    return JSON.parse(chunks.join('')) as unknown
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new DoclingError('docling_invalid_response')
    }
    throw error
  } finally {
    reader.releaseLock()
  }
}

export interface DoclingCapabilities {
  version: string
  revision: string
  sync: boolean
  async: boolean
  tesseractPreset?: { sync: boolean; async: boolean }
}

const openApi = z.object({
  info: z.object({ version: z.string().regex(/^1\.\d+\.\d+(?:[a-zA-Z0-9.+-]{0,32})$/) }),
  paths: object,
  components: z.object({
    schemas: object,
    securitySchemes: z.object({
      APIKeyAuth: z.object({ type: z.literal('apiKey'), in: z.literal('header'), name: z.literal('X-Api-Key') }),
    }),
  }),
})

function fileEndpointFields(spec: z.infer<typeof openApi>, name: string) {
  const endpoint = z
    .object({
      post: z.object({
        requestBody: z.object({
          content: z.object({ 'multipart/form-data': z.object({ schema: z.object({ $ref: z.string() }) }) }),
        }),
      }),
    })
    .safeParse(spec.paths[`/${name}`])
  if (!endpoint.success) return undefined
  const ref = endpoint.data.post.requestBody.content['multipart/form-data'].schema.$ref
  const schema = z.object({ properties: object }).safeParse(spec.components.schemas[ref.split('/').at(-1) ?? ''])
  const fields = schema.data?.properties
  return fields && REQUIRED_FIELDS.every((field) => Object.hasOwn(fields, field)) ? fields : undefined
}

function matchableText(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

function cleanMarkdown(value: string) {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: discard non-text control characters
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').replace(/^[ \t]*<!-- image -->[ \t]*\r?$\n?/gm, '')
}

type LayoutTexts = NonNullable<z.infer<typeof pdfLayout>['texts']>

function groupPageNotes(items: LayoutTexts) {
  const notes = new Map<number, LayoutTexts>()
  for (const item of items) {
    if (!['page_header', 'page_footer', 'footnote'].includes(item.label)) continue
    for (const page of new Set(item.prov?.map(({ page_no }) => page_no))) {
      const current = notes.get(page)
      if (current) current.push(item)
      else notes.set(page, [item])
    }
  }
  return notes
}

function addPageNotes(markdown: string, items: LayoutTexts) {
  const header: string[] = []
  const notes: string[] = []
  const present = new Set([matchableText(markdown)])
  for (const item of items) {
    const text = cleanMarkdown(item.text).trim()
    const key = matchableText(text)
    if (!key || [...present].some((line) => line.includes(key))) continue
    present.add(key)
    const target = item.label === 'page_header' ? header : notes
    target.push(text)
  }
  return [header.join('\n'), markdown, notes.join('\n')].filter(Boolean).join('\n\n')
}

function parseResult(data: unknown, format: DoclingInputFormat): OcrResult {
  const result = validate(conversion, data)
  if (result.status !== 'success') throw new DoclingError('docling_conversion')
  if (typeof result.document.md_content !== 'string') throw new DoclingError('docling_invalid_response')
  // Keep Markdown as document data. The client never renders HTML or fetches links from the response.
  let text = result.document.md_content.trim()
  if (format === 'pdf' && text) {
    const pages = text.split(PAGE_BREAK)
    if (!pages.at(-1)?.trim() && pages.length > 1) pages.pop()
    const layout = result.document.json_content
    const pageNumbers = Object.keys(layout?.pages ?? {})
      .filter((key) => /^[1-9]\d{0,7}$/.test(key))
      .map(Number)
      .sort((a, b) => a - b)
    const hasPageMapping = pageNumbers.length === pages.length
    const notes = hasPageMapping && layout?.texts ? groupPageNotes(layout.texts) : undefined
    const contents = pages.map((page, index) => {
      const markdown = cleanMarkdown(page).trim()
      const number = hasPageMapping ? pageNumbers[index] : index + 1
      const items = notes?.get(number)
      return {
        number,
        text: items ? addPageNotes(markdown, items) : markdown,
      }
    })
    text = contents.some((page) => page.text)
      ? contents.map((page) => `==== Page ${page.number} ====\n\n${page.text}`.trimEnd()).join('\n\n')
      : ''
  } else {
    text = cleanMarkdown(text).trim()
  }
  return { text, lines: [] }
}

export class DoclingClient {
  constructor(
    private fetch: FetchImplementation,
    private baseUrl: string,
    private apiKey: string | undefined,
    private pollIntervalMs = 1000
  ) {}

  private async request(
    endpoint: string,
    signal: AbortSignal,
    body?: FormData,
    acceptedStatus?: number
  ): Promise<unknown> {
    const headers = new Headers({ Accept: 'application/json' })
    if (this.apiKey) headers.set('X-Api-Key', this.apiKey)
    try {
      const response = await this.fetch(new URL(endpoint, this.baseUrl), {
        method: body ? 'POST' : 'GET',
        headers,
        body,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal,
      })
      if (acceptedStatus === undefined ? !response.ok : response.status !== acceptedStatus) {
        await response.body?.cancel()
        throw statusError(response.status)
      }
      return await readJson(response)
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof DoclingError) throw error
      throw new DoclingError('docling_unavailable')
    }
  }

  async discover(signal: AbortSignal): Promise<DoclingCapabilities> {
    const raw = await this.request('openapi.json', signal)
    const parsed = openApi.safeParse(raw)
    if (!parsed.success) throw new DoclingError('docling_incompatible')
    const spec = parsed.data
    const syncFields = fileEndpointFields(spec, SYNC)
    const asyncFields = fileEndpointFields(spec, ASYNC)
    const sync = Boolean(syncFields)
    const async =
      Boolean(asyncFields) &&
      z.object({ get: object }).safeParse(spec.paths[`/${POLL}{task_id}`]).success &&
      z.object({ get: object }).safeParse(spec.paths[`/${RESULT}{task_id}`]).success
    if (!sync && !async) throw new DoclingError('docling_incompatible')
    let revision = spec.info.version
    if (spec.paths['/version']) {
      const versions = validate(object, await this.request('version', signal))
      revision = JSON.stringify([
        revision,
        ...Object.entries(versions)
          .filter(
            ([key, value]) => /^docling(?:-[a-z-]+)?$/.test(key) && typeof value === 'string' && value.length < 100
          )
          .sort(([a], [b]) => a.localeCompare(b)),
      ])
    }
    return {
      version: spec.info.version,
      revision,
      sync,
      async,
      tesseractPreset: { sync: Boolean(syncFields?.ocr_preset), async: Boolean(asyncFields?.ocr_preset) },
    }
  }

  async testConnection(capabilities: DoclingCapabilities, signal: AbortSignal) {
    const ready = validate(z.object({ status: z.literal('ok') }), await this.request('ready', signal))
    const form = new FormData()
    form.set('to_formats', 'md')
    // A protected upload endpoint validates the key before reporting the missing file.
    const response = await this.request(capabilities.sync ? SYNC : ASYNC, signal, form, 422)
    validate(
      z
        .object({ detail: z.array(z.object({ loc: z.array(z.union([z.string(), z.number()])) })) })
        .refine(({ detail }) => detail.some(({ loc }) => loc.includes('files'))),
      response
    )
    return ready.status
  }

  async convert(
    input: DoclingInput,
    settings: DoclingSettings,
    mode: 'automatic' | 'forced' | 'disabled',
    capabilities: DoclingCapabilities,
    options: OcrOperation & { signal: AbortSignal },
    preferAsync: boolean
  ): Promise<OcrResult> {
    const { signal, onProgress } = options
    const useAsync = capabilities.async && (preferAsync || !capabilities.sync)
    const form = new FormData()
    form.set('files', new Blob([input.bytes]), `document.${input.extension}`)
    const fields = {
      from_formats: input.format,
      to_formats: 'md',
      target_type: 'inbody',
      do_ocr: mode !== 'disabled',
      force_ocr: mode === 'forced',
      ocr_engine: settings.engine,
      do_table_structure: settings.tables,
      include_images: false,
      image_export_mode: 'placeholder',
      document_timeout: settings.timeoutSeconds,
      md_page_break_placeholder: PAGE_BREAK,
    }
    for (const [key, value] of Object.entries(fields)) form.set(key, String(value))
    if (input.format === 'pdf' && input.bytes.byteLength <= MAX_PDF_LAYOUT_INPUT_BYTES) {
      form.append('to_formats', 'json')
    }
    if (mode !== 'disabled') {
      if (settings.engine === 'tesseract' && capabilities.tesseractPreset?.[useAsync ? 'async' : 'sync']) {
        form.set('ocr_preset', 'tesseract')
      }
      for (const language of settings.languages) form.append('ocr_lang', language)
    }

    let data: unknown
    if (useAsync) {
      onProgress?.({ stage: 'uploading' })
      let status = validate(task, await this.request(ASYNC, signal, form))
      const id = status.task_id
      let previousStatus: typeof status.task_status | undefined
      let failures = 0
      while (status.task_status === 'pending' || status.task_status === 'started') {
        if (status.task_status !== previousStatus) {
          onProgress?.({ stage: status.task_status === 'pending' ? 'queued' : 'processing' })
          previousStatus = status.task_status
        }
        await delay(this.pollIntervalMs * (failures + 1), undefined, { signal })
        try {
          status = validate(task, await this.request(`${POLL + id}?wait=2`, signal))
        } catch (error) {
          if (
            error instanceof DoclingError &&
            ['docling_unavailable', 'docling_busy', 'docling_timeout'].includes(error.code) &&
            failures++ < 2
          )
            continue
          throw error
        }
        failures = 0
        if (status.task_id !== id) throw new DoclingError('docling_invalid_response')
      }
      if (status.task_status !== 'success') throw new DoclingError('docling_conversion')
      onProgress?.({ stage: 'downloading' })
      data = await this.request(RESULT + id, signal)
    } else {
      onProgress?.({ stage: 'processing' })
      data = await this.request(SYNC, signal, form)
    }
    const result = parseResult(data, input.format)
    onProgress?.({ stage: 'complete' })
    return result
  }
}
