import assert from 'node:assert/strict'
import test from 'node:test'
import { scriptedMessage } from './scripted-model.mjs'

test('Fast Model assessment transport does not parse embedded escaped request context', () => {
  const message = scriptedMessage({ tools: [{ function: { name: 'submit_command_assessment' } }], messages: [{ role: 'user', content: JSON.stringify({ context: '_KID_QA_REQUEST_{"id":"fixture"}' }) }] })
  assert.equal(message.tool_calls[0].function.name, 'submit_command_assessment')
  assert.equal(JSON.parse(message.tool_calls[0].function.arguments).decision, 'review')
})
test('scripted requests preserve exact Python bytes and require the actual production tool contract', () => {
  const command = 'python -c "print(\"quoted\")"'
  const messages = [{ role: 'user', content: `_KID_QA_REQUEST_${JSON.stringify({ id: 'python', command })}` }]
  const input = { tools: [{ function: { name: 'run_command' } }], messages }
  assert.equal(JSON.parse(scriptedMessage(input).tool_calls[0].function.arguments).command, command)
  assert.throws(()=>scriptedMessage({ ...input, tools: [] }), /Production tool contract/)
})
test('denied and failed tools are reported without generating an unauthorized retry', () => {
  const messages = [{ role: 'user', content: '_KID_QA_REQUEST_{"id":"denied","command":"python -c pass"}' },
    { role: 'tool', content: '{"error":"Approval denied by user."}' }]
  const message = scriptedMessage({ messages })
  assert.equal(message.tool_calls, undefined)
  assert.ok(message.content.includes('Approval denied by user.'))
})

test('truncated QA excerpts in background title requests cannot cause transport retry loops', () => {
  const messages = [{ role: 'user', content: 'Name this conversation:\n_KID_QA_REQUEST_{"id":"truncated' }]
  assert.equal(scriptedMessage({ messages }).content, 'KidChatSandbox QA')
  assert.throws(() => scriptedMessage({ messages, tools: [{ function: { name: 'run_command' } }] }), SyntaxError)
})
