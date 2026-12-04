import { describe, expect, test } from 'vitest'
import { normalizeErrorForSentry } from './sentry_policy'

describe('local error normalization', () => {
  test('keeps real Error instances intact', () => {
    const error = new Error('boom')
    expect(normalizeErrorForSentry(error)).toBe(error)
  })
  test('keeps only allowlisted machine descriptors from provider objects', () => {
    const normalized = normalizeErrorForSentry({
      type: 'server_error',
      code: 'server_shutdown',
      statusCode: 503,
      message: 'private provider response containing a user prompt',
      apiKey: 'sk-private-secret',
      requestBody: { prompt: 'private prompt' },
    })

    expect(normalized).toBeInstanceOf(Error)
    expect(normalized.name).toBe('NonErrorException')
    expect(normalized.message).toBe(
      'Non-Error exception (object; type=server_error; code=server_shutdown; status_code=503)'
    )
    expect(normalized.message).not.toMatch(/private|prompt|secret|\[object Object\]/)
  })
  test('does not inspect the content of primitive throws', () => {
    expect(normalizeErrorForSentry('private user text').message).toBe('Non-Error exception (string)')
  })
  test('preserves finite primitive numbers as safe diagnostics', () => {
    expect(normalizeErrorForSentry(401).message).toBe('Non-Error exception (number; value=401)')
    expect(normalizeErrorForSentry(429).message).toBe('Non-Error exception (number; value=429)')
    expect(normalizeErrorForSentry(500).message).toBe('Non-Error exception (number; value=500)')
  })
  test('does not preserve non-finite primitive numbers', () => {
    expect(normalizeErrorForSentry(Number.NaN).message).toBe('Non-Error exception (number)')
    expect(normalizeErrorForSentry(Number.POSITIVE_INFINITY).message).toBe('Non-Error exception (number)')
    expect(normalizeErrorForSentry(Number.NEGATIVE_INFINITY).message).toBe('Non-Error exception (number)')
  })
})
