import { lookup } from 'node:dns/promises'
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP } from 'node:net'
import type { ManagedWorkPolicy, WorkUrlResult } from '../shared/work-mode-policy'
import { readWindowsManagedWorkPolicy } from './sandbox/mxc'
import { readUnixManagedWorkPolicy } from './work-mode-policy'

export class WorkUrlApprovals {
  private grants = new Map<
    string,
    { owner: number; url: string; sessionId: string; toolCallId: string; expires: number }
  >()
  revokeSession(owner: number, sessionId: string): void {
    for (const [token, grant] of this.grants) {
      if (grant.owner === owner && grant.sessionId === sessionId) this.grants.delete(token)
    }
  }

  issue(owner: number, params: { url: string; sessionId: string; toolCallId: string }): string {
    if (!params.sessionId || !params.toolCallId) throw new Error('Network approval requires a chat and invocation')
    const parsed = new URL(params.url)
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password)
      throw new Error('Only credential-free HTTP/S is supported')
    for (const [key, value] of this.grants) if (value.expires < Date.now()) this.grants.delete(key)
    if (this.grants.size >= 256) throw new Error('Too many pending network approvals')
    const token = randomUUID()
    this.grants.set(token, {
      owner,
      url: params.url,
      sessionId: params.sessionId,
      toolCallId: params.toolCallId,
      expires: Date.now() + 60_000,
    })
    return token
  }
  consume(owner: number, params: { url: string; sessionId: string; toolCallId: string; token: string }): string {
    const grant = this.grants.get(params.token)
    if (
      !grant ||
      grant.owner !== owner ||
      grant.url !== params.url ||
      grant.sessionId !== params.sessionId ||
      grant.toolCallId !== params.toolCallId ||
      grant.expires < Date.now()
    )
      throw new Error('A fresh full-URL approval for this invocation is required')
    this.grants.delete(params.token)
    return grant.url
  }
}
export const workUrlApprovals = new WorkUrlApprovals()

const blocked = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  blocked.addSubnet(network, prefix, 'ipv4')
const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')
for (const [network, prefix] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  blocked.addSubnet(network, prefix, 'ipv6')

export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  return family === 4
    ? !blocked.check(address, 'ipv4')
    : family === 6 && globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6')
}

function sameAddress(left: string, right: string): boolean {
  if (!isIP(left) || isIP(left) !== isIP(right)) return false
  const exact = new BlockList()
  const family = isIP(left) === 4 ? 'ipv4' : 'ipv6'
  exact.addAddress(left, family)
  return exact.check(right, family)
}

export function authorizeNetworkDestination(url: URL, addresses: string[], policy: ManagedWorkPolicy): void {
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error('Only credential-free HTTP/S URLs are supported')
  const normalizeHost = (value: string) =>
    value
      .replace(/^\[|\]$/g, '')
      .toLowerCase()
      .replace(/\.$/, '')
  const host = normalizeHost(url.hostname)
  const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80))
  const endpoints = [...policy.essentialServices, ...policy.internalServices]
  if (endpoints.some((endpoint) => endpoint.addresses?.some((address) => !isIP(address))))
    throw new Error('Managed endpoint address pins are invalid')
  const matches = (endpoint: ManagedWorkPolicy['essentialServices'][number]) =>
    normalizeHost(endpoint.host) === host &&
    endpoint.port === port &&
    `${endpoint.protocol}:` === url.protocol &&
    (!endpoint.addresses?.length ||
      addresses.every((address) => endpoint.addresses?.some((pin) => sameAddress(address, pin))))
  if (!addresses.length || addresses.some((address) => !isIP(address))) throw new Error('Destination resolution failed')
  if (policy.essentialServices.some(matches)) return
  if (policy.networkMode === 'unrestricted') return
  if (policy.networkMode === 'whitelisted_internal' && policy.internalServices.some(matches)) return
  if (policy.networkMode === 'internet_and_localhost' && addresses.every(isLoopbackAddress)) return
  // Centrally identified internal hosts on public addresses also remain internal.
  if (
    endpoints.some((endpoint) => normalizeHost(endpoint.host) === host) ||
    addresses.some((address) =>
      endpoints.some((endpoint) => endpoint.addresses?.some((pin) => sameAddress(address, pin)))
    ) ||
    addresses.some((address) => !isPublicAddress(address))
  )
    throw new Error('This internal, loopback, link-local or private destination is blocked by managed network policy')
}

export function isLoopbackAddress(address: string): boolean {
  const loopback = new BlockList()
  loopback.addSubnet('127.0.0.0', 8, 'ipv4')
  loopback.addAddress('::1', 'ipv6')
  loopback.addSubnet('::ffff:127.0.0.0', 104, 'ipv6')
  return isIP(address) === 4 ? loopback.check(address, 'ipv4') : isIP(address) === 6 && loopback.check(address, 'ipv6')
}

/** An explicit full-URL approval precedes this broker. No cookies, credentials, proxy env or local file data are forwarded. */
export async function fetchApprovedWorkUrl(rawUrl: string): Promise<WorkUrlResult> {
  const url = new URL(rawUrl)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await lookup(host, { all: true, verbatim: true })
  const policy = process.platform === 'win32' ? readWindowsManagedWorkPolicy() : readUnixManagedWorkPolicy()
  authorizeNetworkDestination(
    url,
    addresses.map((entry) => entry.address),
    policy
  )
  const selected = addresses[0]
  return new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).get(
      url,
      {
        // Pin the checked address; redirects are returned for another explicit approval.
        lookup: ((_host: string, options: { all?: boolean }, callback: (...values: unknown[]) => void) =>
          options.all ? callback(null, [selected]) : callback(null, selected.address, selected.family)) as never,
        timeout: 30_000,
        headers: { 'User-Agent': 'KID-Chat-Work-Mode', Accept: 'text/*, application/json' },
      },
      (response) => {
        const status = response.statusCode ?? 0
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume()
          resolve({ status, content: '', redirect: new URL(response.headers.location, url).href })
          return
        }
        const chunks: Buffer[] = []
        let size = 0
        response.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > 2_000_000) request.destroy(new Error('Response exceeds the download limit'))
          else chunks.push(chunk)
        })
        response.on('error', reject)
        response.on('end', () => {
          const bytes = Buffer.concat(
            chunks.map((chunk) => new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength))
          )
          const contentType = response.headers['content-type'] ?? 'application/octet-stream'
          resolve({
            status,
            contentType,
            base64: bytes.toString('base64'),
            content: /(?:text\/|json|xml|javascript)/i.test(contentType) ? bytes.toString('utf8') : '',
          })
        })
      }
    )
    request.on('timeout', () => request.destroy(new Error('Network request timed out')))
    request.on('error', reject)
  })
}
