import { Button, NumberInput } from '@mantine/core'
import { DEFAULT_RAG_SETTINGS, type RagSettings, resolveRagSettings } from '@shared/types/settings'
import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ModelSelectorV2 } from '@/components/ModelSelectorV2'
import { SettingRow, SettingSwitchRow, SettingsPage, SettingsSection } from '@/components/settings/SettingsLayout'
import { useSettingsStore } from '@/stores/settingsStore'

export const Route = createFileRoute('/settings/rag')({ component: RagSettingsPage })

export function RagSettingsPage() {
  const { t } = useTranslation()
  const settings = useSettingsStore((state) => state)
  const rag = resolveRagSettings(settings.rag)
  const update = (patch: Partial<RagSettings>) => settings.setSettings({ rag: { ...rag, ...patch } })
  const numericRow = (
    key: Exclude<keyof RagSettings, 'rerankEnabled'>,
    id: string,
    label: string,
    description: string,
    min: number,
    max: number,
    suffix?: string
  ) => (
    <SettingRow
      id={id}
      label={t(label)}
      description={t(description)}
      control={(fieldId) => (
        <NumberInput
          id={fieldId}
          value={rag[key]}
          min={min}
          max={max}
          allowDecimal={false}
          allowNegative={false}
          suffix={suffix}
          w={130}
          onChange={(value) => {
            if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) {
              update({ [key]: value })
            }
          }}
        />
      )}
    />
  )

  return (
    <SettingsPage
      title="RAG"
      description={t('Configure how chats retrieve relevant passages from attachments and knowledge bases.')}
      action={
        <Button
          variant="subtle"
          size="compact-sm"
          onClick={() => settings.setSettings({ rag: { ...DEFAULT_RAG_SETTINGS } })}
        >
          {t('Restore retrieval defaults')}
        </Button>
      }
    >
      <SettingsSection
        title={t('Models')}
        description={t(
          'These selections are shared with Default Models. Existing indexes keep their original embedding model; knowledge bases can override models in their own settings.'
        )}
      >
        {(['embedding', 'rerank'] as const).map((type) => {
          const selection = type === 'embedding' ? settings.defaultEmbeddingModel : settings.defaultRerankModel
          return (
            <SettingRow
              key={type}
              id={`${type}-model`}
              label={t(type === 'embedding' ? 'Embedding Model' : 'Rerank Model')}
              description={t(
                type === 'embedding'
                  ? 'Turns document passages and queries into searchable vectors.'
                  : 'Orders search candidates by relevance when reranking is enabled. Select a model to rerank attachments; knowledge bases may use their own selection.'
              )}
              controlLayout="block"
              control={
                <ModelSelectorV2
                  showAuto
                  autoText={String(t('Not selected'))}
                  modelFilter={(model) => model.type === type}
                  selectedProviderId={selection?.provider}
                  selectedModelId={selection?.model}
                  onSelect={(provider, model) =>
                    settings.setSettings({
                      [type === 'embedding' ? 'defaultEmbeddingModel' : 'defaultRerankModel']:
                        provider && model ? { provider, model } : undefined,
                    })
                  }
                >
                  <Button
                    variant="default"
                    fullWidth
                    aria-label={t(type === 'embedding' ? 'Embedding Model' : 'Rerank Model')}
                  >
                    {selection ? `${selection.provider} / ${selection.model}` : t('Not selected')}
                  </Button>
                </ModelSelectorV2>
              }
            />
          )
        })}
      </SettingsSection>
      <SettingsSection
        title={t('Retrieval')}
        description={t('Changes apply to subsequent searches without rebuilding indexes.')}
      >
        {/* biome-ignore lint/nursery/useUniqueElementIds: This is a settings search anchor; the switch receives a generated DOM ID. */}
        <SettingSwitchRow
          id="rerank-enabled"
          label={t('Enable reranking')}
          description={t(
            'Use a rerank model when available. Adds a model request; if it fails, search uses vector similarity.'
          )}
          checked={rag.rerankEnabled}
          onChange={(rerankEnabled) => update({ rerankEnabled })}
        />
        {numericRow(
          'recallTopK',
          'recall-top-k',
          'Search candidates',
          'Passages retrieved per index before reranking. More candidates improve coverage but can increase latency and cost. Retrieval always fetches at least the result limit.',
          1,
          100
        )}
        {numericRow(
          'attachmentTopK',
          'attachment-top-k',
          'Attachment result limit',
          'Maximum passages returned by attachment search. The model may request fewer.',
          1,
          12
        )}
        {numericRow(
          'knowledgeBaseTopK',
          'knowledge-base-top-k',
          'Knowledge base result limit',
          'Maximum passages returned by knowledge base search, including when reranking is unavailable.',
          1,
          20
        )}
      </SettingsSection>
      <SettingsSection title={t('Attachments')}>
        {numericRow(
          'attachmentThresholdKiB',
          'attachment-threshold',
          'Attachment retrieval threshold',
          'Supported attachments whose parsed text exceeds this size use retrieval when an embedding model is available. Applies to newly prepared attachments; smaller files stay inline.',
          16,
          6144,
          ' KiB'
        )}
      </SettingsSection>
    </SettingsPage>
  )
}
