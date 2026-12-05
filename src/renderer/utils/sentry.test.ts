import { beforeEach, describe, expect, test, vi } from 'vitest'
import { reportError } from './sentry'

const { captureException, setExtra, setTag } = vi.hoisted(() => ({
  captureException: vi.fn(),
  setExtra: vi.fn(),
  setTag: vi.fn(),
}))

vi.mock('@sentry/react', () => ({
  captureException,
  withScope: (callback: (scope: { setExtra: typeof setExtra; setTag: typeof setTag }) => void) =>
    callback({ setExtra, setTag }),
}))

describe('reportError', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('does not collect exceptions, classification or context', () => {
    const error = new Error('boom')

    reportError(error, {
      domain: 'session',
      extras: { retryCount: 2 },
      handled: false,
      operation: 'generation',
      priority: 'high',
      tags: { provider: 'openai' },
    })

    expect(captureException).not.toHaveBeenCalled()
    expect(setTag).not.toHaveBeenCalled()
    expect(setExtra).not.toHaveBeenCalled()
  })

  test('does not report non-Error values at startup', () => {
    reportError('failed', { domain: 'application', operation: 'startup' })

    expect(captureException).not.toHaveBeenCalled()
  })

  test('does not forward fields from provider error objects', () => {
    reportError(
      {
        type: 'server_error',
        code: 'server_shutdown',
        message: 'private provider response',
        apiKey: 'sk-private-secret',
      },
      { domain: 'ai-generation', operation: 'send_message' }
    )

    expect(captureException).not.toHaveBeenCalled()
    expect(setExtra).not.toHaveBeenCalled()
  })
})
