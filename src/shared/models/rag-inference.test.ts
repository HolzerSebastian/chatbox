import { describe, expect, it } from 'vitest'
import { createRerankClient, getTextEmbeddingModel, validateEmbeddingBatch } from './rag-inference'
import { inferenceErrorMessage } from './inference-diagnostics'
import { rerank } from './rerank'

describe('RAG inference validation', () => {
  it('rejects unavailable embedding adapters and malformed vectors', () => {
    expect(() => getTextEmbeddingModel({ modelId: 'chat-only' } as never)).toThrow('does not support text embeddings')
    expect(() => getTextEmbeddingModel({ modelId: 'chat-only', getTextEmbeddingModel: () => null } as never)).toThrow(
      'does not support text embeddings'
    )
    expect(() => validateEmbeddingBatch([], 1)).toThrow('expected 1')
    expect(() => validateEmbeddingBatch([[]], 1)).toThrow('empty vector')
    expect(() => validateEmbeddingBatch([[NaN]], 1)).toThrow('non-finite')
    expect(() => validateEmbeddingBatch([[Infinity]], 1)).toThrow('non-finite')
    expect(() => validateEmbeddingBatch([[1, 2]], 1, 1536)).toThrow('dimension changed')
  })

  it.each(['/openai', '/openai/v1', '/desktop', '/desktop/v1/'])(
    'preserves base paths for Cohere rerank: %s',
    async (base) => {
      const client = createRerankClient({
        apiHost: `https://example.test${base}`,
        token: 'secret',
        fetch: async (url, init) => {
          expect(String(url)).toBe(`https://example.test${base.replace(/\/v1\/?$/, '')}/v1/rerank`)
          expect(new Headers(init?.headers).get('authorization')).toBe('Bearer secret')
          expect(JSON.parse(init!.body as string)).toEqual({
            model: 'exact:reranker',
            query: 'query',
            documents: ['doc'],
            top_n: 1,
          })
          return Response.json({ results: [{ index: 0, relevance_score: 0.8 }] })
        },
      })
      expect(
        (await client.rerank({ model: 'exact:reranker', query: 'query', documents: ['doc'], topN: 1 })).results[0]
          .relevanceScore
      ).toBe(0.8)
    }
  )

  it('maps rerank indexes to filtered candidates and rejects invalid results', async () => {
    const results = [
      { id: 'empty', score: 1, metadata: {} },
      { id: 'text', score: 0.5, metadata: { text: 'doc' } },
    ]
    const client = { rerank: async () => ({ results: [{ index: 0, relevanceScore: 0.8 }] }) }
    expect((await rerank(results, 'query', { client, modelId: 'reranker' }, {}))[0].result.id).toBe('text')
    client.rerank = async () => ({ results: [{ index: 3, relevanceScore: 0.8 }] })
    await expect(rerank(results, 'query', { client, modelId: 'reranker' }, {})).rejects.toThrow(
      'invalid document index'
    )
  })

  it('ranks batches with local indices, merges their scores and keeps the best results', async () => {
    const results = [0, 1, 2, 3, 4].map((id) => ({ id: String(id), score: 0.5, metadata: { text: String(id) } }))
    const calls: string[][] = []
    const client = {
      rerank: async ({ documents }: { documents: string[] }) => {
        calls.push(documents)
        return { results: documents.map((text, index) => ({ index, relevanceScore: Number(text) / 10 })) }
      },
    }
    const ranked = await rerank(results, 'query', { client, modelId: 'rerank' }, { topK: 2, batchSize: 2 })
    expect(calls).toEqual([['0', '1'], ['2', '3'], ['4']])
    expect(ranked.map((hit) => hit.result.id)).toEqual(['4', '3'])
  })

  it('reports nested TLS errors and HTTP errors without SDK payloads', () => {
    expect(
      inferenceErrorMessage(
        Object.assign(new TypeError('fetch failed'), { cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } })
      )
    ).toContain('certificate')
    expect(inferenceErrorMessage({ statusCode: 401, responseBody: 'private secret' })).toContain('API key')
    expect(inferenceErrorMessage({ statusCode: 401, responseBody: 'private secret' })).not.toContain('private secret')
  })

  it('rejects HTTP 200 rerank error objects instead of treating them as successful tests', async () => {
    const client = createRerankClient({
      apiHost: 'https://example.test',
      token: 'secret',
      fetch: async () => Response.json({ error: 'provider error' }),
    })
    await expect(
      rerank([{ id: '0', score: 1, metadata: { text: 'document' } }], 'query', { client, modelId: 'reranker' }, {})
    ).rejects.toThrow('no results array')
  })
})
