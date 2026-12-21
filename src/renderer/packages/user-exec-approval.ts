/** User exec approval assessment and persistent-pause errors. */

import type { ApprovalAssessment } from '@shared/approval-assessment'
import type { FileMutationApprovalStats } from '@shared/types'
import type { UserExecApprovalSource } from '@shared/types/user-exec'
import type { FileAccessCapability } from '@shared/work-mode-policy'
import type { CommandExplanationResult } from '@/packages/model-calls/command-explanation'
import { getAiAutoApprovalEligibility } from './user-exec-ai-policy'
import { type CommandSecurityContext, isCommandAutoApprovable } from './user-exec-whitelist'

export interface ExplanationContext {
  userContext: string
  generateExplanation: (
    command: string,
    userContext: string,
    onStreamUpdate?: (text: string) => void,
    signal?: AbortSignal
  ) => Promise<CommandExplanationResult>
}

export class UserExecApprovalPausedError extends Error {
  readonly kind = 'command'

  constructor(
    readonly toolCallId: string,
    readonly command: string,
    readonly explanation?: string,
    readonly explanationError?: boolean,
    readonly workdir?: string,
    readonly approvalPolicy?: 'once' | 'rememberable',
    readonly pathNotice?: string
  ) {
    super(`User approval required before executing command: ${command}`)
    this.name = 'UserExecApprovalPausedError'
  }
}

export class CommandEscalationApprovalPausedError extends Error {
  readonly kind = 'command_escalation'

  constructor(
    readonly toolCallId: string,
    readonly command: string,
    readonly retryOf: string,
    readonly justification: string,
    readonly workdir: string,
    readonly approvalPolicy: 'once' | 'rememberable' = 'once'
  ) {
    super(`User approval required before retrying command with full access: ${command}`)
    this.name = 'CommandEscalationApprovalPausedError'
  }
}

export class FileMutationApprovalPausedError extends Error {
  readonly kind = 'file'
  commandWorkdir?: string
  command?: string

  constructor(
    readonly toolCallId: string,
    readonly title: string,
    readonly preview: string,
    readonly stats?: FileMutationApprovalStats,
    readonly editPreview?: { version: string; diffTruncated?: boolean },
    readonly approvalPolicy?: 'once' | 'rememberable',
    readonly capability?: FileAccessCapability,
    readonly capabilities?: FileAccessCapability[]
  ) {
    super(`User approval required before mutating file: ${title}`)
    this.name = 'FileMutationApprovalPausedError'
  }
}

/** Evaluate whether a command can run automatically or must pause for user approval. */
const MAX_PERSISTED_EXPLANATION_LENGTH = 4000

async function generateApprovalAssessment(
  command: string,
  explanationCtx: ExplanationContext | undefined,
  signal?: AbortSignal
): Promise<{ explanation?: string; explanationError?: boolean; safe?: boolean; assessment?: ApprovalAssessment }> {
  if (!explanationCtx) return {}

  try {
    throwIfAborted(signal)
    const result = await explanationCtx.generateExplanation(command, explanationCtx.userContext, undefined, signal)
    throwIfAborted(signal)
    return {
      explanation: result.explanation ? result.explanation.slice(0, MAX_PERSISTED_EXPLANATION_LENGTH) : undefined,
      safe: Boolean(result.explanation) && result.safe,
      assessment: result.assessment,
    }
  } catch (error) {
    if (isAbortError(error)) throw error
    return { explanationError: true }
  }
}

export async function requestUserExecApproval(
  toolCallId: string,
  command: string,
  explanationCtx?: ExplanationContext,
  signal?: AbortSignal,
  workdir?: string,
  approvalPolicy?: 'once' | 'rememberable',
  executionContext?: CommandSecurityContext
): Promise<UserExecApprovalSource> {
  const { explanation, explanationError, safe, assessment } = await generateApprovalAssessment(
    command,
    explanationCtx,
    signal
  )
  if (approvalPolicy === 'once' || assessment?.critical) {
    throwIfAborted(signal)
    throw Object.assign(
      new UserExecApprovalPausedError(toolCallId, command, explanation, explanationError, workdir, 'once'),
      { assessment }
    )
  }
  throwIfAborted(signal)
  // Automatic classification is advisory only. Native host callers use the once-only boundary.
  if (safe && isCommandAutoApprovable(command, executionContext)) {
    return 'whitelist'
  }

  const aiEligibility = getAiAutoApprovalEligibility(command, executionContext)
  if (aiEligibility.eligible && safe) return 'ai'

  throw Object.assign(
    new UserExecApprovalPausedError(
      toolCallId,
      command,
      explanation,
      explanationError,
      workdir,
      executionContext?.executionMode === 'sandbox' ? approvalPolicy : 'once'
    ),
    { assessment }
  )
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function requestFileMutationApproval(
  toolCallId: string,
  title: string,
  preview: string,
  stats?: FileMutationApprovalStats,
  editPreview?: { version: string; diffTruncated?: boolean },
  approvalPolicy?: 'once' | 'rememberable'
): Promise<boolean> {
  throw new FileMutationApprovalPausedError(toolCallId, title, preview, stats, editPreview, approvalPolicy)
}
