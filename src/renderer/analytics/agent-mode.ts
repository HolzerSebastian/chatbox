import { type ChatTrackingContext, type ChatTrackingMode } from './chat'

export type AgentModeTrackingMode = ChatTrackingMode

export type AgentModeTrackingContext = ChatTrackingContext

export type AgentModeApprovalTarget = 'user_exec' | 'file_write' | 'file_edit'

export function trackAgentModeSelect(context: AgentModeTrackingContext) {}

export function trackSmartSwitchingClick(context: AgentModeTrackingContext, enabled: boolean) {}

export function trackCodeExecutionClick(context: AgentModeTrackingContext, access: 'approval' | 'full_access') {}

export function trackWorkModeSuggestionDecision(
  context: AgentModeTrackingContext,
  suggested: boolean,
  fileCount: number
) {}

export function trackWebSearchClick(context: AgentModeTrackingContext, enabled: boolean, webSearchProvider: string) {}

export function trackMemoryClick(context: AgentModeTrackingContext, enabled: boolean) {}

export function trackAgentModeFreePointsCard(context: AgentModeTrackingContext) {}

export function trackAgentModeFreePointsCardClick(context: AgentModeTrackingContext) {}

export function trackAgentModeFreePointsClaimSuccess(context: AgentModeTrackingContext) {}

export function trackAgentModeSuggested(props: { hasFiles: boolean; fileCount: number }) {}

export function trackAgentModeSuggestionAction(props: {
  action: 'accept' | 'decline'
  hasFiles: boolean
  fileCount: number
  context: AgentModeTrackingContext
}) {}

export function trackAgentModePauseAction(props: {
  type: 'approval' | 'tool_limit'
  action: 'approve' | 'deny' | 'timeout' | 'continue' | 'stop' | 'disable_session' | 'disable_global'
  context?: AgentModeTrackingContext
  approvalTarget?: AgentModeApprovalTarget
}) {}

export function trackAgentModeFullAccessBypass(props: {
  tool: 'run_command' | 'user_exec' | 'write_file' | 'edit_file' | 'browser_upload'
}) {}
