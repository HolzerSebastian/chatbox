import { afterEach, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({
  metadata: { kidChatQaOnly: true } as Record<string, unknown>,
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  updater: { on: vi.fn(), setFeedURL: vi.fn(), checkForUpdates: vi.fn(), quitAndInstall: vi.fn(),
    autoDownload: true, autoInstallOnAppQuit: true, logger: undefined as unknown },
}))
vi.mock('electron', () => ({ app: { isPackaged: true, getAppPath: () => '/owned/qa' }, ipcMain: {
  removeHandler: (name: string) => state.handlers.delete(name),
  handle: (name: string, handler: (...args: unknown[]) => unknown) => state.handlers.set(name, handler),
} }))
vi.mock('node:fs', () => ({ readFileSync: () => JSON.stringify(state.metadata) }))
vi.mock('electron-updater', () => ({ autoUpdater: state.updater }))
vi.mock('./store-node', () => ({ getSettings: () => ({ autoUpdate: true, betaUpdate: false }) }))
vi.mock('./util', () => ({ getLogger: () => ({ info: vi.fn(), error: vi.fn(), transports: { file: { level: 'info' } } }) }))
vi.mock('./installer-command', () => ({ getQuitAndInstallArguments: () => [false, false] }))

import { AppUpdater } from './app-updater'
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); state.handlers.clear() })

test('unsigned QA package cannot check feeds, download, schedule updates or install through IPC', async () => {
  vi.useFakeTimers()
  state.metadata = { kidChatQaOnly: true }
  const updater = new AppUpdater(() => null)
  expect(vi.getTimerCount()).toBe(0)
  expect(await updater.tryUpdate()).toBeNull()
  expect(await state.handlers.get('updater:check')!()).toEqual({ started: false, disabled: true })
  expect(state.handlers.get('install-update')!()).toEqual({ started: false, disabled: true })
  expect(state.updater.autoDownload).toBe(false)
  expect(state.updater.autoInstallOnAppQuit).toBe(false)
  expect(state.updater.setFeedURL).not.toHaveBeenCalled()
  expect(state.updater.checkForUpdates).not.toHaveBeenCalled()
  expect(state.updater.quitAndInstall).not.toHaveBeenCalled()
})

test('ordinary packages retain their update behavior', async () => {
  vi.useFakeTimers()
  state.metadata = {}
  state.updater.checkForUpdates.mockResolvedValue({ updateInfo: { version: 'fixture' } })
  const updater = new AppUpdater(() => null)
  expect(vi.getTimerCount()).toBe(2)
  expect(await updater.tryUpdate()).toMatchObject({ updateInfo: { version: 'fixture' } })
  expect(state.updater.setFeedURL).toHaveBeenCalledTimes(1)
  expect(state.updater.autoDownload).toBe(true)
})
