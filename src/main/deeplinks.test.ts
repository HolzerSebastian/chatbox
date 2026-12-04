import type { BrowserWindow } from 'electron'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron-log/main', () => ({ default: { info: vi.fn() } }))

import { handleDeepLink, isDesktopDeepLink } from './deeplinks'

describe('desktop deep links', () => {
  it.each(['kidchatdesktop', 'kidchatdesktop-dev', 'chatbox', 'chatbox-dev'])('handles %s links', (scheme) => {
    const link = `${scheme}://provider/import?config=test-config`
    expect(isDesktopDeepLink(link)).toBe(true)
    const send = vi.fn()
    handleDeepLink({ webContents: { send } } as unknown as BrowserWindow, link)
    expect(send).toHaveBeenCalledWith('navigate-to', '/settings/provider?import=test-config')
  })

  it('rejects unrelated launch arguments', () => {
    expect(isDesktopDeepLink('https://example.com')).toBe(false)
    expect(isDesktopDeepLink('--user-data-dir=profile')).toBe(false)
  })
})
