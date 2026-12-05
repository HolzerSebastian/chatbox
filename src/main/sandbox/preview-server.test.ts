import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { request } from 'node:http'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

// preview-server pulls in manager (for sandbox-root resolution), which imports electron + the logger.
const { USER_DATA } = vi.hoisted(() => {
  const os = require('node:os') as typeof import('node:os')
  const p = require('node:path') as typeof import('node:path')
  return { USER_DATA: p.join(os.tmpdir(), `chatbox-test-preview-userdata-${process.pid}`) }
})
vi.mock('electron', () => ({ app: { isPackaged: false, getPath: () => USER_DATA } }))
vi.mock('../util', () => ({
  getLogger: () => ({ info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}))

import {
  createSandboxHtmlPreviewUrl,
  isSandboxPreviewNavigationAllowed,
  stopSandboxHtmlPreviewServer,
} from './preview-server'

const testDirs: string[] = []

async function createSandboxDir(): Promise<string> {
  const root = path.join(tmpdir(), 'KID-Chat-Desktop-sandbox')
  await mkdir(root, { recursive: true })
  const dir = await mkdtemp(path.join(root, 'preview-test-'))
  testDirs.push(dir)
  return dir
}

afterEach(async () => {
  stopSandboxHtmlPreviewServer()
  await Promise.all(testDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('sandbox preview server', () => {
  it('serves html and sibling assets from the sandbox root', async () => {
    const dir = await createSandboxDir()
    await writeFile(path.join(dir, 'chart_data.js'), 'window.chartData = [1, 2, 3];')
    await writeFile(path.join(dir, 'index.html'), '<script src="chart_data.js"></script>')

    const preview = await createSandboxHtmlPreviewUrl(path.join(dir, 'index.html'))

    expect(preview.success).toBe(true)
    expect(preview.url).toContain('/sandbox/')

    const html = await fetch(preview.url || '').then((res) => res.text())
    expect(html).toContain('chart_data.js')

    const assetUrl = new URL('chart_data.js', preview.url).toString()
    const asset = await fetch(assetUrl).then((res) => res.text())
    expect(asset).toBe('window.chartData = [1, 2, 3];')
  })

  it('rewrites root-relative html asset references to the html directory', async () => {
    const dir = await createSandboxDir()
    await mkdir(path.join(dir, 'report'))
    await writeFile(path.join(dir, 'report', 'chart_data.js'), 'window.chartData = [];')
    await writeFile(path.join(dir, 'report', 'index.html'), '<script src="/chart_data.js"></script>')

    const preview = await createSandboxHtmlPreviewUrl(path.join(dir, 'report', 'index.html'))
    const html = await fetch(preview.url || '').then((res) => res.text())

    expect(html).toContain('/sandbox/')
    expect(html).toContain(new URL('chart_data.js', preview.url).pathname)
  })

  it('uses the sandbox referer directory for root-relative runtime requests', async () => {
    const dir = await createSandboxDir()
    await mkdir(path.join(dir, 'report'))
    await writeFile(path.join(dir, 'report', 'data.json'), '{"ok":true}')
    await writeFile(path.join(dir, 'report', 'index.html'), '<html></html>')

    const preview = await createSandboxHtmlPreviewUrl(path.join(dir, 'report', 'index.html'))
    const rootAssetUrl = new URL('/data.json', preview.url).toString()
    const response = await fetch(rootAssetUrl, { headers: { referer: preview.url || '' } })

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ok: true })
  })

  it('rejects files outside the sandbox root', async () => {
    const outside = path.join(tmpdir(), `outside-${Date.now()}.html`)
    await writeFile(outside, '<html></html>')
    testDirs.push(outside)

    const preview = await createSandboxHtmlPreviewUrl(outside)

    expect(preview.success).toBe(false)
  })

  it('requires a scoped token and rejects cross-origin requests, rebinding hosts and uploads', async () => {
    const dir = await createSandboxDir()
    await writeFile(path.join(dir, 'index.html'), '<html>private preview</html>')
    const preview = await createSandboxHtmlPreviewUrl(path.join(dir, 'index.html'))
    const url = new URL(preview.url!)
    expect(url.pathname).toMatch(/^\/sandbox\/[a-f0-9]{48}\/index.html$/)
    expect((await fetch(new URL('/sandbox/index.html', url))).status).toBe(404)
    expect((await fetch(url, { headers: { origin: 'https://evil.example' } })).status).toBe(403)
    const reboundStatus = await new Promise<number>((resolve, reject) => {
      const req = request(url, { headers: { Host: 'evil.example' } }, (res) => {
        res.resume()
        resolve(res.statusCode!)
      })
      req.on('error', reject)
      req.end()
    })
    expect(reboundStatus).toBe(403)
    expect((await fetch(url, { method: 'POST', body: 'upload' })).status).toBe(403)
    const response = await fetch(url)
    expect(response.headers.get('content-security-policy')).toContain("connect-src 'self'")
    expect(response.headers.get('content-security-policy')).toContain("form-action 'none'")
    expect(isSandboxPreviewNavigationAllowed(url.href, 'https://evil.example/?data=private')).toBe(false)
    expect(isSandboxPreviewNavigationAllowed(url.href, new URL('chart.js', url).href)).toBe(true)
    expect(isSandboxPreviewNavigationAllowed('', url.href)).toBe(true)
  })

  it('does not serve another preview directory or permit a forged referer', async () => {
    const dir = await createSandboxDir()
    await mkdir(path.join(dir, 'public'))
    await writeFile(path.join(dir, 'secret.txt'), 'private file')
    await writeFile(path.join(dir, 'public', 'index.html'), '<html></html>')
    const preview = await createSandboxHtmlPreviewUrl(path.join(dir, 'public', 'index.html'))
    const url = new URL(preview.url!)
    const prefix = url.pathname.slice(0, url.pathname.lastIndexOf('/') + 1)
    expect((await fetch(`${url.origin}${prefix}%2e%2e%2fsecret.txt`)).status).toBe(404)
    expect(
      (await fetch(new URL('/secret.txt', url), { headers: { referer: `https://evil.example${url.pathname}` } })).status
    ).toBe(404)
  })
})
