import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BUILT_IN_OCR } from '../../shared/built-in-ocr'
import { settings } from '../../shared/defaults'

const read = vi.hoisted(() => vi.fn())
vi.mock('node:fs', () => ({ readFileSync: read }))
vi.mock('electron', () => ({ app: { isPackaged: true } }))
vi.mock('../util', () => ({ getLogger: () => ({ error: vi.fn() }) }))

describe('managed Docling settings', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('process', Object.assign(Object.create(process), { resourcesPath: '/resources' }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('preconfigures the server while preserving the user’s provider and OCR mode', async () => {
    read.mockReturnValue(JSON.stringify({ docling: { baseUrl: 'https://configured.example.org/ui/' } }))
    const { applyManagedOcrSettings, doclingSettingsManaged, managedOcrSettings } = await import('./managed-settings')
    expect(doclingSettingsManaged).toBe(true)
    expect(managedOcrSettings).toBeUndefined()
    const config = { ...settings(), builtInOcr: { ...DEFAULT_BUILT_IN_OCR, provider: 'tesseract' as const } }
    expect(applyManagedOcrSettings(config).builtInOcr).toMatchObject({
      provider: 'tesseract',
      mode: 'automatic',
      docling: { baseUrl: 'https://configured.example.org/', tables: true, timeoutSeconds: 300 },
    })
  })

  it('enforces a centrally selected Docling provider and settings over user settings', async () => {
    read.mockReturnValue(
      JSON.stringify({
        builtInOcr: {
          ...DEFAULT_BUILT_IN_OCR,
          provider: 'docling',
          mode: 'forced',
          docling: { baseUrl: 'https://locked.example.org/', apiKey: 'do-not-import', tables: false },
        },
      })
    )
    const { applyManagedOcrSettings, managedOcrSettings } = await import('./managed-settings')
    expect(managedOcrSettings?.docling).not.toHaveProperty('apiKey')
    expect(applyManagedOcrSettings(settings()).builtInOcr).toMatchObject({
      provider: 'docling',
      mode: 'forced',
      docling: { baseUrl: 'https://locked.example.org/', tables: false },
    })
  })
})
