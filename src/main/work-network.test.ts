import { createServer } from 'node:http'
import { describe, expect, test, vi } from 'vitest'

const { readPolicy } = vi.hoisted(() => ({ readPolicy: vi.fn() }))
vi.mock('./sandbox/mxc', () => ({ readWindowsManagedWorkPolicy: readPolicy }))
vi.mock('./work-mode-policy', () => ({ readUnixManagedWorkPolicy: readPolicy }))

import { DEFAULT_MANAGED_WORK_POLICY } from '../shared/work-mode-policy'
import { authorizeNetworkDestination, fetchApprovedWorkUrl, isPublicAddress, WorkUrlApprovals } from './work-network'

describe('managed Work Mode network destinations', () => {
  test('URL approvals cannot cross concurrent chats/calls or consume the intended invocation token', () => {
    const approvals = new WorkUrlApprovals(),
      invocation = { url: 'http://127.0.0.1:1234/fixture?a=1', sessionId: 'chat', toolCallId: 'intended' }
    const token = approvals.issue(1, invocation)
    for (const changed of [
      { sessionId: 'other' },
      { toolCallId: 'other' },
      { url: 'http://127.0.0.1:1234/fixture?a=2' },
    ])
      expect(() => approvals.consume(1, { ...invocation, ...changed, token })).toThrow('fresh full-URL')
    expect(() => approvals.consume(2, { ...invocation, token })).toThrow('fresh full-URL')
    expect(approvals.consume(1, { ...invocation, token })).toBe(invocation.url)
    expect(() => approvals.consume(1, { ...invocation, token })).toThrow('fresh full-URL')
  })
  test('Internet and Localhost allows only loopback exceptions and checks every DNS answer', () => {
    const policy = { ...DEFAULT_MANAGED_WORK_POLICY, networkMode: 'internet_and_localhost' as const }
    for (const address of ['127.0.0.1', '127.0.0.2', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1'])
      expect(() => authorizeNetworkDestination(new URL('http://localhost:8080'), [address], policy)).not.toThrow()
    expect(() => authorizeNetworkDestination(new URL('https://public.test'), ['8.8.8.8'], policy)).not.toThrow()
    for (const addresses of [['192.168.1.1'], ['169.254.1.1'], ['::ffff:192.168.1.1'], ['127.0.0.1', '192.168.1.1']])
      expect(() => authorizeNetworkDestination(new URL('http://localhost'), addresses, policy)).toThrow('blocked')
    expect(() =>
      authorizeNetworkDestination(new URL('http://localhost'), ['127.0.0.1'], DEFAULT_MANAGED_WORK_POLICY)
    ).toThrow('blocked')
  })
  test('broker pins an essential local endpoint, preserves binary bytes, and does not follow redirects', async () => {
    let redirectedCalls = 0
    const redirected = createServer((_request, response) => {
      redirectedCalls++
      response.end('unexpected')
    })
    await new Promise<void>((resolve) => redirected.listen(0, '127.0.0.1', resolve))
    const redirectedAddress = redirected.address() as { port: number }
    const server = createServer((request, response) => {
      expect(request.headers.cookie).toBeUndefined()
      expect(request.headers.authorization).toBeUndefined()
      if (request.url === '/redirect') {
        response.writeHead(302, { Location: `http://127.0.0.1:${redirectedAddress.port}/other` })
        response.end()
        return
      }
      response.setHeader('Content-Type', 'application/octet-stream')
      response.end(Buffer.from([255, 0, 128]))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address() as { port: number }
    const root = `http://127.0.0.1:${address.port}`
    readPolicy.mockReturnValue({
      ...DEFAULT_MANAGED_WORK_POLICY,
      essentialServices: [{ host: '127.0.0.1', port: address.port, protocol: 'http', addresses: ['127.0.0.1'] }],
    })
    try {
      await expect(fetchApprovedWorkUrl(root)).resolves.toMatchObject({ status: 200, base64: '/wCA', content: '' })
      await expect(fetchApprovedWorkUrl(`${root}/redirect`)).resolves.toMatchObject({
        status: 302,
        redirect: `http://127.0.0.1:${redirectedAddress.port}/other`,
      })
      expect(redirectedCalls).toBe(0)
      await expect(fetchApprovedWorkUrl(`http://127.0.0.1:${redirectedAddress.port}`)).rejects.toThrow('blocked')
      readPolicy.mockReturnValue({ ...DEFAULT_MANAGED_WORK_POLICY, networkMode: 'internet_and_localhost' })
      await expect(fetchApprovedWorkUrl(root)).resolves.toMatchObject({ status: 200, base64: '/wCA' })
    } finally {
      server.closeAllConnections()
      redirected.closeAllConnections()
      await Promise.all([
        new Promise<void>((resolve) => server.close(() => resolve())),
        new Promise<void>((resolve) => redirected.close(() => resolve())),
      ])
    }
  })
  test.runIf(process.env.RUN_WORK_MODE_NETWORK_TESTS === '1')(
    'fetches a real public website in Internet Only',
    async () => {
      readPolicy.mockReturnValue(DEFAULT_MANAGED_WORK_POLICY)
      const response = await fetchApprovedWorkUrl('https://example.com/')
      expect(response.status).toBe(200)
      expect(response.content).toContain('Example Domain')
    },
    40_000
  )
  test.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.1.1',
    '192.168.1.1',
    '169.254.1.1',
    '100.64.1.1',
    '0.0.0.0',
    '::1',
    'fe80::1',
    'fc00::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '2002:7f00:1::',
    '2001:db8::1',
  ])('rejects non-public destination %s', (address) => expect(isPublicAddress(address)).toBe(false))
  test('permits public IPs and essential endpoints in every mode, scopes additional endpoints', () => {
    expect(isPublicAddress('8.8.8.8')).toBe(true)
    expect(isPublicAddress('2606:4700:4700::1111')).toBe(true)
    const essential = { host: 'model.example.test', port: 443, protocol: 'https' as const }
    const additional = { host: 'internal.example.test', port: 8443, protocol: 'https' as const }
    for (const networkMode of ['internet_only', 'whitelisted_internal', 'unrestricted'] as const) {
      const policy = {
        ...DEFAULT_MANAGED_WORK_POLICY,
        networkMode,
        essentialServices: [essential],
        internalServices: [additional],
      }
      expect(() =>
        authorizeNetworkDestination(new URL('https://model.example.test'), ['10.0.0.2'], policy)
      ).not.toThrow()
      const attempt = () =>
        authorizeNetworkDestination(new URL('https://internal.example.test:8443'), ['10.0.0.3'], policy)
      if (networkMode === 'internet_only') expect(attempt).toThrow('blocked')
      else expect(attempt).not.toThrow()
    }
  })
  test('checks every DNS answer, credentials and administrator-declared internal public addresses', () => {
    expect(() =>
      authorizeNetworkDestination(new URL('https://public.test'), ['8.8.8.8', '127.0.0.1'], DEFAULT_MANAGED_WORK_POLICY)
    ).toThrow('blocked')
    expect(() =>
      authorizeNetworkDestination(new URL('https://user:pass@public.test'), ['8.8.8.8'], DEFAULT_MANAGED_WORK_POLICY)
    ).toThrow('credential')
    expect(() =>
      authorizeNetworkDestination(new URL('https://internal.test'), ['8.8.8.8'], {
        ...DEFAULT_MANAGED_WORK_POLICY,
        internalServices: [{ host: 'internal.test', port: 443, protocol: 'https' }],
      })
    ).toThrow('blocked')
  })
  test('essential services on public addresses remain restricted to their approved protocol and port', () => {
    const policy = {
      ...DEFAULT_MANAGED_WORK_POLICY,
      essentialServices: [{ host: 'model.example.test', port: 443, protocol: 'https' as const }],
    }
    expect(() => authorizeNetworkDestination(new URL('https://model.example.test'), ['8.8.8.8'], policy)).not.toThrow()
    for (const url of [
      'http://model.example.test',
      'https://model.example.test:8443',
      'https://model.example.test.:8443',
    ])
      expect(() => authorizeNetworkDestination(new URL(url), ['8.8.8.8'], policy)).toThrow('blocked')
  })
})
