import { expect, it, vi } from 'vitest'
import { createStartupDiagnostic } from './diagnostics'
import { reportStartupFailure } from './reporting'

it('does not send startup diagnostics or claim a remote report ID', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  try {
    await expect(
      reportStartupFailure('private-session', createStartupDiagnostic(new Error('database is locked'), 'read'))
    ).resolves.toBeUndefined()
    expect(request).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
