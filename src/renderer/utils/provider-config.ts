import { isBuiltinProviderId } from '@shared/providers'
import type { ProviderInfo, ProviderSettings } from '@shared/types'
import { type ModelProviderEnum, ModelProviderType, ProviderSettingsSchema } from '@shared/types'
import { z } from 'zod'

export const CUSTOM_PROVIDER_ID_CONFLICT = 'builtin-provider-id-conflict'

const modelInfoSchema = z.object({
  modelId: z.string(),
  providerId: z.string().optional(),
  nickname: z.string().optional(),
  type: z.enum(['chat', 'embedding', 'rerank', 'image']).optional().default('chat'),
  imageGeneration: z.boolean().optional(),
  imageEditing: z.boolean().optional(),
  capabilities: z.array(z.enum(['vision', 'reasoning', 'tool_use', 'web_search'])).optional(),
  apiStyle: z.enum(['google', 'openai', 'openai-responses', 'anthropic']).optional(),
  labels: z.array(z.string()).optional(),
  contextWindow: z.number().optional(),
  maxOutput: z.number().optional(),
})

const importSettingsSchema = ProviderSettingsSchema.extend({ models: z.array(modelInfoSchema).optional() })

const BuiltinProviderConfigSchema = z.object({
  id: z.string().refine(isBuiltinProviderId),
  settings: importSettingsSchema,
})

const CustomProviderConfigSchema = z.object({
  isCustom: z.literal(true).catch(true),
  id: z.string(),
  name: z.string(),
  type: z.enum(['openai', 'openai-responses', 'anthropic']),
  iconUrl: z.string().optional(),
  urls: z
    .object({
      website: z.string().nullish(),
      getApiKey: z.string().optional(),
      apiKey: z.string().nullish(),
      docs: z.string().nullish(),
      models: z.string().nullish(),
    })
    .optional(),
  settings: importSettingsSchema.extend({
    apiHost: z.string(),
  }),
})

const ProviderConfigSchema = z.union([BuiltinProviderConfigSchema, CustomProviderConfigSchema])

export type ProviderConfig = z.infer<typeof ProviderConfigSchema>

function assertCustomProviderIdIsAvailable(providerId: string): void {
  if (isBuiltinProviderId(providerId)) {
    throw new Error(CUSTOM_PROVIDER_ID_CONFLICT)
  }
}

function parseProviderConfig(json: unknown): ProviderInfo | (ProviderSettings & { id: ModelProviderEnum }) | undefined {
  if (json && typeof json === 'object' && 'isCustom' in json && json.isCustom === true) {
    const parsedCustom = CustomProviderConfigSchema.parse(json)
    assertCustomProviderIdIsAvailable(parsedCustom.id)
    const providerType =
      parsedCustom.type === 'openai'
        ? ModelProviderType.OpenAI
        : parsedCustom.type === 'openai-responses'
          ? ModelProviderType.OpenAIResponses
          : ModelProviderType.Claude

    const providerInfo: ProviderInfo = {
      id: parsedCustom.id,
      name: parsedCustom.name,
      type: providerType,
      urls: parsedCustom.urls,
      iconUrl: parsedCustom.iconUrl,
      isCustom: true,

      ...parsedCustom.settings,
    }

    return providerInfo
  }

  const parsed = ProviderConfigSchema.parse(json)
  if (isBuiltinProviderId(parsed.id)) {
    // builtin provider
    const providerSettings: ProviderSettings & { id: ModelProviderEnum } = {
      id: parsed.id as ModelProviderEnum,
      ...parsed.settings,
    }
    return providerSettings
  }

  const parsedCustom = parsed as z.infer<typeof CustomProviderConfigSchema>
  assertCustomProviderIdIsAvailable(parsedCustom.id)
  const providerType =
    parsedCustom.type === 'openai'
      ? ModelProviderType.OpenAI
      : parsedCustom.type === 'openai-responses'
        ? ModelProviderType.OpenAIResponses
        : ModelProviderType.Claude

  return {
    id: parsedCustom.id,
    name: parsedCustom.name,
    type: providerType,
    urls: parsedCustom.urls,
    iconUrl: parsedCustom.iconUrl,
    isCustom: true,
    ...parsedCustom.settings,
  }
}
export function parseProviderFromJson(
  text: string
): ProviderInfo | (ProviderSettings & { id: ModelProviderEnum }) | undefined {
  try {
    const json = JSON.parse(text)
    return parseProviderConfig(json)
  } catch (err) {
    // In test environment, don't log expected errors
    if (process.env.NODE_ENV !== 'test') {
    }
    return undefined
  }
}

export function validateProviderConfig(config: unknown): ProviderConfig | undefined {
  try {
    if (config && typeof config === 'object' && 'isCustom' in config && config.isCustom === true) {
      const parsed = CustomProviderConfigSchema.parse(config)
      assertCustomProviderIdIsAvailable(parsed.id)
      return parsed
    }
    const parsed = ProviderConfigSchema.parse(config)
    if (!isBuiltinProviderId(parsed.id)) {
      assertCustomProviderIdIsAvailable(parsed.id)
    }
    return parsed
  } catch (err) {
    // In test environment, don't log expected errors
    if (process.env.NODE_ENV !== 'test') {
    }
    return undefined
  }
}
