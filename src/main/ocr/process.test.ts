import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BUILT_IN_OCR } from '../../shared/built-in-ocr'
import { runBuiltInOcr, stopOcrWorkers } from './process'

const { fork } = vi.hoisted(() => ({ fork: vi.fn() }))
vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => '/app' },
  utilityProcess: { fork },
}))

class Child extends EventEmitter {
  postMessage = vi.fn()
  kill = vi.fn()
}

const input = { kind: 'pdf', filePath: 'scan.pdf' } as const
const result = { text: 'read', lines: [] }
let children: Child[]

beforeEach(() => {
  children = []
  fork.mockImplementation(() => {
    const child = new Child()
    children.push(child)
    return child
  })
})

afterEach(() => {
  stopOcrWorkers()
  for (const child of children) child.emit('exit', 0)
  fork.mockReset()
})

describe('built-in OCR process', () => {
  it('queues jobs at the configured concurrency and reuses completed workers', async () => {
    const config = { ...DEFAULT_BUILT_IN_OCR, maxWorkers: 2 }
    const onProgress = vi.fn()
    const first = runBuiltInOcr(input, config, { onProgress })
    const second = runBuiltInOcr(input, config)
    const third = runBuiltInOcr(input, config)
    expect(children).toHaveLength(2)
    expect(children[0].postMessage).toHaveBeenCalledTimes(1)
    children[0].emit('message', { type: 'progress', progress: { completed: 1, total: 2 } })
    expect(onProgress).toHaveBeenCalledWith({ completed: 1, total: 2 })
    children[0].emit('message', { type: 'done', result })
    await expect(first).resolves.toBe(result)
    expect(children[0].postMessage).toHaveBeenCalledTimes(2)
    for (const child of children) child.emit('message', { type: 'done', result })
    await expect(Promise.all([second, third])).resolves.toEqual([result, result])
  })

  it('cancels running and queued tasks and waits for an active process to exit before replacing it', async () => {
    const running = new AbortController()
    const queued = new AbortController()
    const config = { ...DEFAULT_BUILT_IN_OCR, provider: 'tesseract' as const }
    const first = runBuiltInOcr(input, config, { signal: running.signal })
    const second = runBuiltInOcr(input, config, { signal: queued.signal })
    const third = runBuiltInOcr(input, config)
    queued.abort()
    await expect(second).rejects.toMatchObject({ name: 'AbortError' })
    running.abort()
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    expect(children[0].kill).toHaveBeenCalledOnce()
    expect(children).toHaveLength(1)
    children[0].emit('exit', 0)
    expect(children).toHaveLength(2)
    children[1].emit('message', { type: 'done', result })
    await expect(third).resolves.toBe(result)
  })

  it('reports a Tesseract startup failure and retires the process without trying RapidOCR', async () => {
    const config = { ...DEFAULT_BUILT_IN_OCR, provider: 'tesseract' as const }
    const job = runBuiltInOcr(input, config)
    children[0].emit('message', { type: 'error', message: 'Tesseract initialization failed', retire: true })
    await expect(job).rejects.toThrow('Tesseract initialization failed')
    expect(children[0].kill).toHaveBeenCalledOnce()
    expect(children[0].postMessage).toHaveBeenCalledOnce()
    expect(children).toHaveLength(1)
  })
})
