import { z } from 'zod'
import { DEFAULT_RAG_TEMPLATE } from './rag-template'

export const DEFAULT_RAG_SETTINGS = {
  rerankEnabled: true,
  recallTopK: 20,
  attachmentTopK: 8,
  knowledgeBaseTopK: 5,
  attachmentThresholdKiB: 256,
  attachmentThresholdChars: 262144,
  alwaysUseFullText: false,
  chunkSize: 1200,
  chunkOverlap: 150,
  chunkMinSizeTarget: 0,
  embeddingBatchSize: 0,
  parallelEmbedding: true,
  embeddingConcurrency: 2,
  hybridSearch: false,
  enrichHybridSearch: true,
  rerankBatchSize: 0,
  templatePrompt: DEFAULT_RAG_TEMPLATE,
}

export const RagSettingsSchema = z.object({
  rerankEnabled: z.boolean().catch(DEFAULT_RAG_SETTINGS.rerankEnabled),
  recallTopK: z.number().int().min(1).max(100).catch(DEFAULT_RAG_SETTINGS.recallTopK),
  attachmentTopK: z.number().int().min(1).max(12).catch(DEFAULT_RAG_SETTINGS.attachmentTopK),
  knowledgeBaseTopK: z.number().int().min(1).max(20).catch(DEFAULT_RAG_SETTINGS.knowledgeBaseTopK),
  attachmentThresholdKiB: z.number().int().min(16).max(6144).catch(DEFAULT_RAG_SETTINGS.attachmentThresholdKiB),
  attachmentThresholdChars: z.number().int().min(1).max(6291456).catch(DEFAULT_RAG_SETTINGS.attachmentThresholdChars),
  alwaysUseFullText: z.boolean().catch(DEFAULT_RAG_SETTINGS.alwaysUseFullText),
  chunkSize: z.number().int().min(1).max(8192).catch(DEFAULT_RAG_SETTINGS.chunkSize),
  chunkOverlap: z.number().int().min(0).max(8191).catch(DEFAULT_RAG_SETTINGS.chunkOverlap),
  chunkMinSizeTarget: z.number().int().min(0).max(8192).catch(DEFAULT_RAG_SETTINGS.chunkMinSizeTarget),
  embeddingBatchSize: z.number().int().min(0).max(2048).catch(DEFAULT_RAG_SETTINGS.embeddingBatchSize),
  parallelEmbedding: z.boolean().catch(DEFAULT_RAG_SETTINGS.parallelEmbedding),
  embeddingConcurrency: z.number().int().min(0).max(128).catch(DEFAULT_RAG_SETTINGS.embeddingConcurrency),
  hybridSearch: z.boolean().catch(DEFAULT_RAG_SETTINGS.hybridSearch),
  enrichHybridSearch: z.boolean().catch(DEFAULT_RAG_SETTINGS.enrichHybridSearch),
  rerankBatchSize: z.number().int().min(0).max(100).catch(DEFAULT_RAG_SETTINGS.rerankBatchSize),
  templatePrompt: z.string().max(30000).catch(DEFAULT_RAG_SETTINGS.templatePrompt),
})

export type RagSettings = z.infer<typeof RagSettingsSchema>

/** Used at runtime too, so imports and older settings receive the same bounded defaults. */
export function resolveRagSettings(value: unknown): RagSettings {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const parsed = RagSettingsSchema.parse(raw)
  parsed.chunkOverlap = Math.min(parsed.chunkOverlap, parsed.chunkSize - 1)
  parsed.chunkMinSizeTarget = Math.min(parsed.chunkMinSizeTarget, parsed.chunkSize)
  // Migrate the first settings page's KiB threshold without losing a saved preference.
  if (
    (raw as { attachmentThresholdChars?: unknown }).attachmentThresholdChars === undefined &&
    'attachmentThresholdKiB' in raw
  ) {
    parsed.attachmentThresholdChars = parsed.attachmentThresholdKiB * 1024
  }
  return parsed
}
