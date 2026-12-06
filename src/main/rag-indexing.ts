import { createHash } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { setTimeout as delay } from 'node:timers/promises'
import type { Client } from '@libsql/client'
import { APICallError, type EmbeddingModel, embedMany } from 'ai'
import { validateEmbeddingBatch } from '../shared/models/rag-inference'
import { resolveRagSettings } from '../shared/types/settings'

type Policy = { maxItems: number; maxTokens: number; concurrency: number; cacheScope?: string }
const policies = new WeakMap<object, Policy>()
const ragSettingsReaders = new WeakMap<object, () => unknown>()

export function configureIndexingModel(
  model: EmbeddingModel,
  config: { providerId: string; apiHost?: string; settings: unknown; ragSettings?: () => unknown }
) {
  if (typeof model === 'string') return
  if (config.ragSettings) ragSettingsReaders.set(model, config.ragSettings)
  let host = ''
  try {
    host = new URL(config.apiHost ?? '').hostname
  } catch {}
  const openai = host === 'api.openai.com'
  const dashscope = /(^|\.)dashscope(?:-[a-z0-9-]+)?\.aliyuncs\.com$/.test(host)
  policies.set(model, {
    maxItems: dashscope ? 10 : openai ? 128 : 50,
    // UTF-8 byte count is a conservative token upper bound. No change to chunking.
    maxTokens: dashscope ? 16_384 : 65_536,
    concurrency: 2,
    cacheScope: createHash('sha256').update(JSON.stringify(config)).digest('hex'),
  })
}

export async function indexingPolicy(model: EmbeddingModel): Promise<Policy> {
  const policy = typeof model === 'string' ? undefined : policies.get(model)
  const cap = typeof model === 'string' ? undefined : await model.maxEmbeddingsPerCall
  const parallel = typeof model !== 'string' && (await model.supportsParallelCalls)
  const safeCap = typeof cap === 'number' && cap > 0 ? cap : 50
  const rag = resolveRagSettings(typeof model === 'string' ? undefined : ragSettingsReaders.get(model)?.())
  return {
    ...(policy ?? { maxItems: 50, maxTokens: 65_536, concurrency: 2 }),
    maxItems: Math.max(1, Math.floor(Math.min(rag.embeddingBatchSize || Infinity, policy?.maxItems ?? 50, safeCap))),
    concurrency: parallel && rag.parallelEmbedding ? rag.embeddingConcurrency || Number.MAX_SAFE_INTEGER : 1,
  }
}

let activeEmbeddingRequests = 0
const embeddingWaiters = new Set<() => void>()

/** A shared limit across indexing jobs; cancellation also wakes queued requests. */
async function withEmbeddingSlot<T>(limit: number, signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
  while (activeEmbeddingRequests >= limit) {
    await new Promise<void>((resolve) => {
      const wake = () => {
        embeddingWaiters.delete(wake)
        signal.removeEventListener('abort', wake)
        resolve()
      }
      embeddingWaiters.add(wake)
      signal.addEventListener('abort', wake, { once: true })
      if (signal.aborted) wake()
    })
    signal.throwIfAborted()
  }
  signal.throwIfAborted()
  activeEmbeddingRequests++
  try {
    return await operation()
  } finally {
    activeEmbeddingRequests--
    for (const wake of [...embeddingWaiters]) wake()
  }
}

export async function clearIndexingModelCache(model: EmbeddingModel, db: Client) {
  const scope = (await indexingPolicy(model)).cacheScope
  if (scope) await db.execute({ sql: 'DELETE FROM rag_embedding_cache WHERE key LIKE ?', args: [`${scope}:%`] })
}

export class IndexingMetrics {
  private started = performance.now()
  stages: Record<string, number> = {}
  totalChunks = 0
  requestCount = 0
  retryCount = 0
  cacheHits = 0
  duplicateInputs = 0
  batchSizes: number[] = []
  requestLatenciesMs: number[] = []
  concurrency = 1
  async measure<T>(stage: string, operation: () => Promise<T>): Promise<T> {
    const start = performance.now()
    try {
      return await operation()
    } finally {
      this.stages[stage] = (this.stages[stage] ?? 0) + performance.now() - start
    }
  }
  report(context: Record<string, unknown>, outcome: string) {
    console.info('[RAG] Indexing performance', {
      ...context,
      outcome,
      totalChunks: this.totalChunks,
      requestCount: this.requestCount,
      retryCount: this.retryCount,
      batchSizes: this.batchSizes,
      concurrency: this.concurrency,
      cacheHits: this.cacheHits,
      duplicateInputs: this.duplicateInputs,
      requestLatenciesMs: this.requestLatenciesMs,
      stagesMs: this.stages,
      totalMs: performance.now() - this.started,
    })
  }
}

function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new Error('Indexing canceled'))
    if (signal.aborted) {
      operation.catch(() => undefined)
      abort()
      return
    }
    signal.addEventListener('abort', abort, { once: true })
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

/** KB indexing keeps network/5xx retries disabled to avoid repeating billable
 * requests; an explicit rate-limit rejection can safely follow Retry-After. */
export async function embedIndexingValues(
  model: EmbeddingModel,
  values: string[],
  signal: AbortSignal,
  metrics: IndexingMetrics
) {
  const deadline = Date.now() + 60_000
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new Error('Embedding request timed out after 60 seconds')
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(remaining)])
    try {
      const result = await abortable(
        embedMany({ model, values, maxRetries: 0, maxParallelCalls: 1, abortSignal: requestSignal }),
        requestSignal
      )
      return result.embeddings
    } catch (error) {
      if (signal.aborted || attempt >= 2 || !APICallError.isInstance(error) || error.statusCode !== 429) throw error
      const header = error.responseHeaders?.['retry-after']
      const requestedDelay = header
        ? Number.isFinite(Number(header))
          ? Number(header) * 1000
          : Date.parse(header) - Date.now()
        : 0
      const wait = Math.max(1000 * (attempt + 1), requestedDelay || 0)
      if (Date.now() + wait >= deadline) throw error
      await delay(wait, undefined, { signal })
      metrics.requestCount++
      metrics.retryCount++
      metrics.batchSizes.push(values.length)
    }
  }
}

export function planEmbeddingBatches(values: string[], policy: Policy) {
  const batches: Array<{ start: number; values: string[] }> = []
  let start = 0,
    tokens = 0
  for (let i = 0; i < values.length; i++) {
    const upperBound = Buffer.byteLength(values[i], 'utf8')
    if (i > start && (i - start >= policy.maxItems || tokens + upperBound > policy.maxTokens)) {
      batches.push({ start, values: values.slice(start, i) })
      start = i
      tokens = 0
    }
    tokens += upperBound
  }
  if (start < values.length) batches.push({ start, values: values.slice(start) })
  return batches
}

function cachedVector(value: unknown): number[] {
  // Read legacy JSON too. Float32 is exactly the precision used by vector32().
  if (typeof value === 'string') return JSON.parse(value) as number[]
  if (value instanceof ArrayBuffer && value.byteLength % 4 === 0) return Array.from(new Float32Array(value))
  if (ArrayBuffer.isView(value) && value.byteLength % 4 === 0) {
    const copy = new Uint8Array(value.byteLength)
    copy.set(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))
    return Array.from(new Float32Array(copy.buffer))
  }
  throw new Error('Invalid cached embedding')
}

/** Bounded request windows, ordered durable commits: checkpoints remain contiguous. */
export async function indexEmbeddingBatches(options: {
  model: EmbeddingModel
  values: string[]
  db: Client
  metrics: IndexingMetrics
  embed(values: string[], signal: AbortSignal): Promise<number[][]>
  checkActive(): Promise<void>
  initialize(dimension: number): Promise<void>
  store(start: number, vectors: number[][]): Promise<void>
  dimension?: number
}) {
  const { metrics, db } = options
  const policy = await indexingPolicy(options.model)
  const batches = planEmbeddingBatches(options.values, policy)
  metrics.concurrency = policy.concurrency
  const controller = new AbortController()
  const memory = new Map<string, Promise<number[]>>()
  const keyFor = (value: string) => `${policy.cacheScope}:${createHash('sha256').update(value).digest('hex')}`
  if (policy.cacheScope) {
    await db.execute(`CREATE TABLE IF NOT EXISTS rag_embedding_cache (
      key TEXT PRIMARY KEY, vector BLOB NOT NULL, created_at INTEGER NOT NULL)`)
    // Bounded persistent cache. Expired entries never take part in lookup.
    await db.execute('DELETE FROM rag_embedding_cache WHERE created_at < ?', [Date.now() - 30 * 86400_000])
    await db.execute(`DELETE FROM rag_embedding_cache WHERE key IN
      (SELECT key FROM rag_embedding_cache ORDER BY created_at DESC LIMIT -1 OFFSET 10000)`)
  }
  let dimension = options.dimension
  let initialized = false
  let canceled: unknown
  // Abort pending HTTP when canceled; one inexpensive DB status poll per 500 ms.
  let checking = false
  const timer = globalThis.setInterval(() => {
    if (checking) return
    checking = true
    options
      .checkActive()
      .catch((error) => {
        canceled = error
        controller.abort(error)
      })
      .finally(() => {
        checking = false
      })
  }, 500)
  const embedBatch = async (values: string[]) => {
    await options.checkActive()
    const unique = [...new Set(values)]
    metrics.duplicateInputs += values.length - unique.length
    const missing: string[] = []
    const cached = new Map<string, number[]>()
    if (policy.cacheScope) {
      await metrics.measure('cacheRead', async () => {
        const keys = unique.map(keyFor)
        const result = await db.execute({
          sql: `SELECT key, vector FROM rag_embedding_cache WHERE key IN (${keys.map(() => '?').join(',')})`,
          args: keys,
        })
        for (const row of result.rows) {
          try {
            const vector = cachedVector(row.vector)
            validateEmbeddingBatch([vector], 1, dimension)
            cached.set(String(row.key), vector)
          } catch {
            /* Corrupt/incompatible cache entries are recomputed. */
          }
        }
      })
    }
    for (const value of unique) {
      const hit = cached.get(keyFor(value))
      if (hit) {
        memory.set(value, Promise.resolve(hit))
        metrics.cacheHits++
      } else if (!memory.has(value)) missing.push(value)
      else metrics.duplicateInputs++
    }
    if (missing.length) {
      const request = (async () => {
        metrics.requestCount++
        metrics.batchSizes.push(missing.length)
        const start = performance.now()
        try {
          const vectors = await withEmbeddingSlot(policy.concurrency, controller.signal, () =>
            abortable(options.embed(missing, controller.signal), controller.signal)
          )
          validateEmbeddingBatch(vectors, missing.length, dimension)
          if (policy.cacheScope && !controller.signal.aborted) {
            await metrics.measure('cacheWrite', () =>
              db.batch(
                vectors.map((vector, index) => ({
                  sql: 'INSERT OR REPLACE INTO rag_embedding_cache (key, vector, created_at) VALUES (?, ?, ?)',
                  args: [keyFor(missing[index]), new Uint8Array(Float32Array.from(vector).buffer), Date.now()],
                })),
                'write'
              )
            )
          }
          return vectors
        } finally {
          metrics.requestLatenciesMs.push(performance.now() - start)
        }
      })()
      missing.forEach((value, index) =>
        memory.set(
          value,
          request.then((vectors) => vectors[index])
        )
      )
    }
    return Promise.all(values.map((value) => memory.get(value)!))
  }
  try {
    for (let offset = 0; offset < batches.length; offset += policy.concurrency) {
      const window = batches.slice(offset, offset + policy.concurrency)
      const results = await metrics.measure('embedding', () =>
        Promise.allSettled(
          window.map((batch) =>
            embedBatch(batch.values).catch((error) => {
              controller.abort(error)
              throw error
            })
          )
        )
      )
      if (canceled) throw canceled
      for (let i = 0; i < results.length; i++) {
        const result = results[i]
        if (result.status === 'rejected') throw result.reason
        await options.checkActive()
        const actual = validateEmbeddingBatch(result.value, window[i].values.length, dimension)
        if (dimension === undefined) dimension = actual
        await metrics.measure('vectorStorage', async () => {
          if (!initialized) {
            await options.initialize(dimension!)
            initialized = true
          }
          await options.store(window[i].start, result.value)
        })
      }
      // Keep deduplication memory bounded; persistent cache covers older batches.
      while (memory.size > 1024) memory.delete(memory.keys().next().value!)
    }
  } finally {
    controller.abort()
    globalThis.clearInterval(timer)
    // Every per-value promise is observed, including after a failed request.
    await Promise.allSettled(memory.values())
    if (policy.cacheScope) {
      await metrics
        .measure('cacheMaintenance', () =>
          db.execute(`DELETE FROM rag_embedding_cache WHERE key IN
        (SELECT key FROM rag_embedding_cache ORDER BY created_at DESC LIMIT -1 OFFSET 10000)`)
        )
        .catch(() => undefined)
    }
  }
}
