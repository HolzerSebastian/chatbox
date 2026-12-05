import { beforeEach, describe, expect, test, vi } from 'vitest'

const createEmbeddingProviderFromModelStringMock = vi.fn()
const getSettingsMock = vi.fn()
const storeGetMock = vi.fn()
const apiRequestMock = vi.fn()

vi.mock('../adapters', () => ({
  createModelDependencies: async () => ({ request: { apiRequest: apiRequestMock } }),
}))

vi.mock('../knowledge-base/model-providers', () => ({
  createEmbeddingProviderFromModelString: createEmbeddingProviderFromModelStringMock,
}))

vi.mock('../store-node', () => ({
  getSettings: getSettingsMock,
  store: {
    get: storeGetMock,
  },
}))

vi.mock('../adapters/sentry', () => ({
  sentry: {
    withScope: vi.fn(),
    captureException: vi.fn(),
  },
}))

describe('session attachment RAG model providers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createEmbeddingProviderFromModelStringMock.mockResolvedValue({ provider: 'embedding-provider' })
    getSettingsMock.mockReturnValue({
      defaultEmbeddingModel: {
        provider: 'openai',
        model: 'text-embedding-3-large',
      },
    })
    storeGetMock.mockImplementation((key: string) => (key === 'settings.licenseKey' ? 'license-key' : undefined))
  })

  test('uses manual default embedding model before license default model', async () => {
    const { getSessionAttachmentEmbeddingProviderWithResolution } = await import('./model-providers')

    const resolution = await getSessionAttachmentEmbeddingProviderWithResolution()

    expect(createEmbeddingProviderFromModelStringMock).toHaveBeenCalledWith('openai:text-embedding-3-large')
    expect(resolution).toMatchObject({
      modelString: 'openai:text-embedding-3-large',
      source: 'default-embedding-model',
    })
  })

  test('falls back to the existing license model only when no default is configured', async () => {
    getSettingsMock.mockReturnValue({})
    const { getSessionAttachmentEmbeddingProviderWithResolution } = await import('./model-providers')
    expect(await getSessionAttachmentEmbeddingProviderWithResolution()).toMatchObject({ source: 'chatbox-ai-license' })
    expect(createEmbeddingProviderFromModelStringMock).toHaveBeenCalledWith('chatbox-ai:text-embedding-3-small')
  })

  test('rejects missing configuration before inference', async () => {
    getSettingsMock.mockReturnValue({})
    storeGetMock.mockReturnValue(undefined)
    const { getSessionAttachmentEmbeddingProviderWithResolution } = await import('./model-providers')
    await expect(getSessionAttachmentEmbeddingProviderWithResolution()).rejects.toThrow('model not set')
    expect(createEmbeddingProviderFromModelStringMock).not.toHaveBeenCalled()
  })

  test('resolves the latest rerank URL and key without caching stale credentials', async () => {
    const settings = {
      customProviders: [{ id: 'custom-rerank', isCustom: true, type: 'openai', name: 'Test' }],
      providers: { 'custom-rerank': { apiHost: 'https://example.test/openai', apiKey: 'first-key' } },
    }
    getSettingsMock.mockReturnValue(settings)
    apiRequestMock.mockResolvedValue(Response.json({ results: [{ index: 0, relevance_score: 0.8 }] }))
    const { getSessionAttachmentRerankProvider } = await import('./model-providers')
    await (await getSessionAttachmentRerankProvider('custom-rerank:exact:model'))!.client.rerank({
      query: 'q',
      documents: ['d'],
      model: 'exact:model',
    })
    expect(apiRequestMock.mock.calls[0][0].url).toBe('https://example.test/openai/v1/rerank')
    settings.providers['custom-rerank'] = { apiHost: 'https://example.test/desktop/v1', apiKey: 'updated-key' }
    apiRequestMock.mockResolvedValue(Response.json({ results: [{ index: 0, relevance_score: 0.8 }] }))
    await (await getSessionAttachmentRerankProvider('custom-rerank:exact:model'))!.client.rerank({
      query: 'q',
      documents: ['d'],
      model: 'exact:model',
    })
    expect(apiRequestMock.mock.calls[1][0].url).toBe('https://example.test/desktop/v1/rerank')
    expect(new Headers(apiRequestMock.mock.calls[1][0].headers).get('authorization')).toBe('Bearer updated-key')
    expect(JSON.parse(apiRequestMock.mock.calls[1][0].body).model).toBe('exact:model')
  })
})
