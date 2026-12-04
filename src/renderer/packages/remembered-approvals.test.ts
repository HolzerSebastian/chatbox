import { type ApprovalRules, approvalTaskIdentity, rememberApproval } from '@chatbox/core/domain/settings'
import type { ApprovalPauseReason } from '@chatbox/core/message-approval'
import type { MessageToolCallPart } from '@shared/types'
import type { ToolSet } from 'ai'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

const state = vi.hoisted(() => ({ approvalRules: undefined as ApprovalRules | undefined }))
const flush = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const warn = vi.hoisted(() => vi.fn())
const filePlan = vi.hoisted(() => vi.fn())
vi.mock('@/platform', () => ({
  default: {
    sandboxPlanFileAccess: filePlan,
    sandboxApproveFileAccess: vi.fn(async () => 'scoped-token'),
  },
}))
vi.mock('@/lib/utils', () => ({ getLogger: () => ({ warn }) }))
vi.mock('@/settings-runtime', () => ({
  settingsService: {
    getSettings: () => state,
    updateSettings: (update: Partial<typeof state> | ((settings: typeof state) => Partial<typeof state>)) =>
      Object.assign(state, typeof update === 'function' ? update(state) : update),
    flushPersistence: flush,
  },
}))

import { AppActionApprovalPausedError } from './app-action-approval'
import { ensureFileAccess, fileAccessResult } from './model-calls/toolsets/file-access'
import { rememberToolApproval, revokePersistentApprovals, withRememberedApprovals } from './remembered-approvals'
import {
  CommandEscalationApprovalPausedError,
  FileMutationApprovalPausedError,
  UserExecApprovalPausedError,
} from './user-exec-approval'

const pause: ApprovalPauseReason = {
  type: 'user_exec_approval',
  approvalPolicy: 'rememberable',
  command: 'Remove-Item file.txt',
  workdir: 'C:/project',
}
const args = { command: pause.command }
const part = {
  type: 'tool-call',
  state: 'paused',
  toolName: 'run_command',
  toolCallId: 'old-call',
  args,
  pauseReason: pause,
} as MessageToolCallPart
const options = { toolCallId: 'new-call', messages: [], context: undefined }
beforeEach(() => {
  warn.mockClear()
  state.approvalRules = undefined
  flush.mockReset().mockResolvedValue(undefined)
})

describe('remembered tool approval execution', () => {
  it.each(['sandbox', 'legacy'] as const)(
    'a remembered list grant authorizes child reads in %s without a new decision',
    async (executionMode) => {
      const directory = {
        kind: 'filesystem' as const,
        access: 'read' as const,
        resourceType: 'directory' as const,
        path: 'D:/fixtures/read-a',
        canonicalPath: 'D:/fixtures/read-a',
        platform: 'win32' as const,
        policyKey: 'a'.repeat(64),
        executionMode,
      }
      state.approvalRules = rememberApproval(
        undefined,
        approvalTaskIdentity(
          'list_files',
          {},
          {
            type: 'file_mutation_approval',
            title: 'Read',
            preview: '',
            capability: directory,
          }
        ),
        { type: 'global' }
      )
      filePlan.mockImplementation(async ({ path }) => ({
        authorized: false,
        capability: { ...directory, path, canonicalPath: path, resourceType: 'file' },
      }))
      const context = {
        sessionId: 'new-chat',
        provider: { type: 'local', init: async () => ({ success: true }) } as never,
      }
      const execute = vi.fn(async (input, options) => {
        const grant = await ensureFileAccess(context, input.file_path, 'read', options)
        return fileAccessResult(grant, { content: 'fixture' })
      })
      const tool = withRememberedApprovals(
        { read_file: { inputSchema: z.unknown(), execute } },
        { sessionId: 'new-chat' }
      ).read_file
      for (const name of ['one.txt', 'two.txt']) {
        await expect(tool.execute?.({ file_path: `${directory.path}/${name}` }, options)).resolves.toMatchObject({
          content: 'fixture',
          fileAccess: { approvalRequired: false, approvalSource: 'persistent' },
        })
      }
      await expect(tool.execute?.({ file_path: 'D:/fixtures/read-b/new.txt' }, options)).rejects.toBeInstanceOf(
        FileMutationApprovalPausedError
      )
    }
  )
  it('revokes every scope and serializes a grant followed by revocation', async () => {
    await rememberToolApproval(part, { type: 'global' })
    await rememberToolApproval(part, { type: 'chat', id: 'chat-a' })
    await rememberToolApproval(part, { type: 'project', id: 'project-a' })
    expect(await revokePersistentApprovals()).toBe(3)
    expect(state.approvalRules?.allow).toEqual({})
    const grant = rememberToolApproval(part, { type: 'global' })
    const revoke = revokePersistentApprovals()
    await grant
    expect(await revoke).toBe(1)
    expect(state.approvalRules?.allow).toEqual({})
  })

  it('revokes only sufficiently old grants and restores the prior ledger after a write failure', async () => {
    const now = Date.now(),
      day = 86_400_000
    let rules = rememberApproval(undefined, 'old', { type: 'global' }, now - 91 * day)
    rules = rememberApproval(rules, 'new', { type: 'chat', id: 'chat-a' }, now - 20 * day)
    state.approvalRules = rules
    flush.mockRejectedValueOnce(new Error('Disk full'))
    await expect(revokePersistentApprovals(90)).rejects.toThrow('Disk full')
    expect(state.approvalRules).toEqual(rules)
    expect(await revokePersistentApprovals(90)).toBe(1)
    expect(Object.values(state.approvalRules?.allow)).toEqual([now - 20 * day])
  })

  it('does not use an automatic approval revoked while persistence was pending', async () => {
    const error = new UserExecApprovalPausedError(
      options.toolCallId,
      pause.command,
      undefined,
      undefined,
      pause.workdir,
      'rememberable'
    )
    state.approvalRules = rememberApproval(undefined, approvalTaskIdentity('run_command', args, pause), {
      type: 'global',
    })
    let finish: (() => void) | undefined
    flush.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const execute = vi.fn(() => {
      throw error
    })
    const request = withRememberedApprovals(
      { run_command: { inputSchema: z.unknown(), execute } },
      {}
    ).run_command.execute?.(args, options)
    const rejected = expect(request).rejects.toBe(error)
    await vi.waitFor(() => expect(flush).toHaveBeenCalledOnce())
    state.approvalRules = { v: 2, allow: {} }
    finish?.()
    await rejected
    expect(execute).toHaveBeenCalledOnce()
  })

  it('stops automatic grants as soon as revocation is requested, even behind a pending save', async () => {
    state.approvalRules = rememberApproval(undefined, approvalTaskIdentity('run_command', args, pause), {
      type: 'global',
    })
    let finish: (() => void) | undefined
    flush.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const grant = rememberToolApproval(part, { type: 'global' })
    await vi.waitFor(() => expect(flush).toHaveBeenCalledOnce())
    const revocation = revokePersistentApprovals()
    const error = new UserExecApprovalPausedError(
      options.toolCallId,
      pause.command,
      undefined,
      undefined,
      pause.workdir,
      'rememberable'
    )
    const execute = vi.fn((_args, ctx) => {
      if (!ctx.approved) throw error
      return { success: true }
    })
    try {
      await expect(
        withRememberedApprovals({ run_command: { inputSchema: z.unknown(), execute } }, {}).run_command.execute?.(
          args,
          options
        )
      ).rejects.toBe(error)
      expect(execute).toHaveBeenCalledOnce()
    } finally {
      finish?.()
      await grant
      await revocation
    }
    expect(state.approvalRules?.allow).toEqual({})
  })

  it('rechecks the project before using an automatic grant', async () => {
    const error = new UserExecApprovalPausedError(
      options.toolCallId,
      pause.command,
      undefined,
      undefined,
      pause.workdir,
      'rememberable'
    )
    state.approvalRules = rememberApproval(undefined, approvalTaskIdentity('run_command', args, pause), {
      type: 'project',
      id: 'project-a',
    })
    const resolveProjectId = vi.fn().mockResolvedValueOnce('project-a').mockResolvedValue('project-b')
    const execute = vi.fn(() => {
      throw error
    })
    await expect(
      withRememberedApprovals(
        { run_command: { inputSchema: z.unknown(), execute } },
        { sessionId: 'chat', resolveProjectId }
      ).run_command.execute?.(args, options)
    ).rejects.toBe(error)
    expect(execute).toHaveBeenCalledOnce()
  })

  it('requests manual approval when project membership cannot be verified', async () => {
    const error = new UserExecApprovalPausedError(
      options.toolCallId,
      pause.command,
      undefined,
      undefined,
      pause.workdir,
      'rememberable'
    )
    state.approvalRules = rememberApproval(undefined, approvalTaskIdentity('run_command', args, pause), {
      type: 'project',
      id: 'project-a',
    })
    const execute = vi.fn(() => {
      throw error
    })
    const tools = withRememberedApprovals(
      { run_command: { inputSchema: z.unknown(), execute } },
      {
        sessionId: 'chat-a',
        projectId: 'project-a',
        resolveProjectId: async () => {
          throw new Error('Project storage unavailable')
        },
      }
    )
    await expect(tools.run_command.execute?.(args, options)).rejects.toBe(error)
    expect(execute).toHaveBeenCalledOnce()
    expect(warn).toHaveBeenCalled()
  })

  it('uses project grants in other chats of the same project, and not in a different project', async () => {
    state.approvalRules = rememberApproval(undefined, approvalTaskIdentity('run_command', args, pause), {
      type: 'project',
      id: 'project-a',
    })
    const execute = vi.fn((_args, ctx) => {
      if (!ctx.approved)
        throw new UserExecApprovalPausedError(
          ctx.toolCallId,
          pause.command,
          undefined,
          undefined,
          pause.workdir,
          'rememberable'
        )
      return { success: true }
    })
    for (const sessionId of ['chat-a', 'chat-b']) {
      const tools = withRememberedApprovals(
        { run_command: { inputSchema: z.unknown(), execute } },
        { sessionId, resolveProjectId: async () => 'project-a' }
      )
      await expect(tools.run_command.execute?.(args, options)).resolves.toMatchObject({ success: true })
    }
    const other = withRememberedApprovals(
      { run_command: { inputSchema: z.unknown(), execute } },
      { sessionId: 'chat-c', resolveProjectId: async () => 'project-b' }
    )
    await expect(other.run_command.execute?.(args, options)).rejects.toBeInstanceOf(UserExecApprovalPausedError)
  })

  it.each(['global', 'chat'] as const)('does not require project metadata for a %s grant', async (type) => {
    state.approvalRules = rememberApproval(
      undefined,
      approvalTaskIdentity('run_command', args, pause),
      type === 'global' ? { type } : { type, id: 'chat-a' }
    )
    const resolveProjectId = vi.fn(async () => {
      throw new Error('Project storage unavailable')
    })
    const execute = vi.fn((_args, ctx) => {
      if (!ctx.approved)
        throw new UserExecApprovalPausedError(
          ctx.toolCallId,
          pause.command,
          undefined,
          undefined,
          pause.workdir,
          'rememberable'
        )
      return { success: true }
    })
    const tools = withRememberedApprovals(
      { run_command: { inputSchema: z.unknown(), execute } },
      { sessionId: 'chat-a', resolveProjectId }
    )
    await expect(tools.run_command.execute?.(args, options)).resolves.toMatchObject({ success: true })
    expect(resolveProjectId).not.toHaveBeenCalled()
  })
  it('refuses remembered grants for deletion even if an imported pause omits its policy', async () => {
    const deletion = {
      ...part,
      toolName: 'delete_files',
      pauseReason: {
        type: 'app_action_approval' as const,
        action: 'files.delete',
        title: 'Delete',
        preview: 'Delete file',
      },
    }
    await expect(rememberToolApproval(deletion, { type: 'global' })).rejects.toThrow('every execution')
    expect(state.approvalRules).toBeUndefined()
    state.approvalRules = rememberApproval(
      undefined,
      approvalTaskIdentity(deletion.toolName, args, deletion.pauseReason),
      { type: 'global' }
    )
    const error = new AppActionApprovalPausedError(options.toolCallId, 'files.delete', 'Delete', 'Delete file')
    const execute = vi.fn(() => {
      throw error
    })
    const wrapped = withRememberedApprovals({ delete_files: { inputSchema: z.unknown(), execute } }, {})
    await expect(async () => wrapped.delete_files.execute?.(args, options)).rejects.toBe(error)
    expect(execute).toHaveBeenCalledOnce()
    expect(flush).not.toHaveBeenCalled()
  })

  it('honors once-only policy for future tools without a built-in name', async () => {
    const reason = {
      type: 'app_action_approval' as const,
      action: 'custom',
      title: 'Custom',
      preview: '',
      approvalPolicy: 'once' as const,
    }
    const custom = { ...part, toolName: 'future_tool', pauseReason: reason }
    await expect(rememberToolApproval(custom, { type: 'global' })).rejects.toThrow('every execution')
    state.approvalRules = rememberApproval(undefined, approvalTaskIdentity(custom.toolName, args, reason), {
      type: 'global',
    })
    const error = new AppActionApprovalPausedError(options.toolCallId, 'custom', 'Custom', '', undefined, 'once')
    const execute = vi.fn(() => {
      throw error
    })
    const wrapped = withRememberedApprovals({ future_tool: { inputSchema: z.unknown(), execute } }, {})
    await expect(wrapped.future_tool.execute?.(args, options)).rejects.toBe(error)
    expect(execute).toHaveBeenCalledOnce()
    expect(flush).not.toHaveBeenCalled()
  })
  it('persists a grant before running and deduplicates repeated decisions', async () => {
    await rememberToolApproval(part, { type: 'global' })
    await rememberToolApproval(part, { type: 'global' })
    expect(flush).toHaveBeenCalledTimes(2)
    expect(Object.keys(state.approvalRules?.allow ?? {})).toHaveLength(1)
    const execute = vi.fn((_args, ctx) => {
      if (!ctx.approved)
        throw new UserExecApprovalPausedError(
          ctx.toolCallId,
          pause.command,
          undefined,
          undefined,
          pause.workdir,
          'rememberable'
        )
      expect(ctx.approvalWorkdir).toBe(pause.workdir)
      return { success: true }
    })
    const tools = withRememberedApprovals({ run_command: { inputSchema: z.unknown(), execute } } as ToolSet, {
      sessionId: 'another-chat',
    })
    await expect(tools.run_command.execute?.(args, options)).resolves.toEqual({ success: true })
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('keeps unknown tasks paused and propagates ordinary execution errors', async () => {
    const error = new UserExecApprovalPausedError(
      options.toolCallId,
      pause.command,
      undefined,
      undefined,
      pause.workdir,
      'rememberable'
    )
    const execute = vi.fn(() => {
      throw error
    })
    const tools = withRememberedApprovals({ run_command: { inputSchema: z.unknown(), execute } } as ToolSet, {})
    await expect(tools.run_command.execute?.(args, options)).rejects.toBe(error)
    expect(execute).toHaveBeenCalledOnce()
    execute.mockImplementation(() => {
      throw new Error('Execution failed')
    })
    await expect(tools.run_command.execute?.(args, options)).rejects.toThrow('Execution failed')
  })

  it('rolls back a grant when persistence fails', async () => {
    flush.mockRejectedValueOnce(new Error('Disk full'))
    await expect(rememberToolApproval(part, { type: 'global' })).rejects.toThrow('Disk full')
    expect(state.approvalRules).toBeUndefined()
  })

  it('binds remembered edits to the freshly previewed file version', async () => {
    const filePause: ApprovalPauseReason = {
      type: 'file_mutation_approval',
      title: 'Edit file',
      preview: '',
      editPreview: { version: 'old' },
    }
    state.approvalRules = rememberApproval(undefined, approvalTaskIdentity('edit_file', args, filePause), {
      type: 'global',
    })
    const execute = vi.fn((_args, ctx) => {
      if (!ctx.approved)
        throw new FileMutationApprovalPausedError(ctx.toolCallId, 'Edit file', '', undefined, { version: 'fresh' })
      expect(ctx.approvalFileVersion).toBe('fresh')
      return { success: true }
    })
    await withRememberedApprovals(
      { edit_file: { inputSchema: z.unknown(), execute } } as ToolSet,
      {}
    ).edit_file.execute?.(args, options)
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('binds remembered host retries to the current failure', async () => {
    const retry: ApprovalPauseReason = {
      type: 'command_escalation_approval',
      command: pause.command,
      workdir: pause.workdir!,
      retryOf: 'old',
      justification: 'Host access',
    }
    state.approvalRules = rememberApproval(undefined, approvalTaskIdentity('run_command', args, retry), {
      type: 'global',
    })
    const execute = vi.fn((_args, ctx) => {
      if (!ctx.approved)
        throw new CommandEscalationApprovalPausedError(
          ctx.toolCallId,
          pause.command,
          'fresh-retry',
          'Host access',
          pause.workdir!
        )
      expect(ctx.approvalRetryOf).toBe('fresh-retry')
      return { success: true }
    })
    await expect(
      withRememberedApprovals(
        { run_command: { inputSchema: z.unknown(), execute } } as ToolSet,
        {}
      ).run_command.execute?.(args, options)
    ).rejects.toMatchObject({ name: 'CommandEscalationApprovalPausedError' })
    expect(execute).toHaveBeenCalledOnce()
  })

  it('checks cancellation before an approved retry', async () => {
    await rememberToolApproval(part, { type: 'global' })
    const controller = new AbortController()
    controller.abort()
    const execute = vi.fn(() => {
      throw new UserExecApprovalPausedError(
        options.toolCallId,
        pause.command,
        undefined,
        undefined,
        pause.workdir,
        'rememberable'
      )
    })
    await expect(
      withRememberedApprovals(
        { run_command: { inputSchema: z.unknown(), execute } } as ToolSet,
        {}
      ).run_command.execute?.(args, {
        ...options,
        abortSignal: controller.signal,
      })
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(execute).toHaveBeenCalledOnce()
  })
})
