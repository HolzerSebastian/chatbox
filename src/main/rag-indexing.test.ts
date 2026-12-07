import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createClient } from '@libsql/client'
import { LibSQLVector } from '@mastra/libsql'
import { afterEach, expect, test, vi } from 'vitest'
import {
  clearIndexingModelCache,
  configureIndexingModel,
  indexEmbeddingBatches,
  indexingPolicy,
  IndexingMetrics,
  planEmbeddingBatches,
} from './rag-indexing'
import { IndexingVectorStore } from './rag-indexing-vector-store'

const directories: string[] = []
function database() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rag-indexing-'))
  directories.push(directory)
  return createClient({ url: `file:${path.join(directory, 'test.db')}` })
}
function model(settings: unknown = {}, parallel = true, cap: number | Promise<number> = 2048) {
  const model = {
    modelId: 'embedding',
    provider: 'test',
    supportsParallelCalls: Promise.resolve(parallel),
    maxEmbeddingsPerCall: cap,
  } as never
  configureIndexingModel(model, { providerId: 'custom', apiHost: 'https://gateway.test/openai', settings })
  return model
}
afterEach(() => {
  vi.useRealTimers()
  for (const directory of directories.splice(0)) {
    try {
      fs.rmSync(directory, { recursive: true, force: true })
    } catch (error) {
      if (process.platform !== 'win32' || (error as NodeJS.ErrnoException).code !== 'EBUSY') throw error
    }
  }
})

test('respects asynchronous SDK limits, parallel support, and UTF-8 token upper bounds', async () => {
  const policy = await indexingPolicy(model({}, false, Promise.resolve(2)))
  expect(policy).toMatchObject({ maxItems: 2, concurrency: 1 })
  expect(
    planEmbeddingBatches(['汉字', '汉字', 'abc'], { ...policy, maxItems: 10, maxTokens: 8 }).map(
      (batch) => batch.values.length
    )
  ).toEqual([1, 1, 1])
  const dashscope = model()
  configureIndexingModel(dashscope, {
    providerId: 'custom',
    apiHost: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    settings: {},
  })
  // International and regional DashScope endpoints share the ten-input limit.
  expect((await indexingPolicy(dashscope)).maxItems).toBe(10)
})

test('limits requests to two and commits checkpoints in input order when responses arrive out of order', async () => {
  const db = database()
  let active = 0,
    peak = 0
  const committed: number[] = []
  const metrics = new IndexingMetrics()
  await indexEmbeddingBatches({
    db,
    model: model({}, true, 2),
    metrics,
    values: ['a', 'b', 'c', 'd', 'e'],
    checkActive: async () => {},
    initialize: async () => {},
    embed: async (values) => {
      peak = Math.max(peak, ++active)
      await new Promise((resolve) => setTimeout(resolve, values[0] === 'a' ? 30 : 1))
      active--
      return values.map(() => [1, 0])
    },
    store: async (start) => {
      committed.push(start)
    },
  })
  expect(peak).toBe(2)
  expect(committed).toEqual([0, 2, 4])
  expect(metrics.requestCount).toBe(3)
  db.close()
})

test('uses configured batch sizes, current settings and provider ceilings', async () => {
  const embedding = model({}, true, 20)
  const settings = { embeddingBatchSize: 3, parallelEmbedding: true, embeddingConcurrency: 4 }
  configureIndexingModel(embedding, { providerId: 'custom', settings: {}, ragSettings: () => settings })
  expect(await indexingPolicy(embedding)).toMatchObject({ maxItems: 3, concurrency: 4 })
  settings.embeddingBatchSize = 100
  expect((await indexingPolicy(embedding)).maxItems).toBe(20)
  settings.parallelEmbedding = false
  expect((await indexingPolicy(embedding)).concurrency).toBe(1)
  settings.parallelEmbedding = true
  settings.embeddingConcurrency = 0
  expect((await indexingPolicy(embedding)).concurrency).toBe(Number.MAX_SAFE_INTEGER)
})

test.each([false, true])('processes sequentially or without an app concurrency cap (parallel=%s)', async (parallel) => {
  const db = database()
  const embedding = model({}, true, 1)
  configureIndexingModel(embedding, {
    providerId: 'custom',
    settings: {},
    ragSettings: () => ({ parallelEmbedding: parallel, embeddingConcurrency: 0 }),
  })
  let active = 0,
    peak = 0
  const order: number[] = []
  await indexEmbeddingBatches({
    db,
    model: embedding,
    values: ['one', 'two', 'three'],
    metrics: new IndexingMetrics(),
    checkActive: async () => {},
    initialize: async () => {},
    embed: async (values) => {
      peak = Math.max(peak, ++active)
      await new Promise((resolve) => setTimeout(resolve, 10))
      active--
      return values.map(() => [1, 0])
    },
    store: async (start) => {
      order.push(start)
    },
  })
  expect(peak).toBe(parallel ? 3 : 1)
  expect(order).toEqual([0, 1, 2])
  db.close()
})

test('shares the configured request limit across document indexing jobs', async () => {
  const databases = [database(), database()]
  const embedding = model({}, true, 1)
  configureIndexingModel(embedding, {
    providerId: 'custom',
    settings: {},
    ragSettings: () => ({ embeddingConcurrency: 3 }),
  })
  let active = 0,
    peak = 0
  await Promise.all(
    databases.map((db, job) =>
      indexEmbeddingBatches({
        db,
        model: embedding,
        values: [`${job}-one`, `${job}-two`, `${job}-three`],
        metrics: new IndexingMetrics(),
        checkActive: async () => {},
        initialize: async () => {},
        store: async () => {},
        embed: async (values) => {
          peak = Math.max(peak, ++active)
          await new Promise((resolve) => setTimeout(resolve, 10))
          active--
          return values.map(() => [1, 0])
        },
      })
    )
  )
  expect(peak).toBe(3)
  databases.forEach((db) => db.close())
})

test('reuses persisted embeddings across client/model instances and invalidates changed configuration and text', async () => {
  let db = database()
  const url = `file:${path.join(directories.at(-1)!, 'test.db')}`
  const embed = vi.fn(async (values: string[]) => values.map(() => [1, 0]))
  const run = (settings: unknown, values = ['same filename\nsame text', 'same filename\nsame text']) =>
    indexEmbeddingBatches({
      db,
      model: model(settings),
      values,
      metrics: new IndexingMetrics(),
      embed,
      checkActive: async () => {},
      initialize: async () => {},
      store: async () => {},
    })
  await run({ dimension: 2 })
  expect(embed).toHaveBeenCalledTimes(1)
  expect(embed.mock.calls[0][0]).toHaveLength(1)
  db.close()
  db = createClient({ url })
  await run({ dimension: 2 })
  expect(embed).toHaveBeenCalledTimes(1)
  await run({ dimension: 3 })
  await run({ dimension: 3 }, ['different filename\nsame text'])
  expect(embed).toHaveBeenCalledTimes(3)
  await clearIndexingModelCache(model({ dimension: 3 }), db)
  await run({ dimension: 3 })
  expect(embed).toHaveBeenCalledTimes(4)
  await run({ dimension: 2 })
  expect(embed).toHaveBeenCalledTimes(4)
  db.close()
})

test('aborts in-flight requests on cancellation, even if a transport ignores the signal', async () => {
  vi.useFakeTimers()
  const db = database()
  let canceled = false
  let signal: AbortSignal | undefined
  const store = vi.fn()
  const result = indexEmbeddingBatches({
    db,
    model: model(),
    metrics: new IndexingMetrics(),
    values: ['text'],
    checkActive: async () => {
      if (canceled) throw new Error('canceled by user')
    },
    initialize: async () => {},
    store,
    embed: async (_values, requestSignal) => {
      signal = requestSignal
      return new Promise(() => {})
    },
  }).catch((error) => error)
  await vi.advanceTimersByTimeAsync(1)
  canceled = true
  await vi.advanceTimersByTimeAsync(500)
  expect((await result).message).toBe('canceled by user')
  expect(signal?.aborted).toBe(true)
  expect(store).not.toHaveBeenCalled()
  db.close()
})

test('failure cancels a sibling request and does not advance past the failed batch', async () => {
  const db = database()
  const store = vi.fn()
  await expect(
    indexEmbeddingBatches({
      db,
      model: model({}, true, 1),
      metrics: new IndexingMetrics(),
      values: ['first', 'second'],
      checkActive: async () => {},
      initialize: async () => {},
      store,
      embed: async (values) => {
        if (values[0] === 'first') throw new Error('provider failure')
        return new Promise(() => {})
      },
    })
  ).rejects.toThrow('provider failure')
  expect(store).not.toHaveBeenCalled()
  db.close()
})

test('removes only the unused ANN index and preserves exact retrieval and idempotent vector writes', async () => {
  const db = database()
  const url = `file:${path.join(directories.at(-1)!, 'test.db')}`
  const old = new LibSQLVector({ connectionUrl: url })
  await old.createIndex({ indexName: 'sa_1', dimension: 2 })
  const vectors = [
    [1, 0],
    [0, 1],
    [0.5, 0.5],
  ]
  await old.upsert({
    indexName: 'sa_1',
    ids: ['a', 'b', 'c'],
    vectors,
    metadata: [{ text: 'a' }, { text: 'b' }, { text: 'c' }],
  })
  const before = await old.query({ indexName: 'sa_1', queryVector: [1, 0], topK: 3 })
  const optimized = new IndexingVectorStore({ connectionUrl: url })
  await optimized.createIndex({ indexName: 'sa_1', dimension: 2 })
  await expect(optimized.createIndex({ indexName: 'sa_1', dimension: 3 })).rejects.toThrow('dimension mismatch')
  await expect(optimized.upsert({ indexName: 'sa_1', vectors: [[1, 0, 0]] })).rejects.toThrow('dimension changed')
  expect((await db.execute("SELECT name FROM sqlite_master WHERE name = 'sa_1_vector_idx'")).rows).toHaveLength(0)
  expect(await optimized.query({ indexName: 'sa_1', queryVector: [1, 0], topK: 3 })).toEqual(before)
  await optimized.upsert({
    indexName: 'sa_1',
    ids: ['a', 'b', 'c'],
    vectors,
    metadata: [{ text: 'a' }, { text: 'b' }, { text: 'c' }],
  })
  expect((await db.execute('SELECT COUNT(*) AS count FROM sa_1')).rows[0].count).toBe(3)
  expect(await optimized.query({ indexName: 'sa_1', queryVector: [1, 0], topK: 3 })).toEqual(before)
  ;(old as unknown as { turso: ReturnType<typeof createClient> }).turso.close()
  ;(optimized as unknown as { turso: ReturnType<typeof createClient> }).turso.close()
  db.close()
})
