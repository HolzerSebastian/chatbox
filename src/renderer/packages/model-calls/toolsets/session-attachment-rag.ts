import {
  ATTACHMENT_INDEX_STATUS_GUIDANCE,
  FOCUSED_ATTACHMENT_QUERY_GUIDANCE,
  WHOLE_DOCUMENT_READ_GUIDANCE,
} from '@shared/context/attachment-guidance'
import type { SessionAttachmentQueryPlan } from '@shared/types'
import { resolveRagSettings } from '@shared/types/settings'
import { escapeContextText, renderRagContext } from '@shared/session-attachment-rag/context-prompt'
import { validatedToolSchema } from '@shared/validated-tool-schema'
import type { ToolSet } from 'ai'
import platform from '@/platform'
import { settingsStore } from '@/stores/settingsStore'
import { asRecord, contentOrErrorText, numberField, stringField, toTextModelOutput } from './model-output'

function formatArrayOutput(output: unknown, formatItem: (item: Record<string, unknown>, index: number) => string) {
  if (typeof output === 'string') return output
  if (!Array.isArray(output)) return contentOrErrorText(output)
  if (output.length === 0) return 'No results found.'
  return output
    .map((item, index) => {
      const record = asRecord(item)
      return record ? formatItem(record, index) : String(item)
    })
    .join('\n\n')
}

function formatAttachments(output: unknown): string {
  return formatArrayOutput(output, (item, index) => {
    const filename = stringField(item, 'filename') ?? `Attachment ${index + 1}`
    const status = stringField(item, 'status') ?? stringField(item, 'indexStatus')
    const id = numberField(item, 'id')
    const chunks = numberField(item, 'chunkCount') ?? numberField(item, 'totalChunks')
    const lines = [`Attachment ${index + 1}`, `Name: ${filename}`]
    if (id !== undefined) lines.push(`ID: ${id}`)
    if (status) lines.push(`Status: ${status}`)
    if (chunks !== undefined) lines.push(`Chunks: ${chunks}`)
    return lines.join('\n')
  })
}

function formatSearchResults(output: unknown): string {
  return formatArrayOutput(output, (item, index) => {
    const filename = stringField(item, 'filename') ?? 'Unknown attachment'
    const sectionPath = stringField(item, 'sectionPath')
    const parentId = numberField(item, 'parentId')
    const score = numberField(item, 'score')
    const text = stringField(item, 'text') ?? ''
    const lines = [`Result ${index + 1}`, `Attachment: ${filename}`]
    if (sectionPath) lines.push(`Section: ${sectionPath}`)
    if (parentId !== undefined) lines.push(`Parent ID: ${parentId}`)
    if (score !== undefined) lines.push(`Score: ${score.toFixed(3)}`)
    lines.push('Text:', text)
    const sourceId = `attachment:${numberField(item, 'attachmentId') ?? filename}:chunk:${numberField(item, 'chunkOrder') ?? index}`
    return `<source id="${escapeContextText(sourceId)}">\n${escapeContextText(lines.join('\n'))}\n</source>`
  })
}

function formatParents(output: unknown): string {
  return formatArrayOutput(output, (item, index) => {
    const filename = stringField(item, 'filename') ?? 'Unknown attachment'
    const sectionPath = stringField(item, 'sectionPath')
    const pageStart = numberField(item, 'pageStart')
    const pageEnd = numberField(item, 'pageEnd')
    const text = stringField(item, 'text') ?? ''
    const lines = [`Parent block ${index + 1}`, `Attachment: ${filename}`]
    if (sectionPath) lines.push(`Section: ${sectionPath}`)
    if (pageStart !== undefined && pageEnd !== undefined) lines.push(`Pages: ${pageStart}-${pageEnd}`)
    lines.push('Text:', text)
    const sourceId = `attachment:parent:${numberField(item, 'id') ?? numberField(item, 'parentId') ?? index}`
    return `<source id="${sourceId}">\n${escapeContextText(lines.join('\n'))}\n</source>`
  })
}

export async function getToolSet(attachmentIds: number[]) {
  const currentSettings = settingsStore.getState()
  if (
    !currentSettings.defaultEmbeddingModel?.provider ||
    !currentSettings.defaultEmbeddingModel.model ||
    resolveRagSettings(currentSettings.rag).alwaysUseFullText
  ) {
    return { description: '', tools: {} as ToolSet }
  }
  const controller = platform.getSessionAttachmentRagController()
  const attachments = await controller.getAttachments(attachmentIds)
  const settings = settingsStore.getState()
  const rag = resolveRagSettings(settings.rag)
  const defaultRerankModel = settings.defaultRerankModel
  const defaultRerankModelString = defaultRerankModel
    ? `${defaultRerankModel.provider}:${defaultRerankModel.model}`
    : undefined
  const rerankModel = defaultRerankModelString
  const readyAttachments = attachments.filter((attachment) => attachment.status === 'ready')
  const indexingAttachments = attachments.filter(
    (attachment) => attachment.status === 'pending' || attachment.status === 'indexing'
  )
  const failedAttachments = attachments.filter((attachment) => attachment.status === 'failed')

  const readyList =
    readyAttachments.length > 0
      ? readyAttachments.map((attachment) => `- "${attachment.filename}"`).join('\n')
      : '(None yet)'
  const indexingList =
    indexingAttachments.length > 0
      ? indexingAttachments.map((attachment) => `- "${attachment.filename}" (${attachment.status})`).join('\n')
      : ''
  const failedList =
    failedAttachments.length > 0 ? failedAttachments.map((attachment) => `- "${attachment.filename}"`).join('\n') : ''

  const buildQueryPlan = (limit?: number): SessionAttachmentQueryPlan => ({
    recallTopK: Math.max(rag.recallTopK, rag.attachmentTopK),
    finalTopK: Math.max(1, Math.min(limit ?? rag.attachmentTopK, rag.attachmentTopK)),
    rerank: {
      enabled: rag.rerankEnabled && !!rerankModel,
      model: rerankModel,
    },
  })

  const tools: ToolSet = {
    list_session_attachments: {
      description: 'List large uploaded attachments in the current session and show their readiness status.',
      inputSchema: validatedToolSchema({
        type: 'object',
        properties: {},
        additionalProperties: false,
      }),
      execute: async () => controller.getAttachments(attachmentIds),
      toModelOutput: toTextModelOutput(formatAttachments),
    },
    query_session_attachment: {
      description: 'Search across ready large uploaded attachments with a semantic query.',
      inputSchema: validatedToolSchema({
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'A semantic query rewritten from the user request',
          },
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: rag.attachmentTopK,
            default: rag.attachmentTopK,
          },
        },
        required: ['query'],
        additionalProperties: false,
      }),
      execute: (input) => {
        const queryInput = input as { query: string; limit?: number }
        return controller.query({
          attachmentIds,
          query: queryInput.query,
          plan: buildQueryPlan(queryInput.limit),
        })
      },
      toModelOutput: (options: { toolCallId: string; input: unknown; output: unknown }) => {
        const input = options.input as { query?: string }
        return toTextModelOutput((output) => {
          if (!Array.isArray(output) || output.length === 0) return formatSearchResults(output)
          return renderRagContext(rag, formatSearchResults(output), input.query ?? '')
        })(options)
      },
    },
    read_session_attachment_parents: {
      description: 'Read parent blocks for search hits from large uploaded attachments.',
      inputSchema: validatedToolSchema({
        type: 'object',
        properties: {
          parentIds: {
            type: 'array',
            items: { type: 'number' },
            description: 'Parent block IDs returned by query_session_attachment',
          },
        },
        required: ['parentIds'],
        additionalProperties: false,
      }),
      execute: (input) => {
        const readInput = input as { parentIds: number[] }
        return controller.readParents({ parentIds: readInput.parentIds, attachmentIds })
      },
      toModelOutput: toTextModelOutput((output) =>
        Array.isArray(output) && output.length > 0
          ? renderRagContext(rag, formatParents(output), '')
          : formatParents(output)
      ),
    },
  }

  return {
    description: `
## Session Attachments

Large uploaded files are available through retrieval tools instead of full inline context.
The conversation may contain <ATTACHMENT_FILE> tags with <RETRIEVAL_MODE>session_attachment_rag</RETRIEVAL_MODE>.
Treat those tags as real uploaded files. Their full content is not in the prompt.
When file tools are available, <SANDBOX_PATH> and <PARSED_SANDBOX_PATH> provide direct access for sequential document processing.

### Ready files
${readyList}

${indexingList ? `### Still indexing\n${indexingList}\n` : ''}${failedList ? `### Failed\n${failedList}\n` : ''}

### Tools
- **list_session_attachments** - List the current large attachments and their status.
- **query_session_attachment** - Semantic search across the ready large attachments.
- **read_session_attachment_parents** - Read the larger parent blocks behind search hits.

### Usage guidance
- Choose the reading path from the user's task and the available <ATTACHMENT_FILE> paths.
- ${FOCUSED_ATTACHMENT_QUERY_GUIDANCE}
- When sandbox file tools and the corresponding text path are available: ${WHOLE_DOCUMENT_READ_GUIDANCE}
- If direct full-text access is unavailable, retrieval can support focused answers but cannot establish exhaustive coverage. Explain this limitation for full-document requests.
- When using query_session_attachment, rewrite the user's request into a focused semantic query. In multi-turn conversations, include the relevant previous topic or entity names when they are needed to make the query specific.
- Do not use retrieval for questions that are clearly unrelated to the uploaded files, such as general chat, writing requests with no document dependency, or simple calculations.
- ${ATTACHMENT_INDEX_STATUS_GUIDANCE}
`,
    tools,
  }
}
