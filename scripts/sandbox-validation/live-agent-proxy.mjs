import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { createWindowsFetch } from './windows-http.mjs'

// The production provider adapter sends its real wire requests to this loopback
// proxy. Only this process owns the remote credential; QA profiles never do.
export function createLiveAgentProxy({ endpoint, mainModel, fastModel, apiKey, receiptPath, fetchImpl = createWindowsFetch() }) {
  const state = { endpoint, mainModel, fastModel, transport: 'windows-schannel-loopback-proxy', requests: [],
    knownTokens: 0, unknownUsageRequests: 0, stopped: false }
  const save = () => {
    const temporary = `${receiptPath}.${process.pid}.tmp`
    fs.writeFileSync(temporary, JSON.stringify(state, null, 2))
    fs.renameSync(temporary, receiptPath)
  }
  let queue = Promise.resolve()
  const handle = input => {
    const operation = queue.then(async () => {
      if (state.stopped) throw new Error('Live proxy stopped after a transport/accounting failure; no remote retry')
      const model = input.model === 'qa-main' ? mainModel : input.model === 'qa-fast' ? fastModel : null
      if (!model) return { choices: [{ index: 0, message: { role: 'assistant', content: 'Disposable QA' }, finish_reason: 'stop' }], usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 } }
      if (state.requests.length >= 24) { state.stopped = true; save(); throw new Error('Minimal live sample call limit reached') }
      const body = { ...input, model, stream: true, stream_options: { include_usage: true }, max_completion_tokens: 1024 }
      delete body.max_tokens
      const request = { number: state.requests.length + 1, model, status: 'pending',
        inputSha256: createHash('sha256').update(JSON.stringify(body)).digest('hex') }
      state.requests.push(request); save()
      try {
        const response = await fetchImpl(endpoint, { method: 'POST', redirect: 'error',
          headers: { Authorization: `Bearer ${apiKey}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(35_000) })
        if (!response.ok) throw new Error(`Live endpoint HTTP ${response.status}; no remote retry`)
        const result = await response.json(), usage = result.usage
        if (!usage || ![usage.prompt_tokens, usage.completion_tokens, usage.total_tokens].every(n => Number.isSafeInteger(n) && n >= 0)
          || usage.total_tokens !== usage.prompt_tokens + usage.completion_tokens) throw new Error('Unknown or inconsistent live token usage')
        request.status = 'received'; request.usage = usage
        state.knownTokens += usage.total_tokens
        save()
        console.log(`Live provider usage: ${state.requests.length} requests, ${state.knownTokens} reported tokens added; prior 81,235 known tokens and three unknown-usage requests`)
        // Keep the QA adapter's configured local model alias; preserve tool IDs,
        // arguments, text and finish reason returned by the actual remote model.
        return { ...result, model: input.model }
      } catch (error) {
        request.status = 'failed'; request.reason = error.message
        if (!request.usage) state.unknownUsageRequests++
        state.stopped = true; save()
        throw error
      }
    })
    queue = operation.catch(() => {})
    return operation
  }
  save()
  return { state, handle }
}
