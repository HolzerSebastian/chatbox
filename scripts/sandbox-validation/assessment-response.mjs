// Some compatible gateways return SSE even for stream:false. Consume the complete
// bounded response without making another request or executing any returned tool.
export function parseAssessmentResponse(body) {
  if (!body.trimStart().startsWith('data:') && !body.trimStart().startsWith(':')) return JSON.parse(body)
  const calls = new Map()
  let usage, finished = false
  for (const frame of body.replaceAll('\r\n', '\n').split(/\n\n+/)) {
    const payload = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
    if (!payload) continue
    if (payload.trim() === '[DONE]') { finished = true; continue }
    const chunk = JSON.parse(payload)
    if (chunk.error) throw new Error('Fast Model SSE response reported an error')
    if (chunk.usage) usage = chunk.usage
    for (const choice of chunk.choices ?? []) {
      if (choice.index !== undefined && choice.index !== 0) continue
      if (choice.finish_reason) finished = true
      for (const delta of (choice.delta ?? choice.message)?.tool_calls ?? []) {
        const index = delta.index ?? 0
        const call = calls.get(index) ?? { function: { name: '', arguments: '' } }
        if (delta.function?.name) call.function.name += delta.function.name
        if (delta.function?.arguments) call.function.arguments += delta.function.arguments
        calls.set(index, call)
      }
    }
  }
  if (!finished) throw new Error('Fast Model SSE response ended without a completion marker')
  return { usage, choices: [{ message: { tool_calls: [...calls.values()] } }] }
}
