import { beforeEach, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({
  settings: { rag: { rerankEnabled: true, recallTopK: 40, knowledgeBaseTopK: 3 } as unknown },
  hybrid: vi.fn(),
  query: vi.fn(),
  provider: vi.fn(),
  rerank: vi.fn(),
}))
vi.mock('../store-node', () => ({ getSettings: () => state.settings }))
vi.mock('../util', () => ({ getLogger: () => ({ debug() {}, warn() {}, error() {} }) }))
vi.mock('./db', () => ({ getVectorStore: () => ({ query: state.query, hybridQuery: state.hybrid }) }))
vi.mock('./model-providers', () => ({ getEmbeddingProvider: () => ({}), getRerankProvider: state.provider }))
vi.mock('ai', () => ({ embedMany: async () => ({ embeddings: [[1, 0]] }) }))
vi.mock('../../shared/models/rerank', () => ({ rerank: state.rerank }))

import { searchKnowledgeBase } from './file-loaders'

beforeEach(() => {
  vi.clearAllMocks()
  state.settings.rag = { rerankEnabled: true, recallTopK: 40, knowledgeBaseTopK: 3 }
  state.query.mockResolvedValue(
    Array.from({ length: 8 }, (_, id) => ({ id: String(id), score: 1, metadata: { text: `Passage ${id}` } }))
  )
  state.provider.mockResolvedValue({ client: {}, modelId: 'rerank' })
  state.rerank.mockResolvedValue([])
})

test('uses configured recall and rerank result counts', async () => {
  await searchKnowledgeBase(1, 'query')
  expect(state.query).toHaveBeenCalledWith(expect.objectContaining({ topK: 40 }))
  expect(state.rerank).toHaveBeenCalledWith(expect.any(Array), 'query', expect.any(Object), { topK: 3, batchSize: 0 })
})

test('skips the rerank provider when disabled and caps vector results', async () => {
  state.settings.rag = { rerankEnabled: false, recallTopK: 1, knowledgeBaseTopK: 3 }
  expect(await searchKnowledgeBase(1, 'query')).toHaveLength(3)
  expect(state.query).toHaveBeenCalledWith(expect.objectContaining({ topK: 3 }))
  expect(state.provider).not.toHaveBeenCalled()
})

test('caps fallback results when reranking fails', async () => {
  state.rerank.mockRejectedValue(new Error('Provider unavailable'))
  expect(await searchKnowledgeBase(1, 'query')).toHaveLength(3)
})

test('uses runtime defaults when settings are absent', async () => {
  state.settings.rag = undefined
  state.provider.mockResolvedValue(undefined)
  expect(await searchKnowledgeBase(1, 'query')).toHaveLength(5)
  expect(state.query).toHaveBeenCalledWith(expect.objectContaining({ topK: 20 }))
})

test('routes hybrid search and ranking batches through the configured controls', async () => {
  state.settings.rag = {
    hybridSearch: true,
    enrichHybridSearch: false,
    recallTopK: 30,
    knowledgeBaseTopK: 4,
    rerankBatchSize: 2,
  }
  state.hybrid.mockResolvedValue([{ id: 'keyword', score: 0.03, metadata: { text: 'exact keyword match' } }])
  await searchKnowledgeBase(1, 'keyword')
  expect(state.hybrid).toHaveBeenCalledWith(expect.objectContaining({ queryText: 'keyword', topK: 30 }), false)
  expect(state.query).not.toHaveBeenCalled()
  expect(state.rerank).toHaveBeenCalledWith(expect.any(Array), 'keyword', expect.any(Object), { topK: 4, batchSize: 2 })
})
