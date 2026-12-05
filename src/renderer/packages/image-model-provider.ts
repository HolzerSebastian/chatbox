import { getProviderModelsFromRegistry } from '@/packages/model-registry/enrich'
import { manualImageModelToOption } from '@chatbox/core/application/image-generation'
import type { ImageModelOption } from '@chatbox/core/application/image-generation'
import { fetchOpenRouterImageModels } from '@shared/providers/definitions/models/openrouter-image-api'
import { ModelProviderEnum } from '@shared/types'

export type { ImageModelOption } from '@chatbox/core/application/image-generation'

import { createModelDependencies } from '@/adapters'
import { getModelManifest } from '@/packages/remote'
export interface ImageModelCatalogOptions {
  apiKey?: string
  licenseKey?: string
  language?: string
}

export async function loadProviderImageModels(
  provider: ModelProviderEnum,
  options: ImageModelCatalogOptions = {}
): Promise<ImageModelOption[]> {
  if (provider === ModelProviderEnum.OpenRouter && options.apiKey) {
    const dependencies = await createModelDependencies()
    const models = await fetchOpenRouterImageModels(options.apiKey, dependencies)
    return models.map((model) => ({
      modelId: model.modelId,
      displayName: model.nickname,
      description: model.description,
      capabilities: model.capabilities,
    }))
  }
  if (provider !== ModelProviderEnum.ChatboxAI || !options.licenseKey) return getLocalProviderImageModels(provider)

  const manifest = await getModelManifest({
    aiProvider: provider,
    language: options.language,
    licenseKey: provider === ModelProviderEnum.ChatboxAI ? options.licenseKey : undefined,
  })
  return manifest.imageModels.map((model) => ({
    modelId: model.modelId,
    displayName: model.modelName || model.modelId,
    ...(model.description ? { description: model.description } : {}),
  }))
}

/** Bundled/local catalogs never contact an unrelated service. */
export function getLocalProviderImageModels(provider: ModelProviderEnum): ImageModelOption[] {
  return getProviderModelsFromRegistry(provider)
    .filter((model) => model.type === 'image')
    .map(manualImageModelToOption)
}
