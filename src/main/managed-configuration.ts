import path from 'node:path'
import { appDataFolder } from './app-data-folder'

/** All current and future administrator-managed files belong under this directory. */
export const ADMINISTRATOR_CONFIGURATION_FOLDER = appDataFolder(true)

export function administratorConfigurationDirectory(
  programData: string | undefined,
  platform: string = process.platform,
  isPackaged = true
): string | null {
  if (!programData) {
    if (platform === 'win32') throw new Error('ProgramData directory could not be resolved')
    return null
  }
  if (!path.isAbsolute(programData)) throw new Error('Invalid ProgramData directory')
  return path.join(programData, appDataFolder(isPackaged))
}
