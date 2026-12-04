import { expect, it, vi } from 'vitest'
import {
  getChatboxAPIOrigin,
  isChatboxAPI,
  reportChatboxAPINetworkError,
  startChatboxAPIOriginProbing,
  testApiOrigins,
} from './chatboxai_pool'

it('never discovers or probes remote origins, including after request failure', async () => {
  vi.useFakeTimers()
  const request = vi.fn()
  const storage = { get: vi.fn(), set: vi.fn() }
  try {
    const stop = startChatboxAPIOriginProbing({ fetch: request, storage })
    reportChatboxAPINetworkError()
    expect(await testApiOrigins()).toBeNull()
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)
    stop()
    expect(request).not.toHaveBeenCalled()
    expect(storage.get).not.toHaveBeenCalled()
    expect(storage.set).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})
it('recognizes only the configured service origin', () => {
  expect(isChatboxAPI(getChatboxAPIOrigin() + '/api/chat')).toBe(true)
  expect(isChatboxAPI('https://unexpected.example/api/chat')).toBe(false)
  expect(isChatboxAPI('invalid')).toBe(false)
})
