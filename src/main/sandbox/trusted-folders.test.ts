import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { DEFAULT_MANAGED_WORK_POLICY, type SandboxPreferences } from '../../shared/work-mode-policy'

const mocks = vi.hoisted(() => ({ policy: vi.fn(), warn: vi.fn() }))
vi.mock('./mxc', () => ({
  isLocalWindowsPath: (file: string) => !/^\\\\/.test(file),
  readWindowsManagedWorkPolicy: mocks.policy,
}))
vi.mock('../work-mode-policy', () => ({ readUnixManagedWorkPolicy: mocks.policy }))
vi.mock('../util', () => ({ getLogger: () => ({ warn: mocks.warn }) }))

import { describeFileAccess, FileAccessApprovals } from './file-access'
import { configureSandboxPreferences, effectiveSandboxBackend } from './preferences'
import { trustedFileAccess, validateTrustedFolder } from './trusted-folders'

let root: string
let preferences: SandboxPreferences
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'kid-chat-trust-'))
  preferences = { backend: 'mxc', trustedFolders: [] }
  mocks.policy.mockReturnValue(DEFAULT_MANAGED_WORK_POLICY)
  configureSandboxPreferences(() => preferences)
})
afterEach(() => {
  configureSandboxPreferences(() => undefined)
  rmSync(root, { recursive: true, force: true })
})
describe('main-owned trusted folders and backend selection', () => {
  test('global trusted reads, opt-in low-risk writes, and regular resources use separate permissions', () => {
    const folder = validateTrustedFolder(root)
    preferences.trustedFolders = [folder]
    const file = path.join(root, 'data.txt')
    expect(trustedFileAccess(file, 'read')).toEqual({ trusted: true, automatic: true })
    expect(trustedFileAccess(file, 'write')).toEqual({ trusted: true, automatic: false })
    folder.allowWrites = true
    expect(trustedFileAccess(file, 'write').automatic).toBe(true)
    expect(trustedFileAccess(path.join(root, 'run.ps1'), 'write').automatic).toBe(false)
    expect(trustedFileAccess(path.join(tmpdir(), 'other-regular-file.txt'), 'read').trusted).toBe(false)
  })
  test('automatic tokens recheck removal and write toggles; explicit grants remain separate', () => {
    const folder = { ...validateTrustedFolder(root), allowWrites: true }
    preferences.trustedFolders = [folder]
    const file = path.join(root, 'data.txt')
    writeFileSync(file, 'fixture')
    const capability = describeFileAccess(file, 'write')
    const approvals = new FileAccessApprovals()
    const automatic = approvals.issue(1, 'chat-a', 'call-a', capability, true)
    const explicit = approvals.issue(1, 'chat-b', 'call-b', capability)
    folder.allowWrites = false
    expect(() => approvals.consume(1, 'chat-a', 'call-a', automatic)).toThrow('removed')
    expect(approvals.consume(1, 'chat-b', 'call-b', explicit)).toEqual(capability)
    const read = approvals.issue(1, 'chat-a', 'read', describeFileAccess(file, 'read'), true)
    preferences.trustedFolders = []
    expect(() => approvals.consume(1, 'chat-a', 'read', read)).toThrow('removed')
  })
  test('protected, nonexistent, relative and credential paths never gain trust', () => {
    expect(() => validateTrustedFolder('relative/path')).toThrow('absolute')
    expect(() => validateTrustedFolder(path.parse(root).root)).toThrow('protected')
    expect(() => validateTrustedFolder(path.join(root, 'missing'))).toThrow('directory')
    const credential = path.join(root, '.ssh')
    mkdirSync(credential)
    expect(() => validateTrustedFolder(credential)).toThrow('credentials')
    preferences.trustedFolders = [validateTrustedFolder(root)]
    expect(() => trustedFileAccess(path.join(root, '.env'), 'read')).toThrow('credentials')
    expect(() => trustedFileAccess(path.join(root, '.git', 'config'), 'write')).toThrow('Git startup')
  })
  test('imported canonical mismatches do not grant access', () => {
    preferences.trustedFolders = [{ ...validateTrustedFolder(root), canonicalPath: path.join(root, 'different') }]
    expect(trustedFileAccess(path.join(root, 'data.txt'), 'read').automatic).toBe(false)
  })
  test('administrator gating is enforced independently of stored selection and rechecked each time', () => {
    preferences.backend = 'legacy'
    if (process.platform !== 'win32') {
      expect(effectiveSandboxBackend()).toBe('srt')
      return
    }
    expect(effectiveSandboxBackend()).toBe('mxc')
    mocks.policy.mockReturnValue({ ...DEFAULT_MANAGED_WORK_POLICY, allowSandboxSwitching: true })
    expect(effectiveSandboxBackend()).toBe('legacy')
    const legacy = describeFileAccess(root, 'read')
    mocks.policy.mockReturnValue(DEFAULT_MANAGED_WORK_POLICY)
    expect(effectiveSandboxBackend()).toBe('mxc')
    expect(describeFileAccess(root, 'read').policyKey).not.toBe(legacy.policyKey)
  })
})
