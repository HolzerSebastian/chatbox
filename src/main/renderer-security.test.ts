import { EventEmitter } from 'node:events'
import type { IpcMainInvokeEvent, WebContents } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import {
  isAllowedExternalLink,
  isApplicationDocument,
  isTrustedIpcSender,
  secureApplicationNavigation,
} from './renderer-security'

const appUrl = 'file:///C:/app/renderer/index.html'
function eventFor(url = appUrl, id = 1, subframe = false): IpcMainInvokeEvent {
  const mainFrame = { url }
  return {
    sender: { id, mainFrame, isDestroyed: () => false },
    senderFrame: subframe ? { url } : mainFrame,
  } as IpcMainInvokeEvent
}
describe('privileged renderer boundary', () => {
  it('allows app routes but rejects websites and other local files', () => {
    expect(isApplicationDocument(`${appUrl}#/settings?tab=account`, appUrl)).toBe(true)
    for (const url of ['https://evil.example/', 'file:///C:/private.html', 'data:text/html,attack']) {
      expect(isApplicationDocument(url, appUrl)).toBe(false)
    }
  })
  it('requires an owned top-level frame, including when a subframe knows the app URL', () => {
    expect(isTrustedIpcSender(eventFor(), new Set([1]), appUrl)).toBe(true)
    expect(isTrustedIpcSender(eventFor(appUrl, 2), new Set([1]), appUrl)).toBe(false)
    expect(isTrustedIpcSender(eventFor(appUrl, 1, true), new Set([1]), appUrl)).toBe(false)
    expect(isTrustedIpcSender(eventFor('https://evil.example'), new Set([1]), appUrl)).toBe(false)
  })
  it('blocks external top-level navigation and redirects', () => {
    const contents = new EventEmitter()
    secureApplicationNavigation(contents as WebContents, appUrl)
    for (const name of ['will-navigate', 'will-redirect']) {
      const event = { preventDefault: vi.fn() }
      contents.emit(name, event, 'https://evil.example')
      expect(event.preventDefault).toHaveBeenCalledOnce()
    }
  })
  it('opens requested web and email links without exposing executable or filesystem schemes', () => {
    for (const url of ['https://example.com', 'http://127.0.0.1:1234', 'mailto:support@example.com'])
      expect(isAllowedExternalLink(url)).toBe(true)
    for (const url of [
      'file:///C:/secret',
      'javascript:alert(1)',
      'shell:AppsFolder',
      'ms-excel:ofe|u|https://evil.example',
      '\\\\server\\share',
      null,
    ])
      expect(isAllowedExternalLink(url)).toBe(false)
  })
})
