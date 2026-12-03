import {
  type ApprovalRuleContext,
  type ApprovalScope,
  approvalTaskIdentity,
  hasRememberedApproval,
  rememberApproval,
} from '@chatbox/core/domain/settings'
import { createPausedToolCallExecutionContext, getToolCallPause } from '@chatbox/core/generation'
import { canRememberToolApproval, isApprovalPauseReason } from '@chatbox/core/message-approval'
import type { MessageToolCallPart } from '@shared/types'
import type { ToolSet } from 'ai'
import { settingsService } from '@/settings-runtime'

export async function rememberToolApproval(part: MessageToolCallPart, scope: ApprovalScope): Promise<void> {
  if (!isApprovalPauseReason(part.pauseReason)) throw new Error('This tool call is not waiting for approval')
  if (!canRememberToolApproval(part.toolName, part.pauseReason))
    throw new Error('This tool requires approval for every execution')
  const task = approvalTaskIdentity(part.toolName, part.args, part.pauseReason)
  const previous = settingsService.getSettings().approvalRules
  const next = rememberApproval(previous, task, scope)
  const addedKey = Object.keys(next.allow).find((key) => previous?.allow[key] !== 1)
  if (!addedKey) {
    await settingsService.flushPersistence()
    return
  }
  settingsService.updateSettings({ approvalRules: next })
  // Do not continue execution if saving the decision fails.
  try {
    await settingsService.flushPersistence()
  } catch (error) {
    settingsService.updateSettings((settings) => {
      const allow = { ...settings.approvalRules?.allow }
      delete allow[addedKey]
      return { approvalRules: { v: 1, allow } }
    })
    try {
      await settingsService.flushPersistence()
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Failed to save the approval and restore settings')
    }
    throw error
  }
}

/** Retry only after the tool validates and reaches its normal approval boundary. */
export function withRememberedApprovals(tools: ToolSet, context: ApprovalRuleContext): ToolSet {
  return Object.fromEntries(
    Object.entries(tools).map(([toolName, tool]) => {
      const execute = tool.execute
      if (!execute || !canRememberToolApproval(toolName)) return [toolName, tool]
      return [
        toolName,
        {
          ...tool,
          execute: async (args, options) => {
            try {
              return await execute(args, options)
            } catch (error) {
              const pause = getToolCallPause(error)
              if (!pause || pause.toolCallId !== options.toolCallId || !isApprovalPauseReason(pause.pauseReason))
                throw error
              const task = approvalTaskIdentity(toolName, args, pause.pauseReason)
              if (!canRememberToolApproval(toolName, pause.pauseReason)) throw error
              if (!hasRememberedApproval(settingsService.getSettings().approvalRules, task, context)) throw error
              await settingsService.flushPersistence()
              options.abortSignal?.throwIfAborted()
              // Bind this execution to the freshly checked cwd, retry and file version.
              return execute(args, {
                ...options,
                ...createPausedToolCallExecutionContext(pause, options.toolCallId, options.abortSignal),
              })
            }
          },
        } satisfies ToolSet[string],
      ]
    })
  )
}
