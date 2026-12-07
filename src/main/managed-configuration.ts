import path from 'node:path'

/** All current and future administrator-managed files belong under this directory. */
export const ADMINISTRATOR_CONFIGURATION_FOLDER = 'KidChat'

export function administratorConfigurationDirectory(
  programData: string | undefined,
  platform: string = process.platform
): string | null {
  if (!programData) {
    if (platform === 'win32') throw new Error('ProgramData directory could not be resolved')
    return null
  }
  if (!path.isAbsolute(programData)) throw new Error('Invalid ProgramData directory')
  return path.join(programData, ADMINISTRATOR_CONFIGURATION_FOLDER)
}
