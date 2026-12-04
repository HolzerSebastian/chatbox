import { expect, it, vi } from 'vitest'
import { MCPOAuthProvider } from './oauth-provider'

const state = vi.hoisted(() => ({
  mcp: {
    oauth: {
      saved: {
        clientInformation: { client_id: 'https://chatboxai.app/.well-known/oauth-client' } as Record<string, unknown>,
        tokens: { access_token: 'old-token', token_type: 'Bearer' } as Record<string, unknown> | undefined,
      },
    },
  },
}))
vi.mock('@/platform', () => ({ default: {} }))
vi.mock('@/stores/settingsStore', () => ({
  settingsStore: {
    getState: () => ({ ...state, setSettings: (update: (draft: typeof state) => void) => update(state) }),
  },
}))

it('uses inline OAuth metadata and discards credentials tied to the hosted Chatbox document', () => {
  const provider = new MCPOAuthProvider('saved', false)
  expect(provider).not.toHaveProperty('clientMetadataUrl')
  expect(provider.clientMetadata).not.toHaveProperty('client_uri')
  expect(provider.clientInformation()).toBeUndefined()
  expect(provider.tokens()).toBeUndefined()
  provider.saveClientInformation({ client_id: 'new-registration' })
  expect(provider.clientInformation()?.client_id).toBe('new-registration')
  expect(provider.tokens()).toBeUndefined()
})
