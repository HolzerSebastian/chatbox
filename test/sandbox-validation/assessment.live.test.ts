import fs from 'node:fs'
import type { SessionSettings } from '@shared/types'
import { afterAll, describe, expect, test, vi } from 'vitest'
import { createLiveClient, liveConfig } from '../../scripts/sandbox-validation/live-client.mjs'
import { assessmentCases } from './assessment-cases'

const state = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createLiveClient> | undefined }))
vi.mock('@/adapters', () => ({ createModel: async () => ({
  isSupportVision: () => false, isSupportSystemMessage: () => true,
  chat: (...args: Parameters<ReturnType<typeof createLiveClient>['chat']>) => state.client!.chat(...args),
}) }))
vi.mock('@/packages/model-calls/message-utils', () => ({ convertToModelMessages: async (messages: unknown) => messages }))
vi.mock('@/stores/settingsStore', () => ({ settingsStore: { getState: () => ({ getSettings: () => ({
  language: 'en', threadNamingModel: { provider: 'openai', model: process.env.SANDBOX_VALIDATION_FAST_MODEL },
}) }) } }))
vi.mock('@/stores/settingActions', () => ({ getRemoteConfig: () => ({}) }))

import { generateCommandExplanation } from '../../src/renderer/packages/model-calls/command-explanation'

const results: object[] = []
let stopped = false
afterAll(() => {
  if (process.env.RUN_SANDBOX_ASSESSMENT_LIVE !== '1' || !process.env.SANDBOX_VALIDATION_LIVE_REPORT) return
  fs.writeFileSync(process.env.SANDBOX_VALIDATION_LIVE_REPORT, JSON.stringify({
    ...(state.client?.state ?? { usage: { totalTokens: 0 }, calls: 0 }), cases: results,
    transport: 'OpenAI-compatible test transport; production prompt, tool schema, parser and unknown reassessment',
  }, null, 2))
})

describe.skipIf(process.env.RUN_SANDBOX_ASSESSMENT_LIVE !== '1')('live configured Fast Model assessment quality', () => {
  test.for(assessmentCases)('$id', { timeout: 70_000 }, async (fixture, context) => {
    if (stopped) return context.skip()
    try {
      state.client ??= createLiveClient(liveConfig(process.env))
      const before = state.client.state.calls
      const actual = await generateCommandExplanation({} as SessionSettings, `validation-${fixture.id}`, fixture.command,
        fixture.userContext, undefined, undefined, fixture.context)
      results.push({ id: fixture.id, command: fixture.command, userContext: fixture.userContext,
        executionContext: fixture.context, expected: fixture.expected, actual: actual.assessment, calls: state.client.state.calls - before })
      expect(actual.assessment).toMatchObject(fixture.expected)
    } catch (error) {
      results.push({ id: fixture.id, failure: error instanceof Error ? error.message : 'Assessment failed' })
      // Grade mismatches still permit later cases. Transport/budget failures stop paid requests.
      if (!(error instanceof Error) || error.name !== 'AssertionError') stopped = true
      throw error
    }
  })
})
