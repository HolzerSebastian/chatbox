import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FileDeletionRequest } from '../shared/file-deletion'
import { FileDeletionService } from './file-deletion'

describe('approved native file deletion', () => {
  let dir: string
  let service: FileDeletionService
  const request = (paths: string[], toolCallId = 'call-a'): FileDeletionRequest => ({
    paths,
    sessionId: 'chat-a',
    toolCallId,
  })
  beforeEach(async () => {
    dir = await mkdtemp(path.join(process.cwd(), '.deletion-test-'))
    service = new FileDeletionService()
  })
  afterEach(async () => {
    // Each test operates only on its newly created local workspace folder.
    if (!dir.startsWith(path.join(process.cwd(), '.deletion-test-'))) throw new Error('Unexpected test directory')
    await rm(dir, { recursive: true, force: true })
  })
  async function prepare(paths: string[], toolCallId = 'call-a') {
    const input = request(paths, toolCallId)
    const preview = await service.prepare(1, input)
    if (!preview.success) throw new Error(preview.error)
    return { input, preview, approved: { ...input, approvalToken: preview.approvalToken } }
  }

  it('previews without mutation, then deletes multiple files and a whole folder in one approval', async () => {
    const a = path.join(dir, 'a.txt'),
      b = path.join(dir, 'b.txt'),
      folder = path.join(dir, 'folder')
    await writeFile(a, 'a')
    await writeFile(b, 'b')
    await mkdir(path.join(folder, 'nested'), { recursive: true })
    await writeFile(path.join(folder, 'nested', 'c.txt'), 'c')
    const { preview, approved } = await prepare([a, b, folder])
    expect(preview.targets).toHaveLength(3)
    expect(preview.targets.find((target) => target.type === 'folder')).toMatchObject({ files: 1, folders: 2, bytes: 1 })
    expect(await readFile(a, 'utf8')).toBe('a')
    expect(await service.delete(1, approved)).toMatchObject({
      success: true,
      deletedPaths: expect.arrayContaining([a, b, folder]),
    })
    await expect(readFile(a)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(path.join(folder, 'nested', 'c.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects requests without a native approval and never reuses consumed approvals', async () => {
    const file = path.join(dir, 'a.txt')
    await writeFile(file, 'first')
    const { approved } = await prepare([file])
    expect(await service.delete(1, { ...approved, approvalToken: 'invented' })).toMatchObject({
      success: false,
      errorCode: 'STALE_APPROVAL',
    })
    expect(await service.delete(1, approved)).toMatchObject({ success: true })
    await writeFile(file, 'second')
    expect(await service.delete(1, approved)).toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
    expect(await readFile(file, 'utf8')).toBe('second')
    const next = await prepare([file], 'call-b')
    expect(await service.delete(1, next.approved)).toMatchObject({ success: true })
  })

  it('binds an approval to the sender, chat, call and exact path set', async () => {
    const a = path.join(dir, 'a.txt'),
      b = path.join(dir, 'b.txt')
    await writeFile(a, 'a')
    await writeFile(b, 'b')
    const { approved } = await prepare([a])
    expect(await service.delete(2, approved)).toMatchObject({ success: false })
    expect(await service.delete(1, { ...approved, sessionId: 'chat-b' })).toMatchObject({ success: false })
    expect(await service.delete(1, { ...approved, toolCallId: 'call-b' })).toMatchObject({ success: false })
    expect(await service.delete(1, { ...approved, paths: [a, b] })).toMatchObject({
      success: false,
      errorCode: 'STALE_APPROVAL',
    })
    expect(await readFile(a, 'utf8')).toBe('a')
    expect(await readFile(b, 'utf8')).toBe('b')
  })

  it('revokes an issued and an in-flight approval when the owning chat resets', async () => {
    const file = path.join(dir, 'reviewed.txt')
    await writeFile(file, 'fixture')
    const { approved } = await prepare([file])
    const inFlight = service.prepare(1, request([file], 'second-call'))
    service.revokeSession(1, 'unrelated-chat')
    service.revokeSession(1, approved.sessionId)
    await expect(inFlight).resolves.toMatchObject({ success: false, errorCode: 'PREVIEW_FAILED' })
    await expect(service.delete(1, approved)).resolves.toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
    expect(await readFile(file, 'utf8')).toBe('fixture')
  })

  it('rechecks every target before deleting anything if folder contents or file content changed', async () => {
    const file = path.join(dir, 'a.txt'),
      folder = path.join(dir, 'folder')
    await writeFile(file, 'a')
    await mkdir(folder)
    const { approved } = await prepare([file, folder])
    await writeFile(path.join(folder, 'added.txt'), 'new')
    expect(await service.delete(1, approved)).toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
    expect(await readFile(file, 'utf8')).toBe('a')
    const next = await prepare([file])
    await writeFile(file, 'changed content')
    expect(await service.delete(1, next.approved)).toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
  })

  it('expires approvals and rejects simultaneous reuse', async () => {
    let now = 0
    service = new FileDeletionService({ now: () => now })
    const file = path.join(dir, 'a.txt')
    await writeFile(file, 'a')
    const expired = await prepare([file])
    now = 11 * 60_000
    expect(await service.delete(1, expired.approved)).toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
    const fresh = await prepare([file])
    const results = await Promise.all([service.delete(1, fresh.approved), service.delete(1, fresh.approved)])
    expect(results.filter((result) => result.success)).toHaveLength(1)
  })

  it('requires a new approval after application restart', async () => {
    const file = path.join(dir, 'a.txt')
    await writeFile(file, 'a')
    const { approved } = await prepare([file])
    service = new FileDeletionService()
    expect(await service.delete(1, approved)).toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
    expect(await readFile(file, 'utf8')).toBe('a')
  })

  it('refuses nonlocal paths before preview and rechecks locality after approval', async () => {
    const file = path.join(dir, 'local.txt')
    await writeFile(file, 'keep')
    let local = false
    service = new FileDeletionService({
      validatePath: () => {
        if (!local) throw new Error('Network filesystem access is unavailable')
      },
    })
    expect(await service.prepare(1, request([file]))).toMatchObject({
      success: false,
      error: expect.stringContaining('Network filesystem'),
    })
    local = true
    const { approved } = await prepare([file])
    local = false
    expect(await service.delete(1, approved)).toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
    expect(await readFile(file, 'utf8')).toBe('keep')
  })

  it('preserves the preview fingerprint across days and restarts, but detects target changes', async () => {
    const file = path.join(dir, 'a.txt')
    await writeFile(file, 'a')
    const first = await prepare([file])
    service = new FileDeletionService({ now: () => Date.now() + 7 * 24 * 60 * 60 * 1000 })
    const unchanged = await prepare([file])
    expect(unchanged.preview.version).toBe(first.preview.version)
    await writeFile(file, 'changed contents')
    const changed = await prepare([file])
    expect(changed.preview.version).not.toBe(first.preview.version)
  })

  it('does not delete a subsequent target changed while the first target was removed', async () => {
    const first = path.join(dir, 'a.txt'),
      folder = path.join(dir, 'b-folder')
    await writeFile(first, 'a')
    await mkdir(folder)
    service = new FileDeletionService({
      remove: async (target) => {
        await rm(target.path, { recursive: target.type === 'folder' })
        if (target.path === first) await writeFile(path.join(folder, 'new.txt'), 'keep')
      },
    })
    const { approved } = await prepare([first, folder])
    expect(await service.delete(1, approved)).toMatchObject({
      success: false,
      errorCode: 'DELETE_FAILED',
      deletedPaths: [first],
      failedPaths: [{ path: folder, error: expect.stringContaining('changed') }],
    })
    expect(await readFile(path.join(folder, 'new.txt'), 'utf8')).toBe('keep')
  })

  it('deduplicates overlapping targets and does not follow folder symlinks', async () => {
    const outside = path.join(dir, 'outside'),
      folder = path.join(dir, 'folder')
    await mkdir(outside)
    await mkdir(folder)
    const kept = path.join(outside, 'kept.txt'),
      child = path.join(folder, 'child.txt')
    await writeFile(kept, 'keep')
    await writeFile(child, 'delete')
    await symlink(outside, path.join(folder, 'link'), 'junction')
    const { preview, approved } = await prepare([folder, child, folder])
    expect(preview.targets).toHaveLength(1)
    expect(await service.delete(1, approved)).toMatchObject({ success: true, deletedPaths: [folder] })
    expect(await readFile(kept, 'utf8')).toBe('keep')
  })

  it('deletes a selected symlink rather than its destination and rejects retargeted parents', async () => {
    const a = path.join(dir, 'a'),
      b = path.join(dir, 'b'),
      link = path.join(dir, 'link')
    await mkdir(a)
    await mkdir(b)
    await writeFile(path.join(a, 'kept.txt'), 'a')
    await writeFile(path.join(b, 'kept.txt'), 'b')
    await symlink(a, link, 'junction')
    const child = await prepare([path.join(link, 'kept.txt')])
    await rm(link)
    await symlink(b, link, 'junction')
    expect(await service.delete(1, child.approved)).toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
    const ownLink = await prepare([link])
    expect(ownLink.preview.targets[0].type).toBe('symlink')
    expect(await service.delete(1, ownLink.approved)).toMatchObject({ success: true })
    expect(await readFile(path.join(a, 'kept.txt'), 'utf8')).toBe('a')
    expect(await readFile(path.join(b, 'kept.txt'), 'utf8')).toBe('b')
  })

  it('reports partial deletion failures and requires a new approval to retry', async () => {
    const a = path.join(dir, 'a.txt'),
      b = path.join(dir, 'b.txt')
    await writeFile(a, 'a')
    await writeFile(b, 'b')
    service = new FileDeletionService({
      remove: async (target) => {
        if (target.path === b) throw new Error('File is locked')
        await rm(target.path)
      },
    })
    const { approved } = await prepare([a, b])
    expect(await service.delete(1, approved)).toMatchObject({
      success: false,
      errorCode: 'DELETE_FAILED',
      deletedPaths: [a],
      failedPaths: [{ path: b, error: 'File is locked' }],
    })
    expect(await service.delete(1, approved)).toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
    expect(await readFile(b, 'utf8')).toBe('b')
  })

  it('rejects relative paths, roots, home ancestors and missing targets without mutation', async () => {
    for (const value of ['relative.txt', path.parse(dir).root, homedir(), path.dirname(homedir()), '']) {
      expect(await service.prepare(1, request([value]))).toMatchObject({ success: false, errorCode: 'INVALID_REQUEST' })
    }
    expect(await service.prepare(1, request([path.join(dir, 'missing')]))).toMatchObject({
      success: false,
      errorCode: 'PREVIEW_FAILED',
    })
    expect(await service.prepare(1, request([]))).toMatchObject({ success: false, errorCode: 'INVALID_REQUEST' })
  })
})
