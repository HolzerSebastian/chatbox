import { expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ app: { getPath: () => '/local-unused' } }))
import { syncBuiltinSkills } from './builtin-sync'

it('never fetches a built-in skill manifest or schedules refreshes', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  vi.useFakeTimers()
  try {
    expect(await syncBuiltinSkills('en')).toBe(false)
    expect(await syncBuiltinSkills('de')).toBe(false)
    expect(request).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
