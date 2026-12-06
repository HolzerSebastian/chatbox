import type { Message } from '@shared/types'
import type { ToolSet } from 'ai'
import { describe, expect, test, vi } from 'vitest'
import { classifyToolFailure, withBoundedToolRecovery } from './tool-recovery'

const options = (id: string) => ({ toolCallId: id, messages: [], context: undefined })
const call = async (tools: ToolSet, name: string, id: string) => tools[name].execute!({} as never, options(id))

describe('bounded agent recovery', () => {
  test('successful repairs end their chains so independent failures can each be corrected', async () => {
    const execute = vi.fn()
    for (const stderr of ['SyntaxError', 'FileNotFoundError', 'CommandNotFoundException']) {
      execute.mockResolvedValueOnce({ exitCode: 1, stderr }).mockResolvedValueOnce({ exitCode: 0 })
    }
    const tools = withBoundedToolRecovery({ run_command: { execute } } as unknown as ToolSet, [])
    for (let index = 0; index < 3; index++) {
      expect(await call(tools, 'run_command', `failure-${index}`)).toMatchObject({ correctiveRetriesRemaining: 2 })
      expect(await call(tools, 'run_command', `repair-${index}`)).toEqual({ exitCode: 0 })
    }
    expect(execute).toHaveBeenCalledTimes(6)
  })
  test.each([
    [{ success: false, stderr: 'ParserError: unexpected token' }, 'execution', 'quoting', true],
    [{ exitCode: 1, stderr: 'FileNotFoundError: ordinary.txt' }, 'execution', 'missing_path', true],
    [
      { exitCode: 1, stderr: 'CommandNotFoundException: python is not recognized as a cmdlet' },
      'execution',
      'runtime_resolution',
      true,
    ],
    [{ success: false, error: 'Python prerequisite: missing' }, 'prerequisite', 'missing_or_blocked_runtime', false],
    [{ success: false, error: 'Fast Model assessment unavailable' }, 'assessment', 'assessment_failed', false],
    [{ exitCode: 1, sandboxDenied: true, stderr: 'Access denied' }, 'policy', 'policy_refusal', false],
    [{ exitCode: 125, policyRefused: true, errorCode: 'CONFINEMENT_SCOPE_REFUSED' }, 'policy', 'policy_refusal', false],
    [{ success: false, error: 'MXC filesystem policy refused this scope before execution' }, 'policy', 'policy_refusal', false],
    [{ success: false, error: 'Host execution is disabled by managed policy' }, 'policy', 'policy_refusal', false],
    [{ success: false, error: 'Approval denied by user.' }, 'denied', 'approval_denied', false],
    [{ exitCode: 130, cancelled: true }, 'cancelled', 'cancelled', false],
    [{ exitCode: 7, stderr: 'Expected workload failure' }, 'execution', 'command_failed', false],
  ])('classifies %j without broadening authorization', (output, kind, code, retryable) => {
    expect(classifyToolFailure(output)).toMatchObject({ kind, code, retryable })
  })
  test('permits two corrected calls, then blocks further command/backend attempts while independent tools work', async () => {
    const execute = vi.fn().mockResolvedValue({ exitCode: 1, stderr: 'SyntaxError: malformed code' })
    const host = vi.fn().mockResolvedValue({ success: true })
    const read = vi.fn().mockResolvedValue({ content: 'independent authorized work' })
    const tools = withBoundedToolRecovery(
      {
        run_command: { execute },
        code_execution: { execute },
        user_exec: { execute: host },
        read_file: { execute: read },
      } as unknown as ToolSet,
      []
    )
    for (const [index, name] of ['run_command', 'code_execution', 'run_command'].entries()) {
      const result = await call(tools, name, `failed-${index}`)
      expect(result).toMatchObject({ correctiveRetriesRemaining: 2 - index })
    }
    expect(await call(tools, 'user_exec', 'bypass')).toMatchObject({
      failure: { code: 'retry_limit', retryable: false },
    })
    expect(host).not.toHaveBeenCalled()
    expect(execute).toHaveBeenCalledTimes(3)
    expect(await call(tools, 'read_file', 'read')).toEqual({ content: 'independent authorized work' })
  })
  test('corrected commands still pass the original gate and a pause never consumes the correction budget', async () => {
    const pause = { name: 'UserExecApprovalPausedError', toolCallId: 'pending', command: 'reviewed command' }
    const execute = vi.fn().mockRejectedValueOnce(pause).mockResolvedValue({ exitCode: 0, stdout: 'verified' })
    const tools = withBoundedToolRecovery({ run_command: { execute } } as unknown as ToolSet, [])
    await expect(call(tools, 'run_command', 'pending')).rejects.toEqual(pause)
    expect(await call(tools, 'run_command', 'pending')).toEqual({ exitCode: 0, stdout: 'verified' })
    expect(execute).toHaveBeenCalledTimes(2)
    await call(tools, 'run_command', 'pending')
    expect(execute).toHaveBeenCalledTimes(2)
  })
  test('tool rebuilding retains failed correction counts but a new user turn starts fresh', async () => {
    const history = [
      { role: 'user', contentParts: [] },
      {
        role: 'assistant',
        contentParts: [0, 1, 2].map((index) => ({
          type: 'tool-call',
          state: 'result',
          toolName: 'run_command',
          toolCallId: String(index),
          result: { exitCode: 1, stderr: 'ENOENT' },
        })),
      },
    ] as Message[]
    const execute = vi.fn().mockResolvedValue({ exitCode: 0 })
    const tools = { run_command: { execute } } as unknown as ToolSet
    expect(await call(withBoundedToolRecovery(tools, history), 'run_command', 'stopped')).toMatchObject({
      failure: { code: 'retry_limit' },
    })
    expect(execute).not.toHaveBeenCalled()
    await call(
      withBoundedToolRecovery(tools, [...history, { role: 'user', contentParts: [] } as unknown as Message]),
      'run_command',
      'new-turn'
    )
    expect(execute).toHaveBeenCalledOnce()
  })
  test('ordinary failures are returned once; the wrapper never automatically replays possible partial effects', async () => {
    const execute = vi.fn().mockResolvedValue({ exitCode: 7, stdout: 'partial write', stderr: 'Workload failed' })
    const tools = withBoundedToolRecovery({ run_command: { execute } } as unknown as ToolSet, [])
    expect(await call(tools, 'run_command', 'partial')).toMatchObject({ exitCode: 7, failure: { retryable: false } })
    expect(execute).toHaveBeenCalledOnce()
  })
  test('a corrected command requires its own original approval gate instead of inheriting the failed call approval', async () => {
    const pause = { name: 'UserExecApprovalPausedError', toolCallId: 'corrected', command: 'corrected command' }
    const execute = vi
      .fn()
      .mockResolvedValueOnce({ exitCode: 1, stderr: 'ParserError' })
      .mockRejectedValueOnce(pause)
      .mockResolvedValue({ exitCode: 0 })
    const tools = withBoundedToolRecovery({ run_command: { execute } } as unknown as ToolSet, [])
    await call(tools, 'run_command', 'original')
    await expect(call(tools, 'run_command', 'corrected')).rejects.toEqual(pause)
    expect(execute.mock.calls[1][1].approved).toBeUndefined()
    await tools.run_command.execute!({} as never, Object.assign(options('corrected'), { approved: true }))
    expect(execute.mock.calls[2][1].approved).toBe(true)
  })
})
