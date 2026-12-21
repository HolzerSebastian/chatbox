import { app } from 'electron'
import type { RequireAppSender } from '../app-ipc-sender'
import { cleanupStaleCommandOutputCaptures, configureCommandOutputCaptureRoot } from '../command-output-capture'
import { registerSandboxIPCHandlers } from './ipc-handlers'
import { cleanupStaleSandboxDirs, resetAllSessions } from './manager'
import { stopSandboxHtmlPreviewServer } from './preview-server'

export function registerSandboxHandlers(
  requireAppSender: RequireAppSender,
  revokeChatApprovals: (owner: number, sessionId: string) => void
) {
  configureCommandOutputCaptureRoot(app.getPath('userData'))
  registerSandboxIPCHandlers(requireAppSender, revokeChatApprovals)
  // Clean up stale sandbox temp directories (older than 7 days) on app startup
  cleanupStaleSandboxDirs()
  cleanupStaleCommandOutputCaptures()
  // Kill running sandbox processes and clean up sessions on app quit
  let quitCleanup: Promise<void> | undefined
  app.on('before-quit', (event) => {
    if (quitCleanup) {
      event.preventDefault()
      return
    }
    quitCleanup = cleanupSandboxResources()
    if (quitCleanup) {
      event.preventDefault()
      void quitCleanup.finally(() => {
        quitCleanup = undefined
        app.quit()
      })
    }
  })
}

export function cleanupSandboxResources(): Promise<void> | undefined {
  stopSandboxHtmlPreviewServer()
  return resetAllSessions()
}
