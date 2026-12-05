import {
  DEFAULT_SANDBOX_PREFERENCES,
  type ManagedWorkPolicy,
  type SandboxPreferences,
  SandboxPreferencesSchema,
} from '../../shared/work-mode-policy'
import { readUnixManagedWorkPolicy } from '../work-mode-policy'
import { probeMxc, readWindowsManagedWorkPolicy } from './mxc'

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
export function getSandboxBackendStatus(
  preferences = getSandboxPreferences(),
  policy = getManagedWorkPolicy()
): { backend: 'mxc' | 'legacy' | 'srt'; fallbackReason?: string; unavailableReason?: string } {
  if (process.platform !== 'win32') return { backend: 'srt' }
  const health = probeMxc()
  if (!health.available && !health.failed)
    return { backend: 'legacy', fallbackReason: health.reason ?? 'Windows MXC is unavailable on this computer' }
  const managedDefault = policy.useLegacyWindowsSandbox ? 'legacy' : 'mxc'
  const selected = policy.allowSandboxSwitching
    ? (preferences.backendOverride ?? (preferences.backend === 'legacy' ? 'legacy' : managedDefault))
    : managedDefault
  if (selected === 'legacy' && !health.failed) return { backend: 'legacy' }
  if (health.available) return { backend: 'mxc' }
  // A functioning native helper is still required for local-path checks and protected
  // policy validation. Corrupt/missing installation files are repair errors, not OS fallback.
  if (health.failed)
    return { backend: 'mxc', unavailableReason: health.reason ?? 'Windows native helper is unavailable' }
  // Switching policy governs user selection, never automatic OS compatibility fallback.
  return { backend: 'legacy', fallbackReason: health.reason ?? 'Windows MXC is unavailable on this computer' }
}
export function effectiveSandboxBackend(
  preferences = getSandboxPreferences(),
  policy = getManagedWorkPolicy()
): 'mxc' | 'legacy' | 'srt' {
  return getSandboxBackendStatus(preferences, policy).backend
}
