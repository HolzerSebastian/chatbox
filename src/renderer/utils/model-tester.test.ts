import { afterEach, describe, expect, it, vi } from 'vitest'
import { testModelCapabilities } from './model-tester'
import type { Config, Settings } from '@shared/types'
import type { ModelDependencies } from '@shared/types/adapters'

const providerId = 'custom-test'
const modelId = 'exact.model:id'
const settings = {
  customProviders: [{ id: providerId, name: 'Test', isCustom: true, type: 'openai', defaultSettings: {} }],
  providers: {
    [providerId]: {
      apiHost: 'https://example.test/desktop',
      apiKey: 'test-secret',
      models: [{ modelId, type: 'embedding' }],
    },
  },
} as unknown as Settings

afterEach(() => vi.unstubAllGlobals())

describe('model testing inference contracts', () => {
  it.each(['/openai', '/openai/v1', '/desktop', '/desktop/v1'])(
    'constructs embedding endpoints for base %s',
    async (base) => {
      const configured = structuredClone(settings)
      configured.providers![providerId].apiHost = `https://example.test${base}`
      const apiRequest = vi.fn(async (request) => {
        expect(request.url).toBe(`https://example.test${base.replace(/\/v1$/, '')}/v1/embeddings`)
        return Response.json({ data: JSON.parse(request.body).input.map(() => ({ embedding: [0.1, 0.2] })) })
      })
      const state = await testModelCapabilities({
        providerId,
        modelId,
        settings: configured,
        configs: {} as Config,
        dependencies: { request: { apiRequest } } as unknown as ModelDependencies,
      })
      expect(state.basicTest?.status).toBe('success')
    }
  )

  it('preserves chat model testing through chat completions', async () => {
    const apiRequest = vi.fn(async (request) => {
      expect(request.url).toBe('https://example.test/desktop/v1/chat/completions')
      return Response.json({
        id: 'test',
        model: modelId,
        choices: [{ index: 0, message: { role: 'assistant', content: 'Hi' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      })
    })
    const state = await testModelCapabilities({
      providerId,
      modelId,
      modelType: 'chat',
      settings: { ...settings, stream: false },
      configs: {} as Config,
      dependencies: { request: { apiRequest }, storage: {} } as unknown as ModelDependencies,
    })
    expect(state.basicTest?.status).toBe('success')
    expect(state.visionTest?.status).toBe('success')
    expect(state.toolTest?.status).toBe('success')
    expect(apiRequest).toHaveBeenCalledTimes(3)
  })

  it('uses embeddings for single and batch tests with the exact configured ID, key and base URL', async () => {
    const globalFetch = vi.fn(() => {
      throw new Error('must use request adapter')
    })
    vi.stubGlobal('fetch', globalFetch)
    const apiRequest = vi.fn(async (request) => {
      expect(request.url).toBe('https://example.test/desktop/v1/embeddings')
      expect(new Headers(request.headers).get('authorization')).toBe('Bearer test-secret')
      const body = JSON.parse(request.body)
      expect(body.model).toBe(modelId)
      expect(body.encoding_format).toBe('float')
      return Response.json({
        data: body.input.map((_: string, index: number) => ({ index, embedding: Array(1536).fill(0.1) })),
      })
    })
    const state = await testModelCapabilities({
      providerId,
      modelId,
      settings,
      configs: {} as Config,
      dependencies: { request: { apiRequest } } as unknown as ModelDependencies,
    })
    expect(state).toEqual({ testing: false, basicTest: { status: 'success' } })
    expect(apiRequest).toHaveBeenCalledTimes(2)
    expect(JSON.parse(apiRequest.mock.calls[0][0].body).input).toHaveLength(1)
    expect(JSON.parse(apiRequest.mock.calls[1][0].body).input).toHaveLength(2)
    expect(globalFetch).not.toHaveBeenCalled()
  })

  it('tests an unsaved rerank type through the native Cohere v1 endpoint', async () => {
    const apiRequest = vi.fn(async (request) => {
      expect(request.url).toBe('https://example.test/desktop/v1/rerank')
      expect(new Headers(request.headers).get('authorization')).toBe('Bearer test-secret')
      expect(JSON.parse(request.body)).toMatchObject({ model: modelId, top_n: 2, documents: expect.any(Array) })
      return Response.json({
        id: 'response',
        results: [
          { index: 0, relevance_score: 0.9 },
          { index: 1, relevance_score: 0.1 },
        ],
      })
    })
    const state = await testModelCapabilities({
      providerId,
      modelId,
      modelType: 'rerank',
      settings,
      configs: {} as Config,
      dependencies: { request: { apiRequest } } as unknown as ModelDependencies,
    })
    expect(state).toEqual({ testing: false, basicTest: { status: 'success' } })
    expect(apiRequest).toHaveBeenCalledTimes(1)
  })

  it('exposes HTTP diagnostics without echoing the provider response', async () => {
    const state = await testModelCapabilities({
      providerId,
      modelId,
      settings,
      configs: {} as Config,
      dependencies: {
        request: {
          apiRequest: async () =>
            Response.json({ error: { message: 'private document test-secret' } }, { status: 400 }),
        },
      } as unknown as ModelDependencies,
    })
    expect(state.basicTest?.error).toContain('HTTP 400')
    expect(state.basicTest?.error).toContain('model ID')
    expect(state.basicTest?.error).not.toMatch(/private|test-secret/)
  })

  it('rejects batch vectors in a different embedding space', async () => {
    let count = 0
    const apiRequest = vi.fn(async (request) =>
      Response.json({
        data: JSON.parse(request.body).input.map(() => ({ embedding: Array(++count === 1 ? 1536 : 2).fill(1) })),
      })
    )
    const state = await testModelCapabilities({
      providerId,
      modelId,
      settings,
      configs: {} as Config,
      dependencies: { request: { apiRequest } } as unknown as ModelDependencies,
    })
    expect(state.basicTest?.error).toContain('dimension changed')
  })
})
