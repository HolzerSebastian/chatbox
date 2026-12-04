// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { type ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { useRemoteCopilotsByCursor } from './useCopilots'

const list = vi.hoisted(() => vi.fn().mockResolvedValue({ data: [], next_cursor: undefined }))
vi.mock('@/packages/remote', () => ({ listCopilotsByCursor: list }))
vi.mock('@/stores/settingsStore', () => ({ useLanguage: () => 'en' }))
vi.mock('@/stores/copilotStore', () => ({}))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('keeps home-page recommendations offline until the user browses the remote catalog', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { rerender } = renderHook(({ enabled }) => useRemoteCopilotsByCursor({ limit: 10 }, enabled), {
    wrapper,
    initialProps: { enabled: false },
  })
  await act(async () => {
    client.getQueryCache().onFocus()
    client.getQueryCache().onOnline()
  })
  expect(list).not.toHaveBeenCalled()
  rerender({ enabled: true })
  await waitFor(() => expect(list).toHaveBeenCalledOnce())
  await act(async () => {
    await client.invalidateQueries({ refetchType: 'none' })
    client.getQueryCache().onFocus()
    client.getQueryCache().onOnline()
  })
  expect(list).toHaveBeenCalledOnce()
  cleanup()
  client.clear()
})
