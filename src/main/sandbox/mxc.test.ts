import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ spawnSync: vi.fn(), packaged: false }))
vi.mock('node:child_process', () => ({ spawnSync: mocks.spawnSync, spawn: vi.fn() }))
vi.mock('node:fs', () => ({ existsSync: () => true, realpathSync: { native: (value: string) => value } }))
vi.mock('electron', () => ({
  app: {
    get isPackaged() {
      return mocks.packaged
    },
  },
}))
vi.mock('../process-tree', () => ({ killProcessTree: vi.fn() }))

import { DEFAULT_MANAGED_WORK_POLICY } from '../../shared/work-mode-policy'
import { mxcResourceIdentity, probeMxc, readWindowsManagedWorkPolicy } from './mxc'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.packaged = false
})
afterEach(() => vi.unstubAllGlobals())
describe('native policy validation diagnostics', () => {
  test('resource identity requires a native digest and refuses missing or malformed helper evidence', () => {
    const identity = 'a'.repeat(64)
    mocks.spawnSync.mockReturnValue({ status: 0, stdout: JSON.stringify({ identity }) })
    expect(mxcResourceIdentity('C:\\owned\\file.txt')).toBe(identity)
    for (const result of [{ status: 1, stdout: 'private diagnostics' }, { status: 0, stdout: '{}' },
      { status: 0, stdout: JSON.stringify({ identity: 'unreviewed' }) }]) {
      mocks.spawnSync.mockReturnValue(result)
      expect(() => mxcResourceIdentity('C:\\owned\\file.txt')).toThrow('Native Windows resource identity is unavailable')
    }
  })
  test('per-user installs can validate policy for Legacy, but cannot enable MXC or host approval policy', () => {
    mocks.packaged = true
    vi.stubGlobal(
      'process',
      Object.assign(Object.create(process), { resourcesPath: path.resolve('per-user-app', 'resources') })
    )
    mocks.spawnSync.mockReturnValue({ status: 0, stdout: JSON.stringify({ version: 1 }) })
    expect(readWindowsManagedWorkPolicy()).toEqual(DEFAULT_MANAGED_WORK_POLICY)
    expect(probeMxc()).toMatchObject({
      available: false,
      reason: expect.stringContaining('administrator-installed runner'),
    })
    expect(probeMxc().failed).toBeUndefined()
    expect(() => readWindowsManagedWorkPolicy(true)).toThrow('administrator-installed runner')
  })
  test('distinguishes an unavailable OS backend from a failed or invalid helper probe', () => {
    mocks.spawnSync.mockReturnValue({
      status: 0,
      stdout: JSON.stringify({ available: false, reason: 'Unsupported Windows' }),
    })
    expect(probeMxc()).toEqual({ available: false, reason: 'Unsupported Windows' })
    for (const result of [
      { status: 1, stdout: '' },
      { status: 0, stdout: '{}' },
    ]) {
      mocks.spawnSync.mockReturnValue(result)
      expect(probeMxc()).toMatchObject({ available: false, failed: true })
    }
  })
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
