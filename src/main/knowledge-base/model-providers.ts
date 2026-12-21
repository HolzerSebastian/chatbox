import type { EmbeddingModel } from 'ai'
import { createRerankClient, getTextEmbeddingModel } from '../../shared/models/rag-inference'
import { createFetchWithProxy } from '../../shared/models/utils/fetch-proxy'
import { resolveEffectiveApiKey } from '../../shared/oauth'
import { getProviderSettings } from '../../shared/providers'
import { ON_DEVICE_PROVIDER_ID } from '../../shared/on-device-embedding'
import { getChatboxAPIOrigin } from '../../shared/request/chatboxai_pool'
import { SessionSettingsSchema } from '../../shared/types'
import { parseKnowledgeBaseModelString } from '../../shared/utils/knowledge-base-model-parser'
import { createModelDependencies, createModel } from '../adapters'

import { cache } from '../cache'
import { configureIndexingModel } from '../rag-indexing'
import { createOnDeviceEmbeddingModel } from '../on-device-embedding/embedding-model'
import { getDefaultEmbeddingModelString, getDefaultRerankModelString } from '../rag-default-models'
import { getSettings, store } from '../store-node'
import { getLogger } from '../util'
import { getDatabase } from './db'

const log = getLogger('knowledge-base:model-providers')

export async function createEmbeddingProviderFromModelString(modelString: string): Promise<EmbeddingModel> {
  const parsed = parseKnowledgeBaseModelString(modelString)
  if (!parsed) {
    throw new Error(`Invalid embedding model format: ${modelString}`)
  }

  const { providerId, modelId } = parsed
  if (providerId === ON_DEVICE_PROVIDER_ID) return createOnDeviceEmbeddingModel(modelId)
  const modelSettings = getMergedSettings(providerId, modelId)
  const model = await createModel(modelSettings)
  const embedding = getTextEmbeddingModel(model)
  const apiHost = (model as unknown as { options?: { apiHost?: string } }).options?.apiHost
  configureIndexingModel(embedding, {
    ragSettings: () => getSettings().rag,
    providerId,
    apiHost,
    settings: {
      settings: modelSettings,
      modelOptions: (model as unknown as { options?: unknown }).options,
    },
  })
  let endpoint: string | undefined
  try {
    if (apiHost) {
      const url = new URL(`${apiHost.replace(/\/+$/, '')}/embeddings`)
      endpoint = `${url.origin}${url.pathname}`
    }
  } catch {
    // Request construction will report invalid URLs; never log raw URLs with credentials.
  }
  console.info('[RAG] Embedding provider resolved', { providerId, modelId, endpoint })
  return embedding
}

function getMergedSettings(providerId: string, modelId: string) {
  try {
    const globalSettings = getSettings()
    const providerEntry = Object.entries(globalSettings.providers ?? {}).find(([key, value]) => key === providerId)
    if (!providerEntry) {
      const error = new Error(`provider ${providerId} not set`)
      log.error(`[MODEL] Provider not configured: ${providerId}`)

      throw error
    }

    // Build complete settings object for getModel
    return SessionSettingsSchema.parse({
      ...globalSettings,
      provider: providerId,
      modelId,
    })
  } catch (error: unknown) {
    const errMsg =
      error instanceof Error
        ? error.message
        : typeof error === 'object' &&
            error !== null &&
            'message' in error &&
            typeof (error as Record<string, unknown>).message === 'string'
          ? ((error as Record<string, unknown>).message as string)
          : String(error)
    log.error(`[MODEL] Failed to get merged settings for ${providerId}:${modelId}`, error)
    if (!errMsg.includes('not set')) {
    }
    throw error
  }
}

export async function getEmbeddingProvider(kbId: number) {
  try {
    const db = getDatabase()
    const rs = await db.execute('SELECT * FROM knowledge_base WHERE id = ?', [kbId])

    if (!rs.rows[0]) {
      const error = new Error(`Knowledge base ${kbId} not found`)
      log.error(`[MODEL] Knowledge base not found: ${kbId}`)

      throw error
    }

    const embeddingModel =
      (rs.rows[0].embedding_model as string | undefined) || getDefaultEmbeddingModelString(getSettings())
    if (!embeddingModel) {
      log.error(`kb:embedding:${kbId} embeddingModel not set`)
      const error = new Error('embeddingModel not set')

      throw error
    }

    const parsed = parseKnowledgeBaseModelString(embeddingModel)
    if (!parsed) {
      const error = new Error(`Invalid embedding model format: ${embeddingModel}`)
      log.error(`[MODEL] Invalid embedding model format: ${embeddingModel}`)

      throw error
    }
    return createEmbeddingProviderFromModelString(embeddingModel)
  } catch (error: unknown) {
    const errMsg =
      error instanceof Error
        ? error.message
        : typeof error === 'object' &&
            error !== null &&
            'message' in error &&
            typeof (error as Record<string, unknown>).message === 'string'
          ? ((error as Record<string, unknown>).message as string)
          : String(error)
    log.error(`[MODEL] Failed to get embedding provider for kb ${kbId}:`, error)

    // Only report unexpected errors to Sentry (not configuration errors)
    if (!errMsg.includes('not set') && !errMsg.includes('not found')) {
    }
    throw error
  }
}

// Return vision model, constructed with createModel
export async function getVisionProvider(kbId: number) {
  return cache(
    `kb:vision:${kbId}`,
    async () => {
      try {
        const db = getDatabase()
        const rs = await db.execute('SELECT * FROM knowledge_base WHERE id = ?', [kbId])

        if (!rs.rows[0]) {
          const error = new Error(`Knowledge base ${kbId} not found`)
          log.error(`[MODEL] Knowledge base not found: ${kbId}`)
          throw error
        }

        const visionModel = rs.rows[0].vision_model as string
        if (!visionModel) {
          return null
        }

        const parsed = parseKnowledgeBaseModelString(visionModel)
        if (!parsed) {
          const error = new Error(`Invalid vision model format: ${visionModel}`)
          log.error(`[MODEL] Invalid vision model format: ${visionModel}`)

          throw error
        }

        const { providerId, modelId } = parsed
        const settingsForModel = getMergedSettings(providerId, modelId)
        const model = await createModel(settingsForModel)

        return { model }
      } catch (error: unknown) {
        const errMsg =
          error instanceof Error
            ? error.message
            : typeof error === 'object' &&
                error !== null &&
                'message' in error &&
                typeof (error as Record<string, unknown>).message === 'string'
              ? ((error as Record<string, unknown>).message as string)
              : String(error)
        log.error(`[MODEL] Failed to get vision provider for kb ${kbId}:`, error)

        if (!errMsg.includes('not set') && !errMsg.includes('not found')) {
        }
        throw error
      }
    },
    { ttl: 1000 * 60 }
  )
}

export async function getRerankProvider(kbId: number) {
  try {
    const db = getDatabase()
    const rs = await db.execute('SELECT * FROM knowledge_base WHERE id = ?', [kbId])

    if (!rs.rows[0]) {
      const error = new Error(`Knowledge base ${kbId} not found`)
      log.error(`[MODEL] Knowledge base not found: ${kbId}`)
      throw error
    }

    const rerankModel = (rs.rows[0].rerank_model as string | undefined) || getDefaultRerankModelString(getSettings())
    if (!rerankModel) {
      return null
    }

    const parsed = parseKnowledgeBaseModelString(rerankModel)
    if (!parsed) {
      const error = new Error(`Invalid rerank model format: ${rerankModel}`)
      log.error(`[MODEL] Invalid rerank model format: ${rerankModel}`)

      throw error
    }

    const { providerId, modelId } = parsed
    const sessionSettings = getMergedSettings(providerId, modelId)
    const { providerSetting, formattedApiHost } = getProviderSettings(sessionSettings, getSettings())

    let apiHost = formattedApiHost
    let token = resolveEffectiveApiKey(providerSetting, 'desktop')
    if (providerId === 'chatbox-ai') {
      apiHost = getChatboxAPIOrigin()
      token = store.get('settings.licenseKey')
    }

    const client = createRerankClient({
      apiHost,
      token,
      fetch: createFetchWithProxy(providerSetting.useProxy, await createModelDependencies()),
    })
    return { client, modelId }
  } catch (error: unknown) {
    const errMsg =
      error instanceof Error
        ? error.message
        : typeof error === 'object' &&
            error !== null &&
            'message' in error &&
            typeof (error as Record<string, unknown>).message === 'string'
          ? ((error as Record<string, unknown>).message as string)
          : String(error)
    log.error(`[MODEL] Failed to get rerank provider for kb ${kbId}:`, error)

    if (!errMsg.includes('not set') && !errMsg.includes('not found')) {
    }
    throw error
  }
}
