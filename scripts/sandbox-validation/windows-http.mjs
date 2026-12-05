import { spawn } from 'node:child_process'
import path from 'node:path'
import { parseAssessmentResponse } from './assessment-response.mjs'

function configString(value) {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\r', '\\r').replaceAll('\n', '\\n')}"`
}

export function windowsRequestConfig(endpoint, options) {
  const url = new URL(endpoint)
  if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw new Error('Windows live transport requires HTTPS or loopback HTTP without URL credentials')
  if (options.method !== 'POST' || options.redirect !== 'error') throw new Error('Windows live transport accepts only non-redirecting assessment POST requests')
  const authorization = options.headers.Authorization
  if (typeof authorization !== 'string' || /[\r\n\0]/.test(authorization)) throw new Error('Invalid live assessment authorization header')
  return [
    `url = ${configString(endpoint)}`,
    `header = ${configString(authorization ? `Authorization: ${authorization}` : '')}`,
    'header = "Content-Type: application/json"',
    `data-binary = ${configString(options.body)}`,
  ].join('\n')
}

// Windows curl uses Schannel and the Windows certificate/chain engine, including
// trusted enterprise CAs. Node 22.14's bundled CA store does not use that engine.
// Credentials and JSON travel through stdin, never process arguments or files.
export function createWindowsFetch({ run = spawn, systemRoot = process.env.SystemRoot || 'C:\\Windows' } = {}) {
  return async (endpoint, options) => {
    const config = windowsRequestConfig(endpoint, options)
    options.signal?.throwIfAborted()
    return new Promise((resolve, reject) => {
      // --disable must be first: never inherit a .curlrc that disables verification,
      // follows redirects, adds cookies or changes the request destination.
      const args = ['--disable', '--silent', '--show-error', '--request', 'POST', '--max-time', '30',
        '--max-filesize', '1048576', '--proto', '=https,http', '--write-out', '\n%{http_code}', '--config', '-']
      const child = run(path.win32.join(systemRoot, 'System32', 'curl.exe'), args, {
        windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], signal: options.signal,
      })
      const chunks = []
      let size = 0
      child.stdout.on('data', (chunk) => {
        size += chunk.length
        if (size > 1048576) { child.kill(); reject(new Error('Live assessment response exceeded 1 MiB')) }
        else chunks.push(chunk)
      })
      // Drain stderr but do not echo it; provider/network diagnostics can contain
      // untrusted values. Report a bounded exit-code-specific error instead.
      child.stderr.resume()
      child.stdin.on('error', () => { /* Startup failure is reported by error/close. */ })
      child.on('error', () => reject(new Error('Windows live HTTP transport could not start or was aborted')))
      child.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(code === 60 ? 'Windows certificate verification failed (curl 60). Check the endpoint certificate chain and Windows trusted certificates.' : `Windows live HTTP request failed (curl exit ${code ?? 'unknown'}). No retry was made.`))
          return
        }
        const output = Buffer.concat(chunks).toString('utf8')
        const match = /\n(\d{3})$/.exec(output)
        if (!match) { reject(new Error('Windows live HTTP transport returned an invalid response')); return }
        const status = Number(match[1])
        if (status >= 300 && status < 400) { reject(new Error('Live assessment endpoint redirect refused')); return }
        const body = output.slice(0, match.index)
        resolve({ ok: status >= 200 && status < 300, status, json: async () => parseAssessmentResponse(body) })
      })
      child.stdin.end(config)
    })
  }
}
