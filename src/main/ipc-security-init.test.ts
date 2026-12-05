import { EventEmitter } from 'node:events'
import type { IpcMainInvokeEvent, WebContents } from 'electron'
import { beforeEach, expect, it, vi } from 'vitest'
const fixture = vi.hoisted(() => ({
  handlers: new Map<string, (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown>(),
  ipc: { handle: vi.fn() },
}))
vi.mock('electron', () => ({ app: { isPackaged: true }, ipcMain: fixture.ipc }))
beforeEach(() => {
  vi.resetModules()
  fixture.handlers.clear()
  fixture.ipc.handle = vi.fn((channel, handler) => fixture.handlers.set(channel, handler))
})
it('rejects file-read and command invokes from foreign frames before calling their handler', async () => {
  const { trustApplicationRenderer, trustedRendererUrl } = await import('./ipc-security-init')
  const mainFrame = { url: trustedRendererUrl }
  const contents = Object.assign(new EventEmitter(), { id: 1, mainFrame, isDestroyed: () => false })
  trustApplicationRenderer(contents as unknown as WebContents)
  const action = vi.fn(() => 'local result')
  for (const channel of ['fs:read', 'skills:user-exec', 'getSettings']) {
    fixture.ipc.handle(channel, action)
    const invoke = fixture.handlers.get(channel)!
    expect(() =>
      invoke({ sender: contents, senderFrame: { url: 'https://evil.example' } } as IpcMainInvokeEvent)
    ).toThrow('Untrusted IPC sender')
    expect(action).not.toHaveBeenCalled()
    expect(invoke({ sender: contents, senderFrame: mainFrame } as IpcMainInvokeEvent)).toBe('local result')
    action.mockClear()
  }
  contents.emit('destroyed')
  expect(() =>
    fixture.handlers.get('fs:read')!({ sender: contents, senderFrame: mainFrame } as IpcMainInvokeEvent)
  ).toThrow('Untrusted IPC sender')
})
