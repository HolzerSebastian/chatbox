import { describe, expect, it, vi } from 'vitest'

const transport = vi.hoisted(() => ({ fetch: vi.fn(async () => Response.json({ ok: true })) }))
vi.mock('electron', () => ({ app: { getVersion: () => 'test' }, net: { fetch: transport.fetch } }))
vi.mock('../kid-instructions', () => ({ instructionFiles: vi.fn() }))
vi.mock('../store-node', () => ({ getConfig: vi.fn(), getSettings: vi.fn() }))
vi.mock('./sentry', () => ({ sentry: {} }))

describe('main process model inference transport', () => {
  it('uses the desktop network session for indexing requests', async () => {
    const { createModelDependencies } = await import('./index')
    const dependencies = await createModelDependencies()
    const result = await dependencies.request.apiRequest({
      url: 'https://example.test/v1/embeddings',
      method: 'POST',
      headers: { Authorization: 'Bearer test' },
      body: '{}',
    })
    expect(result.status).toBe(200)
    expect(transport.fetch).toHaveBeenCalledWith(
      'https://example.test/v1/embeddings',
      expect.objectContaining({ method: 'POST', body: '{}' })
    )
  })
})
