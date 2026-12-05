import { ModelProviderType, type ProviderInfo, type ProviderSettings, ProviderSettingsSchema } from '@shared/types'

// Omit every authentication payload, including credentials nested in defaultSettings.
const credentialKeys = new Set(['apiKey', 'oauth', 'accessKey', 'secretKey', 'sessionToken'])

export function exportProviderConfig(provider: ProviderInfo) {
  const resolved = {
    ...provider.defaultSettings,
    ...Object.fromEntries(Object.entries(provider).filter(([, value]) => value !== undefined)),
  } as ProviderInfo
  const settings: ProviderSettings = Object.fromEntries(
    Object.keys(ProviderSettingsSchema.shape)
      .filter((key) => !credentialKeys.has(key) && resolved[key as keyof ProviderSettings] !== undefined)
      .map((key) => [key, resolved[key as keyof ProviderSettings]])
  )
  if (!provider.isCustom) return { id: provider.id, settings }
  return {
    id: provider.id,
    name: provider.name,
    isCustom: true,
    type:
      provider.type === ModelProviderType.Claude
        ? 'anthropic'
        : provider.type === ModelProviderType.OpenAIResponses
          ? 'openai-responses'
          : 'openai',
    iconUrl: provider.iconUrl,
    urls: provider.urls,
    settings: { ...settings, apiHost: resolved.apiHost ?? '' },
  }
}
