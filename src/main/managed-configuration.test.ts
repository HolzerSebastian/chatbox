import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { InstructionFiles } from './kid-instructions/files'
import { ADMINISTRATOR_CONFIGURATION_FOLDER, administratorConfigurationDirectory } from './managed-configuration'

describe('managed configuration paths and deployment', () => {
  it('uses KidChat for every administrator-managed file', () => {
    const programData = path.resolve('fixtures', 'programData')
    const directory = administratorConfigurationDirectory(programData, 'win32')
    expect(directory).toBe(path.join(programData, 'KidChat'))
    expect(path.join(directory ?? '', 'policy.json')).toBe(path.join(programData, 'KidChat', 'policy.json'))
    const installer = readFileSync('assets/installer.nsh', 'utf8')
    expect(installer).toContain(`!define KID_ADMIN_DIRECTORY "${ADMINISTRATOR_CONFIGURATION_FOLDER}"`)
    expect(installer).toContain('SetShellVarContext all')
    expect(installer).toContain('IfFileExists "$R8\\AGENTS.md"')
    // biome-ignore lint/suspicious/noTemplateCurlyInString: This is a literal NSIS macro, not JavaScript interpolation.
    expect(installer).toContain('File /oname=AGENTS.md "${PROJECT_DIR}\\src\\shared\\kid-defaults\\System-Agents.md"')
    expect(readFileSync('electron-builder.yml', 'utf8')).toContain('perMachine: true')
  })
  it('keeps the installation folder separate from the application name', () => {
    const installer = readFileSync('assets/installer.nsh', 'utf8')
    expect(installer).toContain('!define /redef APP_FILENAME "KidChat"')
    expect(installer).toContain('!define KID_PROFILE_DIRECTORY "KidChat"')
    const builder = parse(readFileSync('electron-builder.yml', 'utf8'))
    expect(builder.productName).toBe('KID-Chat-Desktop')
    expect(builder.win.executableName).toBe('KID-Chat-Desktop')
    expect(builder.nsis.shortcutName).toBe('KID-Chat-Desktop')
  })
  it('migrates profiles before applying optional administrator settings', () => {
    const installer = readFileSync('assets/installer.nsh', 'utf8')
    const migration = installer.indexOf('-File "$PLUGINSDIR\\migrate-chatbox-profile.ps1"')
    const adminImport = installer.indexOf('-File "$PLUGINSDIR\\import-admin-settings.ps1"')
    expect(migration).toBeGreaterThan(0)
    expect(adminImport).toBeGreaterThan(migration)
    expect(installer.indexOf('!ifdef KID_HAS_ADMIN_SETTINGS', migration)).toBeLessThan(adminImport)
    expect(installer).toContain('-DefaultsPath "$PLUGINSDIR\\installer-default-settings.json" -AllUsers')
  })
  it('isolates development administrator files from production', () => {
    const programData = path.resolve('fixtures', 'programData')
    expect(administratorConfigurationDirectory(programData, 'win32', false)).toBe(path.join(programData, 'KidChatDev'))
    const files = new InstructionFiles(path.resolve('fixtures', 'KidChatDev'), programData, 'win32', false)
    expect(files.administratorPath).toBe(path.join(programData, 'KidChatDev', 'AGENTS.md'))
  })
  it.each(['KidChatDev', 'KidChat', 'isolated-development-profile'])(
    'keeps personal instructions beside config.json in %s',
    (mode) => {
      const userData = path.resolve('fixtures', mode)
      const files = new InstructionFiles(userData, path.resolve('fixtures', 'programData'))
      expect(files.personalDirectory).toBe(path.dirname(path.join(userData, 'config.json')))
      expect(files.personalPath).toBe(path.join(userData, 'AGENTS.md'))
    }
  )
  it('rejects unresolved and relative Windows ProgramData directories', () => {
    expect(() => administratorConfigurationDirectory(undefined, 'win32')).toThrow('could not be resolved')
    expect(() => administratorConfigurationDirectory('../programData', 'win32')).toThrow('Invalid ProgramData')
    expect(administratorConfigurationDirectory(undefined, 'linux')).toBeNull()
  })
})
