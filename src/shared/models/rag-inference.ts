import type { EmbeddingModel } from 'ai'
import { CohereClient } from 'cohere-ai'
import type { ModelInterface } from './types'
import type { RerankClientLike } from './rerank'
import { DashScopeRerankClient, isDashScopeHost } from './dashscope-rerank-client'

export function getTextEmbeddingModel(model: ModelInterface): EmbeddingModel {
  const embedding = model.getTextEmbeddingModel?.({})
  if (!embedding) throw new Error(`Model ${model.modelId} does not support text embeddings`)
  return embedding
}

export function validateEmbeddingBatch(embeddings: number[][], count: number, dimension?: number): number {
  if (embeddings.length !== count) {
    throw new Error(`Embedding batch failed: expected ${count} vectors, got ${embeddings.length}`)
  }
  const expected = dimension ?? embeddings[0]?.length
  if (!expected) throw new Error('Embedding provider returned an empty vector')
  for (const vector of embeddings) {
    if (vector.length !== expected) throw new Error(`Embedding dimension changed from ${expected} to ${vector.length}`)
    if (!vector.every(Number.isFinite)) throw new Error('Embedding provider returned a non-finite vector')
  }
  return expected
}

// Keep the existing Cohere v1 / DashScope contracts for both testing and RAG.
export function createRerankClient(options: {
  apiHost: string
  token?: string
  fetch: typeof globalThis.fetch
}): RerankClientLike {
  return isDashScopeHost(options.apiHost)
    ? new DashScopeRerankClient(options)
    : new CohereClient({
        environment: options.apiHost.replace(/\/+$/, ''),
        token: options.token,
        fetch: options.fetch,
        timeoutInSeconds: 30,
        maxRetries: 0,
      })
}
