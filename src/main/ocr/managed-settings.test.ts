import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BUILT_IN_OCR, DEFAULT_DOCLING_SETTINGS } from '../../shared/built-in-ocr'
import { settings } from '../../shared/defaults'

const read = vi.hoisted(() => vi.fn())
const programData = path.resolve('test-program-data')
const resourcesPath = path.resolve('test-resources')
vi.mock('node:fs', () => ({ readFileSync: read }))
vi.mock('electron', () => ({ app: { isPackaged: true } }))
vi.mock('../util', () => ({ getLogger: () => ({ error: vi.fn() }) }))

describe('managed Docling settings', () => {
  beforeEach(() => {
    vi.resetModules()
    read.mockReset()
    vi.stubGlobal(
      'process',
      Object.defineProperties(Object.create(process), {
        platform: { value: 'win32' },
        resourcesPath: { value: resourcesPath },
        env: { value: { ...process.env, ProgramData: programData } },
      })
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('preconfigures the server while preserving the user’s provider and OCR mode', async () => {
    read.mockReturnValue(JSON.stringify({ docling: { baseUrl: 'https://configured.example.org/ui/' } }))
    const { applyManagedOcrSettings, doclingSettingsManaged, managedOcrSettings, preservePersonalOcrSettings } =
      await import('./managed-settings')
    expect(read).toHaveBeenCalledWith(path.join(programData, 'KidChat', 'managed-settings.json'), 'utf8')
    expect(doclingSettingsManaged).toBe(true)
    expect(managedOcrSettings).toBeUndefined()
    const config = {
      ...settings(),
      builtInOcr: {
        ...DEFAULT_BUILT_IN_OCR,
        docling: { ...DEFAULT_DOCLING_SETTINGS, baseUrl: 'https://personal.example.org/', tables: false },
      },
    }
    const effective = applyManagedOcrSettings(config)
    expect(effective.builtInOcr).toMatchObject({
      provider: 'tesseract',
      mode: 'automatic',
      docling: { baseUrl: 'https://configured.example.org/', tables: true, timeoutSeconds: 300 },
    })
    expect(preservePersonalOcrSettings(effective, config.builtInOcr)).toEqual(config)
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
    const { applyManagedOcrSettings, managedOcrSettings, preservePersonalOcrSettings } = await import(
      './managed-settings'
    )
    expect(managedOcrSettings?.docling).not.toHaveProperty('apiKey')
    const personal = settings()
    const effective = applyManagedOcrSettings(personal)
    expect(effective.builtInOcr).toMatchObject({
      provider: 'docling',
      mode: 'forced',
      docling: { baseUrl: 'https://locked.example.org/', tables: false },
    })
    expect(preservePersonalOcrSettings(effective, personal.builtInOcr)).toEqual(personal)
  })

  it('loads packaged settings from resources on macOS', async () => {
    vi.stubGlobal(
      'process',
      Object.defineProperties(Object.create(process), {
        platform: { value: 'darwin' },
        resourcesPath: { value: resourcesPath },
      })
    )
    read.mockReturnValue(JSON.stringify({ builtInOcr: DEFAULT_BUILT_IN_OCR }))
    const { managedOcrSettings } = await import('./managed-settings')
    expect(managedOcrSettings).toEqual(DEFAULT_BUILT_IN_OCR)
    expect(read).toHaveBeenCalledWith(path.join(resourcesPath, 'assets', 'managed-settings.json'), 'utf8')
  })
})
