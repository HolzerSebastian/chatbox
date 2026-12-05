import { describe, expect, test } from 'vitest'
import { DEFAULT_MANAGED_WORK_POLICY, hostExecutionPermitted, ManagedWorkPolicySchema } from './work-mode-policy'

describe('invalid administrator configuration', () => {
  test.each([
    { version: 2 },
    { version: 1, allowHostExecution: 'true' },
    { version: 1, allowSandboxSwitching: 1 },
    { version: 1, networkMode: 'unknown' },
    { version: 1, allowUnrestrictedHostExecution: null },
    { version: 1, runtimeReadPaths: [''] },
    { version: 1, arbitraryFlag: true },
    { version: 1, essentialServices: [{ host: 'fixture.invalid', port: 0, protocol: 'https' }] },
  ])('rejects malformed policy %j instead of enabling permissive defaults', (policy) => {
    expect(ManagedWorkPolicySchema.safeParse(policy).success).toBe(false)
  })
  test('an absent policy uses restrictive defaults; each host flag alone remains insufficient', () => {
    expect(hostExecutionPermitted(DEFAULT_MANAGED_WORK_POLICY)).toBe(false)
    expect(hostExecutionPermitted({ ...DEFAULT_MANAGED_WORK_POLICY, allowHostExecution: true })).toBe(false)
    expect(hostExecutionPermitted({ ...DEFAULT_MANAGED_WORK_POLICY, allowUnrestrictedHostExecution: true })).toBe(false)
  })
})
