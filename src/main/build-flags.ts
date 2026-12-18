import { app } from 'electron'

/** Debug tooling is available only in unpackaged builds. */
export function isDebugBuild(): boolean {
  return !app.isPackaged && (process.env.NODE_ENV === 'development' || process.env.DEBUG_PROD === 'true')
}
