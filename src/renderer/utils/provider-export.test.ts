import { SystemProviders } from '@shared/defaults'
import { ModelProviderType, type ProviderInfo } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { buildImportedProviderSettingsUpdate } from '@/components/settings/provider/importProviderState'
import { parseProviderFromJson } from './provider-config'
import { exportProviderConfig } from './provider-export'

describe('provider JSON export and clipboard import', () => {
  const settings = {
    apiKey: 'never-export',
    oauth: { accessToken: 'never-token', refreshToken: 'never-refresh' },
    accessKey: 'never-access',
    secretKey: 'never-secret',
    sessionToken: 'never-session',
    apiHost: 'https://example.com',
    apiPath: '/v1/messages',
    useProxy: false,
    region: 'eu-west-1',
    endpoint: 'https://azure.example.com',
    deploymentName: 'chat',
    dalleDeploymentName: 'image',
    apiVersion: '2025-01-01',
    activeAuthMode: 'apikey' as const,
    modelGroups: [{ id: 'favorites', modelIds: ['model'] }],
    excludedModels: ['excluded'],
    models: [
      {
        modelId: 'model',
        type: 'image' as const,
        apiStyle: 'google' as const,
        capabilities: ['web_search' as const, 'vision' as const],
        labels: ['label'],
        nickname: 'My model',
        imageGeneration: true,
        imageEditing: true,
        contextWindow: 128000,
        maxOutput: 8192,
      },
    ],
  }
  for (const base of SystemProviders()) {
    it(`round-trips all noncredential settings for builtin ${base.id}`, () => {
      const exported = exportProviderConfig({ ...base, ...settings })
      const json = JSON.stringify(exported)
      expect(json).not.toContain('never-')
      const imported = parseProviderFromJson(json)
      expect(imported).toBeDefined()
      const update = buildImportedProviderSettingsUpdate({
        importedConfig: imported!,
        existingProvider: base,
        customProviders: [],
        providers: {
          [base.id]: { apiKey: 'destination-key', oauth: { accessToken: 'destination-token' }, apiPath: '/old' },
          other: { apiKey: 'sibling' },
        },
      })
      expect(update.providers?.[base.id]).toMatchObject({
        ...exported.settings,
        apiKey: 'destination-key',
        oauth: { accessToken: 'destination-token' },
      })
      expect(update.providers?.other).toEqual({ apiKey: 'sibling' })
    })
  }
  for (const type of [ModelProviderType.OpenAI, ModelProviderType.OpenAIResponses, ModelProviderType.Claude]) {
    it(`round-trips a custom ${type} provider into a new installation`, () => {
      const provider: ProviderInfo = {
        id: 'my-provider',
        name: 'My Provider',
        isCustom: true,
        type,
        iconUrl: 'https://example.com/icon.png',
        urls: { website: null, apiKey: 'https://example.com/key', docs: null },
        defaultSettings: { apiKey: 'never-default', models: [] },
        ...settings,
      }
      const exported = exportProviderConfig(provider)
      expect(JSON.stringify(exported)).not.toContain('never-')
      const imported = parseProviderFromJson(JSON.stringify(exported))
      expect(imported).toBeDefined()
      expect(imported && 'type' in imported && imported.type).toBe(type)
      const update = buildImportedProviderSettingsUpdate({
        importedConfig: imported!,
        existingProvider: null,
        providers: {},
        customProviders: [],
      })
      expect(update.customProviders?.[0]).toMatchObject({
        id: provider.id,
        name: provider.name,
        type,
        urls: provider.urls,
      })
      expect(update.providers?.[provider.id]).toEqual(exported.settings)
      expect(update.providers?.[provider.id]).not.toHaveProperty('apiKey')
    })
  }
  it('uses configured models over preset models, including an explicitly empty list', () => {
    const base = SystemProviders()[0]
    expect(
      exportProviderConfig({ ...base, defaultSettings: { models: [{ modelId: 'preset' }] }, models: [] }).settings
        .models
    ).toEqual([])
  })
})
