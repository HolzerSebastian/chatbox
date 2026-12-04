import { describe, expect, test } from 'vitest'
import { assessFileCommand, automaticTrustedAccess } from './folder-trust'
import { DEFAULT_MANAGED_WORK_POLICY, hostExecutionPermitted, SandboxPreferencesSchema } from './work-mode-policy'

describe('folder trust and administrator policy', () => {
  test('trusted reads are automatic, writes are opt-in, and script modifications remain reviewed', () => {
    expect(automaticTrustedAccess('file.txt', 'read', false)).toBe(true)
    expect(automaticTrustedAccess('file.txt', 'write', false)).toBe(false)
    expect(automaticTrustedAccess('file.txt', 'write', true)).toBe(true)
    expect(automaticTrustedAccess('run.ps1', 'write', true)).toBe(false)
  })
  test('workspace accepts known medium risk; trusted accepts low risk; regular and unknown do not auto-run', () => {
    const operation = { operation: 'write' as const, path: 'file.txt', tier: 'workspace' as const, automatic: true }
    expect(assessFileCommand([operation], false, 'Add-Content file.txt value')).toMatchObject({
      automatic: true,
      risk: 'medium',
    })
    expect(assessFileCommand([{ ...operation, tier: 'trusted' }], false, 'Add-Content file.txt value').automatic).toBe(
      false
    )
    expect(assessFileCommand([{ ...operation, tier: 'trusted' }], false, 'Set-Content file.txt value').automatic).toBe(
      true
    )
    expect(
      assessFileCommand([{ ...operation, tier: 'regular', automatic: false }], false, 'Set-Content file.txt value')
        .automatic
    ).toBe(false)
    expect(assessFileCommand([operation], true, 'unknown script').automatic).toBe(false)
    expect(
      assessFileCommand(
        [operation, { ...operation, path: 'outside.txt', tier: 'regular', automatic: false }],
        false,
        'compound'
      ).automatic
    ).toBe(false)
  })
  test('host execution is independent of network mode but requires both administrator opt-ins', () => {
    for (const networkMode of [
      'internet_only',
      'internet_and_localhost',
      'whitelisted_internal',
      'unrestricted',
    ] as const) {
      const policy = {
        ...DEFAULT_MANAGED_WORK_POLICY,
        networkMode,
        allowHostExecution: true,
        allowUnrestrictedHostExecution: true,
      }
      expect(hostExecutionPermitted(policy)).toBe(true)
      expect(hostExecutionPermitted({ ...policy, allowHostExecution: false })).toBe(false)
      expect(hostExecutionPermitted({ ...policy, allowUnrestrictedHostExecution: false })).toBe(false)
    }
  })
  test('missing settings remain MXC/read-only and preferences serialize for backups', () => {
    expect(SandboxPreferencesSchema.parse({})).toEqual({ backend: 'mxc', trustedFolders: [] })
    const preferences = SandboxPreferencesSchema.parse({
      backend: 'legacy',
      trustedFolders: [{ path: '/local/data', canonicalPath: '/local/data' }],
    })
    expect(SandboxPreferencesSchema.parse(JSON.parse(JSON.stringify(preferences)))).toEqual(preferences)
    expect(preferences.trustedFolders[0].allowWrites).toBe(false)
  })
})
