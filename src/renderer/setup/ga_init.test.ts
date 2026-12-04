// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { initGoogleAnalyticsTracking } from './ga_init'

it('leaves even a pre-existing Google collector untouched', async () => {
  const collector = vi.fn()
  vi.stubGlobal('gtag', collector)
  try {
    await initGoogleAnalyticsTracking()
    window.dispatchEvent(new Event('focus'))
    expect(collector).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
