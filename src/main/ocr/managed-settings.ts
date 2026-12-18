import { readFileSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { BuiltInOcrConfigSchema } from '../../shared/types/settings'
import { getLogger } from '../util'

const log = getLogger('managed-ocr-settings')

export const managedOcrSettings = (() => {
  if (!app.isPackaged) return undefined
  try {
    const deployment = JSON.parse(
      readFileSync(path.join(process.resourcesPath, 'assets', 'managed-settings.json'), 'utf8')
    )
    if (deployment?.builtInOcr === undefined) return undefined
    return BuiltInOcrConfigSchema.parse(deployment.builtInOcr)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') log.error('Invalid managed OCR settings', error)
    return undefined
  }
})()
