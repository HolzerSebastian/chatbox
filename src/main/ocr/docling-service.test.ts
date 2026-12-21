import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BUILT_IN_OCR, DEFAULT_DOCLING_SETTINGS } from '../../shared/built-in-ocr'
import { doclingCacheKey, hasDoclingKey, runDocling, saveDoclingKey } from './docling-service'

const mocks = vi.hoisted(() => ({
  secret: undefined as unknown,
  convert: vi.fn(),
  discover: vi.fn(),
  construct: vi.fn(),
  encrypt: vi.fn(() => Buffer.from('ciphertext')),
  decrypt: vi.fn(() => 'api-key'),
  available: vi.fn(() => true),
}))

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: mocks.available,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: mocks.encrypt,
    decryptString: mocks.decrypt,
  },
}))
vi.mock('electron-store', () => ({
  default: class {
    get() {
      return mocks.secret
    }
    set(_: string, value: unknown) {
      mocks.secret = value
    }
    delete() {
      mocks.secret = undefined
    }
  },
}))
vi.mock('../main-fetch', () => ({ desktopSessionFetch: vi.fn() }))
vi.mock('./providers/docling', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./providers/docling')>()),
  DoclingClient: class {
    constructor(fetch: unknown, endpoint: string, apiKey?: string) {
      mocks.construct(fetch, endpoint, apiKey)
    }
    discover = mocks.discover
    convert = mocks.convert
  },
}))

const settings = (baseUrl: string) => ({
  ...DEFAULT_BUILT_IN_OCR,
  provider: 'docling' as const,
  docling: { ...DEFAULT_DOCLING_SETTINGS, baseUrl },
})
const file = { bytes: new Uint8Array([7, 8, 9]), fileName: 'generated.pdf' }

describe('Docling document processing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.secret = undefined
    mocks.available.mockReturnValue(true)
    mocks.discover.mockResolvedValue({ version: '1.16.1', revision: 'model-1', async: true, sync: true })
    mocks.convert.mockResolvedValue({ text: 'Recognized content', lines: [] })
  })

  it('separates cache entries by server, reported revision, credential and processing settings', async () => {
    vi.useFakeTimers()
    try {
      const config = settings('https://cache.example.org/')
      const originalKey = await doclingCacheKey(config)
      await runDocling(file, config, { doclingCacheKey: originalKey })
      await runDocling(file, config, { doclingCacheKey: originalKey })
      expect(mocks.convert).toHaveBeenCalledTimes(1)
      expect(mocks.convert.mock.calls[0][5]).toBe(true)

      await runDocling(file, { ...config, docling: { ...config.docling, tables: false } })
      await runDocling(file, settings('https://other-cache.example.org/'))
      expect(mocks.convert).toHaveBeenCalledTimes(3)
      await expect(doclingCacheKey(config)).resolves.toBe(originalKey)

      vi.advanceTimersByTime(61_000)
      mocks.discover.mockResolvedValue({ version: '1.16.1', revision: 'updated-model', async: true, sync: true })
      await expect(runDocling(file, config, { doclingCacheKey: originalKey })).rejects.toThrow(
        'docling_settings_changed'
      )
      const newKey = await doclingCacheKey(config)
      await runDocling(file, config, { doclingCacheKey: newKey })
      expect(mocks.convert).toHaveBeenCalledTimes(4)

      saveDoclingKey(config, config.docling.baseUrl, 'api-key')
      expect(await doclingCacheKey(config)).not.toBe(newKey)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps credentials encrypted and scoped to the selected endpoint', async () => {
    const config = settings('https://credential.example.org/')
    const other = settings('https://another.example.org/')
    expect(() => saveDoclingKey(config, other.docling.baseUrl, 'api-key')).toThrow('settings changed')
    saveDoclingKey(config, config.docling.baseUrl, 'api-key')
    expect(mocks.secret).not.toHaveProperty('apiKey')
    expect(mocks.secret).toHaveProperty('ciphertext', Buffer.from('ciphertext').toString('base64'))
    expect(hasDoclingKey(config)).toBe(true)
    expect(hasDoclingKey(other)).toBe(false)
    await doclingCacheKey(config)
    await doclingCacheKey(other)
    expect(mocks.construct).toHaveBeenNthCalledWith(1, expect.any(Function), config.docling.baseUrl, 'api-key')
    expect(mocks.construct).toHaveBeenNthCalledWith(2, expect.any(Function), other.docling.baseUrl, undefined)
    saveDoclingKey(config, config.docling.baseUrl, '')
    expect(hasDoclingKey(config)).toBe(false)
    mocks.available.mockReturnValue(false)
    expect(() => saveDoclingKey(config, config.docling.baseUrl, 'api-key')).toThrow('Secure storage is unavailable')
  })

  it('limits concurrent conversions and drops a cancelled queued job', async () => {
    const config = settings('https://queue.example.org/')
    const controller = new AbortController()
    let finish!: () => void
    mocks.convert.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ text: 'Finished', lines: [] })
        })
    )
    const first = runDocling(file, config)
    await vi.waitFor(() => expect(mocks.convert).toHaveBeenCalledTimes(1))
    const queued = runDocling({ ...file, bytes: new Uint8Array([10]) }, config, { signal: controller.signal })
    controller.abort()
    await expect(queued).rejects.toMatchObject({ name: 'AbortError' })
    finish()
    await expect(first).resolves.toMatchObject({ text: 'Finished' })
    expect(mocks.convert).toHaveBeenCalledTimes(1)
  })

  it('reports a client deadline as a timeout and releases the slot', async () => {
    const config = settings('https://deadline.example.org/')
    const timeoutSignal = AbortSignal.abort(new DOMException('deadline', 'TimeoutError'))
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeoutSignal)
    try {
      await expect(runDocling(file, config)).rejects.toThrow('docling_timeout')
      await expect(runDocling(file, config)).resolves.toMatchObject({ text: 'Recognized content' })
      expect(mocks.convert).toHaveBeenCalledTimes(1)
    } finally {
      timeout.mockRestore()
    }
  })
})
