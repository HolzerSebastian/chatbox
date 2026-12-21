import { readFileSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { doclingBaseUrl, resolveBuiltInOcr } from '../../shared/built-in-ocr'
import type { Settings } from '../../shared/types'
import { BuiltInOcrConfigSchema } from '../../shared/types/settings'
import { administratorConfigurationDirectory } from '../managed-configuration'
import { getLogger } from '../util'

const log = getLogger('managed-ocr-settings')

const deployment = (() => {
  if (!app.isPackaged) return {}
  try {
    const directory =
      process.platform === 'win32'
        ? administratorConfigurationDirectory(process.env.ProgramData ?? process.env.PROGRAMDATA)
        : path.join(process.resourcesPath, 'assets')
    if (!directory) return {}
    return (
      (JSON.parse(readFileSync(path.join(directory, 'managed-settings.json'), 'utf8')) as {
        builtInOcr?: unknown
        docling?: unknown
      } | null) ?? {}
    )
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') log.error('Could not load managed OCR settings')
    return {}
  }
})()

const managedOcr = BuiltInOcrConfigSchema.optional().safeParse(deployment.builtInOcr)
if (!managedOcr.success) log.error('Invalid managed OCR settings')
export const managedOcrSettings = managedOcr.data

const managedDocling = BuiltInOcrConfigSchema.shape.docling.safeParse(deployment.docling)
const managedDoclingSettings = (() => {
  if (managedDocling.success && !managedDocling.data) return undefined
  try {
    if (managedDocling.success && managedDocling.data) {
      return { ...managedDocling.data, baseUrl: doclingBaseUrl(managedDocling.data.baseUrl) }
    }
  } catch {
    // Only accept endpoints that can be used by the Docling client.
  }
  log.error('Invalid managed Docling settings')
  return undefined
})()
export const doclingSettingsManaged = Boolean(managedDoclingSettings)

export function applyManagedOcrSettings(settings: Settings): Settings {
  if (!managedOcrSettings && !managedDoclingSettings) return settings
  const ocr = managedOcrSettings ?? resolveBuiltInOcr(settings)
  const builtInOcr = managedDoclingSettings ? { ...ocr, docling: managedDoclingSettings } : ocr
  return { ...settings, builtInOcr }
}

export function preservePersonalOcrSettings(settings: Settings, previous: Settings['builtInOcr']): Settings {
  if (managedOcrSettings) {
    const { builtInOcr: _effective, ...personal } = settings
    return previous ? { ...personal, builtInOcr: previous } : personal
  }
  if (!managedDoclingSettings || !settings.builtInOcr) return settings
  const { docling: _effective, ...ocr } = settings.builtInOcr
  return { ...settings, builtInOcr: previous?.docling ? { ...ocr, docling: previous.docling } : ocr }
}
