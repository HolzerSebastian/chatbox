import { getToolCallPause } from '@chatbox/core/generation'
import type { ApprovalAssessment } from '@shared/approval-assessment'
import type { SessionSettings } from '@shared/types'
import type { ToolSet } from 'ai'
import platform from '@/platform'

export interface CommandAssessmentRequest {
  command: string
  cwd?: string
  shell: string
  executionMode: 'sandbox' | 'legacy' | 'host'
  operations?: { operation: 'read' | 'write'; path: string }[]
}
export interface CommandApprovalAssessment {
  assessment: ApprovalAssessment
  safe: boolean
  commandIdentity?: string
}
export type CommandAssessor = (
  request: CommandAssessmentRequest,
  signal?: AbortSignal
) => Promise<CommandApprovalAssessment>

export function createCommandAssessor(
  settings: SessionSettings,
  sessionId: string,
  userContext: string
): CommandAssessor {
  return async (request, signal) => {
    signal?.throwIfAborted()
    let commandIdentity: string | undefined
    if (request.cwd && platform.sandboxCommandIdentity) {
      try {
        const identity = await platform.sandboxCommandIdentity({
          command: request.command,
          cwd: request.cwd,
          shell: request.shell,
          executionMode: request.executionMode === 'host' ? 'host' : 'work-mode',
        })
        if (/^[a-f0-9]{64}$/.test(identity)) commandIdentity = identity
      } catch {
        /* An unavailable identity disables remembered command approval. */
      }
    }
    try {
      const status =
        request.executionMode !== 'host'
          ? await platform.sandboxStatus?.({ sessionId }).catch(() => undefined)
          : undefined
      const roots =
        request.executionMode === 'host'
          ? []
          : [request.cwd, status?.workingDirectory, status?.temporaryDirectory].filter((root): root is string => !!root)
      const { generateCommandExplanation } = await import('./model-calls/command-explanation')
      const result = await generateCommandExplanation(
        settings,
        sessionId,
        request.command,
        userContext,
        undefined,
        signal,
        {
          shell: request.shell,
          workingDirectory: request.cwd,
          executionMode: request.executionMode,
          authorizedReadRoots: roots,
          authorizedWriteRoots: roots,
          temporaryDirectory: status?.temporaryDirectory,
          verifiedFileOperations: request.operations,
        }
      )
      if (!result.assessment) throw new Error('Fast Model returned no structured assessment')
      return { assessment: result.assessment, safe: result.safe, commandIdentity }
    } catch (error) {
      signal?.throwIfAborted()
      return {
        safe: false,
        commandIdentity,
        assessment: {
          summary: request.command.replace(/\s+/g, ' ').slice(0, 500) || 'Requested operation',
          reason: `Fast Model assessment unavailable: ${error instanceof Error ? error.message.slice(0, 200) : 'invalid response'}. Review the exact operation before allowing it.`,
          riskLevel: 'unknown',
          critical: true,
          decision: 'review',
          model: '',
          provider: '',
          executionMode: request.executionMode,
          failed: true,
        },
      }
    }
  }
}

export function commandApprovalPolicy(result?: CommandApprovalAssessment): 'once' | 'rememberable' {
  return result && !result.assessment.critical && result.commandIdentity ? 'rememberable' : 'once'
}
export function attachCommandAssessment<T extends object>(error: T, result?: CommandApprovalAssessment): T {
  return result
    ? Object.assign(error, { assessment: result.assessment, commandIdentity: result.commandIdentity })
    : error
}

/** Every approval gets a Fast Model summary, including critical non-command tools. */
export function withApprovalAssessments(
  tools: ToolSet,
  assess: CommandAssessor,
  mode: CommandAssessmentRequest['executionMode']
): ToolSet {
  return Object.fromEntries(
    Object.entries(tools).map(([name, tool]) => {
      const execute = tool.execute
      if (!execute) return [name, tool]
      return [
        name,
        {
          ...tool,
          execute: async (args, options) => {
            try {
              return await execute(args, options)
            } catch (error) {
              const pause = getToolCallPause(error)
              if (!pause?.pauseReason || pause.pauseReason.type === 'tool_call_limit' || pause.pauseReason.assessment)
                throw error
              const reason = pause.pauseReason
              const command =
                reason.type === 'user_exec_approval' || reason.type === 'command_escalation_approval'
                  ? reason.command
                  : JSON.stringify({
                      tool: name,
                      reviewedDetails: reason.type === 'app_action_approval' ? reason.details : reason.stats,
                      reason: reason.preview.slice(0, 1000),
                      input: args,
                    }).slice(0, 10000)
              const result = await assess(
                {
                  command,
                  shell: 'tool',
                  executionMode: reason.type === 'command_escalation_approval' ? 'host' : mode,
                  cwd: 'workdir' in reason ? reason.workdir : undefined,
                },
                options.abortSignal
              )
              if (name === 'delete_files')
                result.assessment = { ...result.assessment, critical: true, riskLevel: 'high', decision: 'review' }
              else if (
                reason.type === 'app_action_approval' &&
                ['network.fetch', 'browser.upload'].includes(reason.action)
              )
                result.assessment = { ...result.assessment, critical: true, decision: 'review' }
              if (error && typeof error === 'object') Object.assign(error, { assessment: result.assessment })
              throw error
            }
          },
        } satisfies ToolSet[string],
      ]
    })
  )
}
