import type { SandboxProvider, WorkspaceWriteBack } from '@shared/sandbox-provider'
import type { CommandApprovalMode, RunCommandShell } from '@shared/types/command-execution'
import type { UserExecApprovalSource } from '@shared/types/user-exec'
import { validatedToolSchema } from '@shared/validated-tool-schema'
import type { ToolSet } from 'ai'
import {
  attachCommandAssessment,
  type CommandApprovalAssessment,
  type CommandAssessor,
  commandApprovalPolicy,
} from '@/packages/command-approval-assessment'
import { skillsController } from '@/packages/skills/controller'
import {
  CommandEscalationApprovalPausedError,
  FileMutationApprovalPausedError,
  UserExecApprovalPausedError,
} from '@/packages/user-exec-approval'
import platform from '@/platform'
import { ensureFileAccesses } from './file-access'
import { asRecord, numberField, stringField, toTextModelOutput } from './model-output'

const DEFAULT_TIMEOUT_MS = 120_000
const MAX_TIMEOUT_MS = 120_000
const MAX_INLINE_OUTPUT_LENGTH = 12_000
const MAX_JUSTIFICATION_LENGTH = 1_000

interface RunCommandContext {
  assessCommand?: CommandAssessor
  backend?: 'mxc' | 'legacy' | 'srt'
  sessionId: string
  platform: string
  provider?: SandboxProvider
  ensureSandbox?: () => Promise<{ success: boolean; error?: string }>
  sandboxUnavailableReason?: string
  workingDirectories: string[]
  approvalMode: CommandApprovalMode
  requestSmartApproval: (
    toolCallId: string,
    command: string,
    signal?: AbortSignal,
    workdir?: string
  ) => Promise<UserExecApprovalSource>
  onUsed?: () => void
}

interface RunCommandInput {
  command: string
  workdir?: string
  shell?: RunCommandShell
  timeout?: number
  sandbox_permissions?: 'danger-full-access'
  justification?: string
}

interface RunCommandResult {
  executionMode?: 'sandbox' | 'legacy' | 'host'
  backend?: 'mxc'
  pathNotice?: string
  writeBack?: WorkspaceWriteBack
  success: boolean
  exitCode: number | null
  stdout: string
  stderr: string
  cwd: string
  sandboxed: boolean
  sandboxDenied?: boolean
  retryAvailable?: boolean
  cancelled?: boolean
  outputFile?: string
  escalationIgnored?: 'full_access' | 'no_matching_failure'
}

function formatRunCommandOutput(output: unknown): string {
  const record = asRecord(output)
  const stdout = stringField(record, 'stdout') ?? ''
  const stderr = stringField(record, 'stderr') ?? ''
  const cwd = stringField(record, 'cwd')
  const pathNotice = stringField(record, 'pathNotice')
  const retryAvailable = record?.retryAvailable === true
  const outputFile = stringField(record, 'outputFile')
  const exitCode = numberField(record, 'exitCode')
  const sandboxDenied = record?.sandboxDenied === true
  const escalationIgnoredReason = stringField(record, 'escalationIgnored')
  const sections = [`Exit code: ${exitCode ?? 'unknown'}`]
  const executionMode = stringField(record, 'executionMode')
  if (executionMode === 'legacy')
    sections.push(
      'Execution mode: Legacy Windows (supported Work Mode backend). Commands and file tools remain available; sandboxed:false means no OS containment, not unavailable tools or an unrestricted host retry.'
    )
  else if (executionMode) sections.push(`Execution mode: ${stringField(record, 'backend') === 'mxc' ? 'MXC' : executionMode}`)
  if (typeof record?.sandboxed === 'boolean') sections.push(`OS sandbox: ${record.sandboxed ? 'enabled' : 'not used'}`)
  if (cwd) sections.push(`Working directory: ${cwd}`)
  if (pathNotice) sections.push(pathNotice)
  const writeBack = asRecord(record?.writeBack)
  if (writeBack)
    sections.push(`Write-back published ${numberField(writeBack, 'published')} files, left ${numberField(writeBack, 'unchanged')} unchanged, and refused ${numberField(writeBack, 'refused')}.`)
  if (stdout) sections.push(`Stdout:\n${stdout}`)
  if (stderr) sections.push(`Stderr:\n${stderr}`)
  if (!stdout && !stderr) sections.push('(no output)')
  if (outputFile) sections.push(`Output capture: ${outputFile}`)
  if (sandboxDenied) {
    sections.push('Sandbox signal: the command may have been blocked by the file sandbox.')
  }
  if (escalationIgnoredReason === 'full_access') {
    sections.push(
      'Host retry fields were ignored because no matching sandbox failure was available. Full Access does not bypass the configured sandbox backend.'
    )
  } else if (escalationIgnoredReason === 'no_matching_failure') {
    sections.push(
      'Host retry fields were ignored because no matching sandbox failure was available. This call followed the normal sandbox-first or approval path.'
    )
  }
  if (retryAvailable) {
    sections.push(
      'The command failed in the sandbox. If host access is genuinely required, retry this exact command, workdir, and shell once with sandbox_permissions="danger-full-access" and a one-sentence justification. The harness binds the matching one-time failure internally; do not invent or pass a retry reference. Do not escalate ordinary command errors.'
    )
  }
  return sections.join('\n\n')
}

function normalizedTimeout(timeout: number | undefined): number {
  if (timeout === undefined) return DEFAULT_TIMEOUT_MS
  if (!Number.isFinite(timeout) || timeout <= 0) throw new Error('timeout must be a positive number')
  return Math.min(Math.floor(timeout), MAX_TIMEOUT_MS)
}

function truncateToBudget(output: string, budget: number): string {
  if (output.length <= budget) return output
  const marker = '\n... [truncated; see full output file when available] ...\n'
  if (budget <= marker.length) return marker.slice(0, budget)
  const contentBudget = budget - marker.length
  const head = Math.ceil(contentBudget / 2)
  const tail = Math.floor(contentBudget / 2)
  return `${output.slice(0, head)}${marker}${output.slice(-tail)}`
}

function compactCommandOutput(
  stdout: string,
  stderr: string,
  existingOutputFile?: string
): { stdout: string; stderr: string; outputFile?: string } {
  if (stdout.length + stderr.length <= MAX_INLINE_OUTPUT_LENGTH) {
    return { stdout, stderr, ...(existingOutputFile ? { outputFile: existingOutputFile } : {}) }
  }

  const stdoutBudget = stderr ? Math.floor(MAX_INLINE_OUTPUT_LENGTH / 2) : MAX_INLINE_OUTPUT_LENGTH
  const stderrBudget = stdout ? MAX_INLINE_OUTPUT_LENGTH - stdoutBudget : MAX_INLINE_OUTPUT_LENGTH
  return {
    stdout: truncateToBudget(stdout, stdoutBudget),
    stderr: truncateToBudget(stderr, stderrBudget),
    ...(existingOutputFile ? { outputFile: existingOutputFile } : {}),
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

export function buildRunCommandTool(context: RunCommandContext): { tool: ToolSet[string]; description: string } {
  const isWindows = context.platform === 'win32'
  const shell: RunCommandShell = isWindows ? 'powershell' : 'bash'
  const sandboxProvider = context.provider
  const sandboxRunCommand = sandboxProvider?.runCommand?.bind(sandboxProvider)
  const ensureSandbox = context.ensureSandbox
  const sandboxAvailable = sandboxRunCommand !== undefined && ensureSandbox !== undefined
  const fullAccess = context.approvalMode === 'full_access'
  const legacy = context.backend === 'legacy'
  const hostRetryAvailable = sandboxAvailable
  const executionCache = new Map<string, { signature: string; promise: Promise<RunCommandResult> }>()

  const executionGuidance = !sandboxAvailable
    ? `- An OS sandbox is unavailable.${context.sandboxUnavailableReason ? ` Reason: ${JSON.stringify(context.sandboxUnavailableReason)}` : ''} Host execution requires command-specific authorization and administrator policy permission (both allowHostExecution and allowUnrestrictedHostExecution). Normal exact commands support scoped remembered approvals; critical operations require Allow Once. Do not describe host commands as sandbox tests.`
    : `- ${legacy ? 'Legacy Windows commands use application path checks without OS filesystem or network containment' : 'Commands run in the OS sandbox'}; authorized workspace operations do not require repeated Smart Approval.
- Request full host access only after a confirmed sandbox launch failure, by repeating the exact command/workdir/shell with \`sandbox_permissions\` and \`justification\`. Ordinary failures and uncertain partial execution do not authorize retries.
- Sandboxed scripts can modify or delete writable workspace files. Prefer structured file tools and use delete_files for explicitly requested deletions.`

  const description = `
## Command Execution
Use \`run_command\` for project commands, shell commands, commands required by loaded skills, and Node.js scripts. The default shell is ${shell}${isWindows ? `; prefer PowerShell. ${legacy ? 'Available Bash/WSL runs through Legacy Windows with assessed command authorization.' : 'Choose shell="bash" only when requested or needed; Windows Bash/WSL requires a separate host authorization and administrator permission.'} Windows paths with forward slashes are valid in PowerShell` : ''}.
Every command is assessed using the configured Fast Model. Normal exact commands support Allow Once and global/chat/project Allow Always. Critical operations require a fresh decision. Folder trust does not authorize arbitrary script effects.
- In Windows PowerShell, \`node\` invokes the bundled runtime automatically. Use \`node -e\`, \`node script.js\` and \`process.execPath\` for child Node processes; do not search the workspace or depend on an external PATH/NVM Node installation.
- In PowerShell, use literal here-strings for nested JavaScript/Python code, then pass the variable to \`node -e\` / \`python -c\`. Backslash does not escape PowerShell double quotes. Prefer code_execution with language="node" when shell quoting is unnecessary.
${sandboxAvailable ? '- TEMP/TMP refer to isolated session storage, not the host temporary folder. For files from an older chat or the host temp folder, use their explicit absolute path with structured file tools so scoped access can be reviewed. Do not assume changing workdir changes TEMP.' : '- Host commands use host TEMP/TMP. There is no isolated session TEMP available for these commands.'}
- Commands start in the selected workdir; do not prepend ${isWindows ? 'cd or Set-Location' : 'cd'}.
${executionGuidance}
- Do not append \`| head\` or \`| tail\` merely to limit output; output is already bounded.
- For reusable Node.js work, write the code to a file, then run it with \`node path/to/script.mjs\`.
`

  const tool: ToolSet[string] = {
    description:
      `Run a ${shell} command in the current project. ` +
      (sandboxAvailable
        ? 'Commands run in the sandbox first; an exact failed call can request a one-time host retry.'
        : 'Host execution requires separate command authorization and administrator permission.'),
    inputSchema: validatedToolSchema({
      type: 'object',
      properties: {
        command: { type: 'string', description: `The ${shell} command to execute.` },
        workdir: {
          type: 'string',
          description:
            'Command working directory. Defaults to the first user-granted workdir, then the sandbox directory.',
        },
        shell: {
          type: 'string',
          enum: isWindows ? ['powershell', 'bash'] : ['bash'],
          description: `Defaults to ${shell}. ${legacy ? 'Windows Bash/WSL uses Legacy execution with manual script approval.' : 'Windows Bash/WSL requires manual host approval.'}`,
        },
        timeout: { type: 'number', description: `Timeout in milliseconds, capped at ${MAX_TIMEOUT_MS}.` },
        ...(hostRetryAvailable
          ? {
              sandbox_permissions: {
                type: 'string' as const,
                enum: ['danger-full-access'],
                description:
                  'Request a one-time host retry of an exact failed sandbox command. Valid only with justification.',
              },
              justification: {
                type: 'string' as const,
                maxLength: MAX_JUSTIFICATION_LENGTH,
                description: 'One sentence explaining why this exact failed command needs host access.',
              },
            }
          : {}),
      },
      required: ['command'],
      additionalProperties: false,
    }),
    execute: (rawInput, toolOptions) => {
      const input = rawInput as RunCommandInput
      if (!input.command.trim()) return Promise.reject(new Error('command must not be empty'))
      if (input.workdir !== undefined && !input.workdir.trim()) {
        return Promise.reject(new Error('workdir must not be empty'))
      }
      if (input.shell !== undefined && input.shell !== shell && !(isWindows && input.shell === 'bash')) {
        return Promise.reject(new Error(`run_command uses ${shell} on this platform`))
      }
      const escalationFields = [input.sandbox_permissions, input.justification]
      const escalationRequested = escalationFields.some((value) => value !== undefined)
      if (escalationRequested) {
        const justification = input.justification
        if (input.sandbox_permissions === undefined || justification === undefined) {
          return Promise.reject(
            new Error('sandbox_permissions and justification must be provided together for a host retry')
          )
        }
        if (!justification.trim()) {
          return Promise.reject(new Error('justification must be a non-empty sentence'))
        }
        if (justification.length > MAX_JUSTIFICATION_LENGTH) {
          return Promise.reject(new Error(`justification must not exceed ${MAX_JUSTIFICATION_LENGTH} characters`))
        }
      }

      const signature = JSON.stringify(input)
      const existing = executionCache.get(toolOptions.toolCallId)
      if (existing) {
        if (existing.signature !== signature) {
          return Promise.reject(new Error(`Tool call ${toolOptions.toolCallId} was reused with different arguments`))
        }
        return existing.promise
      }

      let hostExecutionStarted = false
      const execution = Promise.resolve().then(async (): Promise<RunCommandResult> => {
        const shell = input.shell ?? (isWindows ? 'powershell' : 'bash')
        const timeout = normalizedTimeout(input.timeout)
        const approvalContext = toolOptions as typeof toolOptions & {
          approved?: boolean
          approvalWorkdir?: string
          approvalRetryOf?: string
          approvalCommandIdentity?: string
          approvalCommand?: string
          approvalCapability?: unknown
          approvalCapabilities?: unknown
        }
        const alreadyApproved = approvalContext.approved === true
        let assessment: CommandApprovalAssessment | undefined
        const fileApproval = !!approvalContext.approvalCapability || !!approvalContext.approvalCapabilities
        const assessedApprovalMatches = (cwd: string | undefined) =>
          alreadyApproved &&
          (!approvalContext.approvalCommand || approvalContext.approvalCommand === input.command) &&
          (!fileApproval || approvalContext.approvalCommand === input.command) &&
          approvalContext.approvalWorkdir === cwd &&
          (!approvalContext.approvalCommandIdentity ||
            approvalContext.approvalCommandIdentity === assessment?.commandIdentity) &&
          ((toolOptions as { approvalSource?: string }).approvalSource !== 'persistent' ||
            (commandApprovalPolicy(assessment) === 'rememberable' &&
              approvalContext.approvalCommandIdentity === assessment?.commandIdentity))

        let sandboxReady = false
        let sandboxError = context.sandboxUnavailableReason ?? 'No enforceable command sandbox is available'
        let sandboxWorkingDirectory: string | undefined
        if (sandboxRunCommand && ensureSandbox) {
          try {
            const setup = await ensureSandbox()
            sandboxReady = setup.success
            sandboxError = setup.error ?? sandboxError
          } catch (error) {
            sandboxError = error instanceof Error ? error.message : sandboxError
            // A runtime startup failure is recoverable through the normal host approval path below.
          }
          throwIfAborted(toolOptions.abortSignal)
          if (sandboxReady) {
            const status = await sandboxProvider?.getStatus().catch(() => undefined)
            sandboxWorkingDirectory = status?.workingDirectory ?? undefined
          }
        }

        const acceptedDirectories = sandboxReady ? sandboxProvider?.getAcceptedExtraWritableDirs?.() : undefined
        const baseCwd =
          acceptedDirectories === undefined
            ? (context.workingDirectories[0] ?? sandboxWorkingDirectory)
            : (acceptedDirectories[0] ?? sandboxWorkingDirectory)
        const cwd = await skillsController.resolveUserExecCwd({ cwd: input.workdir, baseCwd })
        let retryOf: string | undefined
        let retryResolutionError: string | undefined
        if (escalationRequested || (isWindows && shell === 'bash' && approvalContext.approvalRetryOf)) {
          const retry = await skillsController.resolveCommandRetry({
            sessionId: context.sessionId,
            ...(alreadyApproved && approvalContext.approvalRetryOf ? { retryOf: approvalContext.approvalRetryOf } : {}),
            command: input.command,
            cwd,
            shell,
          })
          if (retry.valid) retryOf = retry.retryOf
          else retryResolutionError = retry.error
        }
        const groundedEscalation = retryOf !== undefined
        let escalationIgnoredReason: RunCommandResult['escalationIgnored']
        if (escalationRequested && !groundedEscalation) {
          escalationIgnoredReason = fullAccess ? 'full_access' : 'no_matching_failure'
        }

        if (sandboxRunCommand && sandboxReady && !groundedEscalation) {
          if (!cwd) throw new Error('No sandbox working directory is available')
          const plan =
            sandboxProvider?.type === 'local'
              ? ((await platform.sandboxPlanCommand?.({
                  command: input.command,
                  cwd,
                  sessionId: context.sessionId,
                  shell,
                })) ?? { unknown: true, operations: [], backend: context.backend })
              : undefined
          assessment = await context.assessCommand?.(
            {
              command: input.command,
              cwd,
              shell,
              executionMode: (plan?.backend ?? context.backend) === 'legacy' ? 'legacy' : 'sandbox',
              operations: plan?.unknown ? undefined : plan?.operations,
            },
            toolOptions.abortSignal
          )
          if (plan?.destructive)
            throw new Error(
              'Use delete_files for explicitly requested deletions; deletion commands cannot inherit sandbox command approval.'
            )
          const mxcBash = isWindows && shell === 'bash' && plan?.backend !== 'legacy'
          if (
            plan?.unknown &&
            !mxcBash &&
            !(alreadyApproved && assessedApprovalMatches(cwd)) &&
            !(assessment?.safe && context.approvalMode !== 'always_ask')
          )
            throw attachCommandAssessment(
              new UserExecApprovalPausedError(
                toolOptions.toolCallId,
                input.command,
                plan.backend === 'legacy'
                  ? 'Command-specific authorization is required. Legacy Windows uses application path checks without OS filesystem or network containment.'
                  : 'Command-specific authorization is required. Folder trust does not approve unknown effects or script execution.',
                false,
                cwd,
                commandApprovalPolicy(assessment),
                plan?.projectPathNotice
              ),
              assessment
            )
          if (assessment?.assessment.critical && !assessedApprovalMatches(cwd))
            throw attachCommandAssessment(
              new UserExecApprovalPausedError(
                toolOptions.toolCallId, input.command, undefined, false, cwd, 'once', plan?.projectPathNotice
              ),
              assessment
            )
          if ((context.approvalMode === 'always_ask' || plan?.projectPathNotice) &&
              !plan?.unknown && !(isWindows && shell === 'bash')) {
            if (!assessedApprovalMatches(cwd))
              throw attachCommandAssessment(
                new UserExecApprovalPausedError(
                  toolOptions.toolCallId,
                  input.command,
                  (plan?.backend ?? context.backend) === 'legacy'
                    ? 'Legacy Windows uses application path checks without OS filesystem or network containment.'
                    : 'Execution remains inside the OS sandbox.',
                  false,
                  cwd,
                  assessment ? commandApprovalPolicy(assessment) : 'rememberable',
                  plan?.projectPathNotice
                ),
                assessment
              )
          }
          let fileAccessTokens: string[] = []
          if (plan) {
            try {
              fileAccessTokens = await ensureFileAccesses(
                { provider: sandboxProvider, sessionId: context.sessionId },
                plan.operations,
                { ...toolOptions, forceApproval: plan.assessment?.risk === 'medium' } as never
              )
            } catch (error) {
              if (error instanceof FileMutationApprovalPausedError) {
                error.commandWorkdir = cwd
                error.command = input.command
              }
              throw error && typeof error === 'object' ? attachCommandAssessment(error, assessment) : error
            }
          }
          if (assessment && !assessment.safe && !assessedApprovalMatches(cwd))
            throw attachCommandAssessment(
              new UserExecApprovalPausedError(
                toolOptions.toolCallId,
                input.command,
                undefined,
                false,
                cwd,
                commandApprovalPolicy(assessment)
              ),
              assessment
            )
          const cancel = () => {
            void platform.sandboxKill?.({ sessionId: context.sessionId, toolCallId: toolOptions.toolCallId })
          }
          toolOptions.abortSignal?.addEventListener('abort', cancel, { once: true })
          try {
            const result = await sandboxRunCommand({
              command: input.command,
              ...(assessment?.commandIdentity ? { commandIdentity: assessment.commandIdentity } : {}),
              shell,
              workdir: cwd,
              timeout,
              toolCallId: toolOptions.toolCallId,
              fileAccessTokens,
              approvalSource:
                (toolOptions as { approvalSource?: string }).approvalSource === 'persistent'
                  ? 'persistent'
                  : alreadyApproved
                    ? 'user'
                    : 'workspace',
            })
            if (isWindows && shell === 'bash' && result.retryOf) {
              assessment = await context.assessCommand?.(
                { command: input.command, cwd, shell, executionMode: 'host' },
                toolOptions.abortSignal
              )
              throw attachCommandAssessment(
                new CommandEscalationApprovalPausedError(
                  toolOptions.toolCallId,
                  input.command,
                  result.retryOf,
                  'Windows Bash/WSL cannot be confined by the current sandbox. This command requires host authorization and runs outside sandbox filesystem and network protections.',
                  cwd,
                  commandApprovalPolicy(assessment)
                ),
                assessment
              )
            }
            const executedCwd = result.cwd ?? cwd
            const output = compactCommandOutput(result.stdout, result.stderr, result.outputFile)
            context.onUsed?.()
            return {
              success: result.exitCode === 0,
              exitCode: result.exitCode,
              stdout: output.stdout,
              stderr: output.stderr,
              cwd: executedCwd,
              ...(result.backend ? { backend: result.backend } : {}),
              ...(result.pathNotice ? { pathNotice: result.pathNotice } : {}),
              ...(result.writeBack ? { writeBack: result.writeBack } : {}),
              executionMode: result.executionMode ?? (result.sandboxed === false ? 'legacy' : 'sandbox'),
              sandboxed: result.sandboxed ?? true,
              ...(output.outputFile ? { outputFile: output.outputFile } : {}),
              ...(result.sandbox?.denied ? { sandboxDenied: true } : {}),
              ...(result.retryOf ? { retryAvailable: true } : {}),
              ...(escalationIgnoredReason ? { escalationIgnored: escalationIgnoredReason } : {}),
            }
          } finally {
            toolOptions.abortSignal?.removeEventListener('abort', cancel)
          }
        }

        assessment = await context.assessCommand?.(
          { command: input.command, cwd, shell, executionMode: 'host' },
          toolOptions.abortSignal
        )
        const approvalMatchesCwd = assessedApprovalMatches(cwd)
        if (alreadyApproved && approvalContext.approvalRetryOf && !groundedEscalation) {
          throw new Error(retryResolutionError ?? 'The approved sandbox failure is no longer available.')
        }
        // Reads as `groundedEscalation`, but narrows the mutable `retryOf` binding too.
        if (retryOf !== undefined) {
          const approvedWindowsBash =
            isWindows && shell === 'bash' && approvalMatchesCwd && approvalContext.approvalRetryOf === retryOf
          const justification =
            input.justification ?? (approvedWindowsBash ? 'Windows Bash/WSL requires host execution.' : undefined)
          if (!justification || (!approvedWindowsBash && input.sandbox_permissions !== 'danger-full-access')) {
            throw new Error('Invalid host retry request')
          }
          if (!cwd) throw new Error('A workdir is required to retry a sandboxed command with host access')
          if (!approvalMatchesCwd) {
            throw attachCommandAssessment(
              new CommandEscalationApprovalPausedError(
                toolOptions.toolCallId,
                input.command,
                retryOf,
                justification,
                cwd,
                commandApprovalPolicy(assessment)
              ),
              assessment
            )
          }
        }

        if (!approvalMatchesCwd)
          throw attachCommandAssessment(
            new UserExecApprovalPausedError(
              toolOptions.toolCallId,
              input.command,
              `${sandboxError}. Host execution runs with your employee account permissions outside all sandbox filesystem and network protections.`,
              false,
              cwd,
              commandApprovalPolicy(assessment)
            ),
            assessment
          )
        const approvalSource: UserExecApprovalSource = 'user'

        throwIfAborted(toolOptions.abortSignal)
        const hostApprovalToken = await skillsController.approveHostExecution(input.command, {
          ...(assessment?.commandIdentity ? { commandIdentity: assessment.commandIdentity } : {}),
          cwd,
          sessionId: context.sessionId,
          toolCallId: toolOptions.toolCallId,
          timeout,
          shell,
          ...(retryOf ? { retryOf } : {}),
          injectBundledNode: true,
        })
        hostExecutionStarted = true
        const cancel = () => {
          void skillsController.cancelUserExec({ sessionId: context.sessionId, toolCallId: toolOptions.toolCallId })
        }
        toolOptions.abortSignal?.addEventListener('abort', cancel, { once: true })
        try {
          const result = await skillsController.userExec(input.command, {
            ...(assessment?.commandIdentity ? { commandIdentity: assessment.commandIdentity } : {}),
            ...(cwd ? { cwd } : {}),
            timeout,
            sessionId: context.sessionId,
            toolCallId: toolOptions.toolCallId,
            approvalSource,
            hostApprovalToken,
            shell,
            ...(retryOf ? { retryOf } : {}),
            ...(baseCwd ? { baseCwd } : {}),
            injectBundledNode: true,
          })
          const output = compactCommandOutput(result.stdout, result.stderr, result.outputFile)
          context.onUsed?.()
          return {
            success: result.success,
            exitCode: result.exitCode,
            stdout: output.stdout,
            stderr: output.stderr,
            cwd: result.cwd ?? cwd ?? '(user home)',
            executionMode: 'host',
            sandboxed: false,
            ...(output.outputFile ? { outputFile: output.outputFile } : {}),
            ...(result.cancelled ? { cancelled: true } : {}),
            ...(escalationIgnoredReason ? { escalationIgnored: escalationIgnoredReason } : {}),
          }
        } finally {
          toolOptions.abortSignal?.removeEventListener('abort', cancel)
        }
      })

      executionCache.set(toolOptions.toolCallId, { signature, promise: execution })
      void execution.catch(() => {
        if (!hostExecutionStarted && executionCache.get(toolOptions.toolCallId)?.promise === execution) {
          executionCache.delete(toolOptions.toolCallId)
        }
      })
      return execution
    },
    toModelOutput: toTextModelOutput(formatRunCommandOutput),
  }

  return { tool, description }
}
