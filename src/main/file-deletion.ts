import { createHash, randomUUID } from 'node:crypto'
import { lstat, readdir, realpath, rm } from 'node:fs/promises'
import { userInfo } from 'node:os'
import path from 'node:path'
import {
  type FileDeletionPreview,
  type FileDeletionRequest,
  type FileDeletionResult,
  type FileDeletionTarget,
  MAX_DELETION_TARGETS,
} from '../shared/file-deletion'
import { isUnsafeResolvedPath } from './sandbox/path-safety'

const APPROVAL_TTL_MS = 10 * 60_000
const MAX_PENDING_APPROVALS = 256
const MAX_PREVIEW_ENTRIES = 100_000
interface Snapshot {
  targets: FileDeletionTarget[]
  version: string
  targetVersions: Record<string, string>
}
type NativeReview = Pick<Snapshot, 'version' | 'targets'>
export interface BoundDeletionBackend {
  review(paths: string[]): Promise<NativeReview>
  commit(paths: string[], version: string): Promise<FileDeletionResult>
}
interface PendingDeletion {
  senderId: number
  sessionId: string
  toolCallId: string
  paths: string[]
  snapshot: Snapshot
  expiresAt: number
}

function pathKey(value: string): string {
  return process.platform === 'win32' ? value.toLowerCase() : value
}
function inside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}
function validateTarget(value: string): void {
  if (isUnsafeResolvedPath(value))
    throw new Error('Deletion of protected system or managed application resources is not permitted.')
  const home = userInfo().homedir
  if (value === path.parse(value).root || inside(value, home)) {
    throw new Error('Deleting filesystem roots, the home directory, or its ancestors is not permitted.')
  }
}
function normalizeRequest(request: FileDeletionRequest): string[] {
  if (
    !request ||
    typeof request.sessionId !== 'string' ||
    !request.sessionId ||
    typeof request.toolCallId !== 'string' ||
    !request.toolCallId
  ) {
    throw new Error('A deletion must belong to a chat and tool call.')
  }
  if (!Array.isArray(request.paths) || !request.paths.length || request.paths.length > MAX_DELETION_TARGETS) {
    throw new Error(`Provide between 1 and ${MAX_DELETION_TARGETS} paths.`)
  }
  const paths = request.paths.map((value) => {
    if (typeof value !== 'string' || !value.trim() || value.includes('\0') || !path.isAbsolute(value)) {
      throw new Error('Deletion requires explicit absolute paths; relative paths are not accepted.')
    }
    if (
      process.platform === 'win32' &&
      (!/^(?:[a-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/i.test(value) || /^\\\\[?.]\\/.test(value))
    ) {
      throw new Error('Use a fully qualified drive or UNC path, without device-path aliases.')
    }
    const resolved = path.resolve(value)
    validateTarget(resolved)
    return resolved
  })
  return [...new Map(paths.map((value) => [pathKey(value), value])).values()].sort()
}
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Read-only preview; symlinks are inspected as links, never traversed. */
async function snapshot(
  paths: string[],
  validatePath: (value: string) => void,
  native?: BoundDeletionBackend
): Promise<Snapshot> {
  const roots: { target: string; type: FileDeletionTarget['type'] }[] = []
  for (const input of paths) {
    validatePath(input)
    // Resolve the parent only: resolving the final symlink would delete its destination instead.
    const parent = await realpath(path.dirname(input))
    let target = path.join(parent, path.basename(input))
    validatePath(target)
    validateTarget(target)
    const stat = await lstat(target)
    if (!stat.isSymbolicLink()) {
      target = await realpath(target)
      validatePath(target)
      validateTarget(target)
    }
    const type = stat.isSymbolicLink() ? 'symlink' : stat.isDirectory() ? 'folder' : stat.isFile() ? 'file' : undefined
    if (!type) throw new Error(`Unsupported deletion target: ${input}`)
    if (!roots.some((root) => pathKey(root.target) === pathKey(target))) roots.push({ target, type })
  }
  // A requested folder already covers separately requested children, avoiding duplicate deletions.
  const selected = roots
    .filter(
      (root) =>
        !roots.some((parent) => parent !== root && parent.type === 'folder' && inside(parent.target, root.target))
    )
    .sort((a, b) => (a.target < b.target ? -1 : a.target > b.target ? 1 : 0))
  if (native) {
    const review = await native.review(selected.map(({ target }) => target))
    if (
      review.targets.length !== selected.length ||
      review.targets.some((target, index) => target.path !== selected[index].target || target.type !== selected[index].type)
    ) {
      throw new Error('The selected deletion targets changed during review.')
    }
    return { ...review, targetVersions: {} }
  }
  const hash = createHash('sha256')
  let entries = 0
  const targets: FileDeletionTarget[] = []
  const targetVersions: Record<string, string> = {}
  for (const root of selected) {
    const targetHash = createHash('sha256')
    const summary: FileDeletionTarget = { path: root.target, type: root.type, files: 0, folders: 0, bytes: 0 }
    async function visit(target: string): Promise<void> {
      validatePath(target)
      if (++entries > MAX_PREVIEW_ENTRIES)
        throw new Error('This deletion is too large to preview in one request. Select smaller folders.')
      const stat = await lstat(target)
      if (!stat.isFile() && !stat.isDirectory() && !stat.isSymbolicLink())
        throw new Error(`Unsupported deletion target: ${target}`)
      targetHash.update(JSON.stringify([target, stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeMs, stat.ctimeMs]))
      if (target === root.target)
        summary.type = stat.isSymbolicLink() ? 'symlink' : stat.isDirectory() ? 'folder' : 'file'
      if (stat.isSymbolicLink()) {
        summary.files++
      } else if (stat.isDirectory()) {
        summary.folders++
        for (const name of (await readdir(target)).sort()) await visit(path.join(target, name))
      } else {
        summary.files++
        summary.bytes += stat.size
      }
    }
    await visit(root.target)
    targetVersions[root.target] = targetHash.digest('hex')
    hash.update(JSON.stringify([root.target, targetVersions[root.target]]))
    targets.push(summary)
  }
  return { targets, version: hash.digest('hex'), targetVersions }
}

/** One-use native capabilities, bound to the IPC sender, chat, call and previewed targets. */
export class FileDeletionService {
  private readonly pending = new Map<string, PendingDeletion>()
  private readonly preparing = new Map<string, Set<AbortController>>()
  constructor(
    private readonly options: {
      now?: () => number
      remove?: (target: FileDeletionTarget) => Promise<void>
      /** Main supplies a locality check before metadata access and again before removal. */
      validatePath?: (value: string) => void
      native?: BoundDeletionBackend
    } = {}
  ) {}

  private validatePath = (value: string): void => {
    if (/^\\\\/.test(value)) throw new Error('Network filesystem deletion is unavailable.')
    this.options.validatePath?.(value)
  }

  private now(): number {
    return this.options.now?.() ?? Date.now()
  }
  revokeSession(senderId: number, sessionId: string): void {
    for (const [token, pending] of this.pending) {
      if (pending.senderId === senderId && pending.sessionId === sessionId) this.pending.delete(token)
    }
    const key = JSON.stringify([senderId, sessionId])
    for (const controller of this.preparing.get(key) ?? []) controller.abort()
  }

  async prepare(senderId: number, request: FileDeletionRequest): Promise<FileDeletionPreview> {
    let paths: string[]
    try {
      paths = normalizeRequest(request)
    } catch (error) {
      return { success: false, errorCode: 'INVALID_REQUEST', error: errorMessage(error) }
    }
    const key = JSON.stringify([senderId, request.sessionId])
    const controller = new AbortController()
    const preparing = this.preparing.get(key) ?? new Set<AbortController>()
    this.preparing.set(key, preparing)
    preparing.add(controller)
    try {
      const prepared = await snapshot(paths, this.validatePath, this.options.native)
      if (controller.signal.aborted) throw new Error('The chat reset while preparing the deletion.')
      const now = this.now()
      for (const [token, pending] of this.pending) if (pending.expiresAt <= now) this.pending.delete(token)
      while (this.pending.size >= MAX_PENDING_APPROVALS) this.pending.delete(this.pending.keys().next().value!)
      const approvalToken = randomUUID()
      this.pending.set(approvalToken, {
        paths,
        senderId,
        sessionId: request.sessionId,
        toolCallId: request.toolCallId,
        snapshot: prepared,
        expiresAt: now + APPROVAL_TTL_MS,
      })
      return { success: true, approvalToken, version: prepared.version, targets: prepared.targets }
    } catch (error) {
      return { success: false, errorCode: 'PREVIEW_FAILED', error: errorMessage(error) }
    } finally {
      preparing.delete(controller)
      if (!preparing.size) this.preparing.delete(key)
    }
  }

  async delete(
    senderId: number,
    request: FileDeletionRequest & { approvalToken: string }
  ): Promise<FileDeletionResult> {
    let paths: string[]
    try {
      paths = normalizeRequest(request)
    } catch (error) {
      return { success: false, errorCode: 'INVALID_REQUEST', error: errorMessage(error) }
    }
    const pending = this.pending.get(request.approvalToken)
    if (
      !pending ||
      pending.senderId !== senderId ||
      pending.sessionId !== request.sessionId ||
      pending.toolCallId !== request.toolCallId
    ) {
      return { success: false, errorCode: 'STALE_APPROVAL', error: 'This deletion needs a fresh user approval.' }
    }
    // Consume before any async work: parallel calls and retries cannot reuse an approval.
    this.pending.delete(request.approvalToken)
    if (pending.expiresAt <= this.now() || JSON.stringify(paths) !== JSON.stringify(pending.paths)) {
      return {
        success: false,
        errorCode: 'STALE_APPROVAL',
        error: 'The deletion request changed or its approval expired.',
      }
    }
    try {
      const current = await snapshot(paths, this.validatePath, this.options.native)
      if (current.version !== pending.snapshot.version) {
        return {
          success: false,
          errorCode: 'STALE_APPROVAL',
          error: 'The selected files or folder contents changed. Review and approve the new deletion.',
        }
      }
    } catch (error) {
      return { success: false, errorCode: 'STALE_APPROVAL', error: errorMessage(error) }
    }
    if (this.options.native) {
      try {
        // The helper checks the reviewed tree against its locked handles and
        // deletes via those handles.
        return await this.options.native.commit(
          pending.snapshot.targets.map((target) => target.path),
          pending.snapshot.version
        )
      } catch (error) {
        return { success: false, errorCode: 'DELETE_FAILED', error: errorMessage(error) }
      }
    }
    const deletedPaths: string[] = []
    const failedPaths: { path: string; error: string }[] = []
    for (const target of pending.snapshot.targets) {
      try {
        validateTarget(target.path)
        this.validatePath(target.path)
        // An earlier deletion can take time. Recheck subsequent targets immediately before removing them.
        if (deletedPaths.length || failedPaths.length) {
          const latest = await snapshot([target.path], this.validatePath)
          if (latest.targetVersions[target.path] !== pending.snapshot.targetVersions[target.path]) {
            throw new Error('This target changed after approval and requires a new review.')
          }
        }
        if (this.options.remove) await this.options.remove(target)
        else await rm(target.path, { recursive: target.type === 'folder', force: false })
        deletedPaths.push(target.path)
      } catch (error) {
        failedPaths.push({ path: target.path, error: errorMessage(error) })
      }
    }
    return failedPaths.length
      ? {
          success: false,
          errorCode: 'DELETE_FAILED',
          error: 'Some approved targets could not be deleted. Completed deletions are listed separately.',
          deletedPaths,
          failedPaths,
        }
      : { success: true, deletedPaths }
  }
}
