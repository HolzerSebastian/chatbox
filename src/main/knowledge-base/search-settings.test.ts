import { beforeEach, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({
  settings: { rag: { rerankEnabled: true, recallTopK: 40, knowledgeBaseTopK: 3 } },
  query: vi.fn(),
  provider: vi.fn(),
  rerank: vi.fn(),
}))
vi.mock('../store-node', () => ({ getSettings: () => state.settings }))
vi.mock('../util', () => ({ getLogger: () => ({ debug() {}, warn() {}, error() {} }) }))
vi.mock('./db', () => ({ getVectorStore: () => ({ query: state.query }) }))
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
  expect(state.rerank).toHaveBeenCalledWith(expect.any(Array), 'query', expect.any(Object), { topK: 3 })
})

test('skips the rerank provider when disabled and caps vector results', async () => {
  state.settings.rag.rerankEnabled = false
  state.settings.rag.recallTopK = 1
  expect(await searchKnowledgeBase(1, 'query')).toHaveLength(3)
  expect(state.query).toHaveBeenCalledWith(expect.objectContaining({ topK: 3 }))
  expect(state.provider).not.toHaveBeenCalled()
})

test('caps fallback results when reranking fails', async () => {
  state.rerank.mockRejectedValue(new Error('Provider unavailable'))
  expect(await searchKnowledgeBase(1, 'query')).toHaveLength(3)
})
