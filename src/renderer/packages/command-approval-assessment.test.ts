import { getToolCallPause } from '@chatbox/core/generation'
import type { ApprovalAssessment } from '@shared/approval-assessment'
import type { SessionSettings } from '@shared/types'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ identity: vi.fn(), explain: vi.fn(), status: vi.fn() }))
vi.mock('@/platform', () => ({ default: { sandboxCommandIdentity: mocks.identity, sandboxStatus: mocks.status } }))
vi.mock('./model-calls/command-explanation', () => ({ generateCommandExplanation: mocks.explain }))

import { AppActionApprovalPausedError } from './app-action-approval'
import { commandApprovalPolicy, createCommandAssessor, withApprovalAssessments } from './command-approval-assessment'

const assessment: ApprovalAssessment = {
  summary: 'Creates a disposable test file.',
  reason: 'A bounded reversible write.',
  riskLevel: 'low',
  critical: false,
  decision: 'approve',
  provider: 'openai',
  model: 'fast',
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.identity.mockResolvedValue('a'.repeat(64))
  mocks.status.mockResolvedValue({ workingDirectory: 'C:/project', temporaryDirectory: 'C:/private/tmp' })
  mocks.explain.mockResolvedValue({ assessment, safe: true, explanation: 'summary' })
})
describe('shared Fast Model approval assessment', () => {
  test('private TEMP and verified effects reach the Fast Model, but not host assessments', async () => {
    const assess = createCommandAssessor({} as SessionSettings, 'chat', 'Read my temp file')
    const operations = [{ operation: 'read' as const, path: 'C:/private/tmp/a.txt' }]
    await assess({
      command: 'Get-Content a.txt',
      cwd: 'C:/project',
      shell: 'powershell',
      executionMode: 'legacy',
      operations,
    })
    expect(mocks.explain.mock.calls[0][6]).toMatchObject({
      temporaryDirectory: 'C:/private/tmp',
      authorizedReadRoots: expect.arrayContaining(['C:/private/tmp']),
      verifiedFileOperations: operations,
    })
    await assess({ command: 'Get-Content a.txt', cwd: 'C:/project', shell: 'powershell', executionMode: 'host' })
    expect(mocks.explain.mock.calls[1][6]).toMatchObject({ authorizedReadRoots: [], authorizedWriteRoots: [] })
    expect(mocks.status).toHaveBeenCalledOnce()
  })
  test.each(['sandbox', 'legacy', 'host'] as const)(
    'assesses %s with the actual context and canonical identity',
    async (executionMode) => {
      const result = await createCommandAssessor(
        {} as SessionSettings,
        'chat',
        'Create a fixture'
      )({ command: 'Set-Content a.txt test', cwd: 'C:/project', shell: 'powershell', executionMode })
      expect(mocks.explain).toHaveBeenCalledWith(
        expect.anything(),
        'chat',
        'Set-Content a.txt test',
        'Create a fixture',
        undefined,
        undefined,
        expect.objectContaining({ executionMode, workingDirectory: 'C:/project' })
      )
      expect(mocks.identity).toHaveBeenCalledWith(
        expect.objectContaining({ executionMode: executionMode === 'host' ? 'host' : 'work-mode' })
      )
      expect(commandApprovalPolicy(result)).toBe('rememberable')
    }
  )
  test('missing Fast Model fails closed without reusing another model or granting persistent permission', async () => {
    mocks.explain.mockRejectedValue(new Error('Fast Model unavailable'))
    const result = await createCommandAssessor(
      {} as SessionSettings,
      'chat',
      ''
    )({ command: 'custom command', shell: 'powershell', cwd: 'C:/project', executionMode: 'legacy' })
    expect(result.assessment).toMatchObject({ failed: true, riskLevel: 'unknown', critical: true })
    expect(commandApprovalPolicy(result)).toBe('once')
  })
  test('an invalid command identity still assesses but cannot be remembered', async () => {
    mocks.identity.mockResolvedValue('invalid')
    const result = await createCommandAssessor(
      {} as SessionSettings,
      'chat',
      ''
    )({ command: 'pwd', shell: 'powershell', cwd: 'C:/project', executionMode: 'host' })
    expect(mocks.explain).toHaveBeenCalledOnce()
    expect(commandApprovalPolicy(result)).toBe('once')
  })
  test('critical deletion gets a Fast Model summary and retains its dedicated once-only approval', async () => {
    const tools = withApprovalAssessments(
      {
        delete_files: {
          execute: async () => {
            throw new AppActionApprovalPausedError(
              'call',
              'files.delete',
              'Delete files',
              'Delete a.txt',
              undefined,
              'once'
            )
          },
        },
      } as never,
      createCommandAssessor({} as SessionSettings, 'chat', 'Delete a.txt'),
      'legacy'
    )
    try {
      await tools.delete_files.execute!({ paths: ['C:/project/a.txt'], user_request: 'Delete a.txt' }, {
        toolCallId: 'call',
        messages: [],
      } as never)
    } catch (error) {
      const pause = getToolCallPause(error)
      expect(pause?.pauseReason).toMatchObject({
        approvalPolicy: 'once',
        assessment: { summary: assessment.summary, critical: true, riskLevel: 'high', model: 'fast' },
      })
    }
    expect(mocks.explain).toHaveBeenCalledOnce()
  })
})
