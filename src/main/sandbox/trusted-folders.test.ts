import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mockResourceIdentity } from '../../../test/sandbox-validation/mock-resource-identity'
import { DEFAULT_MANAGED_WORK_POLICY, type SandboxPreferences } from '../../shared/work-mode-policy'
import {
  approvalTaskIdentity,
  hasRememberedApproval,
  rememberApproval,
} from '../../../packages/chatbox-core/src/domain/settings/approval-rules'

const mocks = vi.hoisted(() => ({ policy: vi.fn(), warn: vi.fn(), probe: vi.fn() }))
vi.mock('./mxc', () => ({
  mxcResourceIdentity: (file: string) => mockResourceIdentity(file),
  isLocalWindowsPath: (file: string) => !/^\\\\/.test(file),
  readWindowsManagedWorkPolicy: mocks.policy,
  probeMxc: mocks.probe,
}))
vi.mock('../work-mode-policy', () => ({ readUnixManagedWorkPolicy: mocks.policy }))
vi.mock('../util', () => ({ getLogger: () => ({ warn: mocks.warn }) }))

import { describeFileAccess, FileAccessApprovals, validateMxcFileWrite } from './file-access'
import { configureSandboxPreferences, effectiveSandboxBackend, getSandboxBackendStatus } from './preferences'
import { trustedFileAccess, validateTrustedFolder } from './trusted-folders'

let root: string
let preferences: SandboxPreferences
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-trust-'))
  preferences = { backend: 'mxc', trustedFolders: [] }
  mocks.policy.mockReturnValue(DEFAULT_MANAGED_WORK_POLICY)
  mocks.probe.mockReturnValue({ available: true })
  configureSandboxPreferences(() => preferences)
})
afterEach(() => {
  configureSandboxPreferences(() => undefined)
  rmSync(root, { recursive: true, force: true })
})
describe('main-owned trusted folders and backend selection', () => {
  test('foreign concurrent requests cannot consume another invocation token', () => {
    const approvals = new FileAccessApprovals(),
      capability = describeFileAccess(root, 'read')
    const token = approvals.issue(1, 'chat', 'intended', capability)
    for (const [owner, chat, call] of [
      [2, 'chat', 'intended'],
      [1, 'other', 'intended'],
      [1, 'chat', 'other'],
    ] as const)
      expect(() => approvals.consume(owner, chat, call, token)).toThrow('fresh scoped')
    expect(approvals.consume(1, 'chat', 'intended', token)).toEqual(capability)
    expect(() => approvals.consume(1, 'chat', 'intended', token)).toThrow('fresh scoped')
  })
  test('a rejected batch leaves earlier grants usable and an accepted batch cannot be replayed', () => {
    const approvals = new FileAccessApprovals()
    const first = describeFileAccess(path.join(root, 'first.txt'), 'write')
    const second = describeFileAccess(path.join(root, 'second.txt'), 'write')
    const a = approvals.issue(1, 'chat', 'call', first)
    const b = approvals.issue(1, 'chat', 'call', second)
    const foreign = approvals.issue(2, 'chat', 'call', second)

    expect(() => approvals.consumeMany(1, 'chat', 'call', [a, foreign])).toThrow('fresh scoped')
    expect(() => approvals.consumeMany(1, 'chat', 'call', [a, a])).toThrow('used once')
    expect(approvals.consumeMany(1, 'chat', 'call', [a, b])).toEqual([first, second])
    expect(() => approvals.consumeMany(1, 'chat', 'call', [a, b])).toThrow('fresh scoped')
    expect(approvals.consume(2, 'chat', 'call', foreign)).toEqual(second)
  })
  test('same-path file replacement after approval rejects the launch while content edits retain capability', () => {
    const file = path.join(root, 'reviewed.txt'),
      replaced = path.join(root, 'historical-fixture.txt')
    writeFileSync(file, 'reviewed')
    const approvals = new FileAccessApprovals(),
      capability = describeFileAccess(file, 'write')
    writeFileSync(file, 'changed content')
    expect(describeFileAccess(file, 'write')).toEqual(capability)
    const token = approvals.issue(1, 'chat', 'write', capability)
    renameSync(file, replaced)
    writeFileSync(file, 'unreviewed replacement')
    expect(() => approvals.consume(1, 'chat', 'write', token)).toThrow('replaced')
  })
  test('a remembered exact file read survives content edits but not object replacement', () => {
    const file = path.join(root, 'read.txt')
    writeFileSync(file, 'reviewed')
    const task = () =>
      approvalTaskIdentity(
        'read_file',
        { file_path: file },
        {
          type: 'file_mutation_approval',
          title: 'Read',
          preview: '',
          capability: describeFileAccess(file, 'read'),
        }
      )
    const rules = rememberApproval(undefined, task(), { type: 'global' })
    writeFileSync(file, 'changed content')
    expect(hasRememberedApproval(rules, task(), {})).toBe(true)
    renameSync(file, path.join(root, 'previous-read.txt'))
    writeFileSync(file, 'replacement')
    expect(hasRememberedApproval(rules, task(), {})).toBe(false)
  })
  test('local directory and junction replacement invalidate object identity and canonical grants', () => {
    const directory = path.join(root, 'reviewed'),
      old = path.join(root, 'old-fixture'),
      sibling = path.join(root, 'sibling')
    mkdirSync(directory)
    mkdirSync(sibling)
    const before = describeFileAccess(directory, 'read')
    const approvals = new FileAccessApprovals(),
      token = approvals.issue(1, 'chat', 'read', before)
    renameSync(directory, old)
    mkdirSync(directory)
    expect(describeFileAccess(directory, 'read').directoryIdentities).not.toEqual(before.directoryIdentities)
    expect(() => approvals.consume(1, 'chat', 'read', token)).toThrow('replaced')
    rmdirSync(directory)
    symlinkSync(sibling, directory, process.platform === 'win32' ? 'junction' : 'dir')
    expect(describeFileAccess(directory, 'read').canonicalPath).toBe(sibling)
    expect(() => approvals.issue(1, 'chat', 'read', before)).toThrow('changed')
  })
  test.skipIf(process.platform !== 'win32')(
    'managed defaults and locks respect explicit overrides and revoke switching',
    () => {
      for (const useLegacyWindowsSandbox of [false, true]) {
        const policy = { ...DEFAULT_MANAGED_WORK_POLICY, useLegacyWindowsSandbox, allowSandboxSwitching: true }
        const managedDefault = useLegacyWindowsSandbox ? 'legacy' : 'mxc'
        expect(effectiveSandboxBackend(preferences, policy)).toBe(managedDefault)
        for (const backendOverride of ['mxc', 'legacy'] as const) {
          expect(effectiveSandboxBackend({ ...preferences, backendOverride }, policy)).toBe(backendOverride)
          expect(
            effectiveSandboxBackend({ ...preferences, backendOverride }, { ...policy, allowSandboxSwitching: false })
          ).toBe(managedDefault)
        }
      }
    }
  )
  test.skipIf(process.platform !== 'win32')(
    'automatically falls back without switching or host permissions, and changes grant identity',
    () => {
      const mxc = describeFileAccess(root, 'read')
      mocks.probe.mockReturnValue({ available: false, reason: 'Unsupported Windows build' })
      expect(getSandboxBackendStatus()).toEqual({ backend: 'legacy', fallbackReason: 'Unsupported Windows build' })
      expect(preferences.backend).toBe('mxc')
      const legacy = describeFileAccess(root, 'read')
      expect(legacy.executionMode).toBe('legacy')
      expect(legacy.policyKey).not.toBe(mxc.policyKey)
      const approvals = new FileAccessApprovals()
      const token = approvals.issue(1, 'chat', 'call', legacy)
      mocks.probe.mockReturnValue({ available: true })
      expect(effectiveSandboxBackend()).toBe('mxc')
      expect(() => approvals.consume(1, 'chat', 'call', token)).toThrow()
    }
  )
  test.skipIf(process.platform !== 'win32')(
    'does not treat invalid policy or a broken helper as an OS fallback',
    () => {
      mocks.probe.mockReturnValue({ available: false, failed: true, reason: 'Repair helper' })
      expect(getSandboxBackendStatus()).toEqual({ backend: 'mxc', unavailableReason: 'Repair helper' })
      mocks.policy.mockImplementation(() => {
        throw new Error('Invalid protected policy')
      })
      expect(() => effectiveSandboxBackend()).toThrow('Invalid protected policy')
    }
  )
  test('exact-file admission validation leaves missing files absent and preserves existing data', () => {
    const file = path.join(root, 'new.txt')
    const capability = describeFileAccess(file, 'write')
    validateMxcFileWrite(capability)
    expect(existsSync(file)).toBe(false)
    expect(describeFileAccess(file, 'write')).toEqual(capability)
    writeFileSync(file, 'existing content')
    if (process.platform === 'win32')
      expect(() => validateMxcFileWrite(capability)).toThrow('changed before MXC admission')
    validateMxcFileWrite(describeFileAccess(file, 'write'))
    expect(readFileSync(file, 'utf8')).toBe('existing content')
  })
  test('validation leaves reads and directory capabilities alone and does not create missing parents', () => {
    const file = path.join(root, 'read-only.txt')
    validateMxcFileWrite(describeFileAccess(file, 'read'))
    validateMxcFileWrite(describeFileAccess(root, 'write'))
    expect(existsSync(file)).toBe(false)
    const parent = path.join(root, 'missing-parent')
    validateMxcFileWrite(describeFileAccess(path.join(parent, 'new.txt'), 'write'))
    expect(existsSync(parent)).toBe(false)
  })
  test('changed resource and policy identities fail exact-file validation', () => {
    const file = path.join(root, 'new.txt')
    const capability = describeFileAccess(file, 'write')
    expect(() => validateMxcFileWrite({ ...capability, canonicalPath: path.join(root, 'other.txt') })).toThrow(
      'changed before MXC admission'
    )
    expect(() => validateMxcFileWrite({ ...capability, policyKey: '0'.repeat(64) })).toThrow('changed before MXC admission')
    expect(existsSync(file)).toBe(false)
    mkdirSync(file)
    expect(() => validateMxcFileWrite(capability)).toThrow('changed before MXC admission')
  })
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
    expect(() => validateTrustedFolder(path.parse(root).root)).toThrow('root is too broad')
    expect(() => validateTrustedFolder(path.join(root, 'missing'))).toThrow('directory')
    const credential = path.join(root, '.ssh')
    mkdirSync(credential)
    expect(() => validateTrustedFolder(credential)).toThrow('credentials')
    expect(() => validateTrustedFolder(credential)).toThrow(credential)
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
