import { getTextEmbeddingModel, createRerankClient, validateEmbeddingBatch } from '@shared/models/rag-inference'
import { inferenceErrorMessage } from '@shared/models/inference-diagnostics'
import { createFetchWithProxy } from '@shared/models/utils/fetch-proxy'
import { getProviderSettings } from '@shared/providers'
import { resolveEffectiveApiKey } from '@shared/oauth'
import { getChatboxAPIOrigin } from '@shared/request/chatboxai_pool'
import { rerank } from '@shared/models/rerank'
import { embed, embedMany } from 'ai'
import { getModel } from '@shared/providers'
import type { CallChatCompletionOptions, ModelInterface } from '@shared/models/types'
import type { Config, ProviderModelInfo, Settings } from '@shared/types'
import type { ModelDependencies } from '@shared/types/adapters'
import { jsonSchema, type ToolSet } from 'ai'

export type TestResult = {
  status: 'success' | 'error' | 'pending'
  error?: string
}

export type ModelTestState = {
  testing: boolean
  basicTest?: TestResult
  visionTest?: TestResult
  toolTest?: TestResult
}

export type TestModelOptions = {
  providerId: string
  modelId: string
  modelType?: ProviderModelInfo['type']
  settings: Settings
  configs: Config
  dependencies: ModelDependencies
  onStateChange?: (state: ModelTestState) => void
}

const TEST_IMAGE_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='

const testWeatherTools: CallChatCompletionOptions['tools'] = {
  get_weather: {
    description: 'Get the weather',
    inputSchema: jsonSchema({
      type: 'object',
      properties: {
        location: { type: 'string', description: 'City name' },
      },
      required: ['location'],
      additionalProperties: false,
    }),
    execute: async () => ({ temperature: 72, condition: 'sunny' }),
  },
} satisfies ToolSet

/**
 * Lightweight connectivity ping used by the Model Rig self-check.
 */
export async function pingModel(
  options: Omit<TestModelOptions, 'onStateChange'> & { vision?: boolean; signal?: AbortSignal }
): Promise<{ ok: boolean; error?: string }> {
  const { providerId, modelId, settings, configs, dependencies, vision, signal } = options
  const modelType =
    options.modelType ?? settings.providers?.[providerId]?.models?.find((m) => m.modelId === modelId)?.type
  if (modelType === 'embedding' || modelType === 'rerank') {
    const result = await testModelCapabilities(options)
    return { ok: result.basicTest?.status === 'success', error: result.basicTest?.error }
  }
  try {
    const modelInstance = getModel({ ...settings, provider: providerId, modelId }, settings, configs, dependencies)
    if (vision) {
      await modelInstance.chat(
        [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'What color is in this image?' },
              { type: 'image', image: `data:image/png;base64,${TEST_IMAGE_BASE64}` },
            ],
          },
        ],
        { onResultChange: () => {}, signal }
      )
    } else {
      await modelInstance.chat([{ role: 'user', content: 'Hi' }], { onResultChange: undefined, signal })
    }
    return { ok: true }
  } catch (e: unknown) {
    return { ok: false, error: inferenceErrorMessage(e) }
  }
}

/**
 * Test a model's capabilities
 * @returns The final test state
 */
export async function testModelCapabilities(options: TestModelOptions): Promise<ModelTestState> {
  const { providerId, modelId, settings, configs, dependencies, onStateChange } = options

  const modelType =
    options.modelType ?? settings.providers?.[providerId]?.models?.find((m) => m.modelId === modelId)?.type ?? 'chat'
  const isRagModel = modelType === 'embedding' || modelType === 'rerank'
  let state: ModelTestState = {
    testing: true,
    basicTest: { status: 'pending' },
    ...(isRagModel ? {} : { visionTest: { status: 'pending' as const }, toolTest: { status: 'pending' as const } }),
  }

  onStateChange?.(state)

  try {
    if (isRagModel) {
      state = { testing: true, basicTest: { status: 'pending' } }
      onStateChange?.(state)
      if (modelType === 'embedding') {
        const model = getTextEmbeddingModel(
          getModel({ ...settings, provider: providerId, modelId }, settings, configs, dependencies)
        )
        const single = await embed({
          model,
          value: 'Chatbox embedding test',
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(30_000),
        })
        const dimension = validateEmbeddingBatch([single.embedding], 1)
        const batch = await embedMany({
          model,
          values: ['Chatbox batch test one', 'Chatbox batch test two'],
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(30_000),
        })
        validateEmbeddingBatch(batch.embeddings, 2, dimension)
      } else {
        const { providerSetting, formattedApiHost } = getProviderSettings(
          { ...settings, provider: providerId, modelId },
          settings,
          dependencies.platformType
        )
        const client = createRerankClient({
          apiHost: providerId === 'chatbox-ai' ? getChatboxAPIOrigin() : formattedApiHost,
          token:
            providerId === 'chatbox-ai'
              ? settings.licenseKey
              : resolveEffectiveApiKey(providerSetting, dependencies.platformType ?? 'desktop'),
          fetch: createFetchWithProxy(providerSetting.useProxy, dependencies),
        })
        const ranked = await rerank(
          [
            { id: '0', score: 1, metadata: { text: 'Paris is the capital of France.' } },
            { id: '1', score: 0, metadata: { text: 'Berlin is the capital of Germany.' } },
          ],
          'What is the capital of France?',
          { client, modelId },
          { topK: 2 }
        )
        if (!ranked.length) throw new Error('Rerank provider returned no results')
      }
      state = { testing: false, basicTest: { status: 'success' } }
      onStateChange?.(state)
      return state
    }

    const modelInstance = getModel({ ...settings, provider: providerId, modelId }, settings, configs, dependencies)

    // Test 1: Basic text request
    state = await testBasicRequest(modelInstance, state)
    onStateChange?.({ ...state })

    // Test 2: Vision request (if basic test passed)
    if (state.basicTest?.status === 'success') {
      state = await testVisionRequest(modelInstance, state)
      onStateChange?.({ ...state })
    }

    // Test 3: Tool use request (if basic test passed)
    if (state.basicTest?.status === 'success') {
      state = await testToolUseRequest(modelInstance, state)
      onStateChange?.({ ...state })
    }
    state = { ...state, testing: false }
    onStateChange?.({ ...state })
  } catch (e: unknown) {
    state = { ...state, testing: false, basicTest: { status: 'error', error: inferenceErrorMessage(e) } }
    onStateChange?.({ ...state })
  }
  return state
}

async function testBasicRequest(modelInstance: ModelInterface, state: ModelTestState): Promise<ModelTestState> {
  try {
    await modelInstance.chat([{ role: 'user', content: 'Hi' }], { onResultChange: undefined })

    return { ...state, basicTest: { status: 'success' } }
  } catch (e: unknown) {
    return {
      ...state,
      basicTest: {
        status: 'error',
        error: inferenceErrorMessage(e),
      },
    }
  }
}

async function testVisionRequest(modelInstance: ModelInterface, state: ModelTestState): Promise<ModelTestState> {
  try {
    await modelInstance.chat(
      [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'What color is in this image?' },
            { type: 'image', image: `data:image/png;base64,${TEST_IMAGE_BASE64}` },
          ],
        },
      ],
      { onResultChange: () => {} }
    )
    return {
      ...state,
      visionTest: { status: 'success' },
    }
  } catch (e: unknown) {
    return {
      ...state,
      visionTest: {
        status: 'error',
        error: inferenceErrorMessage(e),
      },
    }
  }
}

async function testToolUseRequest(modelInstance: ModelInterface, state: ModelTestState): Promise<ModelTestState> {
  try {
    await modelInstance.chat([{ role: 'user', content: 'What is the weather in San Francisco?' }], {
      tools: testWeatherTools,
      onResultChange: () => {},
      maxSteps: 1,
    })
    return { ...state, toolTest: { status: 'success' } }
  } catch (e: unknown) {
    return {
      ...state,
      toolTest: {
        status: 'error',
        error: inferenceErrorMessage(e),
      },
    }
  }
}
