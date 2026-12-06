import { createClient } from '@libsql/client'
import { expect, test, vi } from 'vitest'
import { IndexingVectorStore } from './rag-indexing-vector-store'
import { combineSearchResults, keywordTerms } from './rag-hybrid-search'

test('combines ranks, deduplicates matches and applies a query-wide candidate limit', () => {
  const first = { id: 'semantic', score: 0.99, metadata: { text: 'similar' } }
  const second = { id: 'exact', score: 3, metadata: { text: 'exact words' } }
  expect(combineSearchResults([first, second], [second], 1)[0].id).toBe('exact')
  expect(combineSearchResults([first], [], 1)[0].score).toBeCloseTo(1 / 61)
  expect(keywordTerms("specific-code specific-code 'OR' --")).toContain('specific-code')
})

test('keyword search finds passages outside semantic results and enrichment adds filename matches', async () => {
  const client = createClient({ url: ':memory:' })
  const store = new IndexingVectorStore({ connectionUrl: ':memory:' })
  const internals = store as unknown as { turso: typeof client }
  internals.turso.close()
  internals.turso = client
  await client.execute('CREATE TABLE kb_1 (vector_id TEXT, metadata TEXT)')
  await client.batch([
    {
      sql: 'INSERT INTO kb_1 VALUES (?, ?)',
      args: ['word', JSON.stringify({ text: 'Zebra protocol', filename: 'manual' })],
    },
    {
      sql: 'INSERT INTO kb_1 VALUES (?, ?)',
      args: ['filename', JSON.stringify({ text: 'Unrelated passage', filename: 'Zebra.txt' })],
    },
    { sql: 'INSERT INTO kb_1 VALUES (?, ?)', args: ['semantic', JSON.stringify({ text: 'Similar meaning' })] },
  ])
  vi.spyOn(store, 'query').mockResolvedValue([{ id: 'semantic', score: 0.95, metadata: { text: 'Similar meaning' } }])
  const params = { indexName: 'kb_1', queryVector: [1, 0], queryText: 'Zebra', topK: 3 }
  const plain = await store.hybridQuery(params, false)
  expect(plain.map((hit) => hit.id)).toContain('word')
  expect(plain.map((hit) => hit.id)).not.toContain('filename')
  const enriched = await store.hybridQuery(params, true)
  expect(enriched.map((hit) => hit.id)).toContain('filename')
  expect(await store.hybridQuery({ ...params, queryText: "' OR 1=1 --" }, true)).toHaveLength(1)
  await expect(store.hybridQuery({ ...params, indexName: 'kb_1; DROP TABLE kb_1' }, true)).rejects.toThrow(
    'Invalid RAG index name'
  )
  client.close()
})
