import type { BrowserWindow } from 'electron'

/** Legacy API; this build has no update client, feeds, timers or installer. */
export class AppUpdater {
  constructor(_getWindow: () => BrowserWindow | null) {}
  async tryUpdate(): Promise<null> {
    return null
  }
}
