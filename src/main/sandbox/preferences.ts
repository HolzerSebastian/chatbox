import {
  DEFAULT_SANDBOX_PREFERENCES,
  type ManagedWorkPolicy,
  type SandboxPreferences,
  SandboxPreferencesSchema,
} from '../../shared/work-mode-policy'
import { readUnixManagedWorkPolicy } from '../work-mode-policy'
import { readWindowsManagedWorkPolicy } from './mxc'

let readPreferences: () => unknown = () => DEFAULT_SANDBOX_PREFERENCES
/** Main-owned settings reader; keeps the sandbox manager independent of storage initialization. */
export function configureSandboxPreferences(reader: () => unknown): void {
  readPreferences = reader
}
export function getSandboxPreferences(): SandboxPreferences {
  return SandboxPreferencesSchema.parse(readPreferences() ?? {})
}
export function getManagedWorkPolicy(): ManagedWorkPolicy {
  return process.platform === 'win32' ? readWindowsManagedWorkPolicy() : readUnixManagedWorkPolicy()
}
export function effectiveSandboxBackend(
  preferences = getSandboxPreferences(),
  policy = getManagedWorkPolicy()
): 'mxc' | 'legacy' | 'srt' {
  if (process.platform !== 'win32') return 'srt'
  return preferences.backend === 'legacy' && policy.allowSandboxSwitching ? 'legacy' : 'mxc'
}
