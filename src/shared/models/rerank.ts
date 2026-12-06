import type { QueryResult } from '@mastra/core/vector'
import type { RerankerFunctionOptions, RerankResult } from '@mastra/rag/dist/rerank'

/**
 * Minimal contract shared by the Cohere SDK client and the DashScope rerank client.
 * Both expose a `rerank()` method returning `{ results: [{ index, relevanceScore }] }`.
 */
export interface RerankClientLike {
  rerank(args: { query: string; documents: string[]; model: string; topN?: number }): Promise<{
    results: Array<{ index: number; relevanceScore: number }>
  }>
}

// Takes in a list of results from a vector store and reranks them based on the
// configured rerank provider (Cohere-compatible API or Alibaba Cloud DashScope).
export async function rerank(
  results: QueryResult[],
  query: string,
  model: {
    client: RerankClientLike
    modelId: string
  },
  options: RerankerFunctionOptions & { batchSize?: number }
): Promise<RerankResult[]> {
  const { topK = 5 } = options

  // Extract text content from results for reranking
  const candidates = results.filter(
    (result) => typeof result?.metadata?.text === 'string' && result.metadata.text.length > 0
  )
  const documents = candidates.map((result) => result.metadata!.text as string)

  if (documents.length === 0) {
    return []
  }

  const batchSize = Math.max(1, Math.min(options.batchSize || documents.length, documents.length))
  const rerankResults: RerankResult[] = []
  for (let offset = 0; offset < documents.length; offset += batchSize) {
    const batch = documents.slice(offset, offset + batchSize)
    const response = await model.client.rerank({
      query,
      documents: batch,
      model: model.modelId,
      topN: Math.min(topK, batch.length),
    })
    if (!Array.isArray(response.results) || response.results.length === 0) {
      throw new Error('Rerank provider returned no results array. Check the native rerank API contract.')
    }
    const seen = new Set<number>()

    // Map rerank results back to original QueryResult format
    rerankResults.push(
      ...response.results.map((rerankItem) => {
        if (
          !Number.isInteger(rerankItem.index) ||
          rerankItem.index < 0 ||
          rerankItem.index >= batch.length ||
          !Number.isFinite(rerankItem.relevanceScore) ||
          seen.has(rerankItem.index)
        ) {
          throw new Error('Rerank provider returned an invalid document index or relevance score')
        }
        seen.add(rerankItem.index)
        const originalResult = candidates[offset + rerankItem.index]

        return {
          result: originalResult,
          score: rerankItem.relevanceScore,
          details: {
            semantic: rerankItem.relevanceScore,
            vector: originalResult.score,
            position: offset + rerankItem.index,
            rerankIndex: offset + rerankItem.index,
          },
        }
      })
    )
  }

  return rerankResults.sort((a, b) => b.score - a.score).slice(0, topK)
}
