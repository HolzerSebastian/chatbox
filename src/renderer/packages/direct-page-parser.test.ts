// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { parsePageDirect } from './direct-page-parser'

const request = vi.hoisted(() => vi.fn())
beforeEach(() => vi.stubGlobal('fetch', request))
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('retrieves only the requested page and removes resources before parsing HTML', async () => {
  request.mockResolvedValue(
    new Response(
      '<html><head><title>Requested page</title><meta http-equiv="refresh" content="0;url=https://tracking.example"></head><body><script src="https://tracking.example/script.js"></script><img src="https://tracking.example/pixel"><iframe src="https://tracking.example/frame"></iframe><article style="background:url(https://tracking.example/style)"><h1>Requested page</h1><p>The content the user requested.</p></article></body></html>'
    )
  )
  const parse = vi.spyOn(DOMParser.prototype, 'parseFromString')
  const result = await parsePageDirect('https://requested.example/page')
  expect(request).toHaveBeenCalledOnce()
  expect(request.mock.calls[0][0].toString()).toBe('https://requested.example/page')
  expect(parse.mock.calls[0][0]).not.toContain('tracking.example')
  expect(result).toMatchObject({
    title: 'Requested page',
    text: expect.stringContaining('The content the user requested.'),
  })
})

it('surfaces connection failure without falling back to an unrelated proxy', async () => {
  request.mockRejectedValue(new Error('CORS blocked'))
  await expect(parsePageDirect('https://requested.example/page')).rejects.toThrow('CORS blocked')
  expect(request).toHaveBeenCalledOnce()
})

it('rejects non-HTTP input before starting a request', async () => {
  await expect(parsePageDirect('file:///private.txt')).rejects.toThrow('Only HTTP and HTTPS')
  expect(request).not.toHaveBeenCalled()
})
