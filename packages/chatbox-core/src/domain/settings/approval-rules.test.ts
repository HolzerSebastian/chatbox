import { describe, expect, it } from 'vitest'
import type { ApprovalPauseReason } from '../../message-approval'
import { ApprovalRulesSchema, approvalTaskIdentity, hasRememberedApproval, rememberApproval } from './approval-rules'

const pause: ApprovalPauseReason = {
  type: 'user_exec_approval',
  command: 'Remove-Item file.txt',
  workdir: 'C:/project',
}
const task = approvalTaskIdentity('run_command', { command: pause.command }, pause)

describe('remembered approval rules', () => {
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
    expect(ApprovalRulesSchema.safeParse({ v: 2, allow: {} }).success).toBe(false)
    expect(ApprovalRulesSchema.safeParse({ v: 1, allow: { '*': 1 } }).success).toBe(false)
    expect(ApprovalRulesSchema.safeParse({ v: 1, allow: { ['a'.repeat(64)]: true } }).success).toBe(false)
  })
})
