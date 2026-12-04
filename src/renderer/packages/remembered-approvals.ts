import {
  type ApprovalRuleContext,
  type ApprovalRules,
  type ApprovalScope,
  approvalTaskIdentities,
  approvalTaskIdentity,
  hasRememberedApproval,
  rememberApproval,
  revokeApprovalKey,
  revokeApprovalRules,
} from '@chatbox/core/domain/settings'
import { createPausedToolCallExecutionContext, getToolCallPause } from '@chatbox/core/generation'
import { canRememberToolApproval, isApprovalPauseReason } from '@chatbox/core/message-approval'
import type { MessageToolCallPart } from '@shared/types'
import type { ToolSet } from 'ai'
import { getLogger } from '@/lib/utils'
import { settingsService } from '@/settings-runtime'

const log = getLogger('remembered-approvals')

let mutationQueue: Promise<void> = Promise.resolve()
let pendingRevocations = 0
function mutateApprovals<T>(action: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(action)
  // The caller receives the rejection; a failed write must not block later requests.
  mutationQueue = result.then(
    () => undefined,
    () => undefined
  )
  return result
}

async function persistApprovalRules(update: (rules: ApprovalRules | undefined) => ApprovalRules): Promise<number> {
  const previous = settingsService.getSettings().approvalRules
  const next = update(previous)
  const removed = Object.keys(previous?.allow ?? {}).length - Object.keys(next.allow).length
  if (next === previous) {
    await settingsService.flushPersistence()
    return removed
  }
  settingsService.updateSettings({ approvalRules: next })
  try {
    await settingsService.flushPersistence()
  } catch (error) {
    settingsService.updateSettings({ approvalRules: previous })
    try {
      await settingsService.flushPersistence()
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Failed to save approval policy and restore settings')
    }
    throw error
  }
  return removed
}

export function revokePersistentApprovals(olderThanDays?: number): Promise<number> {
  pendingRevocations++
  return mutateApprovals(() => persistApprovalRules((rules) => revokeApprovalRules(rules, olderThanDays))).finally(
    () => {
      pendingRevocations--
    }
  )
}

export function revokePersistentApproval(key: string): Promise<number> {
  pendingRevocations++
  return mutateApprovals(() => persistApprovalRules((rules) => revokeApprovalKey(rules, key))).finally(() => {
    pendingRevocations--
  })
}

export async function rememberToolApproval(part: MessageToolCallPart, scope: ApprovalScope): Promise<void> {
  if (!isApprovalPauseReason(part.pauseReason)) throw new Error('This tool call is not waiting for approval')
  if (!canRememberToolApproval(part.toolName, part.pauseReason))
    throw new Error('This tool requires approval for every execution')
  const tasks = approvalTaskIdentities(part.toolName, part.args, part.pauseReason)
  await mutateApprovals(() =>
    persistApprovalRules((rules) =>
      tasks.reduce((next, task) => rememberApproval(next, task, scope), rules ?? { v: 2, allow: {} })
    )
  )
}

/** Retry only after the tool validates and reaches its normal approval boundary. */
export function withRememberedApprovals(
  tools: ToolSet,
  context: ApprovalRuleContext & { resolveProjectId?: () => Promise<string | undefined> }
): ToolSet {
  const currentContext = async (tasks: string[]): Promise<ApprovalRuleContext> => {
    const base = { sessionId: context.sessionId }
    // Global and chat grants do not depend on project metadata being available.
    if (tasks.every((task) => hasRememberedApproval(settingsService.getSettings().approvalRules, task, base)))
      return base
    try {
      return { ...context, ...(context.resolveProjectId ? { projectId: await context.resolveProjectId() } : {}) }
    } catch (error) {
      log.warn('Unable to verify project membership; requesting user approval.', error)
      return base
    }
  }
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
              const tasks = approvalTaskIdentities(toolName, args, pause.pauseReason)
              if (!canRememberToolApproval(toolName, pause.pauseReason)) throw error
              if (pendingRevocations) throw error
              if (!settingsService.getSettings().approvalRules) throw error
              let ruleContext = await currentContext(tasks)
              if (
                pendingRevocations ||
                !tasks.every((task) =>
                  hasRememberedApproval(settingsService.getSettings().approvalRules, task, ruleContext)
                )
              )
                throw error
              await settingsService.flushPersistence()
              options.abortSignal?.throwIfAborted()
              // A revocation or project move while persistence was pending invalidates the automatic grant.
              ruleContext = await currentContext(tasks)
              options.abortSignal?.throwIfAborted()
              if (
                pendingRevocations ||
                !tasks.every((task) =>
                  hasRememberedApproval(settingsService.getSettings().approvalRules, task, ruleContext)
                )
              )
                throw error
              // Bind this execution to the freshly checked cwd, retry and file version.
              const approvedOptions = {
                ...options,
                ...createPausedToolCallExecutionContext(pause, options.toolCallId, options.abortSignal),
                approvalSource: 'persistent',
              }
              return execute(args, approvedOptions)
            }
          },
        } satisfies ToolSet[string],
      ]
    })
  )
}
