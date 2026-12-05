import { afterEach, expect, it, vi } from 'vitest'
import { OAuthIpcChannels } from '@shared/oauth'
import platform from '@/platform'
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
vi.mock('@/platform', () => ({ default: { openLink: vi.fn() } }))
vi.mock('i18next', () => ({ t: (key: string) => key }))
vi.mock('@/stores/settingsStore', () => ({
  settingsStore: {
    getState: () => ({ ...state, setSettings: (update: (draft: typeof state) => void) => update(state) }),
  },
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('correlates the browser authorization URL, IPC wait and callback with fresh state', async () => {
  const provider = new MCPOAuthProvider('interactive')
  const state = provider.state()
  expect(state).toMatch(/^[a-f0-9]{64}$/)
  expect(new MCPOAuthProvider('other').state()).not.toBe(state)
  const invoke = vi.fn().mockResolvedValue({ code: 'wanted', state, iss: 'https://issuer.example' })
  vi.stubGlobal('window', { electronAPI: { invoke } })
  const url = new URL(`https://issuer.example/authorize?state=${state}`)
  await provider.redirectToAuthorization(url)
  expect(invoke).toHaveBeenCalledWith(OAuthIpcChannels.MCP_WAIT_CALLBACK, 1456, state)
  expect(platform.openLink).toHaveBeenCalledWith(url.href)
  await expect(provider.waitForAuthorizationCallback()).resolves.toEqual({
    code: 'wanted',
    state,
    iss: 'https://issuer.example',
  })
  expect(provider.waitForAuthorizationCallback()).toBeUndefined()
  await expect(provider.redirectToAuthorization(url)).rejects.toThrow('authorization state')
})

it('rejects a substituted callback before the MCP transport can exchange its code', async () => {
  const provider = new MCPOAuthProvider('interactive')
  const state = provider.state()
  vi.stubGlobal('window', { electronAPI: { invoke: vi.fn().mockResolvedValue({ code: 'foreign', state: 'wrong' }) } })
  await provider.redirectToAuthorization(new URL(`https://issuer.example/authorize?state=${state}`))
  await expect(provider.waitForAuthorizationCallback()).rejects.toThrow('MCP OAuth state mismatch')
})

it('does not open a browser or listener without correlated state or interactive intent', async () => {
  const invoke = vi.fn()
  vi.stubGlobal('window', { electronAPI: { invoke } })
  const url = new URL('https://issuer.example/authorize')
  await expect(new MCPOAuthProvider('interactive').redirectToAuthorization(url)).rejects.toThrow('authorization state')
  await expect(new MCPOAuthProvider('idle', false).redirectToAuthorization(url)).rejects.toThrow(
    'Authorization required'
  )
  expect(invoke).not.toHaveBeenCalled()
  expect(platform.openLink).not.toHaveBeenCalled()
})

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
