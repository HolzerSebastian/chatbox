import { createPausedToolCallExecutionContext, getToolCallPause } from '@chatbox/core/generation'
import type { SandboxProvider } from '@shared/sandbox-provider'
import type { CommandApprovalMode } from '@shared/types/command-execution'
import { asSchema } from 'ai'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const {
  cancelUserExecMock,
  resolveCommandRetryMock,
  resolveUserExecCwdMock,
  sandboxKillMock,
  sandboxPlanCommandMock,
  sandboxPlanFileAccessMock,
  sandboxApproveFileAccessMock,
  trackFullAccessBypassMock,
  userExecMock,
} = vi.hoisted(() => ({
  cancelUserExecMock: vi.fn(),
  resolveCommandRetryMock: vi.fn(),
  resolveUserExecCwdMock: vi.fn(),
  sandboxKillMock: vi.fn(),
  sandboxPlanCommandMock: vi.fn(),
  sandboxPlanFileAccessMock: vi.fn(),
  sandboxApproveFileAccessMock: vi.fn(),
  trackFullAccessBypassMock: vi.fn(),
  userExecMock: vi.fn(),
}))

vi.mock('@/analytics/agent-mode', () => ({
  trackAgentModeFullAccessBypass: trackFullAccessBypassMock,
}))

vi.mock('@/platform', () => ({
  default: {
    sandboxKill: sandboxKillMock,
    sandboxPlanCommand: sandboxPlanCommandMock,
    sandboxPlanFileAccess: sandboxPlanFileAccessMock,
    sandboxApproveFileAccess: sandboxApproveFileAccessMock,
  },
}))

vi.mock('@/packages/skills/controller', () => ({
  skillsController: {
    cancelUserExec: cancelUserExecMock,
    resolveCommandRetry: resolveCommandRetryMock,
    resolveUserExecCwd: resolveUserExecCwdMock,
    userExec: userExecMock,
    approveHostExecution: vi.fn().mockResolvedValue('host-token'),
  },
}))

import { buildRunCommandTool } from './run-command'

async function toModelOutput(tool: unknown, output: unknown) {
  const mapper = tool as {
    toModelOutput: (options: { toolCallId: string; input: unknown; output: unknown }) => Promise<unknown> | unknown
  }
  return await mapper.toModelOutput({ toolCallId: 'tool-call-id', input: {}, output })
}

function createProvider(runCommand: SandboxProvider['runCommand']): SandboxProvider {
  return {
    runCommand,
    getStatus: vi.fn().mockResolvedValue({ initialized: true, workingDirectory: '/sandbox/session-1' }),
    getAcceptedExtraWritableDirs: vi.fn().mockReturnValue(['/workspace/project']),
    copyFileIn: vi.fn().mockResolvedValue({
      success: true,
      sandboxPath: '/sandbox/session-1/.chatbox-command-output-tool-large.txt',
    }),
  } as unknown as SandboxProvider
}

beforeEach(() => {
  vi.clearAllMocks()
  resolveCommandRetryMock.mockResolvedValue({ valid: true, retryOf: 'tool-failed' })
  resolveUserExecCwdMock.mockImplementation(({ cwd, baseCwd }: { cwd?: string; baseCwd?: string }) => {
    if (!cwd) return baseCwd ?? '/home/user'
    if (cwd.startsWith('/') || /^[A-Za-z]:[\\/]/.test(cwd)) return cwd
    return `${baseCwd ?? '/home/user'}/${cwd}`
  })
  userExecMock.mockResolvedValue({ success: true, exitCode: 0, stdout: 'host ok', stderr: '' })
})

describe('run_command', () => {
  test('Legacy receipt identifies a supported backend rather than unavailable tools or host retry', async () => {
    const { tool } = buildRunCommandTool({
      sessionId: 'chat',
      platform: 'win32',
      backend: 'legacy',
      workingDirectories: [],
      approvalMode: 'smart',
      requestSmartApproval: vi.fn(),
    })
    const output = await toModelOutput(tool, {
      exitCode: 0,
      stdout: 'stable temp',
      sandboxed: false,
      executionMode: 'legacy',
    })
    expect(JSON.stringify(output)).toContain('Legacy Windows (supported Work Mode backend)')
    expect(JSON.stringify(output)).toContain('not unavailable tools')
    expect(JSON.stringify(output)).toContain('OS sandbox: not used')
  })
  test.each(['legacy', 'mxc', 'host'] as const)(
    'normal %s commands have assessed persistent approvals bound to identity',
    async (backend) => {
      const identity = 'a'.repeat(64)
      const assessment = {
        summary: 'Runs the requested custom script.',
        reason: 'A reversible project operation.',
        riskLevel: 'medium' as const,
        critical: false,
        decision: 'review' as const,
        provider: 'openai',
        model: 'fast',
        executionMode: backend === 'mxc' ? ('sandbox' as const) : backend,
      }
      const assessCommand = vi.fn().mockResolvedValue({ assessment, safe: false, commandIdentity: identity })
      const runCommand = vi
        .fn()
        .mockResolvedValue({ exitCode: 0, stdout: 'ok', stderr: '', sandboxed: backend === 'mxc' })
      sandboxPlanCommandMock.mockResolvedValue({ backend, unknown: true, operations: [] })
      const provider = Object.assign(createProvider(runCommand), { type: 'local' as const })
      const { tool } = buildRunCommandTool({
        sessionId: 'chat',
        platform: 'win32',
        backend: backend === 'host' ? undefined : backend,
        provider: backend === 'host' ? undefined : provider,
        ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
        assessCommand,
        workingDirectories: ['/workspace/project'],
        approvalMode: 'smart',
        requestSmartApproval: vi.fn(),
      })
      const input = { command: 'custom project script' }
      await expect(tool.execute!(input, { toolCallId: 'first', messages: [] } as never)).rejects.toMatchObject({
        approvalPolicy: 'rememberable',
        commandIdentity: identity,
        assessment,
      })
      await expect(
        tool.execute!(input, {
          toolCallId: 'second',
          messages: [],
          approved: true,
          approvalWorkdir: '/workspace/project',
          approvalSource: 'persistent',
          approvalCommandIdentity: identity,
        } as never)
      ).resolves.toMatchObject({ success: true })
      expect(assessCommand).toHaveBeenCalledTimes(2)
      if (backend === 'host') expect(userExecMock).toHaveBeenCalledOnce()
      else {
        expect(runCommand).toHaveBeenCalledOnce()
        expect(userExecMock).not.toHaveBeenCalled()
      }
    }
  )
  test('a remembered command cannot bypass a current critical risk assessment', async () => {
    const identity = 'a'.repeat(64)
    const assessCommand = vi.fn().mockResolvedValue({
      assessment: {
        summary: 'Deletes a file.',
        reason: 'Irreversible deletion.',
        riskLevel: 'high',
        critical: true,
        decision: 'review',
        provider: 'openai',
        model: 'fast',
        executionMode: 'legacy',
      },
      safe: false,
      commandIdentity: identity,
    })
    const runCommand = vi.fn()
    sandboxPlanCommandMock.mockResolvedValue({ backend: 'legacy', unknown: true, operations: [] })
    const { tool } = buildRunCommandTool({
      sessionId: 'chat',
      platform: 'win32',
      backend: 'legacy',
      provider: Object.assign(createProvider(runCommand), { type: 'local' as const }),
      ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
      assessCommand,
      workingDirectories: ['/workspace/project'],
      approvalMode: 'smart',
      requestSmartApproval: vi.fn(),
    })
    await expect(
      tool.execute!({ command: 'delete script' }, {
        toolCallId: 'critical',
        messages: [],
        approved: true,
        approvalWorkdir: '/workspace/project',
        approvalSource: 'persistent',
        approvalCommandIdentity: identity,
      } as never)
    ).rejects.toMatchObject({ approvalPolicy: 'once', assessment: { critical: true } })
    expect(runCommand).not.toHaveBeenCalled()
  })
  test.each([false, true])(
    'Smart Approval consults the Fast Model for bounded reads, including interpreter syntax unknown=%s',
    async (unknown) => {
      sandboxPlanCommandMock.mockResolvedValue({
        backend: 'legacy',
        unknown,
        operations: [],
        assessment: { automatic: true, risk: 'low' },
      })
      const assessCommand = vi.fn().mockResolvedValue({
        assessment: {
          summary: 'Reads project data.',
          reason: 'Read only.',
          riskLevel: 'low',
          critical: false,
          decision: 'approve',
          provider: 'openai',
          model: 'fast',
        },
        safe: true,
        commandIdentity: 'a'.repeat(64),
      })
      const runCommand = vi.fn().mockResolvedValue({ exitCode: 0, stdout: 'data', stderr: '', sandboxed: false })
      const { tool } = buildRunCommandTool({
        sessionId: 'chat',
        platform: 'win32',
        backend: 'legacy',
        provider: Object.assign(createProvider(runCommand), { type: 'local' as const }),
        ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
        assessCommand,
        workingDirectories: ['/workspace/project'],
        approvalMode: 'smart',
        requestSmartApproval: vi.fn(),
      })
      expect(
        await tool.execute!({ command: 'Get-Content data.txt' }, { toolCallId: 'read', messages: [] } as never)
      ).toMatchObject({ success: true })
      expect(assessCommand).toHaveBeenCalledOnce()
    }
  )
  test('explains the unavailable backend reason without claiming sandbox execution', async () => {
    const reason = 'Windows build 26100.8246 requires a supported Windows update'
    const { tool, description } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'win32',
      sandboxUnavailableReason: reason,
      workingDirectories: [],
      approvalMode: 'smart',
      requestSmartApproval: vi.fn(),
    })
    expect(description).toContain(reason)
    const formatted = await toModelOutput(tool, { exitCode: 0, stdout: 'ok', sandboxed: false })
    expect(JSON.stringify(formatted)).toContain('OS sandbox: not used')
    expect(userExecMock).not.toHaveBeenCalled()
  })
  test.each([
    { accepted: ['/workspace/accepted'], expected: '/workspace/accepted' },
    { accepted: [], expected: '/sandbox/session-1' },
  ])(
    'uses accepted workdirs instead of a rejected first requested directory: $expected',
    async ({ accepted, expected }) => {
      const runCommand = vi.fn().mockResolvedValue({ exitCode: 0, stdout: 'ok', stderr: '' })
      const provider = createProvider(runCommand)
      if (!provider.getAcceptedExtraWritableDirs) throw new Error('Missing accepted directories')
      vi.mocked(provider.getAcceptedExtraWritableDirs).mockReturnValue(accepted)
      const { tool } = buildRunCommandTool({
        sessionId: 'session-1',
        platform: 'linux',
        provider,
        ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
        workingDirectories: ['/workspace/rejected', '/workspace/accepted'],
        approvalMode: 'full_access',
        requestSmartApproval: vi.fn(),
      })
      if (!tool.execute) throw new Error('Missing command execution')
      await tool.execute({ command: 'pwd' }, { toolCallId: 'workdir', messages: [] } as never)
      expect(resolveUserExecCwdMock).toHaveBeenCalledWith({ cwd: undefined, baseCwd: expected })
      expect(runCommand).toHaveBeenCalledWith(expect.objectContaining({ workdir: expected }))
    }
  )
  test.each(['smart', 'always_ask', 'full_access'] as const)(
    'unassessed scripts keep once-only approval in %s, including legacy and persistent grants',
    async (approvalMode) => {
      sandboxPlanCommandMock.mockResolvedValue({
        unknown: true,
        operations: [],
        backend: 'legacy',
        assessment: { automatic: false, risk: 'unknown' },
      })
      const runCommand = vi.fn().mockResolvedValue({ exitCode: 0, stdout: 'script', stderr: '', sandboxed: false })
      const provider = Object.assign(createProvider(runCommand), {
        type: 'local' as const,
        init: vi.fn().mockResolvedValue({ success: true }),
      })
      const { tool } = buildRunCommandTool({
        sessionId: 'session-1',
        platform: 'win32',
        backend: 'legacy',
        provider,
        ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
        workingDirectories: ['/workspace/project'],
        approvalMode,
        requestSmartApproval: vi.fn(),
      })
      const input = { command: 'node script.mjs' }
      await expect(tool.execute!(input, { toolCallId: 'script', messages: [] } as never)).rejects.toMatchObject({
        approvalPolicy: 'once',
      })
      await expect(
        tool.execute!(input, {
          toolCallId: 'script',
          messages: [],
          approved: true,
          approvalWorkdir: '/workspace/project',
          approvalSource: 'persistent',
        } as never)
      ).rejects.toMatchObject({ approvalPolicy: 'once' })
      await expect(
        tool.execute!(input, {
          toolCallId: 'script',
          messages: [],
          approved: true,
          approvalWorkdir: '/workspace/project',
        } as never)
      ).resolves.toMatchObject({ sandboxed: false })
      expect(runCommand).toHaveBeenCalledTimes(1)
    }
  )
  test('Always Ask retains command consent while a separate scoped file approval pauses the same invocation', async () => {
    const capability = {
      kind: 'filesystem',
      access: 'read',
      path: 'D:/outside/file.txt',
      canonicalPath: 'D:/outside/file.txt',
      resourceType: 'file',
      platform: 'win32',
      policyKey: 'a'.repeat(64),
      executionMode: 'sandbox',
    }
    sandboxPlanCommandMock.mockResolvedValue({ operations: [{ operation: 'read', path: capability.path }] })
    sandboxPlanFileAccessMock.mockResolvedValue({ authorized: false, capability })
    sandboxApproveFileAccessMock.mockResolvedValue('file-token')
    const runCommand = vi.fn().mockResolvedValue({ exitCode: 0, stdout: 'fixture', stderr: '' })
    const provider = Object.assign(createProvider(runCommand), {
      type: 'local',
      init: vi.fn().mockResolvedValue({ success: true }),
    })
    const buildTool = () =>
      buildRunCommandTool({
        sessionId: 'session-1',
        platform: 'win32',
        provider,
        ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
        workingDirectories: ['/workspace/project'],
        approvalMode: 'always_ask',
        requestSmartApproval: vi.fn(),
      }).tool
    const tool = buildTool()
    if (!tool.execute) throw new Error('Missing command tool')
    const input = { command: 'Get-Content D:/outside/file.txt' }
    await expect(tool.execute(input, { toolCallId: 'scoped-call', messages: [] } as never)).rejects.toMatchObject({
      name: 'UserExecApprovalPausedError',
    })
    let pause: ReturnType<typeof getToolCallPause> = null
    try {
      await tool.execute(input, {
        toolCallId: 'scoped-call',
        messages: [],
        approved: true,
        approvalWorkdir: '/workspace/project',
      } as never)
    } catch (error) {
      pause = getToolCallPause(error)
    }
    expect(pause?.pauseReason).toMatchObject({ type: 'file_mutation_approval', capability, command: input.command })
    if (!pause) throw new Error('Expected file scope approval')
    await expect(
      buildTool().execute!(input, {
        ...createPausedToolCallExecutionContext(pause, 'scoped-call'),
        messages: [],
      } as never)
    ).resolves.toMatchObject({ success: true, stdout: 'fixture' })
    expect(runCommand).toHaveBeenCalledTimes(1)
    expect(runCommand).toHaveBeenCalledWith(expect.objectContaining({ fileAccessTokens: ['file-token'] }))
  })
  test.each(['smart', 'always_ask', 'full_access'] as const)(
    'Windows Bash requires a separate once-only approval in %s mode',
    async (approvalMode) => {
      const runCommand = vi
        .fn()
        .mockResolvedValue({ exitCode: 127, stdout: '', stderr: 'Bash cannot be confined', retryOf: 'tool-failed' })
      const { tool } = buildRunCommandTool({
        sessionId: 'session-1',
        platform: 'win32',
        provider: createProvider(runCommand),
        ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
        workingDirectories: ['/workspace/project'],
        approvalMode,
        requestSmartApproval: vi.fn(),
      })
      if (!tool.execute) throw new Error('Missing command tool')
      const input = { command: 'printf ok', shell: 'bash' }
      await expect(tool.execute(input, { toolCallId: 'bash-call', messages: [] } as never)).rejects.toMatchObject({
        name: 'CommandEscalationApprovalPausedError',
        approvalPolicy: 'once',
        retryOf: 'tool-failed',
      })
      expect(userExecMock).not.toHaveBeenCalled()
      await expect(
        tool.execute(input, {
          toolCallId: 'bash-call',
          messages: [],
          approved: true,
          approvalWorkdir: '/workspace/project',
          approvalRetryOf: 'tool-failed',
        } as never)
      ).resolves.toMatchObject({ success: true, sandboxed: false })
      expect(runCommand).toHaveBeenCalledTimes(1)
      expect(userExecMock).toHaveBeenCalledWith(
        input.command,
        expect.objectContaining({ shell: 'bash', hostApprovalToken: 'host-token', retryOf: 'tool-failed' })
      )
    }
  )
  test('runs sandbox-first without asking and advertises only a recorded failure', async () => {
    const requestSmartApproval = vi.fn()
    const provider = createProvider(
      vi.fn().mockResolvedValue({
        exitCode: 1,
        stdout: '',
        stderr: 'operation not permitted',
        cwd: '/workspace/project/packages/app',
        retryOf: 'sandbox-retry-failed',
        sandbox: { denied: true, confidence: 'heuristic' },
      })
    )
    const { tool } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'darwin',
      provider,
      ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
      workingDirectories: ['/workspace/project'],
      approvalMode: 'smart',
      requestSmartApproval,
    })
    if (!tool.execute) throw new Error('run_command execute missing')

    const result = await tool.execute({ command: 'git status', workdir: 'packages/app' }, {
      toolCallId: 'tool-failed',
      messages: [],
    } as never)
    expect(result).toMatchObject({
      success: false,
      sandboxed: true,
      sandboxDenied: true,
      retryAvailable: true,
      cwd: '/workspace/project/packages/app',
    })
    expect(result).not.toHaveProperty('retryOf')
    await expect(toModelOutput(tool, result)).resolves.toEqual({
      type: 'text',
      value: expect.stringContaining('sandbox_permissions="danger-full-access"'),
    })
    await expect(toModelOutput(tool, result)).resolves.toEqual({
      type: 'text',
      value: expect.not.stringContaining('retry_of'),
    })
    expect(requestSmartApproval).not.toHaveBeenCalled()
    expect(userExecMock).not.toHaveBeenCalled()
  })

  test('does not advertise escalation for a rejected workdir or other unrecorded failure', async () => {
    const provider = createProvider(
      vi.fn().mockResolvedValue({ exitCode: 1, stdout: '', stderr: 'Working directory is not authorized' })
    )
    const { tool } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'linux',
      provider,
      ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
      workingDirectories: ['/workspace/project'],
      approvalMode: 'smart',
      requestSmartApproval: vi.fn(),
    })
    if (!tool.execute) throw new Error('run_command execute missing')

    const result = await tool.execute({ command: 'git status', workdir: '/outside' }, {
      toolCallId: 'tool-unrecorded',
      messages: [],
    } as never)
    expect(result).not.toHaveProperty('retryOf')
  })

  test('ignores host retry fields without a matching failure and runs the command in the sandbox first', async () => {
    resolveCommandRetryMock.mockResolvedValueOnce({
      valid: false,
      error: 'No matching sandbox failure is available.',
    })
    const runCommand = vi.fn().mockResolvedValue({
      exitCode: 1,
      stdout: '',
      stderr: 'operation not permitted',
      cwd: '/workspace/project',
      retryOf: 'sandbox-retry-after-premature-escalation',
      sandbox: { denied: true, confidence: 'heuristic' },
    })
    const { tool } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'darwin',
      provider: createProvider(runCommand),
      ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
      workingDirectories: ['/workspace/project'],
      approvalMode: 'smart',
      requestSmartApproval: vi.fn(),
    })
    if (!tool.execute) throw new Error('run_command execute missing')

    const result = await tool.execute(
      {
        command: 'gh pr view 1077',
        sandbox_permissions: 'danger-full-access',
        justification: 'GitHub authentication is only available on the host.',
      },
      { toolCallId: 'tool-premature-escalation', messages: [] } as never
    )

    expect(runCommand).toHaveBeenCalledWith(
      expect.objectContaining({ command: 'gh pr view 1077', toolCallId: 'tool-premature-escalation' })
    )
    expect(result).toMatchObject({
      success: false,
      sandboxed: true,
      retryAvailable: true,
      escalationIgnored: 'no_matching_failure',
    })
    await expect(toModelOutput(tool, result)).resolves.toEqual({
      type: 'text',
      value: expect.stringContaining(
        'Host retry fields were ignored because no matching sandbox failure was available.'
      ),
    })
    expect(resolveCommandRetryMock).toHaveBeenCalledWith({
      sessionId: 'session-1',
      command: 'gh pr view 1077',
      cwd: '/workspace/project',
      shell: 'bash',
    })
    expect(userExecMock).not.toHaveBeenCalled()
  })

  test('rejects incomplete model-facing host retry fields', async () => {
    const runCommand = vi.fn()
    const { tool } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'darwin',
      provider: createProvider(runCommand),
      ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
      workingDirectories: ['/workspace/project'],
      approvalMode: 'smart',
      requestSmartApproval: vi.fn(),
    })
    if (!tool.execute) throw new Error('run_command execute missing')

    await expect(
      tool.execute({ command: 'gh pr view 1077', sandbox_permissions: 'danger-full-access' }, {
        toolCallId: 'tool-incomplete-retry',
        messages: [],
      } as never)
    ).rejects.toThrow('sandbox_permissions and justification must be provided together for a host retry')
    expect(runCommand).not.toHaveBeenCalled()
    expect(resolveCommandRetryMock).not.toHaveBeenCalled()
    expect(userExecMock).not.toHaveBeenCalled()
  })

  test('pauses for user approval when lazy sandbox setup fails in always-ask mode', async () => {
    const requestSmartApproval = vi.fn()
    const { tool } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'linux',
      provider: createProvider(vi.fn()),
      ensureSandbox: vi.fn().mockRejectedValue(new Error('runtime failed to start')),
      workingDirectories: ['/workspace/project'],
      approvalMode: 'always_ask',
      requestSmartApproval,
    })
    if (!tool.execute) throw new Error('run_command execute missing')

    await expect(
      tool.execute({ command: 'git status', workdir: 'packages/app' }, {
        toolCallId: 'tool-setup-user-approval',
        messages: [],
      } as never)
    ).rejects.toMatchObject({
      name: 'UserExecApprovalPausedError',
      toolCallId: 'tool-setup-user-approval',
      workdir: '/workspace/project/packages/app',
    })
    expect(requestSmartApproval).not.toHaveBeenCalled()
    expect(userExecMock).not.toHaveBeenCalled()
  })

  test('re-prompts when the resumed approval was issued for another workdir', async () => {
    const { tool } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'linux',
      provider: createProvider(vi.fn()),
      ensureSandbox: vi.fn().mockResolvedValue({ success: false }),
      workingDirectories: ['/workspace/new'],
      approvalMode: 'always_ask',
      requestSmartApproval: vi.fn(),
    })
    if (!tool.execute) throw new Error('run_command execute missing')

    await expect(
      tool.execute({ command: 'rm relative-file' }, {
        toolCallId: 'tool-changed-workdir',
        messages: [],
        approved: true,
        approvalWorkdir: '/workspace/old',
      } as never)
    ).rejects.toMatchObject({
      name: 'UserExecApprovalPausedError',
      workdir: '/workspace/new',
    })
    expect(userExecMock).not.toHaveBeenCalled()
  })

  test('uses the canonical sandbox cwd for an exact retry after a relative workdir', async () => {
    const provider = createProvider(
      vi.fn().mockResolvedValue({
        exitCode: 1,
        stdout: '',
        stderr: 'operation not permitted',
        cwd: '/workspace/project/packages/app',
        retryOf: 'sandbox-retry-relative-failure',
        sandbox: { denied: true, confidence: 'heuristic' },
      })
    )
    const { tool } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'darwin',
      provider,
      ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
      workingDirectories: ['/workspace/project'],
      approvalMode: 'smart',
      requestSmartApproval: vi.fn(),
    })
    if (!tool.execute) throw new Error('run_command execute missing')

    const failed = await tool.execute({ command: 'git status', workdir: 'packages/app' }, {
      toolCallId: 'tool-relative-failure',
      messages: [],
    } as never)
    if (typeof failed !== 'object' || failed === null || !('cwd' in failed) || typeof failed.cwd !== 'string') {
      throw new Error('run_command did not return a canonical cwd')
    }

    resolveCommandRetryMock.mockResolvedValueOnce({ valid: true, retryOf: 'sandbox-retry-relative-failure' })
    await expect(
      tool.execute(
        {
          command: 'git status',
          workdir: failed.cwd,
          sandbox_permissions: 'danger-full-access',
          justification: 'The sandbox denied access to repository metadata.',
        },
        { toolCallId: 'tool-relative-retry', messages: [] } as never
      )
    ).rejects.toMatchObject({ name: 'CommandEscalationApprovalPausedError' })
    expect(resolveCommandRetryMock).toHaveBeenCalledWith({
      sessionId: 'session-1',
      command: 'git status',
      cwd: '/workspace/project/packages/app',
      shell: 'bash',
    })
  })

  test('pauses an exact escalation for explicit one-shot user approval', async () => {
    const { tool } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'darwin',
      provider: createProvider(vi.fn()),
      ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
      workingDirectories: ['/workspace/project'],
      approvalMode: 'smart',
      requestSmartApproval: vi.fn(),
    })
    if (!tool.execute) throw new Error('run_command execute missing')
    const input = {
      command: 'git status',
      workdir: '/workspace/project',
      sandbox_permissions: 'danger-full-access' as const,
      justification: 'The sandbox denied access to repository metadata.',
    }

    await expect(tool.execute(input, { toolCallId: 'tool-retry', messages: [] } as never)).rejects.toMatchObject({
      name: 'CommandEscalationApprovalPausedError',
      toolCallId: 'tool-retry',
      retryOf: 'tool-failed',
    })
    expect(resolveCommandRetryMock).toHaveBeenCalledWith({
      sessionId: 'session-1',
      command: 'git status',
      cwd: '/workspace/project',
      shell: 'bash',
    })
    expect(userExecMock).not.toHaveBeenCalled()
  })

  test('executes the approved exact retry once on the host', async () => {
    const { tool } = buildRunCommandTool({
      sessionId: 'session-1',
      platform: 'darwin',
      provider: createProvider(vi.fn()),
      ensureSandbox: vi.fn().mockResolvedValue({ success: true }),
      workingDirectories: ['/workspace/project'],
      approvalMode: 'smart',
      requestSmartApproval: vi.fn(),
    })
    if (!tool.execute) throw new Error('run_command execute missing')

    await expect(
      tool.execute(
        {
          command: 'git status',
          workdir: '/workspace/project',
          sandbox_permissions: 'danger-full-access',
          justification: 'The sandbox denied access to repository metadata.',
        },
        {
          toolCallId: 'tool-retry',
          messages: [],
          approved: true,
          approvalWorkdir: '/workspace/project',
          approvalRetryOf: 'tool-failed',
        } as never
      )
    ).resolves.toMatchObject({ success: true, sandboxed: false, stdout: 'host ok' })
    expect(resolveCommandRetryMock).toHaveBeenCalledWith({
      sessionId: 'session-1',
      retryOf: 'tool-failed',
      command: 'git status',
      cwd: '/workspace/project',
      shell: 'bash',
    })
    expect(userExecMock).toHaveBeenCalledWith('git status', {
      hostApprovalToken: 'host-token',
      cwd: '/workspace/project',
      timeout: 120_000,
      sessionId: 'session-1',
      toolCallId: 'tool-retry',
      approvalSource: 'user',
      retryOf: 'tool-failed',
      shell: 'bash',
      baseCwd: '/workspace/project',
      injectBundledNode: true,
    })
  })
})

describe('run_command capability contract', () => {
  const platforms = ['win32', 'darwin', 'linux'] as const
  const approvalModes: CommandApprovalMode[] = ['smart', 'always_ask', 'full_access']
  const capabilities = ['available', 'no-provider', 'no-run-command', 'no-initializer'] as const
  const cases = platforms.flatMap((platform) =>
    approvalModes.flatMap((approvalMode) => capabilities.map((capability) => ({ platform, approvalMode, capability })))
  )

  test.each(cases)(
    '$platform / $approvalMode / $capability advertises only supported execution paths',
    async ({ platform, approvalMode, capability }) => {
      const runCommand = vi.fn().mockResolvedValue({ exitCode: 0, stdout: 'sandbox ok', stderr: '' })
      const requestSmartApproval = vi.fn().mockResolvedValue('ai')
      const { tool, description } = buildRunCommandTool({
        sessionId: 'session-1',
        platform,
        provider:
          capability === 'no-provider'
            ? undefined
            : createProvider(capability === 'no-run-command' ? undefined : runCommand),
        ensureSandbox: capability === 'no-initializer' ? undefined : vi.fn().mockResolvedValue({ success: true }),
        workingDirectories: [platform === 'win32' ? 'C:\\workspace\\project' : '/workspace/project'],
        approvalMode,
        requestSmartApproval,
      })
      const supportsRetry = capability === 'available'
      const schema = asSchema(tool.inputSchema)
      const jsonSchema = await schema.jsonSchema
      const shell = platform === 'win32' ? 'powershell' : 'bash'
      const command = platform === 'win32' ? 'Get-Location' : 'pwd'
      const input = { command, shell }
      expect((await schema.validate?.(input))?.success).toBe(true)
      expect(jsonSchema.properties?.shell).toMatchObject({
        enum: platform === 'win32' ? ['powershell', 'bash'] : [shell],
      })
      if (platform === 'win32') {
        expect(description).toContain('Windows Bash/WSL requires a separate host authorization')
        expect(description).toContain('Windows paths with forward slashes are valid in PowerShell')
        expect(description).toContain('do not prepend cd or Set-Location')
      } else {
        expect(description).not.toContain('PowerShell syntax')
        expect(description).not.toContain('Set-Location')
      }
      if (supportsRetry) {
        expect(tool.description).toContain('Commands run in the sandbox first')
        expect(description).toContain('Request full host access only after a confirmed sandbox launch failure')
        expect(jsonSchema.properties).toHaveProperty('sandbox_permissions')
        expect(jsonSchema.properties).toHaveProperty('justification')
      } else {
        expect(description).not.toContain('commands run in the file sandbox first')
        expect(description).not.toContain('Request full host access only after a confirmed sandbox launch failure')
        expect(jsonSchema.properties).not.toHaveProperty('sandbox_permissions')
        expect(jsonSchema.properties).not.toHaveProperty('justification')
        expect(tool.description).toContain('command authorization')
      }
      expect(
        (
          await schema.validate?.({
            ...input,
            sandbox_permissions: 'danger-full-access',
            justification: 'The command needs host access.',
          })
        )?.success
      ).toBe(supportsRetry)

      if (!tool.execute) throw new Error('run_command execute missing')
      const execution = tool.execute(input, { toolCallId: 'tool-capability', messages: [] } as never)
      if (!supportsRetry || approvalMode === 'always_ask') {
        await expect(execution).rejects.toMatchObject({ name: 'UserExecApprovalPausedError' })
        expect(userExecMock).not.toHaveBeenCalled()
        expect(requestSmartApproval).not.toHaveBeenCalled()
      } else {
        await expect(execution).resolves.toMatchObject({ success: true, sandboxed: supportsRetry })
        if (supportsRetry) {
          expect(runCommand).toHaveBeenCalledOnce()
          expect(userExecMock).not.toHaveBeenCalled()
          expect(requestSmartApproval).not.toHaveBeenCalled()
        } else {
          expect(userExecMock).toHaveBeenCalledWith(
            command,
            expect.objectContaining({
              approvalSource: approvalMode === 'full_access' ? 'full_access' : 'ai',
            })
          )
          expect(requestSmartApproval).toHaveBeenCalledTimes(approvalMode === 'full_access' ? 0 : 1)
        }
      }
      if (!supportsRetry) expect(runCommand).not.toHaveBeenCalled()
      expect(resolveCommandRetryMock).not.toHaveBeenCalled()
    }
  )
})

describe('run_command input schema', () => {
  test.each([{ cmd: 'pwd' }, { command: 123 }, { command: 'pwd', timeout: '1000' }])(
    'rejects invalid arguments %j using the command tool schema',
    async (input) => {
      const { tool } = buildRunCommandTool({
        sessionId: 'session-1',
        platform: 'darwin',
        workingDirectories: [],
        approvalMode: 'smart',
        requestSmartApproval: vi.fn(),
      })
      const schema = asSchema(tool.inputSchema)
      expect((await schema.validate?.(input))?.success).toBe(false)
    }
  )
})

describe('mandatory host approval', () => {
  test.each(['smart', 'full_access', 'always_ask'] as const)(
    'sandbox startup failure never inherits %s authorization',
    async (approvalMode) => {
      const requestSmartApproval = vi.fn().mockResolvedValue('ai')
      const { tool } = buildRunCommandTool({
        sessionId: 'chat',
        platform: 'win32',
        provider: createProvider(vi.fn()),
        ensureSandbox: async () => ({ success: false, error: 'MXC unavailable' }),
        workingDirectories: ['C:/workspace'],
        approvalMode,
        requestSmartApproval,
      })
      await expect(
        tool.execute?.({ command: 'Get-Location' }, { toolCallId: 'call', messages: [] } as never)
      ).rejects.toMatchObject({
        name: 'UserExecApprovalPausedError',
        approvalPolicy: 'once',
        explanation: expect.stringContaining('outside all sandbox'),
      })
      expect(userExecMock).not.toHaveBeenCalled()
      expect(requestSmartApproval).not.toHaveBeenCalled()
    }
  )
})
