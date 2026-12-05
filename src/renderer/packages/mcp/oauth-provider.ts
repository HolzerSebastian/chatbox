import type { MCPOAuthState } from '@chatbox/core/domain/settings'
import type {
  OAuthClientMetadata,
  OAuthClientProvider,
  StoredOAuthClientInformation,
  StoredOAuthTokens,
} from '@modelcontextprotocol/client'
import { type MCPAuthorizationCallback, OAuthIpcChannels } from '@shared/oauth'
import { t } from 'i18next'
import platform from '@/platform'
import { settingsStore } from '@/stores/settingsStore'

// Fixed loopback port: it is part of the redirect_uri registered with every authorization server,
// so changing it invalidates existing dynamic client registrations.
export const MCP_OAUTH_CALLBACK_PORT = 1456
const REDIRECT_URL = `http://127.0.0.1:${MCP_OAUTH_CALLBACK_PORT}/callback`

/**
 * OAuth client for one MCP server. The SDK drives discovery, dynamic client registration,
 * PKCE and token refresh; this class only persists state per server id and bridges the
 * browser round trip (open the authorization URL, receive the code on the loopback port).
 */

export class MCPOAuthProvider implements OAuthClientProvider {
  private pendingCallback?: Promise<MCPAuthorizationCallback>
  private authorizationState?: string

  state(): string {
    this.authorizationState = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
      byte.toString(16).padStart(2, '0')
    ).join('')
    return this.authorizationState
  }

  /**
   * @param interactive Whether a browser round trip may be started. App bootstrap connects
   * non-interactively so a server whose tokens are missing or revoked reports "authorization
   * required" instead of opening the browser on every launch.
   */
  constructor(
    private readonly serverId: string,
    private readonly interactive = true
  ) {}

  get redirectUrl() {
    return REDIRECT_URL
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: 'KID-Chat',
      redirect_uris: [REDIRECT_URL],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }
  }

  private get stored(): MCPOAuthState | undefined {
    return settingsStore.getState().mcp.oauth?.[this.serverId]
  }

  private get usesLegacyHostedClient(): boolean {
    const clientId = this.stored?.clientInformation?.client_id
    if (typeof clientId !== 'string') return false
    try {
      const url = new URL(clientId)
      return url.hostname === 'chatboxai.app' && url.pathname === '/.well-known/oauth-client'
    } catch {
      return false
    }
  }

  private update(patch: Partial<MCPOAuthState>) {
    settingsStore.getState().setSettings((draft) => {
      draft.mcp.oauth ??= {}
      draft.mcp.oauth[this.serverId] = { ...draft.mcp.oauth[this.serverId], ...patch }
    })
  }

  clientInformation() {
    if (this.usesLegacyHostedClient) return undefined
    return this.stored?.clientInformation as StoredOAuthClientInformation | undefined
  }

  saveClientInformation(clientInformation: StoredOAuthClientInformation) {
    this.update(this.usesLegacyHostedClient ? { clientInformation, tokens: undefined } : { clientInformation })
  }

  tokens() {
    if (this.usesLegacyHostedClient) return undefined
    return this.stored?.tokens as StoredOAuthTokens | undefined
  }

  saveTokens(tokens: StoredOAuthTokens) {
    this.update({ tokens })
  }

  codeVerifier() {
    const codeVerifier = this.stored?.codeVerifier
    if (!codeVerifier) {
      throw new Error('No PKCE code verifier saved for this MCP server')
    }
    return codeVerifier
  }

  saveCodeVerifier(codeVerifier: string) {
    this.update({ codeVerifier })
  }

  invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery') {
    if (scope === 'discovery') {
      return
    }
    const cleared: Partial<MCPOAuthState> =
      scope === 'all'
        ? { clientInformation: undefined, tokens: undefined, codeVerifier: undefined }
        : scope === 'client'
          ? { clientInformation: undefined }
          : scope === 'tokens'
            ? { tokens: undefined }
            : { codeVerifier: undefined }
    this.update(cleared)
  }

  async redirectToAuthorization(authorizationUrl: URL) {
    if (!this.interactive) {
      throw new Error(t('Authorization required. Open this server in MCP settings and click Connect to sign in.')!)
    }
    const state = this.authorizationState
    if (!state || authorizationUrl.searchParams.get('state') !== state) {
      throw new Error('Missing or invalid MCP OAuth authorization state')
    }
    // Request the loopback listener before opening the authorization URL.
    this.pendingCallback = window.electronAPI
      .invoke(OAuthIpcChannels.MCP_WAIT_CALLBACK, MCP_OAUTH_CALLBACK_PORT, state)
      .then((callback: MCPAuthorizationCallback) => {
        if (callback.state !== state) throw new Error('MCP OAuth state mismatch')
        return callback
      })
      .finally(() => {
        if (this.authorizationState === state) this.authorizationState = undefined
      })
    // A browser-open failure must not leave a later callback rejection unhandled.
    void this.pendingCallback.catch(() => undefined)
    await platform.openLink(authorizationUrl.toString())
  }

  /** Resolves with the redirect parameters once the user finishes in the browser; undefined if no redirect was started. */
  waitForAuthorizationCallback(): Promise<MCPAuthorizationCallback> | undefined {
    const pending = this.pendingCallback
    this.pendingCallback = undefined
    return pending
  }
}
