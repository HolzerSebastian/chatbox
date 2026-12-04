import { beforeEach, expect, it, vi } from 'vitest'
import { ModelProviderEnum } from '@shared/types'
import BaseConfig from './base-config'

const mocks = vi.hoisted(() => ({ providerModels: vi.fn(), getModelManifest: vi.fn() }))
vi.mock('@/packages/remote', () => ({ getModelManifest: mocks.getModelManifest }))
vi.mock('@/packages/model-registry', () => ({
  getRegistry: vi.fn().mockResolvedValue({}),
  getProviderModelsFromRegistry: () => [],
  getDiscoveredModels: () => [],
  enrichModelsFromRegistry: (models: unknown[]) => models,
}))

class SelectedProviderConfig extends BaseConfig {
  provider = ModelProviderEnum.OpenAI
  getCurrentModelDisplayName = async (model: string) => model
  protected listProviderModels = mocks.providerModels
}

beforeEach(() => vi.clearAllMocks())
it('queries only the selected provider when fetching model options', async () => {
  mocks.providerModels.mockResolvedValue([{ modelId: 'chosen-model' }])
  expect(await new SelectedProviderConfig().getMergeOptionGroups({ apiKey: 'user-key' })).toEqual([
    { modelId: 'chosen-model' },
  ])
  expect(mocks.providerModels).toHaveBeenCalledWith({ apiKey: 'user-key' })
  expect(mocks.getModelManifest).not.toHaveBeenCalled()
})
it('does not contact Chatbox when the chosen provider fails', async () => {
  mocks.providerModels.mockRejectedValue(new Error('Provider unavailable'))
  await expect(new SelectedProviderConfig().getMergeOptionGroups({})).rejects.toThrow('Provider unavailable')
  expect(mocks.getModelManifest).not.toHaveBeenCalled()
})
