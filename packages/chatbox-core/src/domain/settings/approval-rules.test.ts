import { describe, expect, it } from 'vitest'
import type { ApprovalPauseReason } from '../../message-approval'
import {
  type ApprovalRules,
  ApprovalRulesSchema,
  approvalTaskIdentity,
  hasRememberedApproval,
  rememberApproval,
  revokeApprovalRules,
} from './approval-rules'

const pause: ApprovalPauseReason = {
  type: 'user_exec_approval',
  command: 'Remove-Item file.txt',
  workdir: 'C:/project',
}
const task = approvalTaskIdentity('run_command', { command: pause.command }, pause)

describe('remembered approval rules', () => {
  it.each(['global', 'chat', 'project'] as const)(
    'exact normal host commands support %s scope without crossing an execution boundary',
    (type) => {
      const exact = {
        type: 'user_exec_approval' as const,
        command: 'custom powershell command',
        workdir: 'C:/project',
        approvalPolicy: 'rememberable' as const,
        commandIdentity: 'a'.repeat(64),
      }
      const task = approvalTaskIdentity('user_exec', { command: exact.command }, exact)
      const scope = type === 'global' ? { type } : { type, id: type === 'chat' ? 'chat-a' : 'project-a' }
      const rules = rememberApproval(undefined, task, scope)
      expect(hasRememberedApproval(rules, task, { sessionId: 'chat-a', projectId: 'project-a' })).toBe(true)
      const changed = approvalTaskIdentity(
        'user_exec',
        { command: exact.command },
        { ...exact, commandIdentity: 'b'.repeat(64) }
      )
      expect(hasRememberedApproval(rules, changed, { sessionId: 'chat-a', projectId: 'project-a' })).toBe(false)
      if (type !== 'global')
        expect(hasRememberedApproval(rules, task, { sessionId: 'other', projectId: 'other' })).toBe(false)
    }
  )
  it('deduplicates compact global grants and restores them from JSON on another computer', () => {
    const rules = rememberApproval(undefined, task, { type: 'global' })
    expect(rememberApproval(rules, task, { type: 'global' })).toEqual(rules)
    expect(JSON.stringify(rules)).not.toContain('file.txt')
    expect(JSON.stringify(rules).length).toBeLessThan(100)
    const restored = ApprovalRulesSchema.parse(JSON.parse(JSON.stringify(rules)))
    expect(hasRememberedApproval(restored, task, { sessionId: 'different-chat', projectId: 'different-project' })).toBe(
      true
    )
  })

  it('isolates chat and project grants and rejects missing scope identities', () => {
    let rules = rememberApproval(undefined, task, { type: 'chat', id: 'chat-a' })
    rules = rememberApproval(rules, task, { type: 'project', id: 'project-a' })
    expect(hasRememberedApproval(rules, task, { sessionId: 'chat-a' })).toBe(true)
    expect(hasRememberedApproval(rules, task, { sessionId: 'chat-b', projectId: 'project-a' })).toBe(true)
    expect(hasRememberedApproval(rules, task, { sessionId: 'chat-b', projectId: 'project-b' })).toBe(false)
    expect(hasRememberedApproval(rules, task, {})).toBe(false)
    expect(() => rememberApproval(undefined, task, { type: 'project', id: '' })).toThrow()
  })

  it('requires the same command, arguments, tool, workdir and execution boundary', () => {
    const rules = rememberApproval(undefined, task, { type: 'global' })
    const changed = [
      approvalTaskIdentity(
        'run_command',
        { command: 'Remove-Item other.txt' },
        { ...pause, command: 'Remove-Item other.txt' }
      ),
      approvalTaskIdentity('run_command', { command: pause.command }, { ...pause, workdir: 'C:/other' }),
      approvalTaskIdentity('user_exec', { command: pause.command }, pause),
      approvalTaskIdentity('run_command', { command: pause.command, shell: 'bash' }, pause),
      approvalTaskIdentity(
        'run_command',
        { command: pause.command },
        {
          type: 'command_escalation_approval',
          command: pause.command,
          workdir: 'C:/project',
          retryOf: 'retry',
          justification: 'Host access',
        }
      ),
    ]
    for (const identity of changed) expect(hasRememberedApproval(rules, identity, {})).toBe(false)
  })

  it('canonicalizes object order while preserving array order and literal command whitespace', () => {
    const args = { command: pause.command, env: { a: 1, b: 2 } }
    expect(approvalTaskIdentity('run_command', args, pause)).toBe(
      approvalTaskIdentity(
        'run_command',
        { env: { b: 2, a: 1 }, command: pause.command },
        { ...pause, explanation: 'New explanation' }
      )
    )
    expect(approvalTaskIdentity('run_command', [1, 2], pause)).not.toBe(
      approvalTaskIdentity('run_command', [2, 1], pause)
    )
    expect(approvalTaskIdentity('run_command', args, { ...pause, command: `${pause.command} ` })).not.toBe(
      approvalTaskIdentity('run_command', args, pause)
    )
  })

  it('ignores transient edit versions and retry IDs', () => {
    const file: ApprovalPauseReason = {
      type: 'file_mutation_approval',
      title: 'Edit file',
      preview: 'diff',
      editPreview: { version: 'old' },
    }
    expect(approvalTaskIdentity('edit_file', { file_path: '/file', edits: [] }, file)).toBe(
      approvalTaskIdentity(
        'edit_file',
        { file_path: '/file', edits: [] },
        { ...file, preview: 'new diff', editPreview: { version: 'new' } }
      )
    )
    const retry: ApprovalPauseReason = {
      type: 'command_escalation_approval',
      command: 'cmd',
      workdir: '/repo',
      retryOf: 'first',
      justification: 'First',
    }
    expect(approvalTaskIdentity('run_command', {}, retry)).toBe(
      approvalTaskIdentity('run_command', {}, { ...retry, retryOf: 'second', justification: 'Second' })
    )
    expect(
      approvalTaskIdentity(
        'run_command',
        { command: 'cmd', timeout: 1000, justification: 'First', workdir: '/repo' },
        retry
      )
    ).toBe(approvalTaskIdentity('run_command', { command: 'cmd', timeout: 2000, justification: 'Second' }, retry))
  })

  it('rejects malformed grants and unsupported storage versions', () => {
    expect(ApprovalRulesSchema.safeParse({ v: 3, allow: {} }).success).toBe(false)
    expect(ApprovalRulesSchema.safeParse({ v: 1, allow: { '*': 1 } }).success).toBe(false)
    expect(ApprovalRulesSchema.safeParse({ v: 1, allow: { ['a'.repeat(64)]: true } }).success).toBe(false)
  })

  it('keeps creation dates stable when the same approval is granted again', () => {
    const rules = rememberApproval(undefined, task, { type: 'global' }, 1000)
    expect(Object.values(rules.allow)).toEqual([1000])
    expect(rememberApproval(rules, task, { type: 'global' }, 2000)).toBe(rules)
  })

  it.each([false, null, 'allow', NaN, Infinity, -1])('does not honor a malformed grant value %s', (value) => {
    const valid = rememberApproval(undefined, task, { type: 'global' }, 1000)
    const key = Object.keys(valid.allow)[0]
    const malformed = { v: 2, allow: { [key]: value } } as unknown as ApprovalRules
    expect(hasRememberedApproval(malformed, task, {})).toBe(false)
    expect(rememberApproval(malformed, task, { type: 'global' }, 2000).allow[key]).toBe(2000)
  })

  it('revokes every scope, or only grants at least N days old with an inclusive cutoff', () => {
    const now = Date.UTC(2026, 11, 3),
      day = 86_400_000
    let rules = rememberApproval(undefined, 'old-global', { type: 'global' }, now - 91 * day)
    rules = rememberApproval(rules, 'boundary-chat', { type: 'chat', id: 'chat-a' }, now - 90 * day)
    rules = rememberApproval(rules, 'new-project', { type: 'project', id: 'project-a' }, now - 89 * day)
    const remaining = revokeApprovalRules(rules, 90, now)
    expect(hasRememberedApproval(remaining, 'old-global', {})).toBe(false)
    expect(hasRememberedApproval(remaining, 'boundary-chat', { sessionId: 'chat-a' })).toBe(false)
    expect(hasRememberedApproval(remaining, 'new-project', { projectId: 'project-a' })).toBe(true)
    expect(revokeApprovalRules(rules).allow).toEqual({})
    expect(revokeApprovalRules(remaining, 90, now)).toBe(remaining)
  })

  it('migrates undated legacy approvals without losing permission and includes them in age revocation', () => {
    const current = rememberApproval(undefined, task, { type: 'global' }, 1000)
    const key = Object.keys(current.allow)[0]
    const migrated = ApprovalRulesSchema.parse({ v: 1, allow: { [key]: 1 } })
    expect(migrated).toEqual({ v: 2, allow: { [key]: 0 } })
    expect(hasRememberedApproval(migrated, task, {})).toBe(true)
    expect(revokeApprovalRules(migrated, 30).allow).toEqual({})
  })

  it.each([0, -1, 1.5, NaN, Infinity])('rejects invalid age %s', (days) => {
    expect(() => revokeApprovalRules(undefined, days)).toThrow('positive whole number')
  })
})
