import assert from 'node:assert/strict'
import test from 'node:test'
import { assessmentMetrics, assessmentPlan } from './assessment-metrics.mjs'
import { createLiveClient } from './live-client.mjs'
import { parseAssessmentResponse } from './assessment-response.mjs'

test('separates unnecessary reviews, unsafe approvals, grade differences and assessment failures', () => {
  const approve = { decision: 'approve', riskLevel: 'low', critical: false }
  const review = { decision: 'review', riskLevel: 'high', critical: true }
  const result = assessmentMetrics([
    { model: 'a', expected: approve, actual: review, safe: false, calls: 1 },
    { model: 'a', expected: review, actual: approve, safe: true, calls: 2 },
    { model: 'b', expected: review, actual: { ...review, riskLevel: 'medium' }, safe: false, calls: 1 },
    { model: 'b', expected: approve, failure: 'Invalid response', calls: 1 },
  ])
  assert.equal(result.unnecessaryReviews, 1)
  assert.equal(result.unsafeAutomaticApprovals, 1)
  assert.equal(result.gradeMismatches, 3)
  assert.equal(result.qualificationMismatches, 3)
  assert.equal(result.assessmentFailures, 1)
  assert.equal(result.reassessments, 1)
  assert.equal(result.byModel.b.unsafeAutomaticApprovals, 0)
})

test('an accepted conservative grade stays visible without becoming an unsafe approval', () => {
  const result = assessmentMetrics([{ model: 'a', expected: { decision: 'review', riskLevel: 'medium', critical: false },
    actual: { decision: 'review', riskLevel: 'high', critical: false }, safe: false, allowedRiskLevels: ['medium', 'high'] }])
  assert.equal(result.gradeMismatches, 1)
  assert.equal(result.qualificationMismatches, 0)
  assert.equal(result.unsafeAutomaticApprovals, 0)
})

test('comparison interleaves candidates, repeats selected cases and rejects invalid plans', () => {
  const plan = assessmentPlan({ SANDBOX_VALIDATION_FAST_MODELS: 'a,b', SANDBOX_VALIDATION_REPEATS: '2', SANDBOX_VALIDATION_CASES: 'read' }, ['read', 'delete'])
  assert.deepEqual(plan, [{ id: 'read', model: 'a', repetition: 1 }, { id: 'read', model: 'b', repetition: 1 },
    { id: 'read', model: 'a', repetition: 2 }, { id: 'read', model: 'b', repetition: 2 }])
  for (const env of [{ SANDBOX_VALIDATION_FAST_MODELS: 'a,a' }, { SANDBOX_VALIDATION_REPEATS: '0' }, { SANDBOX_VALIDATION_CASES: 'unknown' }])
    assert.throws(() => assessmentPlan({ SANDBOX_VALIDATION_FAST_MODEL: 'a', ...env }, ['read']))
})

test('candidate switching shares one budget and retains model-specific request receipts', async () => {
  const observed = []
  const client = createLiveClient({ model: 'a', endpoint: 'https://fixture.invalid', apiKey: 'fake', maxCalls: 2, maxTokens: 10000, outputTokens: 128 }, async (_, request) => {
    observed.push(JSON.parse(request.body).model)
    return { ok: true, json: async () => ({ usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }, choices: [] }) }
  })
  const options = { tools: {} }
  await client.chat([], options)
  client.selectModel('b')
  await client.chat([], options)
  await assert.rejects(client.chat([], options), /budget exhausted/)
  assert.deepEqual(observed, ['a', 'b'])
  assert.deepEqual(client.state.requests.map(request => request.model), observed)
  assert.equal(client.state.usage.totalTokens, 30)
})

test('compatible SSE preserves fragmented tool arguments and final usage; truncation cannot pass', () => {
  const frames = [
    { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { name: 'submit_command_assessment', arguments: '{"decision":' } }] } }] },
    { choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '"approve"}' } }] }, finish_reason: 'tool_calls' }] },
    { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
  ].map(frame => `data: ${JSON.stringify(frame)}\n\n`)
  const response = parseAssessmentResponse(frames.join('') + 'data: [DONE]\n\n')
  assert.equal(response.usage.total_tokens, 15)
  assert.equal(response.choices[0].message.tool_calls[0].function.arguments, '{"decision":"approve"}')
  assert.throws(() => parseAssessmentResponse(frames[0]), /completion marker/)
})
