// @vitest-environment jsdom

import { expect, it, vi } from 'vitest'
import { initGoogleAnalyticsTracking } from './ga_init'
import { initJkTracking } from './jk_analytics_init'
import { initPlausibleTracking } from './plausible_init'
import { initSentry } from './sentry_init'
import { trackEvent } from '../utils/track'
import { trackingEvent } from '../packages/event'

it('never starts collectors, observers, timers or requests', async () => {
  const request = vi.fn(() => {
    throw new Error('unexpected request')
  })
  const subscribe = vi.fn()
  vi.stubGlobal('fetch', request)
  vi.useFakeTimers()
  try {
    await initGoogleAnalyticsTracking()
    await initJkTracking()
    await initPlausibleTracking(subscribe)
    expect(await initSentry()).toBe(false)
    trackEvent('generate', { sessionId: 'private' })
    trackingEvent('app_open')
    expect(subscribe).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
