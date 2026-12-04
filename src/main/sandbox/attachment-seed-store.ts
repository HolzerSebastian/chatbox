import { createHash, randomUUID } from 'node:crypto'
import {
  closeSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  type Stats,
  statSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import {
  type AttachmentSeedKeySemantics,
  type AttachmentSeedWriteAction,
  classifyAttachmentSeedWrite,
  normalizeAttachmentSeedKey,
  parseAttachmentSeedManifest,
} from './attachment-seed'
import { protectApplicationPath } from './path-safety'

/**
 * App-owned store outside writable workspaces, recording attachment identities (see `attachment-seed.ts`
 * for the pure decision logic). All manifest reads and writes go through this module;
 * every read-modify-write here is synchronous end to end, which is what makes concurrent
 * copyBlobToSandbox calls safe. Do not add awaits between a load and its save.
 */

const workDirCaseInsensitivityCache = new Map<string, boolean>()

export function attachmentSeedManifestPath(workDir: string): string {
  const userData = app.getPath('userData')
  protectApplicationPath(userData)
  const identity = realpathSync.native(workDir)
  const key = createHash('sha256')
    .update(process.platform === 'win32' ? identity.toLowerCase() : identity)
    .digest('hex')
  return path.join(userData, 'attachment-seeds', `${key}.json`)
}

function flipAsciiCase(name: string): string {
  return name.replace(/[a-zA-Z]/g, (ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()))
}

/**
 * Probe whether the filesystem hosting workDir resolves paths case-insensitively, by
 * stat-ing a case-flipped alias of the nearest ancestor whose name contains a letter.
 * Falls back to the platform default (Windows and macOS ship case-insensitive by default).
 */
function isWorkDirCaseInsensitive(workDir: string): boolean {
  const cached = workDirCaseInsensitivityCache.get(workDir)
  if (cached !== undefined) return cached
  const platformDefault = process.platform === 'win32' || process.platform === 'darwin'
  let result = platformDefault
  try {
    let dir = workDir
    for (let depth = 0; depth < 40; depth++) {
      const base = path.basename(dir)
      const parent = path.dirname(dir)
      const flipped = flipAsciiCase(base)
      if (flipped !== base && existsSync(dir)) {
        const original = statSync(dir)
        const flippedPath = path.join(parent, flipped)
        result =
          existsSync(flippedPath) &&
          (() => {
            const alias = statSync(flippedPath)
            return alias.ino === original.ino && alias.dev === original.dev
          })()
        break
      }
      if (parent === dir) break
      dir = parent
    }
  } catch {
    result = platformDefault
  }
  workDirCaseInsensitivityCache.set(workDir, result)
  return result
}

function attachmentSeedKeySemantics(workDir: string): AttachmentSeedKeySemantics {
  return {
    caseInsensitive: isWorkDirCaseInsensitive(workDir),
    stripTrailingDotsAndSpaces: process.platform === 'win32',
  }
}

function attachmentSeedManifestKey(workDir: string, targetPath: string): string {
  const key = path.relative(workDir, targetPath).split(path.sep).join('/')
  return normalizeAttachmentSeedKey(key, attachmentSeedKeySemantics(workDir))
}

/** lstat without following symlinks; undefined when the path does not exist. */
function lstatIfExists(targetPath: string): Stats | undefined {
  try {
    return lstatSync(targetPath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

function loadAttachmentSeedManifest(workDir: string): Record<string, string> {
  const manifestPath = attachmentSeedManifestPath(workDir)
  const manifestStat = lstatIfExists(manifestPath)
  // Legacy workspace sidecars are never read or written. Refuse damaged app records.
  if (!manifestStat) return {}
  if (!manifestStat.isFile() || manifestStat.nlink !== 1)
    throw new Error('Attachment manifest must be an unlinked regular file')
  let parsed: Record<string, string>
  try {
    parsed = parseAttachmentSeedManifest(readFileSync(manifestPath, 'utf-8'))
  } catch (error) {
    throw new Error('Cannot read attachment seed manifest', { cause: error })
  }
  // Older manifests may hold non-canonical keys (e.g. mixed case); normalize on load.
  const semantics = attachmentSeedKeySemantics(workDir)
  const normalized: Record<string, string> = {}
  for (const [name, blobKey] of Object.entries(parsed)) {
    normalized[normalizeAttachmentSeedKey(name, semantics)] = blobKey
  }
  return normalized
}

// Exclusive temporary files plus atomic replacement avoid following existing links.
const MANIFEST_WRITE_FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0)

function saveAttachmentSeedManifest(workDir: string, files: Record<string, string>): void {
  const manifestPath = attachmentSeedManifestPath(workDir)
  // This directory is app-owned and denied to all workloads.
  mkdirSync(path.dirname(manifestPath), { recursive: true, mode: 0o700 })
  const temporaryPath = `${manifestPath}.${randomUUID()}.tmp`
  const fd = openSync(temporaryPath, MANIFEST_WRITE_FLAGS | constants.O_EXCL, 0o600)
  try {
    writeFileSync(fd, `${JSON.stringify(files)}\n`, 'utf-8')
  } finally {
    closeSync(fd)
  }
  try {
    renameSync(temporaryPath, manifestPath)
  } finally {
    rmSync(temporaryPath, { force: true })
  }
}

/**
 * Decide what a seed copy should do with this destination, and under which manifest key
 * a subsequent recordAttachmentSeed() should file it.
 */
export function classifyAttachmentSeedCopyAgainstManifest(
  workDir: string,
  targetPath: string,
  incomingBlobKey: string,
  manifest: Record<string, string>
): { action: AttachmentSeedWriteAction; seedKey: string } {
  const seedKey = attachmentSeedManifestKey(workDir, targetPath)
  const destExists = existsSync(targetPath) && statSync(targetPath).isFile()
  return { action: classifyAttachmentSeedWrite(destExists, manifest[seedKey], incomingBlobKey), seedKey }
}

export function classifyAttachmentSeedCopy(
  workDir: string,
  targetPath: string,
  incomingBlobKey: string
): { action: AttachmentSeedWriteAction; seedKey: string } {
  return classifyAttachmentSeedCopyAgainstManifest(
    workDir,
    targetPath,
    incomingBlobKey,
    loadAttachmentSeedManifest(workDir)
  )
}

/** Snapshot app records once so a batch reseed can skip existing files without rereading them. */
export function readAttachmentSeedManifest(workDir: string): Record<string, string> {
  return loadAttachmentSeedManifest(workDir)
}

/**
 * Record a seeded blob in the manifest. Reloads the manifest synchronously right before
 * writing: concurrent copyBlobToSandbox calls for other attachments complete between the
 * caller's awaits, and saving a stale in-memory snapshot would drop their entries.
 */
export function recordAttachmentSeed(workDir: string, seedKey: string, blobKey: string): void {
  const manifest = loadAttachmentSeedManifest(workDir)
  manifest[seedKey] = blobKey
  saveAttachmentSeedManifest(workDir, manifest)
}
