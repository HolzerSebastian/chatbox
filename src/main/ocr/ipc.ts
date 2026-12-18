import { ipcMain, type WebContents } from 'electron'
import { isLocalOcrConfig, type OcrOperation } from '../../shared/built-in-ocr'
import { getOcrSettings } from './local-parser'
import { managedOcrSettings } from './managed-settings'
import { runBuiltInOcr } from './process'

const requests = new Map<
  WebContents,
  {
    jobs: Map<string, AbortController>
    destroy: () => void
  }
>()

export async function withOcrRequest<T>(
  sender: WebContents,
  id: string | undefined,
  run: (options: OcrOperation) => Promise<T>
) {
  if (!id) return run({})
  let active = requests.get(sender)
  if (!active) {
    const jobs = new Map<string, AbortController>()
    const destroy = () => {
      for (const job of jobs.values()) job.abort()
    }
    active = { jobs, destroy }
    requests.set(sender, active)
    sender.once('destroyed', destroy)
  }
  const { jobs, destroy } = active
  if (jobs.has(id)) throw new Error('Duplicate OCR request')
  const controller = new AbortController()
  jobs.set(id, controller)
  try {
    return await run({
      signal: controller.signal,
      onProgress: (progress) => {
        if (!sender.isDestroyed()) sender.send('ocr:progress', id, progress)
      },
    })
  } finally {
    jobs.delete(id)
    if (!jobs.size) {
      sender.removeListener('destroyed', destroy)
      requests.delete(sender)
    }
  }
}

export function registerOcrHandlers() {
  ipcMain.handle('ocr:settings', () => ({ config: getOcrSettings(), managed: Boolean(managedOcrSettings) }))
  ipcMain.handle('ocr:cancel', ({ sender }, id: string) => requests.get(sender)?.jobs.get(id)?.abort())
  ipcMain.handle('ocr:image', ({ sender }, id: string, data: Uint8Array) => {
    const config = getOcrSettings()
    if (!isLocalOcrConfig(config) || config.mode === 'disabled') throw new Error('Built-in OCR is disabled')
    if (!ArrayBuffer.isView(data) || data.BYTES_PER_ELEMENT !== 1) throw new Error('Invalid OCR image data')
    return withOcrRequest(sender, id, (options) => runBuiltInOcr({ kind: 'image', bytes: data }, config, options))
  })
}
