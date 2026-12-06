import { z } from 'zod'

export const DEFAULT_RAG_SETTINGS = {
  rerankEnabled: true,
  recallTopK: 20,
  attachmentTopK: 8,
  knowledgeBaseTopK: 5,
  attachmentThresholdKiB: 256,
}

export const RagSettingsSchema = z.object({
  rerankEnabled: z.boolean().catch(DEFAULT_RAG_SETTINGS.rerankEnabled),
  recallTopK: z.number().int().min(1).max(100).catch(DEFAULT_RAG_SETTINGS.recallTopK),
  attachmentTopK: z.number().int().min(1).max(12).catch(DEFAULT_RAG_SETTINGS.attachmentTopK),
  knowledgeBaseTopK: z.number().int().min(1).max(20).catch(DEFAULT_RAG_SETTINGS.knowledgeBaseTopK),
  attachmentThresholdKiB: z.number().int().min(16).max(6144).catch(DEFAULT_RAG_SETTINGS.attachmentThresholdKiB),
})

export type RagSettings = z.infer<typeof RagSettingsSchema>

/** Used at runtime too, so imports and older settings receive the same bounded defaults. */
export function resolveRagSettings(value: unknown): RagSettings {
  return RagSettingsSchema.parse(value && typeof value === 'object' ? value : {})
}
