// @vitest-environment jsdom

import { settings as defaults } from '@shared/defaults'
import { renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useProviders } from './useProviders'
import '@shared/providers'

const mocks = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, accessToken: null as string | null }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: unknown) => unknown) => selector(mocks.settings),
}))
vi.mock('@/stores/authInfoStore', () => ({
  useAuthInfoStore: (selector: (state: unknown) => unknown) => selector({ accessToken: mocks.accessToken }),
}))
vi.mock('./useChatboxAIModels', () => ({ default: () => ({ chatboxAIModels: [{ modelId: 'chatbox-model' }] }) }))
vi.mock('@/packages/model-registry', () => ({
  enrichModelsFromRegistry: (models: unknown) => models,
  useModelRegistryVersion: () => {},
}))
vi.mock('@/platform', () => ({ default: { type: 'desktop' } }))
afterEach(() => {
  mocks.accessToken = null
})

it('keeps Chatbox AI unconfigured despite a settings record, preset models or an API-key field', () => {
  mocks.settings = {
    ...defaults(),
    providers: { 'chatbox-ai': { apiKey: 'not-a-license', models: [{ modelId: 'preset' }] } },
  }
  const { result } = renderHook(() => useProviders())
  expect(result.current.providers.some((provider) => provider.id === 'chatbox-ai')).toBe(false)
})

it.each(['login', 'license'])('activates Chatbox AI only after %s', (method) => {
  mocks.settings = { ...defaults(), licenseKey: method === 'license' ? 'configured-license' : undefined }
  mocks.accessToken = method === 'login' ? 'login-token' : null
  const { result } = renderHook(() => useProviders())
  expect(result.current.providers.find((provider) => provider.id === 'chatbox-ai')?.models).toEqual([
    { modelId: 'chatbox-model' },
  ])
})
