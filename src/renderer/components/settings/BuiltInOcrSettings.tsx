import { NumberInput } from '@mantine/core'
import { DEFAULT_DOCLING_SETTINGS, DESKTOP_OCR_NAMES, isLocalOcrConfig, resolveBuiltInOcr } from '@shared/built-in-ocr'
import type { BuiltInOcrConfig } from '@shared/types/settings'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdaptiveSelect } from '@/components/AdaptiveSelect'
import { SettingRow, SettingsSection } from '@/components/settings/SettingsLayout'
import { DoclingSettingsFields } from './DoclingSettingsFields'
import { getLogger } from '@/lib/utils'
import platform from '@/platform'
import { useSettingsStore } from '@/stores/settingsStore'

const log = getLogger('ocr-settings')

export function BuiltInOcrSettings() {
  const { t } = useTranslation()
  const stored = useSettingsStore((state) => state.builtInOcr)
  const ocrModel = useSettingsStore((state) => state.ocrModel)
  const setSettings = useSettingsStore((state) => state.setSettings)
  const [deployment, setDeployment] = useState<{
    config: BuiltInOcrConfig
    managed: boolean
    doclingManaged: boolean
  }>()

  useEffect(() => {
    let active = true
    platform
      .getOcrSettings?.()
      .then((settings) => {
        if (active) setDeployment(settings)
      })
      .catch((error) => log.error('Could not read OCR settings', error))
    return () => {
      active = false
    }
  }, [])

  if (!platform.getOcrSettings) return null
  const config = deployment?.managed ? deployment.config : resolveBuiltInOcr({ builtInOcr: stored, ocrModel })
  const disabled = !deployment || deployment.managed
  const update = (changes: Partial<BuiltInOcrConfig>) => setSettings({ builtInOcr: { ...config, ...changes } })

  return (
    <SettingsSection title={t('Optical character recognition')}>
      <SettingRow
        settingId="ocr-provider"
        label={t('OCR provider')}
        description={
          deployment?.managed
            ? t('Your administrator manages these settings.')
            : t(
                'RapidOCR and Tesseract run offline. Docling runs on a server you configure. Set a vision model in Default Models to use the configured model provider.'
              )
        }
        controlLayout="block"
        control={(id) => (
          <AdaptiveSelect
            id={id}
            disabled={disabled}
            value={config.provider}
            data={[
              { value: 'built-in', label: t(DESKTOP_OCR_NAMES['built-in']) },
              { value: 'tesseract', label: t(DESKTOP_OCR_NAMES.tesseract) },
              { value: 'docling', label: t(DESKTOP_OCR_NAMES.docling) },
              { value: 'configured-model', label: t('Configured vision model') },
            ]}
            onChange={(provider) => {
              if (provider) update({ provider: provider as BuiltInOcrConfig['provider'] })
            }}
          />
        )}
      />
      <SettingRow
        settingId="ocr-mode"
        label={t('OCR mode')}
        description={t(
          'Automatic reads scanned content and supplies text for chat models that cannot read images. Forced also scans pages with a text layer and images sent to vision-capable chat models.'
        )}
        controlLayout="block"
        control={(id) => (
          <AdaptiveSelect
            id={id}
            disabled={disabled}
            value={config.mode}
            data={[
              { value: 'automatic', label: t('Automatic') },
              { value: 'forced', label: t('Forced') },
              { value: 'disabled', label: t('Disabled') },
            ]}
            onChange={(mode) => {
              if (mode) update({ mode: mode as BuiltInOcrConfig['mode'] })
            }}
          />
        )}
      />
      {config.provider === 'docling' && (
        <DoclingSettingsFields
          settings={
            (deployment?.doclingManaged ? deployment.config.docling : config.docling) ?? DEFAULT_DOCLING_SETTINGS
          }
          mode={config.mode}
          managed={disabled || Boolean(deployment?.doclingManaged)}
          update={(docling) => update({ docling: { ...(config.docling ?? DEFAULT_DOCLING_SETTINGS), ...docling } })}
        />
      )}
      {isLocalOcrConfig(config) && (
        <>
          <SettingRow
            settingId="ocr-language"
            label={t('Recognition language')}
            description={
              config.provider === 'built-in' && config.language === 'de'
                ? t('RapidOCR recognizes German with its multilingual Latin-script model.')
                : undefined
            }
            controlLayout="block"
            control={(id) => (
              <AdaptiveSelect
                id={id}
                disabled={disabled}
                value={config.language}
                data={[
                  { value: 'en', label: t('English') },
                  { value: 'de', label: t('German') },
                  {
                    value: 'latin',
                    label:
                      config.provider === 'tesseract'
                        ? t('English and German')
                        : t('English, German and other Latin-script languages'),
                  },
                ]}
                onChange={(language) => {
                  if (language) update({ language: language as BuiltInOcrConfig['language'] })
                }}
              />
            )}
          />
          <SettingRow
            settingId="ocr-dpi"
            label={t('PDF rendering resolution (DPI)')}
            control={(id) => (
              <NumberInput
                id={id}
                disabled={disabled}
                value={config.pdfDpi}
                min={96}
                max={300}
                allowDecimal={false}
                onChange={(pdfDpi) => {
                  if (typeof pdfDpi === 'number' && pdfDpi >= 96 && pdfDpi <= 300) update({ pdfDpi })
                }}
              />
            )}
          />
          <SettingRow
            settingId="ocr-workers"
            label={t('Maximum OCR workers')}
            control={(id) => (
              <NumberInput
                id={id}
                disabled={disabled}
                value={config.maxWorkers}
                min={1}
                max={4}
                allowDecimal={false}
                onChange={(maxWorkers) => {
                  if (typeof maxWorkers === 'number' && maxWorkers >= 1 && maxWorkers <= 4) update({ maxWorkers })
                }}
              />
            )}
          />
        </>
      )}
    </SettingsSection>
  )
}
