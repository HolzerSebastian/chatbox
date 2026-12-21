import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ModelDependencies } from '../../shared/types/adapters'

const state = vi.hoisted(() => ({
  dir: require('node:path').join(require('node:os').tmpdir(), `chatbox-rag-inference-${process.pid}-${Date.now()}`),
  handlers: new Map<string, (...args: any[]) => Promise<any>>(),
  content: '',
  requests: [] as { model: string; count: number }[],
  settings: {
    rag: undefined as unknown,
    defaultEmbeddingModel: { provider: 'custom-rag-test', model: 'exact.embedding:id' },
    customProviders: [{ id: 'custom-rag-test', isCustom: true, name: 'Test', type: 'openai' }],
    providers: {
      'custom-rag-test': {
        apiHost: 'https://example.test/openai',
        apiKey: 'secret',
        models: [{ modelId: 'exact.embedding:id', type: 'embedding' }],
      },
    },
  },
}))

vi.mock('electron', () => ({
  app: { getPath: () => state.dir },
  ipcMain: { handle: (name: string, fn: any) => state.handlers.set(name, fn) },
}))
vi.mock('../store-node', () => ({
  getSettings: () => state.settings,
  getStoreBlob: () => state.content,
  store: { get: () => undefined },
}))
vi.mock('../util', () => ({ getLogger: () => ({ info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('../adapters', () => ({
  createModel: async (settings: any) => {
    const { getModel } = await import('../../shared/providers')
    return getModel(settings, state.settings as never, {} as never, dependencies)
  },
  createModelDependencies: async () => dependencies,
}))

const dependencies = {
  request: {
    apiRequest: async (request: any) => {
      expect(request.url).toBe('https://example.test/openai/v1/embeddings')
      expect(new Headers(request.headers).get('authorization')).toBe('Bearer secret')
      const body = JSON.parse(request.body)
      state.requests.push({ model: body.model, count: body.input.length })
      return Response.json({
        data: body.input.map((_: string, index: number) => ({ index, embedding: Array(1536).fill(0.1) })),
      })
    },
  },
} as unknown as ModelDependencies

let db: typeof import('./db')
let worker: typeof import('./file-loaders')

beforeAll(async () => {
  db = await import('./db')
  await db.initializeDatabase()
  worker = await import('./file-loaders')
  const { registerSessionAttachmentRagHandlers } = await import('./ipc-handlers')
  registerSessionAttachmentRagHandlers()
})

afterAll(() => {
  db.getDatabase().close()
  try {
    fs.rmSync(state.dir, { recursive: true, force: true })
  } catch (error) {
    // Windows libSQL native handles can remain locked until the test worker exits.
    if (process.platform !== 'win32' || (error as NodeJS.ErrnoException).code !== 'EBUSY') throw error
  }
})

describe('document embedding and retrieval through the configured provider', () => {
  it('uses configured embedding batches and hybrid retrieval without an explicit query plan', async () => {
    state.settings.rag = {
      embeddingBatchSize: 2,
      embeddingConcurrency: 1,
      hybridSearch: true,
      enrichHybridSearch: false,
      recallTopK: 3,
      attachmentTopK: 2,
      rerankEnabled: false,
    }
    state.content = 'Details for protocol ABC-42.\n'.repeat(100)
    state.requests.length = 0
    try {
      const id = await db.createSessionAttachment({
        sessionId: 'configured',
        messageId: 'configured',
        attachmentStorageKey: 'configured',
        filename: 'configured.txt',
        mimeType: 'text/plain',
        fileSize: state.content.length,
        tokenEstimate: 1000,
        parserType: 'local',
      })
      await worker.processPendingAttachmentsOnce()
      expect(state.requests.length).toBeGreaterThan(0)
      expect(state.requests.every((request) => request.count <= 2)).toBe(true)
      const hybrid = vi.spyOn(db.getVectorStore(), 'hybridQuery')
      const hits = await state.handlers.get('session-attachment-rag:query')!(null, {
        attachmentIds: [id],
        query: 'ABC-42',
      })
      expect(hybrid).toHaveBeenCalledWith(expect.objectContaining({ topK: 3, queryText: 'ABC-42' }), false)
      expect(hits.length).toBeGreaterThan(0)
      expect(hits.length).toBeLessThanOrEqual(2)
      hybrid.mockRestore()
    } finally {
      state.settings.rag = undefined
    }
  }, 60000)
  for (const [filename, size] of [
    ['rag-small.txt', 218],
    ['rag-test-2.txt', 278920],
    ['rag-test-3.txt', 698920],
  ] as const) {
    it(`indexes and retrieves ${filename} with 1536-dimensional vectors`, async () => {
      const fixtureDir = process.env.CHATBOX_RAG_FIXTURE_DIR
      state.content = fixtureDir
        ? fs.readFileSync(path.join(fixtureDir, filename), 'utf8')
        : 'Document retrieval regression text.\n'.repeat(Math.ceil(size / 36)).slice(0, size)
      state.requests.length = 0
      const id = await db.createSessionAttachment({
        sessionId: filename,
        messageId: filename,
        attachmentStorageKey: filename,
        filename,
        mimeType: 'text/plain',
        fileSize: size,
        tokenEstimate: Math.ceil(size / 4),
        parserType: 'local',
      })
      await worker.processPendingAttachmentsOnce()
      const record = await db.getSessionAttachment(id)
      expect(record).toMatchObject({
        status: 'ready',
        embeddingModel: 'custom-rag-test:exact.embedding:id',
        embeddingDimension: 1536,
      })
      expect(record!.embeddedChunks).toBe(record!.totalChunks)
      expect(state.requests[0].model).toBe('exact.embedding:id')
      if (size <= 218) expect(state.requests[0].count).toBe(1)
      if (size > 218) expect(state.requests.some((r) => r.count > 1)).toBe(true)
      expect(state.requests.every((r) => r.model === 'exact.embedding:id' && r.count <= 50)).toBe(true)
      const previousDefault = state.settings.defaultEmbeddingModel.model
      state.settings.defaultEmbeddingModel.model = 'different-default-model'
      try {
        const hits = await state.handlers.get('session-attachment-rag:query')!(null, {
          attachmentIds: [id],
          query: 'Retrieve document details',
        })
        expect(hits.length).toBeGreaterThan(0)
        expect(hits[0].attachmentId).toBe(id)
        expect(state.requests.at(-1)!.model).toBe('exact.embedding:id')
        const selectedModel = state.settings.defaultEmbeddingModel.model
        const requestCount = state.requests.length
        state.settings.defaultEmbeddingModel.model = ''
        try {
          expect(
            await state.handlers.get('session-attachment-rag:query')!(null, {
              attachmentIds: [id],
              query: 'details',
              plan: { rerank: { enabled: true, model: 'custom-rag-test:rerank' } },
            })
          ).toEqual([])
          expect(state.requests).toHaveLength(requestCount)
        } finally {
          state.settings.defaultEmbeddingModel.model = selectedModel
        }
        const parents = await db.readSessionAttachmentParents([hits[0].parentId], [id])
        expect(parents.length).toBe(1)
        expect(String(parents[0].text).length).toBeGreaterThan(0)
      } finally {
        state.settings.defaultEmbeddingModel.model = previousDefault
      }
      console.info('[RAG test]', {
        filename,
        bytes: size,
        chunks: record!.totalChunks,
        dimension: record!.embeddingDimension,
      })
    }, 60000)
  }
})
