import type { CommandSecurityContext } from './user-exec-whitelist'

export interface AiAutoApprovalEligibility {
  eligible: boolean
  reason?: string
}

/** AI output cannot grant missing permissions or turn arbitrary code into a proven capability. */
export function getAiAutoApprovalEligibility(
  _command: string,
  context?: CommandSecurityContext
): AiAutoApprovalEligibility {
  if (!context || context.executionMode !== 'sandbox' || !context.workingDirectory)
    return { eligible: false, reason: 'unconfined_execution' }
  const capabilities = context.requiredCapabilities
  if (!capabilities?.length || capabilities.some((capability) => !capability.authorized || !capability.resource))
    return { eligible: false, reason: 'unknown_or_unauthorized_capability' }
  return { eligible: true }
}
