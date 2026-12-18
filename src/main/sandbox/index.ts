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
  app.on('before-quit', cleanupSandboxResources)
}

export function cleanupSandboxResources(): void {
  stopSandboxHtmlPreviewServer()
  resetAllSessions()
}
