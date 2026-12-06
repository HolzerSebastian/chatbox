import { describe, expect, test } from 'vitest'
import { createDefaultSettings } from './settings-defaults'
import { DEFAULT_RAG_SETTINGS, resolveRagSettings } from './rag-settings'
import { SettingsSchema } from './settings-schema'

describe('RAG settings persistence', () => {
  test('round trips configured retrieval settings through the settings schema', () => {
    const rag = {
      rerankEnabled: false,
      recallTopK: 60,
      attachmentTopK: 4,
      knowledgeBaseTopK: 10,
      attachmentThresholdKiB: 512,
    }
    expect(SettingsSchema.parse({ ...createDefaultSettings(), rag }).rag).toEqual(rag)
  })

  test('uses defaults for old settings and independently repairs invalid fields', () => {
    expect(resolveRagSettings(undefined)).toEqual(DEFAULT_RAG_SETTINGS)
    expect(
      resolveRagSettings({
        recallTopK: 101,
        attachmentTopK: 0,
        knowledgeBaseTopK: 2.5,
        attachmentThresholdKiB: -1,
        rerankEnabled: false,
      })
    ).toEqual({ ...DEFAULT_RAG_SETTINGS, rerankEnabled: false })
    expect(SettingsSchema.parse({ ...createDefaultSettings(), rag: undefined }).rag).toBeUndefined()
  })
})
