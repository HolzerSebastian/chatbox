// @vitest-environment jsdom

import type { ProviderSettings } from '@shared/types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isChatboxAIModelLocked } from '@/components/ModelSelectorV2/chatboxCatalog'
import type { ChatboxAIModelList } from '@/packages/remote'
import useChatboxAIModels, { useRefreshChatboxAIModelsOnLicenseChange } from './useChatboxAIModels'

const mocks = vi.hoisted(() => ({
  getModelManifest: vi.fn(),
  getChatboxAIModelList: vi.fn(),
  setProviderSettings: vi.fn(),
  getLicenseDetailRealtime: vi.fn(),
  settings: { licenseKey: 'active-key' },
}))

vi.mock('@/packages/remote', () => ({
  getModelManifest: mocks.getModelManifest,
  getChatboxAIModelList: mocks.getChatboxAIModelList,
  getLicenseDetailRealtime: mocks.getLicenseDetailRealtime,
}))
vi.mock('@/stores/premiumActions', () => ({ useHasValidatedLicense: () => true }))
vi.mock('@/stores/settingsStore', () => ({
  useLanguage: () => 'en',
  useSettingsStore: (selector: (state: typeof mocks.settings) => unknown) => selector(mocks.settings),
  useProviderSettings: () => ({
    providerSettings: {} as ProviderSettings,
    setProviderSettings: mocks.setProviderSettings,
  }),
}))

type Detail = Parameters<typeof useRefreshChatboxAIModelsOnLicenseChange>[1]
const freeDetail: Detail = { name: 'Chatbox AI Free', plan: 'free' }
const proDetail: Detail = { name: 'Chatbox AI Pro', plan: 'pro' }
const queryKey = ['chatbox-ai-models', 'en', 'active-key']

function catalog(plan: string): ChatboxAIModelList {
  return {
    provider: { id: 'chatbox-ai', name: 'Chatbox AI' },
    license: { plan },
    groups: [{ id: 'advanced', modelIds: [] }],
    models: {},
    imageModels: [],
  }
}

let client: QueryClient
let serverPlan: string

function wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client }, children)
}

function mount(detail: Detail = freeDetail, licenseKey = 'active-key') {
  return renderHook(
    (props: { detail: Detail; licenseKey: string }) => {
      const models = useChatboxAIModels()
      useRefreshChatboxAIModelsOnLicenseChange(props.licenseKey, props.detail)
      return {
        ...models,
        locked: isChatboxAIModelLocked('advanced', models.chatboxAIModelList?.license),
      }
    },
    { wrapper, initialProps: { detail, licenseKey } }
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  serverPlan = 'free'
  mocks.settings.licenseKey = 'active-key'
  mocks.getModelManifest.mockResolvedValue({ models: [], imageModels: [] })
  mocks.getChatboxAIModelList.mockImplementation(async () => catalog(serverPlan))
})

afterEach(() => {
  cleanup()
  client.clear()
})

describe('on-demand Chatbox catalog', () => {
  it('makes no requests on mount, entitlement changes or app focus with saved credentials', async () => {
    const { rerender } = mount()
    rerender({ detail: proDetail, licenseKey: 'active-key' })
    await act(async () => client.getQueryCache().onFocus())
    expect(mocks.getModelManifest).not.toHaveBeenCalled()
    expect(mocks.getChatboxAIModelList).not.toHaveBeenCalled()
  })
  it('fetches prices and descriptions only after an explicit refresh', async () => {
    mocks.getChatboxAIModelList.mockResolvedValue({
      ...catalog('pro'),
      imageModels: [{ modelId: 'image', modelName: 'Image', description: 'Image model', points_per_image: 27000 }],
    })
    const { result } = mount()
    expect(mocks.getModelManifest).not.toHaveBeenCalled()
    await act(async () => {
      await result.current.refetch()
    })
    expect(mocks.getChatboxAIModelList).toHaveBeenCalledOnce()
    await waitFor(() =>
      expect(result.current.chatboxAIImageModels).toEqual([
        expect.objectContaining({ nickname: 'Image', description: 'Image model', pointsPerImage: 27000 }),
      ])
    )
  })
  it('marks changed entitlements stale without making a request, then supports explicit refresh', async () => {
    const { result, rerender } = mount()
    await act(async () => {
      await result.current.refetch()
    })
    const calls = mocks.getChatboxAIModelList.mock.calls.length
    serverPlan = 'pro'
    rerender({ detail: proDetail, licenseKey: 'active-key' })
    await act(async () => {})
    expect(mocks.getChatboxAIModelList).toHaveBeenCalledTimes(calls)
    await act(async () => {
      await result.current.refetch()
    })
    await waitFor(() => expect(result.current.chatboxAIModelList?.license.plan).toBe('pro'))
  })
  it('does not poll a catalog after a trial expires or refresh it on app focus', async () => {
    vi.useFakeTimers()
    try {
      mocks.getChatboxAIModelList.mockResolvedValue({
        ...catalog('lite'),
        license: { plan: 'lite', proTrial: { expiresAt: new Date(Date.now() + 100).toISOString() } },
      })
      const { result } = mount(null)
      await act(async () => {
        await result.current.refetch()
      })
      await act(async () => vi.advanceTimersByTimeAsync(60_000))
      await act(async () => client.getQueryCache().onFocus())
      expect(mocks.getChatboxAIModelList).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })
  it('reports an explicit refresh failure without retrying in the background', async () => {
    mocks.getModelManifest.mockRejectedValue(new Error('offline'))
    const { result } = mount()
    await act(async () => {
      await result.current.refetch()
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mocks.getModelManifest).toHaveBeenCalledOnce()
  })
})
