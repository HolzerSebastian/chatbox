import http from 'node:http'
import { disabledLogger as log } from '../../shared/utils/disabled-logger'

export interface CallbackResult {
  code: string
  state: string
  /** RFC 9207 issuer identifier; the MCP SDK rejects the callback without it when the server advertises support */
  iss?: string
}

const OAUTH_CALLBACK_TIMEOUT_MS = 5 * 60 * 1000 // 5 minutes

/**
 * Creates a local HTTP server to receive OAuth callbacks.
 * The server listens on the specified port and waits for a single callback.
 * Automatically times out after 5 minutes.
 */
export function createCallbackServer(
  port: number,
  expected: { state: string; path: string },
  signal?: AbortSignal,
  host = '127.0.0.1'
): { promise: Promise<CallbackResult>; close: () => void } {
  if (!['127.0.0.1', 'localhost'].includes(host) || !expected.state || !expected.path.startsWith('/')) {
    throw new Error('Invalid OAuth callback configuration')
  }
  if (signal?.aborted) {
    return { promise: Promise.reject(new Error('OAuth login aborted')), close: () => {} }
  }
  let server: http.Server | null = null
  let resolved = false
  let rejectPromise: (reason: Error) => void
  let timeoutId: ReturnType<typeof setTimeout> | null = null

  const close = () => {
    if (timeoutId) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
    if (server) {
      server.close()
      server = null
    }
  }

  const promise = new Promise<CallbackResult>((resolve, reject) => {
    rejectPromise = reject

    server = http.createServer((req, res) => {
      const origin = `http://${host}:${(server?.address() as import('node:net').AddressInfo)?.port ?? port}`
      let url: URL
      try {
        url = new URL(req.url || '/', origin)
      } catch {
        res.writeHead(400)
        res.end('Invalid callback URL')
        return
      }
      // Reject DNS rebinding, cross-origin fetches and unsolicited callbacks without consuming
      // the pending login. Browser OAuth redirects are GET navigations with no Origin header.
      if (
        req.method !== 'GET' ||
        req.headers.host !== new URL(origin).host ||
        (req.headers.origin !== undefined && req.headers.origin !== origin) ||
        url.origin !== origin
      ) {
        res.writeHead(403)
        res.end('Invalid callback request')
        return
      }

      if (url.pathname === expected.path) {
        if (
          url.searchParams.getAll('state').length !== 1 ||
          url.searchParams.get('state') !== expected.state ||
          ['code', 'iss', 'error', 'error_description'].some((key) => url.searchParams.getAll(key).length > 1)
        ) {
          res.writeHead(400)
          res.end('Invalid authorization state or parameters')
          return
        }
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
        const code = url.searchParams.get('code')
        const iss = url.searchParams.get('iss')
        const error = url.searchParams.get('error')
        const errorDescription = url.searchParams.get('error_description')

        if (error) {
          res.writeHead(200, { 'Content-Type': 'text/html' })
          res.end('<html><body><h1>Authorization failed</h1><p>You can close this window.</p></body></html>')
          if (!resolved) {
            resolved = true
            reject(new Error(`OAuth error: ${error}${errorDescription ? ` - ${errorDescription}` : ''}`))
          }
        } else if (code) {
          res.writeHead(200, { 'Content-Type': 'text/html' })
          res.end(
            '<html><body><h1>Authorization successful!</h1><p>You can close this window and return to Chatbox.</p></body></html>'
          )
          if (!resolved) {
            resolved = true
            resolve({ code, state: expected.state, iss: iss || undefined })
          }
        } else {
          res.writeHead(400, { 'Content-Type': 'text/html' })
          res.end('<html><body><h1>Missing authorization code</h1></body></html>')
          return
        }

        // Close server after handling callback
        setTimeout(() => close(), 100)
      } else {
        res.writeHead(404)
        res.end('Not found')
      }
    })

    server.listen(port, host, () => {
      log.info(`[OAuth] Callback server listening on http://${host}:${port}`)
    })

    server.on('error', (err) => {
      log.error('[OAuth] Callback server error:', err)
      if (!resolved) {
        resolved = true
        reject(err)
        close()
      }
    })

    // Timeout
    timeoutId = setTimeout(() => {
      if (!resolved) {
        resolved = true
        reject(new Error('OAuth login timed out'))
        close()
      }
    }, OAUTH_CALLBACK_TIMEOUT_MS)
  })

  if (signal) {
    signal.addEventListener(
      'abort',
      () => {
        if (!resolved) {
          resolved = true
          rejectPromise(new Error('OAuth login aborted'))
        }
        close()
      },
      { once: true }
    )
  }

  return { promise, close }
}
