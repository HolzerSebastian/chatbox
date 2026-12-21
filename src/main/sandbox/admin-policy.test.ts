import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mockResourceIdentity } from '../../../test/sandbox-validation/mock-resource-identity'
import {
  approvalTaskIdentity,
  hasRememberedApproval,
  rememberApproval,
} from '../../../packages/chatbox-core/src/domain/settings/approval-rules'
import {
  DEFAULT_MANAGED_WORK_POLICY,
  type ManagedWorkPolicy,
  type SandboxPreferences,
} from '../../shared/work-mode-policy'

const state = vi.hoisted(() => ({
  policy: {} as ManagedWorkPolicy,
  health: { available: true } as { available: boolean; failed?: boolean; reason?: string },
}))
vi.mock('./mxc', () => ({
  mxcResourceIdentity: (file: string) => mockResourceIdentity(file),
  readWindowsManagedWorkPolicy: () => state.policy,
  probeMxc: () => state.health,
  isLocalWindowsPath: () => true,
  classifyPowerShell: () => ({ unknown: true, operations: [] }),
}))
vi.mock('../work-mode-policy', () => ({ readUnixManagedWorkPolicy: () => state.policy }))
vi.mock('../util', () => ({ getLogger: () => ({ warn: vi.fn() }) }))

import { assertCommandIdentity, describeCommandIdentity } from './command-identity'
import { describeFileAccess, FileAccessApprovals } from './file-access'
import { configureSandboxPreferences, getSandboxBackendStatus } from './preferences'

let root: string
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-admin-policy-'))
  state.policy = { ...DEFAULT_MANAGED_WORK_POLICY }
  state.health = { available: true }
  configureSandboxPreferences(() => ({ backend: 'mxc', trustedFolders: [] }))
})
afterEach(() => {
  configureSandboxPreferences(() => undefined)
  rmSync(root, { recursive: true, force: true })
})

const matrix = [false, true].flatMap((useLegacyWindowsSandbox) =>
  [false, true].flatMap((allowSandboxSwitching) =>
    [false, true].flatMap((allowHostExecution) =>
      [false, true].flatMap((allowUnrestrictedHostExecution) =>
        ['default', 'mxc', 'legacy'].flatMap((selection) =>
          ['supported', 'unsupported', 'broken'].map((health) => ({
            useLegacyWindowsSandbox,
            allowSandboxSwitching,
            allowHostExecution,
            allowUnrestrictedHostExecution,
            selection,
            health,
          }))
        )
      )
    )
  )
)

describe('administrator policy source qualification', () => {
  test.skipIf(process.platform !== 'win32').for(matrix)(
    'backend matrix $selection/$health switching=$allowSandboxSwitching legacy=$useLegacyWindowsSandbox host=$allowHostExecution/$allowUnrestrictedHostExecution',
    (entry) => {
      const { selection: _selection, health: _health, ...policyFields } = entry
      state.policy = { ...DEFAULT_MANAGED_WORK_POLICY, ...policyFields }
      state.health =
        entry.health === 'supported'
          ? { available: true }
          : entry.health === 'unsupported'
            ? { available: false, reason: 'Unsupported Windows fixture' }
            : { available: false, failed: true, reason: 'Repair native helper fixture' }
      const preferences: SandboxPreferences = {
        backend: 'mxc',
        trustedFolders: [],
        ...(entry.selection !== 'default' ? { backendOverride: entry.selection as 'mxc' | 'legacy' } : {}),
      }
      const actual = getSandboxBackendStatus(preferences, state.policy)
      if (entry.health === 'broken')
        expect(actual).toEqual({ backend: 'mxc', unavailableReason: 'Repair native helper fixture' })
      else if (entry.health === 'unsupported')
        expect(actual).toEqual({ backend: 'legacy', fallbackReason: 'Unsupported Windows fixture' })
      else
        expect(actual).toEqual({
          backend:
            entry.allowSandboxSwitching && entry.selection !== 'default'
              ? entry.selection
              : entry.useLegacyWindowsSandbox
                ? 'legacy'
                : 'mxc',
        })
    }
  )

  test.each([
    ['networkMode', 'internet_and_localhost'],
    ['allowHostExecution', true],
    ['allowUnrestrictedHostExecution', true],
    ['allowSandboxSwitching', true],
    ['useLegacyWindowsSandbox', true],
    ['allowLocalMcp', true],
    ['runtimeReadPaths', ['C:/Program Files/KidChatSandbox-runtime']],
    ['essentialServices', [{ host: 'fixture.invalid', port: 443, protocol: 'https' }]],
    ['internalServices', [{ host: 'internal.invalid', port: 443, protocol: 'https' }]],
  ])('changing %s invalidates pending file access and remembered file/command grants', (field, value) => {
    const file = path.join(root, 'reviewed.txt')
    writeFileSync(file, 'disposable fixture')
    const capability = describeFileAccess(file, 'read')
    const approvals = new FileAccessApprovals()
    const token = approvals.issue(1, 'chat', 'pending', capability)
    const task = (current: typeof capability) =>
      approvalTaskIdentity(
        'read_file',
        { file_path: file },
        {
          type: 'file_mutation_approval',
          title: 'Read',
          preview: '',
          capability: current,
        }
      )
    const rules = rememberApproval(undefined, task(capability), { type: 'global' })
    const command = {
      command: "Write-Output 'fixture'",
      cwd: root,
      shell: 'powershell',
      executionMode: 'work-mode' as const,
    }
    const commandIdentity = describeCommandIdentity(command)
    state.policy = { ...state.policy, [field]: value }
    expect(() => approvals.consume(1, 'chat', 'pending', token)).toThrow('policy changed')
    expect(hasRememberedApproval(rules, task(describeFileAccess(file, 'read')), { sessionId: 'chat' })).toBe(false)
    expect(() => assertCommandIdentity(command, commandIdentity)).toThrow('authorization context changed')
  })
})
