import { type ApprovalRules, approvalTaskIdentity, rememberApproval } from '@chatbox/core/domain/settings'
import type { ApprovalPauseReason } from '@chatbox/core/message-approval'
import type { MessageToolCallPart } from '@shared/types'
import type { ToolSet } from 'ai'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

const state = vi.hoisted(() => ({ approvalRules: undefined as ApprovalRules | undefined }))
const flush = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
vi.mock('@/settings-runtime', () => ({
  settingsService: {
    getSettings: () => state,
    updateSettings: (update: Partial<typeof state> | ((settings: typeof state) => Partial<typeof state>)) =>
      Object.assign(state, typeof update === 'function' ? update(state) : update),
    flushPersistence: flush,
  },
}))

import { AppActionApprovalPausedError } from './app-action-approval'
import { rememberToolApproval, withRememberedApprovals } from './remembered-approvals'
import {
  CommandEscalationApprovalPausedError,
  FileMutationApprovalPausedError,
  UserExecApprovalPausedError,
} from './user-exec-approval'

const pause: ApprovalPauseReason = {
  type: 'user_exec_approval',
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
  state.approvalRules = undefined
  flush.mockReset().mockResolvedValue(undefined)
})

describe('remembered tool approval execution', () => {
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
    await expect(async () => wrapped.delete_files.execute!(args, options)).rejects.toBe(error)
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
    await expect(wrapped.future_tool.execute!(args, options)).rejects.toBe(error)
    expect(execute).toHaveBeenCalledOnce()
    expect(flush).not.toHaveBeenCalled()
  })
  it('persists a grant before running and deduplicates repeated decisions', async () => {
    await rememberToolApproval(part, { type: 'global' })
    await rememberToolApproval(part, { type: 'global' })
    expect(flush).toHaveBeenCalledTimes(2)
    expect(Object.keys(state.approvalRules!.allow)).toHaveLength(1)
    const execute = vi.fn((_args, ctx) => {
      if (!ctx.approved)
        throw new UserExecApprovalPausedError(ctx.toolCallId, pause.command, undefined, undefined, pause.workdir)
      expect(ctx.approvalWorkdir).toBe(pause.workdir)
      return { success: true }
    })
    const tools = withRememberedApprovals({ run_command: { inputSchema: z.unknown(), execute } } as ToolSet, {
      sessionId: 'another-chat',
    })
    await expect(tools.run_command.execute!(args, options)).resolves.toEqual({ success: true })
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('keeps unknown tasks paused and propagates ordinary execution errors', async () => {
    const error = new UserExecApprovalPausedError(
      options.toolCallId,
      pause.command,
      undefined,
      undefined,
      pause.workdir
    )
    const execute = vi.fn(() => {
      throw error
    })
    const tools = withRememberedApprovals({ run_command: { inputSchema: z.unknown(), execute } } as ToolSet, {})
    await expect(tools.run_command.execute!(args, options)).rejects.toBe(error)
    expect(execute).toHaveBeenCalledOnce()
    execute.mockImplementation(() => {
      throw new Error('Execution failed')
    })
    await expect(tools.run_command.execute!(args, options)).rejects.toThrow('Execution failed')
  })

  it('rolls back a grant when persistence fails', async () => {
    flush.mockRejectedValueOnce(new Error('Disk full'))
    await expect(rememberToolApproval(part, { type: 'global' })).rejects.toThrow('Disk full')
    expect(state.approvalRules?.allow).toEqual({})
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
    await withRememberedApprovals({ edit_file: { inputSchema: z.unknown(), execute } } as ToolSet, {}).edit_file
      .execute!(args, options)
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
    await withRememberedApprovals({ run_command: { inputSchema: z.unknown(), execute } } as ToolSet, {}).run_command
      .execute!(args, options)
  })

  it('checks cancellation before an approved retry', async () => {
    await rememberToolApproval(part, { type: 'global' })
    const controller = new AbortController()
    controller.abort()
    const execute = vi.fn(() => {
      throw new UserExecApprovalPausedError(options.toolCallId, pause.command, undefined, undefined, pause.workdir)
    })
    await expect(
      withRememberedApprovals({ run_command: { inputSchema: z.unknown(), execute } } as ToolSet, {}).run_command
        .execute!(args, {
        ...options,
        abortSignal: controller.signal,
      })
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(execute).toHaveBeenCalledOnce()
  })
})
