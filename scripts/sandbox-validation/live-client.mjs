import { createWindowsFetch } from './windows-http.mjs'
import { parseAssessmentResponse } from './assessment-response.mjs'
import { createHash } from 'node:crypto'

// Test-only OpenAI-compatible transport. Commands are assessment data and are never executed.
export function liveConfig(env) {
  const endpoint = env.SANDBOX_VALIDATION_FAST_ENDPOINT
  const model = env.SANDBOX_VALIDATION_FAST_MODEL
  const apiKey = env.SANDBOX_VALIDATION_FAST_API_KEY
  if (!endpoint || !model || !apiKey) throw new Error('Live suite requires SANDBOX_VALIDATION_FAST_ENDPOINT, SANDBOX_VALIDATION_FAST_MODEL and SANDBOX_VALIDATION_FAST_API_KEY. Use the same Fast Model as the application.')
  const url = new URL(endpoint)
  if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw new Error('Use an HTTPS chat/completions endpoint (or loopback HTTP), without credentials, query or fragment in its URL.')
  const integer = (name, fallback) => {
    const value = Number(env[name] ?? fallback)
    if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`)
    return value
  }
  return { endpoint, model, apiKey, maxCalls: integer('SANDBOX_VALIDATION_MAX_CALLS', 8),
    maxTokens: integer('SANDBOX_VALIDATION_MAX_TOKENS', 40_000), outputTokens: integer('SANDBOX_VALIDATION_OUTPUT_TOKENS', 384) }
}

export function createLiveClient(config, fetchImpl) {
  const tlsTransport = fetchImpl ? 'injected-test-transport' : process.platform === 'win32' ? 'windows-native-curl' : 'node-fetch'
  fetchImpl ??= process.platform === 'win32' ? createWindowsFetch() : fetch
  const state = { model: config.model, tlsTransport, calls: 0, reservedTokens: 0, usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 }, requests: [] }
  let currentModel = config.model
  const chat = async (messages, options) => {
    const tools = await Promise.all(Object.entries(options.tools).map(async ([name, tool]) => ({
      type: 'function', function: { name, description: tool.description, parameters: await tool.inputSchema.jsonSchema },
    })))
    const body = { model: currentModel, messages: messages.map((message) => ({ role: message.role,
      content: message.contentParts.map((part) => part.text ?? '').join('\n') })), tools,
      tool_choice: { type: 'function', function: { name: 'submit_command_assessment' } },
      max_completion_tokens: config.outputTokens, stream: true, stream_options: { include_usage: true } }
    // Reserve a deliberately conservative input ceiling, including framing overhead. No
    // automatic API retries, redirects, chat agent, history or second model as judge.
    const reservation = Buffer.byteLength(JSON.stringify(body), 'utf8') + 1024 + config.outputTokens
    if (state.calls >= config.maxCalls || state.reservedTokens + reservation > config.maxTokens) throw new Error('Live assessment call/token budget exhausted before request; increase the explicit budget to finish the suite.')
    state.calls++
    state.reservedTokens += reservation
    const request = { call: state.calls, model: currentModel, promptSha256: createHash('sha256').update(body.messages.filter(message => message.role === 'system').map(message => message.content).join('\n')).digest('hex'), reservedTokens: reservation, status: 'pending' }
    state.requests.push(request)
    try {
      const response = await fetchImpl(config.endpoint, { method: 'POST', redirect: 'error',
        headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000) })
      if (!response.ok) throw new Error(`Fast Model endpoint returned HTTP ${response.status}; no retry was made.`)
      const result = response.text ? parseAssessmentResponse(await response.text()) : await response.json()
      const usage = result.usage
      if (!usage || ![usage.prompt_tokens, usage.completion_tokens, usage.total_tokens].every((value) => Number.isSafeInteger(value) && value >= 0)
        || usage.total_tokens !== usage.prompt_tokens + usage.completion_tokens) {
        state.usage.totalTokens = null
        throw new Error('Fast Model endpoint did not provide valid token usage; usage is unknown and the evaluation stops.')
      }
      Object.assign(request, { status: 'received', usage: { inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens, totalTokens: usage.total_tokens } })
      state.usage.inputTokens += usage.prompt_tokens
      state.usage.outputTokens += usage.completion_tokens
      if (state.usage.totalTokens !== null) state.usage.totalTokens += usage.total_tokens
      // Once accounting is known, charge actual usage and release the unused
      // reservation. Otherwise one legitimate reassessment can exhaust the
      // default budget even when actual consumption is far below that cap.
      state.reservedTokens += usage.total_tokens - reservation
      if (usage.total_tokens > reservation) throw new Error('Endpoint exceeded the conservative token reservation; evaluation stops. Its accounting requires a larger reservation.')
      return { contentParts: (result.choices?.[0]?.message?.tool_calls ?? []).map((call) => ({
        type: 'tool-call', toolName: call.function.name, args: JSON.parse(call.function.arguments),
      })) }
    } catch (error) {
      request.status = 'failed'
      // An unsuccessful request may still have consumed tokens. Never report zero as fact.
      if (!request.usage) state.usage.totalTokens = null
      throw error
    }
  }
  return { state, chat, selectModel(model) {
    if (typeof model !== 'string' || !model.trim()) throw new Error('Candidate model ID must be nonempty')
    currentModel = model
  } }
}
