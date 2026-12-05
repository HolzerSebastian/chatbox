import { expect, it, vi } from 'vitest'
import { DisabledReportingAdapter } from '@shared/utils/disabled-reporting'

it('never executes capture scopes or exports an error envelope', () => {
  const adapter = new DisabledReportingAdapter()
  const scope = vi.fn()
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  try {
    adapter.withScope(scope)
    adapter.captureException(new Error('private conversation'))
    expect(scope).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
