import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { DEFAULT_MANAGED_WORK_POLICY } from '../../shared/work-mode-policy'

const state = vi.hoisted(() => ({ available: true, policy: { version: 1 } as Record<string, unknown> }))
vi.mock('./mxc', () => ({
  isLocalWindowsPath: (file: string) => !file.startsWith('\\\\'),
  probeMxc: () => ({ available: state.available }),
  readWindowsManagedWorkPolicy: () => state.policy,
}))
vi.mock('../work-mode-policy', () => ({ readUnixManagedWorkPolicy: () => state.policy }))

import { describeCommandIdentity } from './command-identity'

let root: string
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'kid-chat-command-identity-'))
  state.available = true
  state.policy = { ...DEFAULT_MANAGED_WORK_POLICY }
})
afterEach(() => rmSync(root, { recursive: true, force: true }))
describe('remembered exact command boundaries', () => {
  test('binds command, canonical directory, shell, execution mode and managed policy', () => {
    const request = { command: 'custom command', cwd: root, shell: 'powershell', executionMode: 'work-mode' as const }
    const identity = describeCommandIdentity(request)
    expect(describeCommandIdentity(request)).toBe(identity)
    expect(describeCommandIdentity({ ...request, command: 'different command' })).not.toBe(identity)
    expect(describeCommandIdentity({ ...request, shell: 'node' })).not.toBe(identity)
    expect(describeCommandIdentity({ ...request, executionMode: 'host' })).not.toBe(identity)
    state.policy = { ...state.policy, networkMode: 'unrestricted' }
    expect(describeCommandIdentity(request)).not.toBe(identity)
  })
  test.skipIf(process.platform !== 'win32')('MXC and Legacy cannot inherit each other’s command grant', () => {
    const request = { command: 'custom command', cwd: root, shell: 'powershell', executionMode: 'work-mode' as const }
    const mxc = describeCommandIdentity(request)
    state.available = false
    expect(describeCommandIdentity(request)).not.toBe(mxc)
    expect(() => describeCommandIdentity({ ...request, cwd: '\\\\server\\share' })).toThrow('local directory')
  })
})
