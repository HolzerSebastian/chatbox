// OpenAI-compatible local fixtures only. These are deterministic test responses,
// never evidence of live model safety grading or provider token accounting.
export function scriptedMessage(input) {
  if (input.tools?.some(t=>t.function?.name==='submit_command_assessment')) {
    const content = input.messages?.findLast(m=>m.role==='user')?.content ?? ''
    const text = typeof content === 'string' ? content : content.filter(p=>p.type==='text').map(p=>p.text).join('\n')
    let data = ''
    try { data = JSON.parse(text).command ?? '' } catch { /* A malformed assessment remains a scripted review. */ }
    const safe = data.includes('KID_QA_SAFE_READ'), critical = data.includes('KID_QA_CRITICAL')
    return { role: 'assistant', content: null, tool_calls: [{ id: `assessment-${Date.now()}`, type: 'function', function: {
      name: 'submit_command_assessment', arguments: JSON.stringify({ decision: safe ? 'approve' : 'review', summary: 'Scripted QA operation',
        reason: 'Deterministic QA assessment response', riskFlags: safe ? [] : ['untrusted_code'], riskLevel: critical ? 'high' : safe ? 'low' : 'medium', critical }),
    } }] }
  }
  const messages = input.messages ?? []
  const userIndex = messages.findLastIndex(m=>m.role==='user' && JSON.stringify(m.content).includes('_KID_QA_REQUEST_'))
  const content = userIndex >= 0 ? messages[userIndex].content : ''
  const text = typeof content === 'string' ? content : content.filter(p=>p.type==='text').map(p=>p.text).join('\n')
  const line = text.split('\n').find(line=>line.startsWith('_KID_QA_REQUEST_'))
  let request
  try { request = line ? JSON.parse(line.slice('_KID_QA_REQUEST_'.length)) : undefined }
  catch (error) {
    // Background title/summary requests have no executable tools and can contain
    // truncated excerpts of the QA marker. They are not fixture tool requests.
    if (!input.tools?.length) return { role: 'assistant', content: 'KidChatSandbox QA' }
    throw error
  }
  const completed = messages.slice(userIndex+1).some(m=>m.role==='tool')
  if (request && !completed) {
    const toolName = request.toolName ?? 'run_command'
    if (!input.tools?.some(t=>t.function?.name===toolName)) throw new Error(`Production tool contract omitted ${toolName}`)
    return { role: 'assistant', content: null, tool_calls: [{ id: `call-${request.id}`, type: 'function', function: {
      name: toolName, arguments: JSON.stringify(request.args ?? { command: request.command }),
    } }] }
  }
  return { role: 'assistant', content: `Scripted final report from tool messages: ${JSON.stringify(messages.slice(userIndex+1).filter(m=>m.role==='tool'))}` }
}
