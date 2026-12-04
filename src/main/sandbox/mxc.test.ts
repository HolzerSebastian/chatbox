import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ spawnSync: vi.fn() }))
vi.mock('node:child_process', () => ({ spawnSync: mocks.spawnSync, spawn: vi.fn() }))
vi.mock('node:fs', () => ({ existsSync: () => true, realpathSync: { native: (value: string) => value } }))
vi.mock('electron', () => ({ app: { isPackaged: false } }))
vi.mock('../process-tree', () => ({ killProcessTree: vi.fn() }))

import { DEFAULT_MANAGED_WORK_POLICY } from '../../shared/work-mode-policy'
import { readWindowsManagedWorkPolicy } from './mxc'

beforeEach(() => vi.clearAllMocks())
describe('native policy validation diagnostics', () => {
  test('reads a validated policy and preserves administrator switching permission', () => {
    mocks.spawnSync.mockReturnValue({ status: 0, stdout: JSON.stringify({ version: 1, allowSandboxSwitching: true }) })
    expect(readWindowsManagedWorkPolicy()).toEqual({ ...DEFAULT_MANAGED_WORK_POLICY, allowSandboxSwitching: true })
  })
  test.each(['unsafe_permissions', 'untrusted_owner', 'reparse_point', 'unavailable'])(
    'reports the resource for a structured %s validation failure',
    (reason) => {
      mocks.spawnSync.mockReturnValue({
        status: 1,
        stdout: JSON.stringify({ type: 'error', code: 'ManagedPolicyValidation', reason, path: 'C:\\ProgramData' }),
      })
      expect(() => readWindowsManagedWorkPolicy()).toThrow('at C:\\ProgramData')
    }
  )
  test('does not expose raw helper output or unknown diagnostics', () => {
    for (const stdout of [
      'unstructured private output',
      JSON.stringify({ type: 'error', code: 'ManagedPolicyValidation', reason: 'unknown', path: 'private output' }),
    ]) {
      mocks.spawnSync.mockReturnValue({ status: 1, stdout })
      expect(() => readWindowsManagedWorkPolicy()).toThrow('Windows MXC helper or protected policy validation failed')
    }
  })
})
