import { createReadStream } from 'node:fs'
import { lstat, readFile, realpath, stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import path from 'node:path'
import { getSandboxAllowedRoots } from './manager'
import { isLocalWindowsPath } from './mxc'

let server: Server | null = null
let listening: Promise<number> | undefined
const previews = new Map<string, { sessionId: string; root: string }>()
const MAX_PREVIEWS = 256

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

function rewriteRootRelativeRefs(html: string, token: string, relativeDir: string): string {
  const urlDir = encodeRelativePath(relativeDir)
  const prefix = urlDir ? `/sandbox/${token}/${urlDir}/` : `/sandbox/${token}/`
  return html
    .replace(/\b(src|href)=(["'])\/(?!\/)([^"']+)\2/gi, (_full, attr: string, quote: string, ref: string) => {
      return `${attr}=${quote}${prefix}${ref}${quote}`
    })
    .replace(/\burl\(\s*(["']?)\/(?!\/)([^"')]+)\1\s*\)/gi, (_full, quote: string, ref: string) => {
      return `url(${quote}${prefix}${ref}${quote})`
    })
}

function parsePreviewPath(pathname: string) {
  const match = /^\/sandbox\/([\da-f-]{36})\/(.+)$/.exec(pathname)
  if (!match) throw new Error('Not found')
  return { token: match[1], relativePath: decodeUrlPath(match[2]) }
}

async function resolveRequestPath(req: IncomingMessage) {
  const origin = `http://127.0.0.1:${req.socket.localPort}`
  if (req.headers.host !== new URL(origin).host) throw new Error('Not found')
  const url = new URL(req.url || '/', origin)
  if (url.origin !== origin) throw new Error('Not found')

  let target = url.pathname.startsWith('/sandbox/') ? parsePreviewPath(url.pathname) : undefined
  if (!target && req.headers.referer) {
    const referer = new URL(req.headers.referer)
    if (referer.origin === origin) {
      const { token, relativePath } = parsePreviewPath(referer.pathname)
      target = { token, relativePath: path.join(path.dirname(relativePath), decodeUrlPath(url.pathname)) }
    }
  }
  if (!target) throw new Error('Not found')
  const preview = previews.get(target.token)
  if (!preview || !getSandboxAllowedRoots(preview.sessionId).includes(preview.root)) throw new Error('Not found')
  const candidate = path.resolve(preview.root, target.relativePath)
  if (!isInside(preview.root, candidate) || (process.platform === 'win32' && !isLocalWindowsPath(candidate)))
    throw new Error('Not found')
  const resolvedPath = await realpath(candidate)
  if (!isInside(preview.root, resolvedPath) || previews.get(target.token) !== preview) throw new Error('Not found')
  return { token: target.token, relativePath: path.relative(preview.root, resolvedPath), resolvedPath }
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const { token, relativePath, resolvedPath } = await resolveRequestPath(req)
    const fileStat = await stat(resolvedPath)
    if (!fileStat.isFile()) {
      res.writeHead(404).end('Not found')
      return
    }

    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('Content-Type', getMimeType(resolvedPath))

    if (['.html', '.htm'].includes(path.extname(resolvedPath).toLowerCase())) {
      const html = await readFile(resolvedPath, 'utf8')
      res.writeHead(200).end(rewriteRootRelativeRefs(html, token, path.dirname(relativePath)))
      return
    }

    createReadStream(resolvedPath).pipe(res)
  } catch {
    res.writeHead(404).end('Not found')
  }
}

function ensurePreviewServer(): Promise<number> {
  if (listening) return listening
  const instance = createServer((req, res) => {
    void handleRequest(req, res)
  })
  server = instance
  listening = new Promise<number>((resolve, reject) => {
    instance.once('error', reject)
    instance.listen(0, '127.0.0.1', () => {
      const address = instance.address()
      if (address && typeof address === 'object') {
        resolve(address.port)
      } else {
        reject(new Error('Failed to start preview server'))
      }
    })
  }).catch((error) => {
    if (server === instance) stopSandboxHtmlPreviewServer()
    throw error
  })
  return listening
}

export async function createSandboxHtmlPreviewUrl(
  filePath: string,
  sessionId: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const sandboxRoots = getSandboxAllowedRoots(sessionId)
    if (!path.isAbsolute(filePath) || (process.platform === 'win32' && !isLocalWindowsPath(filePath)))
      return { success: false, error: 'Preview requires an absolute local file path' }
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
    const relativePath = path.relative(sandboxRoot, resolvedPath)
    const token = randomUUID()
    previews.set(token, { sessionId, root: sandboxRoot })
    if (previews.size > MAX_PREVIEWS) {
      const oldest = previews.keys().next()
      if (!oldest.done) previews.delete(oldest.value)
    }
    return {
      success: true,
      url: `http://127.0.0.1:${listenPort}/sandbox/${token}/${encodeRelativePath(relativePath)}`,
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error)
    return { success: false, error: msg }
  }
}

export function revokeSandboxHtmlPreviews(sessionId: string): void {
  for (const [token, preview] of previews) if (preview.sessionId === sessionId) previews.delete(token)
}

export function stopSandboxHtmlPreviewServer(): void {
  server?.close()
  server = null
  listening = undefined
  previews.clear()
}
import { randomUUID } from 'node:crypto'
