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
  test('directory object replacement cannot inherit descendants and historical path-only grants need review', () => {
    const directory = {
      ...capability,
      access: 'read' as const,
      directoryIdentities: { 'd:/workspace': '1'.repeat(64) },
    }
    const grant = task(directory as never)
    const rules = rememberApproval(undefined, grant, { type: 'chat', id: 'chat' })
    const child = {
      ...directory,
      path: 'D:/workspace/child.txt',
      canonicalPath: 'D:/workspace/child.txt',
      resourceType: 'file',
    }
    expect(hasRememberedApproval(rules, task(child as never), { sessionId: 'chat' })).toBe(true)
    expect(
      hasRememberedApproval(
        rules,
        task({ ...child, directoryIdentities: { 'd:/workspace': '2'.repeat(64) } } as never),
        { sessionId: 'chat' }
      )
    ).toBe(false)
    expect(
      hasRememberedApproval(
        rememberApproval(undefined, task({ ...capability, access: 'read' } as never), { type: 'global' }),
        task(child as never),
        {}
      )
    ).toBe(false)
  })
  test('reviewing an old exact Legacy grant restores metadata without refreshing its date', () => {
    const legacyTask = task({ ...capability, executionMode: 'legacy' } as never)
    const initial = rememberApproval(undefined, legacyTask, { type: 'global' }, 1000)
    const upgraded = rememberApproval({ v: 2, allow: initial.allow }, legacyTask, { type: 'global' }, 2000)
    expect(upgraded.allow).toEqual(initial.allow)
    expect(upgraded.details).toEqual(initial.details)
  })
  test.each(['sandbox', 'legacy'] as const)(
    'directory read grants cover child read_file calls in %s mode',
    (executionMode) => {
      const directory = { ...capability, access: 'read' as const, executionMode }
      const folderTask = approvalTaskIdentity(
        'list_files',
        { path: directory.path },
        {
          type: 'file_mutation_approval',
          title: 'Read',
          preview: '',
          capability: directory,
        }
      )
      const rules = rememberApproval(undefined, folderTask, { type: 'global' })
      for (const name of ['one.txt', 'two.txt']) {
        const child = {
          ...directory,
          path: `D:/workspace/${name}`,
          canonicalPath: `D:/workspace/${name}`,
          resourceType: 'file' as const,
        }
        const readTask = approvalTaskIdentity(
          'read_file',
          { file_path: child.path },
          {
            type: 'file_mutation_approval',
            title: 'Read',
            preview: '',
            capability: child,
          }
        )
        expect(hasRememberedApproval(rules, readTask, { sessionId: 'new-chat' })).toBe(true)
        const otherMode = approvalTaskIdentity(
          'read_file',
          {},
          {
            type: 'file_mutation_approval',
            title: 'Read',
            preview: '',
            capability: { ...child, executionMode: executionMode === 'sandbox' ? 'legacy' : 'sandbox' },
          }
        )
        expect(hasRememberedApproval(rules, otherMode, {})).toBe(false)
      }
      expect(Object.keys(rules.details ?? {})).toHaveLength(1)
    }
  )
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
