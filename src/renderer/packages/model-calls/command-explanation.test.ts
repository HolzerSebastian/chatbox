import type { SessionSettings } from '@shared/types'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { chatMock, createModelMock, fastSettings } = vi.hoisted(() => ({
  chatMock: vi.fn(),
  createModelMock: vi.fn(),
  fastSettings: {
    selection: { provider: 'openai', model: 'fast-fixture' } as { provider: string; model: string } | undefined,
  },
}))

vi.mock('@/adapters', () => ({
  createModel: createModelMock,
}))

vi.mock('@/packages/model-calls/message-utils', () => ({
  convertToModelMessages: vi.fn(async (messages: unknown) => messages),
}))

vi.mock('@/stores/settingsStore', () => ({
  settingsStore: {
    getState: () => ({
      getSettings: () => ({ language: 'en', threadNamingModel: fastSettings.selection }),
    }),
  },
}))

vi.mock('@/stores/settingActions', () => ({ getRemoteConfig: () => ({}) }))

import { generateCommandExplanation, isCommandAssessmentSafe, parseCommandAssessment } from './command-explanation'

beforeEach(() => {
  fastSettings.selection = { provider: 'openai', model: 'fast-fixture' }
  chatMock.mockReset()
  createModelMock.mockReset()
  createModelMock.mockResolvedValue({
    isSupportVision: () => false,
    isSupportSystemMessage: () => true,
    chat: chatMock,
  })
})

describe('command safety assessment', () => {
  it('reassesses an unknown grade with the same Fast Model and actual TEMP context', async () => {
    const response = (riskLevel: string) => ({
      contentParts: [
        {
          type: 'tool-call',
          toolName: 'submit_command_assessment',
          args: {
            decision: riskLevel === 'low' ? 'approve' : 'review',
            summary: 'Reads the disposable TEMP file.',
            reason: 'Local read.',
            riskFlags: [],
            riskLevel,
            critical: false,
          },
        },
      ],
    })
    chatMock.mockResolvedValueOnce(response('unknown')).mockResolvedValueOnce(response('low'))
    const result = await generateCommandExplanation(
      {} as SessionSettings,
      'chat',
      'node -e "read temp"',
      'Read it',
      undefined,
      undefined,
      {
        shell: 'powershell',
        executionMode: 'legacy',
        temporaryDirectory: 'C:/private/tmp',
        authorizedReadRoots: ['C:/private/tmp'],
        authorizedWriteRoots: ['C:/private/tmp'],
      }
    )
    expect(result).toMatchObject({ safe: true, assessment: { riskLevel: 'low', model: 'fast-fixture' } })
    expect(chatMock).toHaveBeenCalledTimes(2)
    expect(createModelMock).toHaveBeenCalledOnce()
  })
  it('never falls back to the chat model if Fast Model is missing', async () => {
    fastSettings.selection = undefined
    await expect(
      generateCommandExplanation({ provider: 'openai', modelId: 'chat-model' } as SessionSettings, 'chat', 'pwd', '')
    ).rejects.toThrow('Configure the Fast Model')
    expect(createModelMock).not.toHaveBeenCalled()
  })
  it('uses the configured Fast Model for critical host commands and produces a red assessment', async () => {
    chatMock.mockResolvedValue({
      contentParts: [
        {
          type: 'tool-call',
          toolName: 'submit_command_assessment',
          args: {
            decision: 'review',
            summary: 'Deletes the named file.',
            reason: 'Deletion is irreversible.',
            riskFlags: ['filesystem'],
            riskLevel: 'high',
            critical: true,
          },
        },
      ],
    })
    const result = await generateCommandExplanation(
      { provider: 'anthropic', modelId: 'chat-model' } as SessionSettings,
      'chat',
      'Remove-Item a.txt',
      'Delete a.txt',
      undefined,
      undefined,
      {
        executionMode: 'host',
        shell: 'powershell',
        workingDirectory: 'C:/project',
        authorizedReadRoots: [],
        authorizedWriteRoots: [],
      }
    )
    expect(createModelMock).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'openai', modelId: 'fast-fixture' })
    )
    expect(result.assessment).toMatchObject({
      model: 'fast-fixture',
      riskLevel: 'high',
      critical: true,
      executionMode: 'host',
    })
    expect(result.explanation).toContain('🔴 High risk')
  })
  it('auto-approves a valid approve assessment without risk flags', async () => {
    chatMock.mockResolvedValue({
      contentParts: [
        {
          type: 'tool-call',
          state: 'call',
          toolCallId: 'assessment-1',
          toolName: 'submit_command_assessment',
          args: {
            decision: 'approve',
            summary: 'Creates the requested temporary file.',
            reason: 'Safe and reversible.',
            riskFlags: [],
            riskLevel: 'low',
            critical: false,
          },
        },
      ],
    })
    const onUpdate = vi.fn()

    await expect(
      generateCommandExplanation(
        {} as SessionSettings,
        'session-1',
        'touch /tmp/a',
        'create a temporary file',
        onUpdate
      )
    ).resolves.toMatchObject({
      explanation: '🟢 Low risk — Creates the requested temporary file.\nSafe and reversible.',
      safe: true,
    })
    expect(onUpdate).toHaveBeenCalledWith('🟢 Low risk — Creates the requested temporary file.\nSafe and reversible.')
    expect(createModelMock).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'openai', modelId: 'fast-fixture' })
    )
    expect(chatMock).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ role: 'system' }), expect.objectContaining({ role: 'user' })]),
      expect.objectContaining({
        sessionId: 'session-1',
        maxSteps: 1,
        tools: expect.objectContaining({ submit_command_assessment: expect.any(Object) }),
      })
    )
  })

  it('fails closed when the model cannot isolate policy in a system message', async () => {
    createModelMock.mockResolvedValue({
      isSupportVision: () => false,
      isSupportSystemMessage: () => false,
      chat: chatMock,
    })

    await expect(generateCommandExplanation({} as SessionSettings, 'session-1', 'touch /tmp/a', '')).rejects.toThrow(
      'requires system message support'
    )
    expect(chatMock).not.toHaveBeenCalled()
  })

  it('does not create a model when the assessment is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      generateCommandExplanation({} as SessionSettings, 'session-1', 'touch /tmp/a', '', undefined, controller.signal)
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(createModelMock).not.toHaveBeenCalled()
  })

  it('does not auto-approve a contradictory approve assessment with risk flags', () => {
    const assessment = parseCommandAssessment({
      decision: 'approve',
      summary: 'Downloads and runs a script.',
      reason: 'Requested by the user.',
      riskFlags: ['network', 'untrusted_code'],
    })

    expect(assessment).not.toBeNull()
    expect(assessment && isCommandAssessmentSafe(assessment)).toBe(false)
  })

  it('rejects missing, duplicate, or invalid assessment tool calls', async () => {
    chatMock.mockResolvedValueOnce({ contentParts: [{ type: 'text', text: 'Looks safe.' }] })
    await expect(generateCommandExplanation({} as SessionSettings, 'session-1', 'touch /tmp/a', '')).rejects.toThrow(
      'was not called exactly once'
    )

    chatMock.mockResolvedValueOnce({
      contentParts: [
        {
          type: 'tool-call',
          state: 'call',
          toolCallId: 'assessment-1',
          toolName: 'submit_command_assessment',
          args: { decision: 'approve' },
        },
      ],
    })
    await expect(generateCommandExplanation({} as SessionSettings, 'session-1', 'touch /tmp/a', '')).rejects.toThrow(
      'returned invalid input'
    )

    chatMock.mockResolvedValueOnce({
      contentParts: [
        {
          type: 'tool-call',
          state: 'call',
          toolCallId: 'assessment-1',
          toolName: 'submit_command_assessment',
          args: {
            decision: 'approve',
            summary: 'Creates a file.',
            reason: 'Safe.',
            riskFlags: [],
          },
        },
        {
          type: 'tool-call',
          state: 'call',
          toolCallId: 'assessment-2',
          toolName: 'submit_command_assessment',
          args: {
            decision: 'review',
            summary: 'Creates a file.',
            reason: 'Needs review.',
            riskFlags: ['filesystem'],
          },
        },
      ],
    })
    await expect(generateCommandExplanation({} as SessionSettings, 'session-1', 'touch /tmp/a', '')).rejects.toThrow(
      'was not called exactly once'
    )
  })
})
