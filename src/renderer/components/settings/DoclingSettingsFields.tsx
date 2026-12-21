import { Alert, Button, Group, NumberInput, PasswordInput, Stack, Switch, TagsInput, TextInput } from '@mantine/core'
import { DEFAULT_DOCLING_SETTINGS, doclingBaseUrl, type DoclingSettings } from '@shared/built-in-ocr'
import { DOCLING_ERRORS } from '@shared/file-parse-errors'
import { type ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { rendererApplication } from '@/app/renderer-application'
import { AdaptiveSelect } from '@/components/AdaptiveSelect'
import { SettingRow } from '@/components/settings/SettingsLayout'
import platform from '@/platform'

const ENGINES = [
  { value: 'auto', label: 'Server default' },
  { value: 'rapidocr', label: 'RapidOCR' },
  { value: 'easyocr', label: 'EasyOCR' },
  { value: 'tesseract', label: 'Tesseract' },
  { value: 'tesserocr', label: 'Tesserocr' },
]

export function DoclingSettingsFields({
  settings,
  mode,
  managed,
  update,
}: {
  settings: DoclingSettings
  mode: 'automatic' | 'forced' | 'disabled'
  managed: boolean
  update: (settings: Partial<DoclingSettings>) => void
}) {
  const { t } = useTranslation()
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl)
  const [key, setKey] = useState('')
  const [hasKey, setHasKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ error: boolean; message: ReactNode }>()
  let endpoint: string | undefined
  try {
    endpoint = doclingBaseUrl(baseUrl)
  } catch {
    // An incomplete address is expected while the user edits it.
  }

  useEffect(() => {
    let active = true
    setHasKey(false)
    setKey('')
    setStatus(undefined)
    if (endpoint && baseUrl === settings.baseUrl) {
      void rendererApplication.settings
        .flushPersistence()
        .then(() => platform.getOcrSettings?.())
        .then((result) => {
          if (active && result) setHasKey(result.hasDoclingKey)
        })
        .catch(() => {
          if (active) setStatus({ error: true, message: t('Could not read Docling settings.') })
        })
    }
    return () => {
      active = false
    }
  }, [baseUrl, endpoint, settings.baseUrl, t])

  async function perform(action: (endpoint: string) => Promise<ReactNode>) {
    if (!endpoint) return
    setStatus(undefined)
    setBusy(true)
    try {
      if (settings.baseUrl !== endpoint && !managed) update({ baseUrl: endpoint })
      await rendererApplication.settings.flushPersistence()
      setStatus({ error: false, message: await action(endpoint) })
    } catch (error) {
      setStatus({ error: true, message: error instanceof Error ? error.message : t('Docling request failed.') })
    } finally {
      setBusy(false)
    }
  }

  const disabled = managed || busy
  const languageChoices = settings.engine === 'easyocr' ? ['de', 'en'] : ['deu', 'eng']
  return (
    <>
      <SettingRow
        settingId="docling-url"
        label={t('Docling Serve base URL')}
        description={t(
          'Docling uploads supported documents and images to this server when it is selected for processing. Use HTTPS to encrypt files and credentials in transit.'
        )}
        controlLayout="block"
        control={(id) => (
          <TextInput
            id={id}
            disabled={disabled}
            value={baseUrl}
            maxLength={2048}
            placeholder="https://docling.example.com"
            error={baseUrl && !endpoint ? t(DOCLING_ERRORS.docling_configuration) : undefined}
            onChange={(event) => setBaseUrl(event.currentTarget.value)}
            onBlur={() => {
              if (endpoint && !managed) {
                setBaseUrl(endpoint)
                if (endpoint !== settings.baseUrl) update({ baseUrl: endpoint })
              } else if (settings.baseUrl && !managed) {
                update({ baseUrl: '' })
              }
            }}
          />
        )}
      />
      <SettingRow
        settingId="docling-key"
        label={t('Docling API key')}
        description={t('Optional. The key is saved in encrypted desktop storage for this server.')}
        controlLayout="block"
        control={(id) => (
          <Stack gap="xs">
            <PasswordInput
              id={id}
              disabled={!endpoint || busy}
              value={key}
              maxLength={2048}
              autoComplete="off"
              placeholder={(hasKey ? t('API key saved') : t('No API key saved')) ?? undefined}
              onChange={(event) => setKey(event.currentTarget.value)}
            />
            <Group gap="xs">
              <Button
                size="xs"
                variant="default"
                disabled={!endpoint || !key.trim() || busy}
                onClick={() => {
                  void perform(async (url) => {
                    await platform.saveDoclingKey!(url, key)
                    setKey('')
                    setHasKey(true)
                    return t('Docling API key saved.')
                  })
                }}
              >
                {t('Save API key')}
              </Button>
              {hasKey && (
                <Button
                  size="xs"
                  variant="default"
                  disabled={busy}
                  onClick={() => {
                    void perform(async (url) => {
                      await platform.saveDoclingKey!(url, '')
                      setKey('')
                      setHasKey(false)
                      return t('Docling API key removed.')
                    })
                  }}
                >
                  {t('Remove API key')}
                </Button>
              )}
            </Group>
          </Stack>
        )}
      />
      <SettingRow
        settingId="docling-engine"
        label={t('Server OCR engine')}
        description={t(
          'Tesseract is recommended for German and English scans when those language packs are installed on the server.'
        )}
        controlLayout="block"
        control={(id) => (
          <AdaptiveSelect
            id={id}
            disabled={disabled || mode === 'disabled'}
            value={settings.engine}
            data={ENGINES.map(({ value, label }) => ({ value, label: t(label) }))}
            onChange={(engine) => {
              if (engine) {
                update({
                  engine: engine as DoclingSettings['engine'],
                  languages: engine === 'tesseract' ? DEFAULT_DOCLING_SETTINGS.languages : [],
                })
              }
            }}
          />
        )}
      />
      <SettingRow
        settingId="docling-languages"
        label={t('Recognition languages')}
        description={t('Enter language codes for the selected engine. Leave empty to use its defaults.')}
        controlLayout="block"
        control={(id) => (
          <TagsInput
            id={id}
            disabled={
              disabled || mode === 'disabled' || !['easyocr', 'tesseract', 'tesserocr'].includes(settings.engine)
            }
            data={languageChoices}
            maxTags={12}
            value={settings.languages}
            onChange={(languages) =>
              update({ languages: languages.filter((code) => /^[a-zA-Z0-9_-]{1,24}$/.test(code)) })
            }
          />
        )}
      />
      <SettingRow
        label={t('Recognize table structure')}
        control={(id) => (
          <Switch
            id={id}
            disabled={disabled}
            checked={settings.tables}
            onChange={(event) => update({ tables: event.currentTarget.checked })}
          />
        )}
      />
      <SettingRow
        label={t('Processing timeout in seconds')}
        control={(id) => (
          <NumberInput
            id={id}
            disabled={disabled}
            value={settings.timeoutSeconds}
            min={10}
            max={1800}
            allowDecimal={false}
            onChange={(timeoutSeconds) => {
              if (typeof timeoutSeconds === 'number' && timeoutSeconds >= 10 && timeoutSeconds <= 1800)
                update({ timeoutSeconds })
            }}
          />
        )}
      />
      <SettingRow
        label={t('Test Docling Serve')}
        description={t('The processing test sends a generated sample document.')}
        controlLayout="block"
        control={() => (
          <Stack gap="xs">
            <Group gap="xs">
              <Button
                size="xs"
                variant="default"
                disabled={!endpoint || busy || !!key.trim()}
                onClick={() =>
                  void perform(async (url) =>
                    t('Connected to Docling Serve {{version}}.', { version: await platform.testDocling!(url, false) })
                  )
                }
              >
                {t('Test Connection')}
              </Button>
              <Button
                size="xs"
                variant="default"
                disabled={!endpoint || busy || !!key.trim()}
                onClick={() =>
                  void perform(async (url) =>
                    t('Docling Serve {{version}} processed the sample.', {
                      version: await platform.testDocling!(url, true),
                    })
                  )
                }
              >
                {t('Test Document Processing')}
              </Button>
            </Group>
            {status && (
              <Alert color={status.error ? 'red' : 'green'} role="status">
                {status.message}
              </Alert>
            )}
          </Stack>
        )}
      />
    </>
  )
}
