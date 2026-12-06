import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createLiveAgentProxy } from './live-agent-proxy.mjs'
import { parseChatCompletionResponse } from './assessment-response.mjs'

test('SSE transport retains main-agent text and fragmented tool IDs/arguments', () => {
  const chunks = [
    { id:'call',model:'fixture',choices:[{index:0,delta:{content:'verified ',tool_calls:[{index:0,id:'tool-1',type:'function',function:{name:'run_command',arguments:'{"command":'}}]}}]},
    { choices:[{index:0,delta:{content:'after',tool_calls:[{index:0,function:{arguments:'"test"}'}}]},finish_reason:'tool_calls'}] },
    { choices:[],usage:{prompt_tokens:2,completion_tokens:3,total_tokens:5} },
  ]
  const result = parseChatCompletionResponse(chunks.map(c=>`data: ${JSON.stringify(c)}\n\n`).join('')+'data: [DONE]\n\n')
  assert.equal(result.choices[0].message.content, 'verified after')
  assert.equal(result.choices[0].message.tool_calls[0].id, 'tool-1')
  assert.equal(result.choices[0].message.tool_calls[0].function.arguments, '{"command":"test"}')
  assert.equal(result.usage.total_tokens, 5)
})
test('proxy never persists key and stops unknown-usage retries', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'KidChatSandbox-proxy-contract-'))
  const receiptPath = path.join(dir,'usage.json')
  let calls = 0
  const proxy = createLiveAgentProxy({ endpoint:'https://fixture.invalid',mainModel:'main-fixture',fastModel:'fast-fixture',apiKey:'private-test-key',receiptPath,
    fetchImpl:async (_url, options)=>{
      calls++
      assert.equal(options.headers.Authorization,'Bearer private-test-key')
      const body=JSON.parse(options.body)
      assert.equal(body.model, calls===1?'main-fixture':'fast-fixture')
      return {ok:true,json:async()=>({choices:[{message:{content:'fixture'}}],...(calls===1?{usage:{prompt_tokens:2,completion_tokens:3,total_tokens:5}}:{})})}
    } })
  await proxy.handle({model:'qa-main',messages:[]})
  await assert.rejects(proxy.handle({model:'qa-fast',messages:[]}),/Unknown/)
  await assert.rejects(proxy.handle({model:'qa-main',messages:[]}),/stopped/)
  assert.equal(calls,2)
  assert.equal(proxy.state.knownTokens,5)
  assert.equal(proxy.state.unknownUsageRequests,1)
  assert.ok(!fs.readFileSync(receiptPath,'utf8').includes('private-test-key'))
})
