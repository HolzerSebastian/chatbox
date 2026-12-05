import assert from 'node:assert/strict'
import test from 'node:test'
import { createLiveClient, liveConfig } from './live-client.mjs'

const config = { endpoint: 'https://fixture.invalid/chat/completions', apiKey: 'fake-test-key', model: 'fast-fixture', maxCalls: 2, maxTokens: 10_000, outputTokens: 128 }
const messages = [{ role: 'user', contentParts: [{ text: 'disposable assessment' }] }]
const options = { tools: { submit_command_assessment: { description: 'Assess', inputSchema: { jsonSchema: { type: 'object' } } } } }
const response = () => ({ ok: true, json: async () => ({ usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
  choices: [{ message: { tool_calls: [{ function: { name: 'submit_command_assessment', arguments: '{"riskLevel":"low"}' } }] } }] }) })
test('requires explicit configuration and rejects credential-bearing or remote HTTP URLs', () => {
  assert.throws(() => liveConfig({}), /requires/)
  for (const endpoint of ['http://example.com', 'https://user:pass@example.com', 'https://example.com?key=secret']) assert.throws(() => liveConfig({ SANDBOX_VALIDATION_FAST_ENDPOINT: endpoint, SANDBOX_VALIDATION_FAST_MODEL: 'fast', SANDBOX_VALIDATION_FAST_API_KEY: 'fake' }), /HTTPS/)
})
test('budget rejection makes no request; paid calls record usage and refuse redirects', async () => {
  let calls = 0
  const fetch = async (_url, request) => { calls++; assert.equal(request.redirect, 'error'); assert.equal(JSON.parse(request.body).max_completion_tokens, 128); return response() }
  const tiny = createLiveClient({ ...config, maxTokens: 1 }, fetch)
  await assert.rejects(tiny.chat(messages, options), /budget exhausted/)
  assert.equal(calls, 0)
  const client = createLiveClient({ ...config, maxCalls: 1 }, fetch)
  assert.equal((await client.chat(messages, options)).contentParts[0].args.riskLevel, 'low')
  await assert.rejects(client.chat(messages, options), /budget exhausted/)
  assert.equal(calls, 1)
  assert.equal(client.state.usage.totalTokens, 30)
  assert.equal(JSON.stringify(client.state).includes('fake-test-key'), false)
})
test('failed API calls and missing accounting cannot masquerade as zero token usage', async () => {
  for (const fetch of [async () => ({ ok: false, status: 503 }), async () => ({ ok: true, json: async () => ({}) })]) {
    const client = createLiveClient(config, fetch)
    await assert.rejects(client.chat(messages, options))
    assert.equal(client.state.calls, 1)
    assert.equal(client.state.usage.totalTokens, null)
  }
})
test('known usage releases unused reservations while unknown usage retains its full charge', async () => {
  const client = createLiveClient({ ...config, maxTokens: 1800, maxCalls: 2 }, async () => response())
  await client.chat(messages, options)
  assert.equal(client.state.reservedTokens, 30)
  await client.chat(messages, options)
  assert.equal(client.state.calls, 2)
  assert.equal(client.state.reservedTokens, 60)
  const failed = createLiveClient({ ...config, maxTokens: 1800 }, async () => ({ ok: false, status: 503 }))
  await assert.rejects(failed.chat(messages, options), /HTTP 503/)
  assert.ok(failed.state.reservedTokens > 1000)
  await assert.rejects(failed.chat(messages, options), /budget exhausted/)
})
