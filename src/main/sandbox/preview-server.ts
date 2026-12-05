import { createReadStream } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { lstat, readFile, realpath, stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import path from 'node:path'
import { getSandboxAllowedRoots } from './manager'

let server: Server | null = null
let port: number | null = null
const previews = new Map<string, string>()

// All roots a preview may serve from (transient temp working dirs + persisted artifacts).
function getSandboxRoots(): string[] {
  return getSandboxAllowedRoots()
}

function isInside(parent: string, child: string): boolean {
  return child === parent || child.startsWith(parent + path.sep)
}

function getMimeType(filePath: string): string {
  switch (path.extname(filePath).toLowerCase()) {
    case '.html':
    case '.htm':
      return 'text/html; charset=utf-8'
    case '.js':
    case '.mjs':
      return 'text/javascript; charset=utf-8'
    case '.css':
      return 'text/css; charset=utf-8'
    case '.json':
      return 'application/json; charset=utf-8'
    case '.svg':
      return 'image/svg+xml'
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    case '.ico':
      return 'image/x-icon'
    case '.woff':
      return 'font/woff'
    case '.woff2':
      return 'font/woff2'
    default:
      return 'application/octet-stream'
  }
}

function encodeRelativePath(relativePath: string): string {
  return relativePath
    .split(path.sep)
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/')
}

function decodeUrlPath(urlPath: string): string {
  return urlPath
    .split('/')
    .filter(Boolean)
    .map((part) => decodeURIComponent(part))
    .join(path.sep)
}

function rewriteRootRelativeRefs(html: string, relativeDir: string, token: string): string {
  const urlDir = relativeDir === '.' ? '' : encodeRelativePath(relativeDir)
  const prefix = `/sandbox/${token}/${urlDir ? `${urlDir}/` : ''}`
  return html
    .replace(/\b(src|href)=(["'])\/(?!\/)([^"']+)\2/gi, (_full, attr: string, quote: string, ref: string) => {
      return `${attr}=${quote}${prefix}${ref}${quote}`
    })
    .replace(/\burl\(\s*(["']?)\/(?!\/)([^"')]+)\1\s*\)/gi, (_full, quote: string, ref: string) => {
      return `url(${quote}${prefix}${ref}${quote})`
    })
}

function getRefererPreview(req: IncomingMessage): { token: string; directory: string } | null {
  const referer = req.headers.referer
  if (!referer) return null
  try {
    const url = new URL(referer)
    if (url.origin !== `http://127.0.0.1:${port}`) return null
    const match = url.pathname.match(/^\/sandbox\/([a-f0-9]{48})\/(.*)$/)
    if (!match || !previews.has(match[1])) return null
    return { token: match[1], directory: path.dirname(decodeUrlPath(match[2])) }
  } catch {
    return null
  }
}

async function resolveRequestPath(req: IncomingMessage): Promise<{
  relativePath: string
  resolvedPath: string
  token: string
}> {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  let relativePath: string
  let token: string

  if (url.pathname.startsWith('/sandbox/')) {
    const match = url.pathname.match(/^\/sandbox\/([a-f0-9]{48})\/(.*)$/)
    if (!match) throw new Error('Not found')
    token = match[1]
    relativePath = decodeUrlPath(match[2])
  } else {
    const referer = getRefererPreview(req)
    if (!referer) throw new Error('Not found')
    token = referer.token
    relativePath = path.join(referer.directory, decodeUrlPath(url.pathname))
  }

  const root = previews.get(token)
  if (!root) throw new Error('Not found')
  const resolvedPath = await realpath(path.resolve(root, relativePath))
  if (!isInside(root, resolvedPath)) throw new Error('Not found')
  return { token, relativePath: path.relative(root, resolvedPath), resolvedPath }
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const origin = `http://127.0.0.1:${port}`
    if (
      req.headers.host !== `127.0.0.1:${port}` ||
      (req.headers.origin && req.headers.origin !== origin) ||
      !['GET', 'HEAD'].includes(req.method ?? '')
    ) {
      res.writeHead(403).end('Forbidden')
      return
    }
    const { token, relativePath, resolvedPath } = await resolveRequestPath(req)
    const fileStat = await stat(resolvedPath)
    if (!fileStat.isFile()) {
      res.writeHead(404).end('Not found')
      return
    }

    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'self'; object-src 'none'; frame-src 'none'"
    )
    res.setHeader('Content-Type', getMimeType(resolvedPath))

    if (['.html', '.htm'].includes(path.extname(resolvedPath).toLowerCase())) {
      const html = await readFile(resolvedPath, 'utf8')
      res
        .writeHead(200)
        .end(req.method === 'HEAD' ? undefined : rewriteRootRelativeRefs(html, path.dirname(relativePath), token))
      return
    }

    if (req.method === 'HEAD') res.writeHead(200).end()
    else createReadStream(resolvedPath).pipe(res)
  } catch {
    res.writeHead(404).end('Not found')
  }
}

async function ensurePreviewServer(): Promise<number> {
  if (server && port !== null) return port

  server = createServer((req, res) => {
    void handleRequest(req, res)
  })

  await new Promise<void>((resolve, reject) => {
    server?.once('error', reject)
    server?.listen(0, '127.0.0.1', () => {
      const address = server?.address()
      if (address && typeof address === 'object') {
        port = address.port
        resolve()
      } else {
        reject(new Error('Failed to start preview server'))
      }
    })
  })

  if (port === null) throw new Error('Failed to start preview server')
  return port
}

export async function createSandboxHtmlPreviewUrl(
  filePath: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const sandboxRoots = getSandboxRoots()
    const fileStat = await lstat(filePath)
    if (fileStat.isSymbolicLink()) {
      return { success: false, error: 'Access denied: symlinks not allowed' }
    }
    const resolvedPath = await realpath(filePath)
    const sandboxRoot = sandboxRoots.find((root) => isInside(root, resolvedPath))
    if (!sandboxRoot) {
      return { success: false, error: 'Access denied: path outside sandbox directory' }
    }
    if (!['.html', '.htm'].includes(path.extname(resolvedPath).toLowerCase())) {
      return { success: false, error: 'Preview only supports HTML files' }
    }
    const resolvedStat = await stat(resolvedPath)
    if (!resolvedStat.isFile()) {
      return { success: false, error: 'File not found' }
    }

    const listenPort = await ensurePreviewServer()
    const previewRoot = path.dirname(resolvedPath)
    const token = randomBytes(24).toString('hex')
    previews.set(token, previewRoot)
    const relativePath = path.relative(previewRoot, resolvedPath)
    return {
      success: true,
      url: `http://127.0.0.1:${listenPort}/sandbox/${token}/${encodeRelativePath(relativePath)}`,
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error)
    return { success: false, error: msg }
  }
}

export function stopSandboxHtmlPreviewServer(): void {
  server?.close()
  server = null
  port = null
  previews.clear()
}

/** A generated local preview may not navigate itself to a server to upload its document. */
export function isSandboxPreviewNavigationAllowed(currentUrl: string, targetUrl: string): boolean {
  let current: URL
  try {
    current = new URL(currentUrl)
  } catch {
    // Electron reports an empty URL for a frame's first navigation; it is not a running preview yet.
    return true
  }
  try {
    const origin = `http://127.0.0.1:${port}`
    if (current.origin !== origin || !current.pathname.startsWith('/sandbox/')) return true
    const token = current.pathname.split('/')[2]
    const target = new URL(targetUrl, current)
    return previews.has(token) && target.origin === origin && target.pathname.startsWith(`/sandbox/${token}/`)
  } catch {
    return false
  }
}
