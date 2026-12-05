import { EventEmitter } from 'node:events'
import type { ElectronIPC } from '../shared/electron-types'
import { expect, it, vi } from 'vitest'
const fixture = vi.hoisted(() => ({ bridge: undefined as ElectronIPC | undefined }))
const ipc = new EventEmitter()
vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: (_name: string, bridge: ElectronIPC) => {
      fixture.bridge = bridge
    },
  },
  ipcRenderer: ipc,
  webUtils: { getPathForFile: vi.fn() },
}))
it('delivers event payloads and unsubscribes without leaking native IPC events or senders', async () => {
  await import('./index')
  const nativeEvent = { sender: { sendSync: vi.fn() } }
  const callback = vi.fn()
  const cancel = fixture.bridge!.onWindowMaximizedChanged(callback)
  ipc.emit('window:maximized-changed', nativeEvent, true)
  expect(callback).toHaveBeenCalledWith(undefined, true)
  cancel()
  ipc.emit('window:maximized-changed', nativeEvent, false)
  expect(callback).toHaveBeenCalledOnce()
  for (const [method, channel] of [
    ['onSystemThemeChange', 'system-theme-updated'],
    ['onWindowFocused', 'window:focused'],
    ['onWindowShow', 'window-show'],
  ] as const) {
    const listener = vi.fn()
    const stop = fixture.bridge![method](listener)
    ipc.emit(channel, nativeEvent)
    expect(listener).toHaveBeenCalledWith()
    stop()
  }
})
