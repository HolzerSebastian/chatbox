import { afterEach, expect, it, vi } from 'vitest'
const native = vi.hoisted(() => vi.fn().mockResolvedValue(new Response('response', { status: 422 })))
vi.mock('../utils/desktop-direct-request', () => ({ desktopDirectRequest: native }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  native.mockClear()
})
it('preserves requested HTTP bodies and upstream errors through native transport with browser security enabled', async () => {
  const fallback = vi.fn()
  const ipc = { invoke: vi.fn() }
  vi.stubGlobal('fetch', fallback)
  vi.stubGlobal('window', { electronAPI: ipc })
  await import('./desktop_fetch')
  const response = await fetch('https://provider.example/generate', {
    method: 'POST',
    headers: { Authorization: 'Bearer key' },
    body: 'requested input',
  })
  expect(response.status).toBe(422)
  expect(fallback).not.toHaveBeenCalled()
  expect(native).toHaveBeenCalledOnce()
  expect(native.mock.calls[0].slice(0, 3)).toEqual([ipc, 'https://provider.example/generate', 'POST'])
  expect(new TextDecoder().decode(native.mock.calls[0][4])).toBe('requested input')
  expect(native.mock.calls[0][3].get('authorization')).toBe('Bearer key')
})
it('does not send local data URLs through the HTTP bridge', async () => {
  const fallback = vi.fn().mockResolvedValue(new Response('local'))
  vi.stubGlobal('fetch', fallback)
  vi.stubGlobal('window', { electronAPI: { invoke: vi.fn() } })
  await import('./desktop_fetch')
  await fetch('data:text/plain,local')
  expect(native).not.toHaveBeenCalled()
  expect(fallback).toHaveBeenCalledOnce()
})
