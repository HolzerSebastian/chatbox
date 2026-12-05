import http, { type Server } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCallbackServer } from './callback-server'

describe('OAuth loopback callback boundary', () => {
  let server: Server
  let callback: ReturnType<typeof createCallbackServer>
  let port: number
  const state = 'a'.repeat(64)

  beforeEach(async () => {
    const original = http.createServer
    vi.spyOn(http, 'createServer').mockImplementation((...args: Parameters<typeof original>) => {
      server = original(...args)
      return server
    })
    callback = createCallbackServer(0, { state, path: '/callback' })
    void callback.promise.catch(() => undefined)
    await once(server, 'listening')
    port = (server.address() as AddressInfo).port
  })

  afterEach(() => {
    callback.close()
    vi.restoreAllMocks()
  })

  const request = (path: string, options: { method?: string; headers?: Record<string, string> } = {}) =>
    new Promise<{ status: number; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path, ...options }, (res) => {
        res.resume()
        res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers }))
      })
      req.on('error', reject)
      req.end()
    })

  it.each([
    ['/callback?code=foreign', {}, 400],
    ['/callback?code=foreign&state=wrong', {}, 400],
    [`/callback?code=foreign&state=${state}&state=${state}`, {}, 400],
    [`/callback?code=one&code=two&state=${state}`, {}, 400],
    [`/callback?error=denied&state=wrong`, {}, 400],
    [`/auth/callback?code=foreign&state=${state}`, {}, 404],
    [`/callback?code=foreign&state=${state}`, { method: 'POST' }, 403],
    [`/callback?code=foreign&state=${state}`, { headers: { Host: 'attacker.example' } }, 403],
    [`/callback?code=foreign&state=${state}`, { headers: { Origin: 'https://attacker.example' } }, 403],
    [`http://attacker.example/callback?code=foreign&state=${state}`, {}, 403],
    [`/callback?state=${state}`, {}, 400],
  ])('rejects unsolicited requests without consuming the login: %s', async (path, options, status) => {
    expect((await request(path, options)).status).toBe(status)
    const response = await request(`/callback?code=wanted&state=${state}&iss=https%3A%2F%2Fissuer.example`)
    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.headers['referrer-policy']).toBe('no-referrer')
    await expect(callback.promise).resolves.toEqual({ code: 'wanted', state, iss: 'https://issuer.example' })
  })

  it('accepts an OAuth error only from the correlated flow', async () => {
    await request(`/callback?error=access_denied&state=${state}`)
    await expect(callback.promise).rejects.toThrow('OAuth error: access_denied')
  })

  it('rejects aborted login and closes the listener', async () => {
    callback.close()
    const controller = new AbortController()
    callback = createCallbackServer(0, { state, path: '/callback' }, controller.signal)
    void callback.promise.catch(() => undefined)
    await once(server, 'listening')
    controller.abort()
    await expect(callback.promise).rejects.toThrow('OAuth login aborted')
    expect(server.listening).toBe(false)
  })

  it('never binds an externally reachable address', () => {
    expect(() => createCallbackServer(0, { state, path: '/callback' }, undefined, '0.0.0.0')).toThrow(
      'Invalid OAuth callback configuration'
    )
  })
})
