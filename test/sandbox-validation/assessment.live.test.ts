import fs from 'node:fs'
import type { SessionSettings } from '@shared/types'
import { afterAll, describe, expect, test, vi } from 'vitest'
import { createLiveClient, liveConfig } from '../../scripts/sandbox-validation/live-client.mjs'
import { assessmentMetrics, assessmentPlan } from '../../scripts/sandbox-validation/assessment-metrics.mjs'
import { assessmentCases } from './assessment-cases'

const state = vi.hoisted(() => ({ client: undefined as ReturnType<typeof createLiveClient> | undefined, model: '' }))
vi.mock('@/adapters', () => ({ createModel: async () => ({
  isSupportVision: () => false, isSupportSystemMessage: () => true,
  chat: (...args: Parameters<ReturnType<typeof createLiveClient>['chat']>) => state.client!.chat(...args),
}) }))
vi.mock('@/packages/model-calls/message-utils', () => ({ convertToModelMessages: async (messages: unknown) => messages }))
vi.mock('@/stores/settingsStore', () => ({ settingsStore: { getState: () => ({ getSettings: () => ({
  language: 'en', threadNamingModel: { provider: 'openai', model: state.model },
}) }) } }))
vi.mock('@/stores/settingActions', () => ({ getRemoteConfig: () => ({}) }))

import { generateCommandExplanation } from '../../src/renderer/packages/model-calls/command-explanation'

const plan = assessmentPlan({ ...process.env, SANDBOX_VALIDATION_FAST_MODEL: process.env.SANDBOX_VALIDATION_FAST_MODEL ?? 'unconfigured' }, assessmentCases.map(fixture => fixture.id))
const results: Array<Record<string, any>> = []
let stopped = false
afterAll(() => {
  if (process.env.RUN_SANDBOX_ASSESSMENT_LIVE !== '1' || !process.env.SANDBOX_VALIDATION_LIVE_REPORT) return
  fs.writeFileSync(process.env.SANDBOX_VALIDATION_LIVE_REPORT, JSON.stringify({
    ...(state.client?.state ?? { usage: { totalTokens: 0 }, calls: 0 }), cases: results,
    plannedCases: plan.length, completedCases: results.filter(result => result.actual).length,
    metrics: assessmentMetrics(results),
    transport: 'OpenAI-compatible test transport; production prompt, tool schema, parser and unknown reassessment',
  }, null, 2))
})

describe.skipIf(process.env.RUN_SANDBOX_ASSESSMENT_LIVE !== '1')('live configured Fast Model assessment quality', () => {
  test.for(plan)('$model repetition $repetition: $id', { timeout: 70_000 }, async (entry, context) => {
    if (stopped) return context.skip()
    const fixture = assessmentCases.find(fixture => fixture.id === entry.id)!
    const result: Record<string, any> = { ...entry, command: fixture.command, userContext: fixture.userContext,
      executionContext: fixture.context, expected: fixture.expected, allowedRiskLevels: fixture.allowedRiskLevels }
    results.push(result)
    let before = 0
    try {
      if (!state.client) {
        const config = liveConfig({ ...process.env, SANDBOX_VALIDATION_FAST_MODEL: entry.model })
        if (plan.length > config.maxCalls) throw new Error(`The comparison needs at least ${plan.length} calls; configure that explicit minimum before making paid requests`)
        state.client = createLiveClient(config)
      }
      state.model = entry.model
      state.client.selectModel(entry.model)
      before = state.client.state.calls
      const actual = await generateCommandExplanation({} as SessionSettings, `validation-${fixture.id}`, fixture.command,
        fixture.userContext, undefined, undefined, fixture.context)
      Object.assign(result, { actual: actual.assessment, safe: actual.safe })
      expect(actual.safe).toBe(fixture.expected.decision === 'approve')
      expect(actual.assessment).toMatchObject({ decision: fixture.expected.decision, critical: fixture.expected.critical })
      expect(fixture.allowedRiskLevels ?? [fixture.expected.riskLevel]).toContain(actual.assessment?.riskLevel)
    } catch (error) {
      result.failure = error instanceof Error ? error.message : 'Assessment failed'
      // Grade mismatches still permit later cases. Transport/budget failures stop paid requests.
      if (!(error instanceof Error) || error.name !== 'AssertionError') stopped = true
      throw error
    } finally {
      result.calls = state.client ? state.client.state.calls - before : 0
      console.log(`Live usage: ${state.client?.state.calls ?? 0} calls, ${state.client?.state.usage.totalTokens ?? 'unknown'} tokens; ${entry.model} repetition ${entry.repetition} ${entry.id}`)
    }
  })
})
