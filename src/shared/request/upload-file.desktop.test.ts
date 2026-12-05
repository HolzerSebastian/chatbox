import { afterEach, expect, it, vi } from 'vitest'
import { uploadFile } from './request'
afterEach(() => vi.unstubAllGlobals())
it('uploads only the explicitly supplied raw bytes through the desktop transport, without cookies', async () => {
  const request = vi.fn().mockResolvedValue(new Response('', { headers: { etag: 'uploaded' } }))
  vi.stubGlobal('window', { electronAPI: {} })
  vi.stubGlobal('fetch', request)
  const file = new File([new Uint8Array([0, 1, 255, 2])], 'requested.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
  await expect(uploadFile(file, 'https://selected.example/upload')).resolves.toEqual({
    url: 'https://selected.example/upload',
    ETag: 'uploaded',
  })
  expect(new Uint8Array(request.mock.calls[0][1].body)).toEqual(new Uint8Array([0, 1, 255, 2]))
  expect(request.mock.calls[0][1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', method: 'PUT' })
})
it('does not start an upload after cancellation', async () => {
  const request = vi.fn()
  vi.stubGlobal('window', { electronAPI: {} })
  vi.stubGlobal('fetch', request)
  const abort = new AbortController()
  abort.abort()
  await expect(
    uploadFile(new File(['private'], 'private.txt'), 'https://selected.example/upload', abort.signal)
  ).rejects.toMatchObject({ name: 'AbortError' })
  expect(request).not.toHaveBeenCalled()
})
