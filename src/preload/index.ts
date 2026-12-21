// Disable no-unused-vars, broken for spread args
/* eslint no-unused-vars: off */
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ElectronIPC } from 'src/shared/electron-types'

// export type Channels = 'ipc-example';

function createListener<T extends unknown[]>(channel: string) {
  return (callback: (...args: T) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, ...args: T) => callback(...args)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
}

function addMcpStdioTransportEventListener<Args extends unknown[]>(
  transportId: string,
  event: string,
  callback?: (...args: Args) => void
) {
  const channel = `mcp:stdio-transport:${transportId}:${event}`
  const listener = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => {
    callback?.(...(args as Args))
  }
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

// Deep links can arrive while the renderer is still bootstrapping. Hold the latest one until
// the app subscribes so a link that launched the app is not dropped.
let navigateCallback: ((path: string) => void) | undefined
let pendingNavigation: string | undefined
ipcRenderer.on('navigate-to', (_event, path: string) => {
  if (navigateCallback) {
    navigateCallback(path)
  } else {
    pendingNavigation = path
  }
})

const electronHandler: ElectronIPC = {
  invoke: ipcRenderer.invoke,
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  onSystemThemeChange: createListener('system-theme-updated'),
  onWindowMaximizedChanged: (callback: (_: undefined, windowMaximized: boolean) => void) => {
    // Keep the old two-argument callback shape without exposing a native event/sender.
    const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => callback(undefined, maximized)
    ipcRenderer.on('window:maximized-changed', listener)
    return () => ipcRenderer.off('window:maximized-changed', listener)
  },
  onWindowFocused: createListener('window:focused'),
  onTaskCloseRequest: createListener('task-operation:close-requested'),
  onWindowShow: createListener('window-show'),
  addMcpStdioTransportEventListener,
  onNavigate: (callback: (path: string) => void) => {
    navigateCallback = callback
    if (pendingNavigation !== undefined) {
      const path = pendingNavigation
      pendingNavigation = undefined
      callback(path)
    }
    return () => {
      if (navigateCallback === callback) {
        navigateCallback = undefined
      }
    }
  },
  onSkillsBuiltinUpdated: createListener('skills:builtin-updated'),
  onBuiltInBrowserTabs: createListener('built-in-browser:tabs'),
  onBuiltInBrowserShortcut: createListener('built-in-browser:shortcut'),
  onBuiltInBrowserFloatingChatAction: createListener('built-in-browser:floating-chat-action'),
  onSpeechPrepareProgress: createListener('speech:prepare-progress'),
  onOnDeviceEmbeddingDownloadProgress: createListener('on-device-embedding:download-progress'),
  onOcrProgress: createListener('ocr:progress'),
  onTokenUsageRecorded: createListener('token-usage:recorded'),

  // Auto-updater events
  onUpdaterChecking: createListener('updater:checking'),
  onUpdaterAvailable: createListener('updater:available'),
  onUpdaterNotAvailable: createListener('updater:not-available'),
  onUpdaterProgress: createListener('updater:progress'),
  onUpdaterDownloaded: createListener('updater:downloaded'),
  onUpdaterError: createListener('updater:error'),
}

contextBridge.exposeInMainWorld('electronAPI', electronHandler)
