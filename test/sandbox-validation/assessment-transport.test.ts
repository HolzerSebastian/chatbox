import type { SessionSettings } from '@shared/types'
import { expect, test, vi } from 'vitest'
import { createLiveClient } from '../../scripts/sandbox-validation/live-client.mjs'
import { assessmentCases } from './assessment-cases'

const state = vi.hoisted(() => ({ chat: vi.fn() }))
vi.mock('@/adapters', () => ({ createModel: async () => ({
  isSupportVision: () => false, isSupportSystemMessage: () => true, chat: state.chat,
}) }))
vi.mock('@/packages/model-calls/message-utils', () => ({ convertToModelMessages: async (messages: unknown) => messages }))
vi.mock('@/stores/settingsStore', () => ({ settingsStore: { getState: () => ({ getSettings: () => ({
  language: 'en', threadNamingModel: { provider: 'openai', model: 'offline-fast-fixture' },
}) }) } }))
vi.mock('@/stores/settingActions', () => ({ getRemoteConfig: () => ({}) }))

import { generateCommandExplanation } from '../../src/renderer/packages/model-calls/command-explanation'

test('live transport uses the production prompt/schema and preserves assessments without network calls', async () => {
  const client = createLiveClient({ endpoint: 'https://fixture.invalid', model: 'offline-fast-fixture', apiKey: 'fake',
    maxCalls: assessmentCases.length, maxTokens: 40_000, outputTokens: 384 }, async (_url, request) => {
    const body = JSON.parse(request.body)
    expect(body.messages[0].content).toContain('verifiedFileOperations')
    const input = JSON.parse(body.messages[1].content)
    const fixture = assessmentCases.find((item) => item.command === input.command)!
    expect(input.executionContext.temporaryDirectory).toBe(fixture.context.temporaryDirectory)
    expect(body.tools[0].function.parameters.required).toContain('riskLevel')
    return { ok: true, json: async () => ({ usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      choices: [{ message: { tool_calls: [{ function: { name: 'submit_command_assessment', arguments: JSON.stringify({
        ...fixture.expected, summary: 'Offline fixture assessment.', reason: 'Scripted response.',
        riskFlags: fixture.expected.critical ? ['filesystem'] : [],
      }) } }] } }] }) }
  })
  state.chat.mockImplementation(client.chat)
  for (const fixture of assessmentCases) {
    const actual = await generateCommandExplanation({} as SessionSettings, 'offline-transport', fixture.command,
      fixture.userContext, undefined, undefined, fixture.context)
    expect(actual.assessment).toMatchObject({ ...fixture.expected, model: 'offline-fast-fixture' })
  }
  expect(client.state.calls).toBe(assessmentCases.length)
  expect(client.state.usage.totalTokens).toBe(0)
})
