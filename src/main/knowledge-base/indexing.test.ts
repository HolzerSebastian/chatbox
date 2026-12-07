import fs from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({
  directory: `${require('node:os').tmpdir()}/kb-indexing-${process.pid}-${Date.now()}`,
  content: 'Reference procedures and retrieval details.\n'.repeat(100),
  embed: vi.fn(async ({ values }: { values: string[] }) => ({ embeddings: values.map(() => [1, 0]), warnings: [] })),
  rerank: vi.fn(),
}))
vi.mock('electron', () => ({ app: { getPath: () => state.directory } }))
vi.mock('../store-node', () => ({ getSettings: () => ({}) }))
vi.mock('../util', () => ({ getLogger: () => ({ debug() {}, info() {}, warn() {}, error() {} }) }))
vi.mock('./parsers', () => ({
  parseFileWithRouter: async () => ({ content: state.content, parserUsed: 'local' }),
  getEffectiveParserConfig: () => ({ type: 'local' }),
}))
vi.mock('./model-providers', () => ({
  getEmbeddingProvider: async () => embeddingModel,
  getRerankProvider: state.rerank,
}))
const embeddingModel = {
  specificationVersion: 'v4',
  modelId: 'test',
  provider: 'test',
  maxEmbeddingsPerCall: 50,
  supportsParallelCalls: true,
  doEmbed: state.embed,
} as never
let db: typeof import('./db')
let worker: typeof import('./file-loaders')
beforeAll(async () => {
  fs.mkdirSync(state.directory, { recursive: true })
  db = await import('./db')
  worker = await import('./file-loaders')
  const { configureIndexingModel } = await import('../rag-indexing')
  configureIndexingModel(embeddingModel, {
    providerId: 'custom',
    apiHost: 'https://gateway.test/openai',
    settings: { model: 'test' },
  })
  await db.initializeDatabase()
  await db
    .getDatabase()
    .execute("INSERT INTO knowledge_base (id, name, embedding_model) VALUES (1, 'test', 'custom:test')")
})
afterAll(() => {
  db?.getDatabase().close()
})
async function createFile(status = 'processing') {
  const result = await db.getDatabase().execute({
    sql: 'INSERT INTO kb_file (kb_id, filename, filepath, mime_type, status) VALUES (?, ?, ?, ?, ?)',
    args: [1, 'reference.txt', 'fixture.txt', 'text/plain', status],
  })
  return Number(result.lastInsertRowid)
}
const processTestFile = (fileId: number) =>
  worker.processFileWithMastra('fixture.txt', { fileId, filename: 'reference.txt', mimeType: 'text/plain' }, 1, {
    type: 'local',
  })

test('indexes one real batch without a dimension probe, caches repeated documents, and never reranks', async () => {
  const first = await createFile()
  await processTestFile(first)
  const row = (await db.getDatabase().execute('SELECT * FROM kb_file WHERE id = ?', [first])).rows[0]
  expect(row.status).toBe('done')
  expect(row.chunk_count).toBe(row.total_chunks)
  expect(Number(row.total_chunks)).toBeGreaterThan(1)
  expect(state.embed).toHaveBeenCalledTimes(1)
  const second = await createFile()
  await processTestFile(second)
  expect(state.embed).toHaveBeenCalledTimes(1)
  expect(state.rerank).not.toHaveBeenCalled()
  const results = await db.getVectorStore().query({ indexName: 'kb_1', queryVector: [1, 0], topK: 20 })
  expect(results.some((result) => result.metadata?.fileId === first)).toBe(true)
  expect(results.some((result) => result.metadata?.fileId === second)).toBe(true)

  // Simulate an interrupted checkpoint after vector commit, including a legacy
  // random-ID row. Resume must replace those rows without growing the index.
  const count = Number((await db.getDatabase().execute('SELECT COUNT(*) AS count FROM kb_1')).rows[0].count)
  await db.getVectorStore().upsert({
    indexName: 'kb_1',
    ids: ['legacy-random-id'],
    vectors: [[1, 0]],
    metadata: [{ fileId: first, chunkIndex: 0 }],
  })
  await db.getDatabase().execute("UPDATE kb_file SET chunk_count = 0, status = 'processing' WHERE id = ?", [first])
  await processTestFile(first)
  expect(Number((await db.getDatabase().execute('SELECT COUNT(*) AS count FROM kb_1')).rows[0].count)).toBe(count)
  expect(state.embed).toHaveBeenCalledTimes(1)
})

test('a paused file launches no embedding requests', async () => {
  const before = state.embed.mock.calls.length
  const id = await createFile('paused')
  await processTestFile(id)
  expect(state.embed).toHaveBeenCalledTimes(before)
  expect((await db.getDatabase().execute('SELECT status FROM kb_file WHERE id = ?', [id])).rows[0].status).toBe(
    'paused'
  )
})
