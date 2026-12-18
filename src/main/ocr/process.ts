import path from 'node:path'
import { app, type UtilityProcess, utilityProcess } from 'electron'
import type { LocalOcrConfig, OcrOperation, OcrResult } from '../../shared/built-in-ocr'
import type { OcrInput, OcrReply, OcrRequest } from './protocol'

interface Job {
  request: OcrRequest
  options: OcrOperation
  resolve: (result: OcrResult) => void
  reject: (error: Error) => void
  abort: () => void
}

interface Slot {
  child: UtilityProcess
  job?: Job
  timer?: ReturnType<typeof setTimeout>
  stopping: boolean
}

const pending: Job[] = []
const slots = new Set<Slot>()
const IDLE_TIMEOUT = 120_000
const PAGE_TIMEOUT = 180_000

function finish(slot: Slot, result: OcrResult | Error) {
  clearTimeout(slot.timer)
  const job = slot.job
  slot.job = undefined
  if (!job) return
  job.options.signal?.removeEventListener('abort', job.abort)
  if (result instanceof Error) job.reject(result)
  else job.resolve(result)
}

function stop(slot: Slot, reason: Error) {
  if (slot.stopping) return
  slot.stopping = true
  finish(slot, reason)
  clearTimeout(slot.timer)
  slot.child.kill()
}

function watchPage(slot: Slot) {
  clearTimeout(slot.timer)
  slot.timer = setTimeout(() => stop(slot, new Error('Built-in OCR timed out while processing a page')), PAGE_TIMEOUT)
}

function startSlot() {
  const child = utilityProcess.fork(path.join(__dirname, 'built-in-ocr-worker.js'), [], {
    serviceName: 'Chatbox Built-in OCR',
  })
  const slot: Slot = { child, stopping: false }
  slots.add(slot)
  child.on('message', (message: OcrReply) => {
    if (!slot.job) return
    if (message.type === 'progress') {
      watchPage(slot)
      slot.job.options.onProgress?.(message.progress)
      return
    }
    if (message.type === 'error' && message.retire) {
      stop(slot, new Error(message.message))
      return
    }
    finish(slot, message.type === 'done' ? message.result : new Error(message.message))
    slot.timer = setTimeout(() => stop(slot, new Error('OCR worker idle')), IDLE_TIMEOUT)
    dispatch()
  })
  child.on('exit', (code) => {
    slots.delete(slot)
    finish(slot, new Error(`Built-in OCR worker exited (code ${code})`))
    clearTimeout(slot.timer)
    dispatch()
  })
  return slot
}

function dispatch() {
  while (pending.length > 0) {
    const next = pending[0]
    if ([...slots].filter((slot) => slot.job || slot.stopping).length >= next.request.config.maxWorkers) return
    try {
      const slot = [...slots].find((candidate) => !candidate.job && !candidate.stopping) ?? startSlot()
      pending.shift()
      slot.job = next
      watchPage(slot)
      try {
        slot.child.postMessage(next.request)
      } catch (error) {
        stop(slot, new Error('Could not send input to the built-in OCR worker', { cause: error }))
      }
    } catch (error) {
      pending.shift()
      next.options.signal?.removeEventListener('abort', next.abort)
      next.reject(new Error('Could not start the built-in OCR worker', { cause: error }))
    }
  }
}

function cancelled() {
  return new DOMException('Built-in OCR was cancelled', 'AbortError')
}

export function runBuiltInOcr(input: OcrInput, config: LocalOcrConfig, options: OcrOperation = {}) {
  if (options.signal?.aborted) return Promise.reject(cancelled())
  const queuedBytes = pending.reduce(
    (sum, { request }) => sum + ('bytes' in request.input ? request.input.bytes.byteLength : 0),
    0
  )
  if (pending.length >= 32 || ('bytes' in input && input.bytes.byteLength + queuedBytes > 48 * 1024 * 1024)) {
    return Promise.reject(new Error('Built-in OCR queue is full. Try again when other documents have finished.'))
  }

  return new Promise<OcrResult>((resolve, reject) => {
    const job: Job = {
      request: {
        input,
        config,
        modelDir: app.isPackaged
          ? path.join(process.resourcesPath, 'assets', 'ocr')
          : path.join(app.getAppPath(), 'assets', 'ocr'),
        pdfResources: app.isPackaged
          ? path.join(process.resourcesPath, 'ocr-pdfjs')
          : path.join(app.getAppPath(), 'node_modules', 'pdfjs-dist'),
      },
      options,
      resolve,
      reject,
      abort: () => {
        const slot = [...slots].find((candidate) => candidate.job === job)
        if (slot) {
          stop(slot, cancelled())
        } else {
          const index = pending.indexOf(job)
          if (index >= 0) pending.splice(index, 1)
          reject(cancelled())
          dispatch()
        }
      },
    }
    options.signal?.addEventListener('abort', job.abort, { once: true })
    pending.push(job)
    dispatch()
  })
}

export function stopOcrWorkers() {
  for (const job of pending.splice(0)) {
    job.options.signal?.removeEventListener('abort', job.abort)
    job.reject(cancelled())
  }
  for (const slot of slots) stop(slot, cancelled())
}
