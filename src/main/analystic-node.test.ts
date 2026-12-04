import { expect, it, vi } from 'vitest'
import { event } from './analystic-node'

it('never sends analytics events', async () => {
  const request = vi.fn(() => {
    throw new Error('unexpected network request')
  })
  vi.stubGlobal('fetch', request)
  try {
    await event('app_open', { session_id: 'private', chatbox_platform: 'win32' })
    expect(request).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
