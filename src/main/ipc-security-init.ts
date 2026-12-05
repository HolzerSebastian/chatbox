import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, ipcMain, type WebContents } from 'electron'
import { isTrustedIpcSender } from './renderer-security'

export const trustedRendererUrl =
  !app.isPackaged && process.env.ELECTRON_RENDERER_URL
    ? process.env.ELECTRON_RENDERER_URL
    : pathToFileURL(path.join(__dirname, '../renderer/index.html')).href
const owners = new Set<number>()
if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
  const developmentUrl = new URL(trustedRendererUrl)
  if (
    !['http:', 'https:'].includes(developmentUrl.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(developmentUrl.hostname)
  ) {
    throw new Error('The development renderer must use a loopback URL')
  }
}

export function trustApplicationRenderer(contents: WebContents): void {
  owners.add(contents.id)
  contents.once('destroyed', () => owners.delete(contents.id))
}

// Installed before any application IPC handlers register, including the static MCP handlers.
// This central gate covers every invoke channel; individual handlers still validate their inputs.
const register = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, handler) =>
  register(channel, (event, ...args) => {
    if (!isTrustedIpcSender(event, owners, trustedRendererUrl)) throw new Error('Untrusted IPC sender')
    return handler(event, ...args)
  })
