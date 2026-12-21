import { ipcMain, type WebContents } from 'electron'
import {
  isDesktopOcrConfig,
  isDoclingCacheKey,
  isDoclingDocument,
  isLocalOcrConfig,
  type OcrOperation,
} from '../../shared/built-in-ocr'
import { PARSING_CANCELLED } from '../../shared/file-parse-errors'
import {
  doclingCacheKey,
  doclingErrorMessage,
  hasDoclingKey,
  runDocling,
  saveDoclingKey,
  testDocling,
} from './docling-service'
import { getOcrSettings } from './local-parser'
import { doclingSettingsManaged, managedOcrSettings } from './managed-settings'
import { runBuiltInOcr } from './process'
import { DoclingError } from './providers/docling'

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
  ipcMain.handle('ocr:settings', () => {
    const config = getOcrSettings()
    return {
      config,
      managed: Boolean(managedOcrSettings),
      doclingManaged: doclingSettingsManaged,
      hasDoclingKey: config.provider === 'docling' && hasDoclingKey(config),
    }
  })
  ipcMain.handle('ocr:cancel', ({ sender }, id: string) => requests.get(sender)?.jobs.get(id)?.abort())
  ipcMain.handle('ocr:docling:key', (_, endpoint: string, value: unknown) =>
    saveDoclingKey(selectedDocling(), endpoint, value)
  )
  ipcMain.handle('ocr:docling:test', ({ sender }, id: string, processDocument: boolean, endpoint: string) =>
    withOcrRequest(sender, id, async ({ signal }) => {
      try {
        return { version: await testDocling(selectedDocling(), endpoint, processDocument === true, signal) }
      } catch (error) {
        return { error: doclingErrorMessage(error) }
      }
    })
  )
  ipcMain.handle('ocr:docling:cache-key', ({ sender }, id: string) =>
    withOcrRequest(sender, id, async ({ signal }) => {
      try {
        return { key: await doclingCacheKey(selectedDocling(), signal) }
      } catch (error) {
        return { errorCode: doclingParseError(error) }
      }
    })
  )
  ipcMain.handle(
    'ocr:docling:document',
    ({ sender }, id: string, fileName: string, data: Uint8Array, cacheKey: string) =>
      withOcrRequest(sender, id, async (options) => {
        try {
          if (typeof fileName !== 'string' || !isDoclingDocument(fileName) || !validBytes(data)) {
            throw new DoclingError('docling_input')
          }
          requireCacheKey(cacheKey)
          const result = await runDocling({ bytes: data, fileName }, selectedDocling(), {
            ...options,
            doclingCacheKey: cacheKey,
          })
          return { text: result.text, isSupported: true }
        } catch (error) {
          return { isSupported: false, errorCode: doclingParseError(error) }
        }
      })
  )
  ipcMain.handle('ocr:image', ({ sender }, id: string, data: Uint8Array, mime?: string, cacheKey?: string) => {
    const config = getOcrSettings()
    if (!isDesktopOcrConfig(config) || config.mode === 'disabled') throw new Error('Desktop OCR is disabled')
    if (!validBytes(data)) throw new Error('Invalid OCR image data')
    if (config.provider === 'docling') {
      requireCacheKey(cacheKey)
      return withOcrRequest(sender, id, async (options) => {
        try {
          return await runDocling({ bytes: data, mime }, config, { ...options, doclingCacheKey: cacheKey })
        } catch (error) {
          options.signal?.throwIfAborted()
          throw new Error(doclingErrorMessage(error))
        }
      })
    }
    if (cacheKey || !isLocalOcrConfig(config))
      throw new Error('OCR settings changed during processing. Retry with the selected provider.')
    return withOcrRequest(sender, id, (options) => runBuiltInOcr({ kind: 'image', bytes: data }, config, options))
  })
}

function validBytes(data: Uint8Array) {
  return ArrayBuffer.isView(data) && data.BYTES_PER_ELEMENT === 1
}

function requireCacheKey(key: unknown): asserts key is string {
  if (!isDoclingCacheKey(key)) {
    throw new DoclingError('docling_settings_changed')
  }
}

function selectedDocling() {
  const config = getOcrSettings()
  if (config.provider !== 'docling') throw new DoclingError('docling_settings_changed')
  return config
}

function doclingParseError(error: unknown) {
  if (error instanceof Error && error.name === 'AbortError') return PARSING_CANCELLED
  return error instanceof DoclingError ? error.code : 'docling_unavailable'
}
