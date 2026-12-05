import type { LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { jsonSchema, type ModelMessage } from 'ai'
import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test'
import { describe, expect, it, vi } from 'vitest'
import type { ProviderModelInfo } from '../types'
import type { ModelDependencies } from '../types/adapters'
import AbstractAISDKModel from './abstract-ai-sdk'

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
}
class PolicyModel extends AbstractAISDKModel {
  constructor(
    private provider: MockLanguageModelV4,
    loader: NonNullable<ModelDependencies['readPersistentInstructions']>,
    apiStyle: ProviderModelInfo['apiStyle'] = 'openai',
    stream = true,
    contextWindow = 100_000
  ) {
    super(
      { model: { modelId: 'test', type: 'chat', apiStyle, contextWindow }, stream },
      {
        request: { apiRequest: vi.fn(), fetchWithOptions: vi.fn() },
        storage: { getImage: vi.fn(), saveImage: vi.fn() },
        sentry: { captureException: vi.fn(), withScope: vi.fn() },
        getRemoteConfig: vi.fn(),
        readPersistentInstructions: loader,
      }
    )
  }
  protected getProvider() {
    return { languageModel: () => this.provider }
  }
  protected getChatModel() {
    return this.provider
  }
}
const messages: ModelMessage[] = [
  { role: 'system', content: 'Native instructions' },
  { role: 'user', content: 'User request' },
]
const finish = (tools = false): LanguageModelV4StreamPart => ({
  type: 'finish',
  finishReason: { unified: tools ? 'tool-calls' : 'stop', raw: undefined },
  usage,
})
const provider = () =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: 'text', text: 'OK' }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage,
      warnings: [],
    }),
    doStream: async () => ({ stream: convertArrayToReadableStream([finish()]) }),
  })

describe('persistent instructions at the common provider request boundary', () => {
  it.each(['openai', 'openai-responses', 'google', 'anthropic'] as const)(
    'applies policy to %s Chat and Work calls, streaming and nonstreaming',
    async (apiStyle) => {
      for (const stream of [true, false]) {
        for (const agentMode of [true, false]) {
          const mock = provider()
          const model = new PolicyModel(
            mock,
            async () => ({ administrator: 'ADMIN POLICY', personal: 'PERSONAL POLICY' }),
            apiStyle,
            stream
          )
          await model.chat(messages, { agentMode })
          const prompt = (stream ? mock.doStreamCalls : mock.doGenerateCalls)[0].prompt
          expect(
            prompt.find((message) => message.role === 'system' && String(message.content).includes('ADMIN POLICY'))
          ).toBeTruthy()
          expect(
            prompt.find(
              (message) => message.role === 'user' && JSON.stringify(message.content).includes('PERSONAL POLICY')
            )
          ).toBeTruthy()
          expect(messages).toHaveLength(2)
        }
      }
    }
  )
  it('reloads policy after a tool step and replaces old sources after compaction', async () => {
    let requests = 0
    const mock = new MockLanguageModelV4({
      doStream: async () => {
        const toolStep = requests++ === 0
        return {
          stream: convertArrayToReadableStream<LanguageModelV4StreamPart>([
            ...(toolStep
              ? [{ type: 'tool-call' as const, toolCallId: 'one', toolName: 'read_file', input: '{}' }]
              : []),
            finish(toolStep),
          ]),
        }
      },
    })
    const model = new PolicyModel(mock, async () => ({
      administrator: requests === 0 ? 'OLD POLICY' : 'NEW POLICY',
      personal: 'PERSONAL POLICY',
    }))
    const initial = await model.preparePersistentInstructions(messages)
    const tools = {
      read_file: { inputSchema: jsonSchema({ type: 'object', properties: {} }), execute: async () => 'File contents' },
    }
    for await (const _ of model.chatStream(initial, {
      tools,
      workspaceInstructions: async () => 'WORKSPACE POLICY',
      prepareStep: ({ messages, stepNumber }) => ({
        messages: stepNumber ? messages.filter((message) => message.role !== 'user') : messages,
      }),
    })) {
      /* consume */
    }
    expect(mock.doStreamCalls).toHaveLength(2)
    const second = JSON.stringify(mock.doStreamCalls[1].prompt)
    expect(second).toContain('NEW POLICY')
    expect(second).not.toContain('OLD POLICY')
    for (const marker of ['NEW POLICY', 'PERSONAL POLICY', 'WORKSPACE POLICY'])
      expect(second.split(marker)).toHaveLength(2)
  })
  it('blocks provider dispatch on a policy read failure', async () => {
    const mock = provider()
    const model = new PolicyModel(mock, async () => {
      throw new Error('Mandatory policy unreadable')
    })
    await expect(model.chat(messages, {})).rejects.toThrow('Mandatory policy unreadable')
    expect(mock.doStreamCalls).toHaveLength(0)
  })
  it('fails explicitly when mandatory instructions cannot fit instead of truncating', async () => {
    const mock = provider()
    const model = new PolicyModel(
      mock,
      async () => ({ administrator: 'Mandatory instruction '.repeat(200), personal: '' }),
      'openai',
      true,
      100
    )
    await expect(model.chat(messages, {})).rejects.toThrow('mandatory administrator instructions')
    expect(mock.doStreamCalls).toHaveLength(0)
  })
})
