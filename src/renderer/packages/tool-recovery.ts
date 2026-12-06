import { getToolCallPause } from '@chatbox/core/generation'
import type { Message } from '@shared/types'
import type { ToolSet } from 'ai'

export interface ToolFailure {
  kind: 'execution' | 'assessment' | 'prerequisite' | 'policy' | 'denied' | 'cancelled'
  code: string
  retryable: boolean
  guidance: string
}

const commandTools = new Set(['run_command', 'code_execution', 'user_exec'])
const MAX_CORRECTIVE_RETRIES = 2
const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
const commandSucceeded = (value: unknown): boolean => {
  const data = record(value)
  return data?.success === true || data?.exitCode === 0
}

/** Error text only narrows recovery; it never supplies authorization or a host retry. */
export function classifyToolFailure(value: unknown): ToolFailure | undefined {
  const data = record(value)
  if (!data) return undefined
  if (data.cancelled === true)
    return {
      kind: 'cancelled',
      code: 'cancelled',
      retryable: false,
      guidance: 'Execution was cancelled. Stop this operation.',
    }
  if (data.success !== false && !(typeof data.exitCode === 'number' && data.exitCode !== 0) && !data.error)
    return undefined
  const text = [data.error, data.stderr, data.message, data.errorCode]
    .filter((value) => typeof value === 'string')
    .join('\n')
  if (/denied by user|approval denied|automatically denied|approval response timer expired/i.test(text))
    return {
      kind: 'denied',
      code: 'approval_denied',
      retryable: false,
      guidance: 'Stop the denied operation. Do not retry through another tool, backend or command.',
    }
  if (
    data.sandboxDenied === true || data.policyRefused === true || data.errorCode === 'CONFINEMENT_SCOPE_REFUSED' ||
    /managed policy|protected policy|filesystem policy refused|authorization context changed|policy changed|not authorized|not writable under.*policy|access to credentials.*denied/i.test(
      text
    )
  )
    return {
      kind: 'policy',
      code: 'policy_refusal',
      retryable: false,
      guidance: 'Report the policy restriction. Do not change policy or switch tools/backends to bypass it.',
    }
  if (/assessment.*(?:unavailable|failed|invalid)|safety assessment/i.test(text))
    return {
      kind: 'assessment',
      code: 'assessment_failed',
      retryable: false,
      guidance: 'Safety assessment failed. Execution is not authorized; wait for manual review.',
    }
  if (
    /runtime-read|interpreter.*blocked|sandbox setup failed|helper.*(?:missing|unavailable)|no usable.*(?:python|runtime)|python prerequisite/i.test(
      text
    )
  )
    return {
      kind: 'prerequisite',
      code: 'missing_or_blocked_runtime',
      retryable: false,
      guidance: 'Report the missing or blocked prerequisite. Do not install a runtime or retry on the host.',
    }
  if (/syntaxerror|parsererror|unexpected token|terminator.*expected|unterminated|missing closing/i.test(text))
    return {
      kind: 'execution',
      code: 'quoting',
      retryable: true,
      guidance:
        'Correct quoting once using the same backend. PowerShell uses literal here-strings for nested Node/Python code; backslash does not escape its quotes.',
    }
  if (
    /commandnotfoundexception|not recognized.*(?:cmdlet|command)|(?:python|node|py).*not found|cannot find.*(?:python|node).*executable/i.test(
      text
    )
  )
    return {
      kind: 'execution',
      code: 'runtime_resolution',
      retryable: true,
      guidance:
        'Resolve an already-installed runtime within the same backend. Use bundled Node and process.execPath for Node children; check python or py -3 for Python. Never install or use a Store alias.',
    }
  if (/enoent|filenotfounderror|cannot find path|no such file|file not found/i.test(text))
    return {
      kind: 'execution',
      code: 'missing_path',
      retryable: true,
      guidance:
        'Verify cwd and the exact authorized path before a corrected call. Do not invent files, switch to host TEMP or silently replay possible writes.',
    }
  return {
    kind: 'execution',
    code: 'command_failed',
    retryable: false,
    guidance:
      'Report the actual failure and exit code. Partial effects are possible; inspect authorized results before deciding on further work.',
  }
}

export const TOOL_RECOVERY_INSTRUCTION = `
For quoting, missing-path or runtime-resolution failures, inspect the actual error and make at most two corrective calls within the same backend and authorized scope. Every changed command passes normal assessment/approval again. Never automatically replay a command that may have partially modified files. Report execution failures, assessment failures, missing prerequisites and policy refusals separately. Stop denied operations without retrying through another tool/backend. While one operation awaits approval, complete independent already-authorized tools in the current batch; do not use their results to infer approval for the pending operation.
`

/** An unresolved retry chain survives rebuilding and applies across command tools. */
export function withBoundedToolRecovery(tools: ToolSet, messages: Message[]): ToolSet {
  const userIndex = messages.findLastIndex((message) => message.role === 'user')
  let correctionFailures = 0
  for (const message of messages.slice(userIndex + 1)) {
    for (const part of message.contentParts) {
      if (part.type !== 'tool-call' || !commandTools.has(part.toolName)) continue
      const failure = classifyToolFailure(part.result)
      if (failure?.retryable) correctionFailures++
      else if (!failure && commandSucceeded(part.result)) correctionFailures = 0
    }
  }
  return Object.fromEntries(
    Object.entries(tools).map(([name, tool]) => {
      if (!tool.execute) return [name, tool]
      const execute = tool.execute
      const completed = new Map<string, { signature: string; promise: Promise<unknown> }>()
      return [
        name,
        {
          ...tool,
          execute: (args, options) => {
            const signature = JSON.stringify(args)
            const prior = completed.get(options.toolCallId)
            if (prior) {
              if (prior.signature !== signature)
                throw new Error('A completed tool invocation cannot change its arguments')
              return prior.promise
            }
            const operation = (async () => {
              if (commandTools.has(name) && correctionFailures > MAX_CORRECTIVE_RETRIES)
                return {
                  success: false,
                  error: 'Corrective retry limit reached; report the unresolved failure.',
                  failure: {
                    kind: 'execution',
                    code: 'retry_limit',
                    retryable: false,
                    guidance:
                      'Corrective retries for this unresolved chain are exhausted. Independent authorized file tools remain available.',
                  },
                }
              let output: unknown
              try {
                output = await execute(args, options)
              } catch (error) {
                if (
                  getToolCallPause(error) ||
                  options.abortSignal?.aborted ||
                  (error instanceof Error && error.name === 'AbortError')
                )
                  throw error
                output = { success: false, error: error instanceof Error ? error.message : String(error) }
              }
              const failure = classifyToolFailure(output)
              if (!failure) {
                if (commandTools.has(name) && commandSucceeded(output)) correctionFailures = 0
                return output
              }
              if (commandTools.has(name) && failure.retryable) correctionFailures++
              return {
                ...record(output),
                failure,
                ...(failure.retryable
                  ? { correctiveRetriesRemaining: Math.max(0, MAX_CORRECTIVE_RETRIES + 1 - correctionFailures) }
                  : {}),
              }
            })()
            completed.set(options.toolCallId, { signature, promise: operation })
            void operation.catch(() => completed.delete(options.toolCallId)) // approval pauses resume through their original gates
            return operation
          },
        } satisfies ToolSet[string],
      ]
    })
  )
}
