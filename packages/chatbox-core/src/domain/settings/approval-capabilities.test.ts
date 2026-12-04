import { describe, expect, test } from 'vitest'
import type { ApprovalPauseReason } from '../../message-approval'
import { approvalTaskIdentity, hasRememberedApproval, rememberApproval, revokeApprovalRules } from './approval-rules'

const capability = {
  kind: 'filesystem' as const,
  access: 'write' as const,
  path: 'D:/workspace',
  canonicalPath: 'D:/workspace',
  resourceType: 'directory' as const,
  platform: 'win32' as const,
  policyKey: 'a'.repeat(64),
  executionMode: 'sandbox' as const,
}
const task = (value = capability, content = 'test') =>
  approvalTaskIdentity('write_file', { content }, {
    type: 'file_mutation_approval',
    title: 'Write',
    preview: '',
    capability: value,
  } as ApprovalPauseReason)
describe('capability approval persistence', () => {
  test('covers changed payloads and descendants while retaining resource, operation, policy and project boundaries', () => {
    const rules = rememberApproval(undefined, task(), { type: 'project', id: 'project' }, 1000)
    expect(
      hasRememberedApproval(
        rules,
        task(
          {
            ...capability,
            path: 'D:/workspace/new.txt',
            canonicalPath: 'D:/workspace/new.txt',
            resourceType: 'file',
          } as never,
          'test2'
        ),
        { projectId: 'project' }
      )
    ).toBe(true)
    for (const changed of [
      { canonicalPath: 'D:/workspace-other/file' },
      { policyKey: 'b'.repeat(64) },
      { access: 'read' },
      { executionMode: 'host' },
    ])
      expect(hasRememberedApproval(rules, task({ ...capability, ...changed } as never), { projectId: 'project' })).toBe(
        false
      )
    expect(hasRememberedApproval(rules, task(), { projectId: 'other' })).toBe(false)
    expect(revokeApprovalRules(rules).allow).toEqual({})
  })
  test('legacy exact grants do not broaden into filesystem capabilities', () => {
    const exact = approvalTaskIdentity(
      'write_file',
      { content: 'test' },
      { type: 'file_mutation_approval', title: 'Write', preview: '' }
    )
    expect(hasRememberedApproval(rememberApproval(undefined, exact, { type: 'global' }), task(), {})).toBe(false)
  })
})
