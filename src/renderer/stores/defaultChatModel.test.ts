import { describe, expect, it } from 'vitest'
import { applyDefaultChatModelToSession, resolveDefaultChatModel } from './defaultChatModel'

describe('default chat model', () => {
  it('leaves chat without a default until the user has selected a model', () => {
    expect(resolveDefaultChatModel(undefined)).toBeUndefined()
  })

  it('prefers the explicit default over the last used model', () => {
    const lastUsed = { provider: 'openai', modelId: 'gpt-4o' }
    expect(resolveDefaultChatModel(undefined, lastUsed)).toEqual(lastUsed)
    expect(resolveDefaultChatModel({ provider: 'chatbox-ai', model: 'chatboxai-4' }, lastUsed)).toEqual({
      provider: 'chatbox-ai',
      modelId: 'chatboxai-4',
    })
  })

  it('only fills unconfigured chat sessions from an explicit setting', () => {
    const chat = { type: 'chat' as const, settings: { temperature: 0.7 } }
    const selection = { provider: 'ollama', model: 'local-chat' }
    expect(applyDefaultChatModelToSession(chat, undefined)).toBe(chat)
    expect(applyDefaultChatModelToSession(chat, selection).settings).toEqual({
      temperature: 0.7,
      provider: 'ollama',
      modelId: 'local-chat',
    })
    const configured = { type: 'chat' as const, settings: { provider: 'openai', modelId: 'saved' } }
    expect(applyDefaultChatModelToSession(configured, selection)).toBe(configured)
    const picture = { ...chat, type: 'picture' as const }
    expect(applyDefaultChatModelToSession(picture, selection)).toBe(picture)
  })
})
