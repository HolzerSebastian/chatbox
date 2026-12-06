import { describe, expect, test } from 'vitest'
import { createDefaultSettings } from './settings-defaults'
import { DEFAULT_RAG_SETTINGS, resolveRagSettings } from './rag-settings'
import { SettingsSchema } from './settings-schema'
import { mergeSettingsWithDefaults } from './merge-settings'
import { migrateSettings, SETTINGS_PERSIST_VERSION } from './settings-migrations'

describe('RAG settings persistence', () => {
  test('round trips configured retrieval settings through the settings schema', () => {
    const rag = {
      rerankEnabled: false,
      recallTopK: 60,
      attachmentTopK: 4,
      knowledgeBaseTopK: 10,
      attachmentThresholdKiB: 512,
    }
    expect(SettingsSchema.parse({ ...createDefaultSettings(), rag }).rag).toEqual(resolveRagSettings(rag))
    expect(resolveRagSettings(rag).attachmentThresholdChars).toBe(512 * 1024)
  })

  test('persists all document controls and uses character values before legacy KiB values', () => {
    const rag = {
      ...DEFAULT_RAG_SETTINGS,
      embeddingBatchSize: 7,
      parallelEmbedding: false,
      embeddingConcurrency: 0,
      hybridSearch: true,
      enrichHybridSearch: false,
      rerankBatchSize: 3,
      attachmentThresholdChars: 1000,
      templatePrompt: 'Cite your sources.',
    }
    expect(SettingsSchema.parse({ ...createDefaultSettings(), rag }).rag).toEqual(rag)
    expect(resolveRagSettings({ ...rag, attachmentThresholdKiB: 512 }).attachmentThresholdChars).toBe(1000)
  })

  test('uses defaults during hydration and migrates legacy thresholds before merging defaults', () => {
    expect(mergeSettingsWithDefaults({}).rag).toEqual(DEFAULT_RAG_SETTINGS)
    expect(mergeSettingsWithDefaults({ rag: { attachmentThresholdKiB: 512 } }).rag?.attachmentThresholdChars).toBe(
      524288
    )
    expect(
      migrateSettings({ rag: { attachmentThresholdKiB: 512 } }, SETTINGS_PERSIST_VERSION, { isDesktopLike: true }).rag
        ?.attachmentThresholdChars
    ).toBe(524288)
    expect(resolveRagSettings([])).toEqual(DEFAULT_RAG_SETTINGS)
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
