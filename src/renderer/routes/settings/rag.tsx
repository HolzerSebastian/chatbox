import { Button, NumberInput, Text, Textarea } from '@mantine/core'
import { DEFAULT_RAG_SETTINGS, type RagSettings, resolveRagSettings } from '@shared/types/settings'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SettingRow, SettingSwitchRow, SettingsPage, SettingsSection } from '@/components/settings/SettingsLayout'
import { settingsStore, useSettingsStore } from '@/stores/settingsStore'

export const Route = createFileRoute('/settings/rag')({ component: RagSettingsPage })

type NumericKey = { [K in keyof RagSettings]: RagSettings[K] extends number ? K : never }[keyof RagSettings]
type BooleanKey = { [K in keyof RagSettings]: RagSettings[K] extends boolean ? K : never }[keyof RagSettings]
type ChunkKey = 'chunkSize' | 'chunkOverlap' | 'chunkMinSizeTarget'
type ChunkSettings = Pick<RagSettings, ChunkKey>
const isChunkKey = (key: NumericKey): key is ChunkKey =>
  key === 'chunkSize' || key === 'chunkOverlap' || key === 'chunkMinSizeTarget'
const chunkSettings = (rag: RagSettings): ChunkSettings => ({
  chunkSize: rag.chunkSize,
  chunkOverlap: rag.chunkOverlap,
  chunkMinSizeTarget: rag.chunkMinSizeTarget,
})

export function RagSettingsPage() {
  const { t } = useTranslation()
  const settings = useSettingsStore((state) => state)
  const savedRag = resolveRagSettings(settings.rag)
  const [chunks, setChunks] = useState(() => chunkSettings(savedRag))
  const chunksRef = useRef(chunks)
  const chunksEditedRef = useRef(false)
  const rag = { ...savedRag, ...chunks }
  const update = (patch: Partial<RagSettings>) => settings.setSettings({ rag: { ...savedRag, ...patch } })
  const updateChunk = (key: ChunkKey, value: number) => {
    const next = { ...chunksRef.current, [key]: value }
    chunksRef.current = next
    chunksEditedRef.current = true
    setChunks(next)
  }
  useEffect(
    () => () => {
      // Only page exit (including modal close) commits the chunk draft. Initial
      // Strict Mode cleanup has no edits and must not write settings.
      if (!chunksEditedRef.current) return
      const current = settingsStore.getState()
      const draft = chunksRef.current
      const corrected = {
        ...draft,
        chunkOverlap:
          draft.chunkOverlap >= draft.chunkSize
            ? Math.min(draft.chunkSize - 1, Math.round(draft.chunkSize * 0.125))
            : draft.chunkOverlap,
        chunkMinSizeTarget:
          draft.chunkMinSizeTarget > draft.chunkSize
            ? Math.max(1, Math.round(draft.chunkSize * 0.4))
            : draft.chunkMinSizeTarget,
      }
      current.setSettings({ rag: { ...resolveRagSettings(current.rag), ...corrected } })
    },
    []
  )
  const modelName = (selection: typeof settings.defaultEmbeddingModel) =>
    selection ? selection.model : t('Not selected')
  const numericRow = (
    key: NumericKey,
    id: string,
    label: string,
    description: string,
    min: number,
    max: number,
    disabled = false
  ) => (
    <SettingRow
      settingId={id}
      label={t(label)}
      description={t(description)}
      disabled={disabled}
      control={(fieldId) => (
        <NumberInput
          id={fieldId}
          value={rag[key]}
          min={min}
          max={max}
          allowDecimal={false}
          allowNegative={false}
          w={130}
          disabled={disabled}
          clampBehavior={key === 'chunkOverlap' || key === 'chunkMinSizeTarget' ? 'none' : 'blur'}
          error={
            key === 'chunkOverlap'
              ? rag.chunkOverlap >= rag.chunkSize
              : key === 'chunkMinSizeTarget'
                ? rag.chunkMinSizeTarget > rag.chunkSize
                : false
          }
          onChange={(value) => {
            // Keep even oversized dependent values editable and visible as errors.
            // Their valid maximum follows Chunk Size and is enforced on page exit.
            if (
              typeof value === 'number' &&
              Number.isInteger(value) &&
              value >= min &&
              (value <= max || key === 'chunkOverlap' || key === 'chunkMinSizeTarget')
            )
              isChunkKey(key) ? updateChunk(key, value) : update({ [key]: value })
          }}
        />
      )}
    />
  )
  const switchRow = (key: BooleanKey, id: string, label: string, description: string, disabled = false) => (
    <SettingSwitchRow
      settingId={id}
      label={t(label)}
      description={t(description)}
      checked={rag[key]}
      disabled={disabled}
      onChange={(value) => update({ [key]: value })}
    />
  )
  return (
    <SettingsPage
      title={t('Documents / RAG')}
      description={t('Choose how documents are prepared, searched, and used to answer questions.')}
      action={
        <Button
          variant="subtle"
          size="compact-sm"
          onClick={() => {
            const defaults = chunkSettings(DEFAULT_RAG_SETTINGS)
            chunksRef.current = defaults
            chunksEditedRef.current = false
            setChunks(defaults)
            settings.setSettings({ rag: { ...DEFAULT_RAG_SETTINGS } })
          }}
        >
          {t('Restore document defaults')}
        </Button>
      }
    >
      <SettingsSection title={t('Models')}>
        <div className="flex flex-col gap-2 p-4">
          <Text fz={13}>
            {t('Currently selected Embedding Model:')}{' '}
            <Text span fw={600}>
              {modelName(settings.defaultEmbeddingModel)}
            </Text>{' '}
            — {t('makes document passages searchable by meaning.')}
          </Text>
          <Text fz={13}>
            {t('Currently selected Rerank Model:')}{' '}
            <Text span fw={600}>
              {modelName(settings.defaultRerankModel)}
            </Text>{' '}
            — {t('chooses the most relevant passages from search results.')}
          </Text>
          <Text fz={13}>
            {t('Change them in the')}{' '}
            <Link
              to="/settings/default-models"
              hash="model-slot-embedding"
              className="underline text-chatbox-tint-brand"
            >
              {t('Default Models')}
            </Link>{' '}
            {t('settings.')}
          </Text>
        </div>
      </SettingsSection>
      <SettingsSection
        title={t('Document preparation')}
        description={t(
          'Applies to new indexing jobs. Your provider may use smaller groups or fewer parallel requests.'
        )}
      >
        {numericRow(
          'chunkSize',
          'chunk-size',
          'Chunk Size',
          '[Chunk Size] Maximum size of each searchable chunk, in characters. Applies to newly indexed documents.',
          1,
          8192
        )}
        {numericRow(
          'chunkOverlap',
          'chunk-overlap',
          'Chunk Overlap',
          '[Chunk Overlap] Characters preserved between neighboring chunks within a document section. Must be smaller than Chunk Size.',
          0,
          8191
        )}
        {numericRow(
          'chunkMinSizeTarget',
          'chunk-min-size-target',
          'Chunk Min Size Target',
          '[Chunk Min Size Target] Merge chunks smaller than this character threshold when possible, without exceeding Chunk Size. 0 disables merging.',
          0,
          8192
        )}
        {numericRow(
          'embeddingBatchSize',
          'embedding-batch-size',
          'Passages per indexing request',
          '[Embedding batch size] How many document passages to process together. Smaller groups need more requests. 0 lets the app choose for your provider.',
          0,
          2048
        )}
        {switchRow(
          'parallelEmbedding',
          'parallel-embedding',
          'Prepare passages in parallel',
          '[Async embedding processing] Process several groups at once to finish indexing sooner. Turn off to process one group at a time.'
        )}
        {numericRow(
          'embeddingConcurrency',
          'embedding-concurrency',
          'Parallel indexing requests',
          '[Max concurrent embedding requests] Maximum indexing requests running at once across documents. 0 removes the app limit. Provider limits still apply.',
          0,
          128,
          !rag.parallelEmbedding
        )}
      </SettingsSection>
      <SettingsSection title={t('Document text')}>
        {switchRow(
          'alwaysUseFullText',
          'always-use-full-text',
          'Always Use Full Text',
          '[Always Use Full Text] Include complete attached documents regardless of the full text threshold. Overrides retrieval, including for previously attached files.'
        )}
        {numericRow(
          'attachmentThresholdChars',
          'attachment-threshold',
          'Use full text up to',
          '[Full text threshold] Number of characters in extracted text. Smaller files use their complete text; larger supported files use search when available. Selecting Use full text on an attachment takes priority.',
          1,
          6291456,
          rag.alwaysUseFullText
        )}
      </SettingsSection>
      <SettingsSection
        title={t('Finding relevant passages')}
        description={t('Changes apply to new searches without rebuilding documents.')}
      >
        {switchRow(
          'hybridSearch',
          'hybrid-search',
          'Match meaning and keywords',
          '[Hybrid search] Combine meaning-based search with keyword matches. Helps find names, codes, and specific phrases.'
        )}
        {switchRow(
          'enrichHybridSearch',
          'enrich-hybrid-search',
          'Include document details in keyword search',
          '[Enrich hybrid search] Also match filenames, titles, sections, and snippets when those details are available.',
          !rag.hybridSearch
        )}
        {numericRow(
          'recallTopK',
          'recall-top-k',
          'Passages to consider',
          '[Top K] How many search candidates to consider for each question before selecting the best passages. More can improve coverage, but take longer. At least the included-passage limit is retrieved.',
          1,
          100
        )}
        {switchRow(
          'rerankEnabled',
          'rerank-enabled',
          'Choose the best matches with a model',
          '[Reranking] Use the selected rerank model to reorder search results. Adds a model request. If unavailable, the search ranking is used.'
        )}
        {numericRow(
          'rerankBatchSize',
          'rerank-batch-size',
          'Passages per ranking request',
          '[Rerank batch size] How many candidates to rank together. 0 sends all candidates in one request. Smaller groups use more requests.',
          0,
          100,
          !rag.rerankEnabled
        )}
        {numericRow(
          'attachmentTopK',
          'attachment-top-k',
          'Passages to include from attachments',
          '[Top K reranker] Maximum passages sent to the answering model after search and optional reranking. The model may request fewer.',
          1,
          12
        )}
        {numericRow(
          'knowledgeBaseTopK',
          'knowledge-base-top-k',
          'Passages to include from knowledge bases',
          '[Top K reranker] Maximum passages sent to the answering model after search and optional reranking. This limit also applies if reranking is unavailable.',
          1,
          20
        )}
      </SettingsSection>
      <SettingsSection title={t('Answer instructions')}>
        <SettingRow
          settingId={'rag-template'}
          label={t('Instructions for document answers')}
          description={t(
            '[RAG template prompt] Tell the model how to use retrieved passages. The app adds the passages, source identifiers, and question automatically. Leave empty to use the default instructions.'
          )}
          controlLayout="block"
          control={(id) => (
            <Textarea
              id={id}
              value={rag.templatePrompt}
              onChange={(event) => update({ templatePrompt: event.currentTarget.value })}
              maxLength={30000}
              autosize
              minRows={10}
              maxRows={24}
            />
          )}
        />
      </SettingsSection>
    </SettingsPage>
  )
}
