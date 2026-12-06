import fs from 'node:fs'
import path from 'node:path'

const approvalFiles = [
  'src/shared/work-mode-policy.test.ts',
  'src/main/command-execution-policy.test.ts',
  'src/renderer/packages/tool-recovery.test.ts',
  'src/shared/models/persistent-tool-call-pause.test.ts',
  'packages/chatbox-core/src/generation/GenerationService.test.ts',
  'src/main/host-execution-approval.test.ts',
  'src/main/command-output-capture.test.ts',
  'src/main/work-network.test.ts',
  'src/main/file-deletion.test.ts',
  'src/main/qa-runtime.test.ts',
  'src/main/qa-preflight.test.ts',
  'src/main/qa-window.test.ts',
  'src/main/qa-package.test.ts',
  'src/main/app-updater.test.ts',
  'src/renderer/components/InputBox/PendingActionBar.test.tsx',
  'src/renderer/components/settings/SandboxSection.test.tsx',
  'src/renderer/components/settings/ApprovalPolicySection.test.tsx',
  'src/renderer/components/message-parts/ToolCallPartUI.command.test.tsx',
  'src/renderer/packages/command-approval-assessment.test.ts',
  'src/renderer/packages/app-action-approval.test.ts',
  'src/renderer/packages/approval-project.test.ts',
  'src/renderer/packages/approval-response-runtime.test.ts',
  'src/renderer/packages/approval-response-timers.test.ts',
  'src/renderer/packages/remembered-approvals.test.ts',
  'src/renderer/packages/user-exec-approval.test.tsx',
  'src/renderer/packages/model-calls/command-explanation.test.ts',
  'src/renderer/packages/model-calls/toolsets/run-command.test.ts',
  'src/renderer/packages/model-calls/toolsets/code-execution.test.ts',
  'src/renderer/packages/model-calls/toolsets/file-access.test.ts',
  'src/renderer/packages/model-calls/toolsets/filesystem.test.ts',
  'src/renderer/packages/model-calls/toolsets/delete-files.test.ts',
  'src/renderer/packages/model-calls/toolsets/edit-file-schema.test.ts',
  'src/renderer/packages/model-calls/toolsets/file-mutation-stats.test.ts',
  'src/renderer/packages/model-calls/toolsets/work-network.test.ts',
  'src/renderer/packages/model-calls/toolsets/sandbox-paths.test.ts',
  'packages/chatbox-core/src/domain/settings/approval-rules.test.ts',
  'packages/chatbox-core/src/domain/settings/approval-capabilities.test.ts',
  'packages/chatbox-core/src/domain/settings/smart-approval-policy.test.ts',
  'packages/chatbox-core/src/message-approval.test.ts',
  'packages/chatbox-core/src/generation/generation-flow.test.ts',
  'test/sandbox-validation/assessment-transport.test.ts',
]

export function regressionFiles(root) {
  // Collect new sandbox regressions automatically, without collecting real Windows launches.
  return [...approvalFiles, ...fs.readdirSync(path.join(root, 'src/main/sandbox'))
    .filter((file) => file.endsWith('.test.ts') && !file.endsWith('.windows.test.ts'))
    .map((file) => `src/main/sandbox/${file}`)].sort()
}

export const legacyFiles = ['src/main/sandbox/fallback.windows.test.ts', 'src/main/sandbox/runtime.windows.test.ts', 'src/main/sandbox/exec-script.windows.test.ts']
export const mxcFiles = ['src/main/sandbox/mxc.windows.test.ts', 'src/main/sandbox/manager.windows.test.ts', 'src/main/sandbox/legacy.windows.test.ts']
export const liveFile = 'test/sandbox-validation/assessment.live.test.ts'

export function isRelevantChange(file) {
  const normalized = file.replaceAll('\\', '/')
  return /^(src\/main\/(main\.ts|sandbox\/|host-execution-approval|file-deletion|work-network|command-output-capture|qa-)|src\/shared\/(types\/session|work-mode-policy|sandbox-provider|approval-assessment|models\/persistent-tool-call-pause)|src\/renderer\/(stores\/session\/tools-builder|platform\/|packages\/(.*approval|tool-recovery|model-calls\/)|components\/(InputBox\/PendingActionBar|message-parts\/ToolCallPartUI|settings\/(SandboxSection|ApprovalPolicySection)))|packages\/chatbox-core\/src\/(generation\/|domain\/settings\/|message-approval)|native\/mxc-runner\/|scripts\/(sandbox-validation\/|ensure-mxc-runner|deploy-work-mode-policy)|test\/sandbox-validation\/|test\/native\/mxc-policy\/|docs\/technical\/work-mode-|electron\.vite\.config|vitest\.sandbox\.config|package\.json)/.test(normalized)
    && !/(^|\/)(bin|obj|node_modules|output)(\/|$)/.test(normalized)
}
