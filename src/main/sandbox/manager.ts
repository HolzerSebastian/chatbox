import type { ChildProcess } from 'node:child_process'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs'
import {
  copyFile as fsCopyFile,
  readFile as fsReadFile,
  realpath as fsRealpath,
  writeFile as fsWriteFile,
} from 'node:fs/promises'
import { homedir, tmpdir, userInfo } from 'node:os'
import path from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { pathToFileURL } from 'node:url'
import type { SandboxRuntimeConfig } from '@anthropic-ai/sandbox-runtime'
import { app, type UtilityProcess, utilityProcess } from 'electron'
import { summarizeFileEdit } from '../../shared/file-edit-summary'
import {
  applyTextEdits,
  type FileEditRequest,
  type FileEditResult,
  fileEditError,
  MAX_EDIT_FILE_BYTES,
} from '../../shared/file-edits'
import { sandboxAttachmentRelPath } from '../../shared/sandbox/attachment-path'
import { sandboxFilePathExpression } from '../../shared/sandbox/file-path'
import {
  SANDBOX_EXEC_ERROR_CODES,
  type SandboxExecErrorCode,
  type SandboxExecLanguage,
  type SandboxExecResult,
  type SandboxOperationResult,
  type SandboxReadResult,
  type SandboxSeedBlobItem,
  type SandboxSeedBlobResult,
} from '../../shared/sandbox-provider'
import {
  TASK_SANDBOX_DENY_READ_PATHS,
  TASK_SANDBOX_DENY_WRITE_PATHS,
  TASK_SANDBOX_EXTRA_WRITE_PATHS,
  TASK_SANDBOX_PROTECTED_GIT_METADATA_PATHS,
} from '../../shared/task-sandbox'
import { shellQuote } from '../../shared/utils/shell'
import { normalizeWindowsAbsolutePath } from '../../shared/utils/windows-path'
import { type FileAccessCapability, sanitizedWorkEnvironment } from '../../shared/work-mode-policy'
import { clearFailedCommandRetries, recordFailedSandboxCommand } from '../command-execution-policy'
import {
  COMMAND_OUTPUT_CAPTURE_FAILED_MESSAGE,
  createCommandOutputCapture,
  createCommandOutputCapturePath,
  getCommandOutputCaptureRoot,
} from '../command-output-capture'
import { buildOperationFinishLog, buildOperationStartLog, createOperationId } from '../operation-log'
import { killProcessTree } from '../process-tree'
import { getChatboxQaPaths } from '../qa-runtime'
import { buildRipgrepArgs, getRipgrepBinaryPath, runRipgrepFileList, runRipgrepSearch } from '../ripgrep-search'
import { getLogger } from '../util'
import { resolveWindowsBash } from '../windows-bash'
import { resolveWindowsPowerShell } from '../windows-powershell'
import { readUnixManagedWorkPolicy } from '../work-mode-policy'
import { pathContainsAttachmentSeedManifest } from './attachment-seed'
import {
  classifyAttachmentSeedCopy,
  classifyAttachmentSeedCopyAgainstManifest,
  readAttachmentSeedManifest,
  recordAttachmentSeed,
} from './attachment-seed-store'
import { describeCommandAuthorization, outsideFileProjectEdit, reviewedProjectEdit, scopedProjectEdit } from './command-identity'
import { buildPowerShellStdinScript, buildSandboxStdinScript, stripCodesignNoise } from './exec-script'
import { describeFileAccess, validateMxcFileWrite } from './file-access'
import { buildSandboxReadScript } from './file-read'
import { getLoginShellPath } from './login-shell-env'
import {
  cancelStagedMxc,
  classifyPowerShell,
  closeMxcWorkspaceSession,
  copyMxcWorkspaceTempFile,
  isLocalWindowsPath,
  mxcRunnerPath,
  mxcSystemPaths,
  probeMxc,
  readWindowsManagedWorkPolicy,
  runMxc,
} from './mxc'
import {
  isUnsafeResolvedPath,
  protectApplicationPath,
  protectedApplicationPaths,
  safeRealpathSync,
} from './path-safety'
import { effectiveSandboxBackend, getSandboxBackendStatus } from './preferences'
import { isSandboxSessionId } from './session-id'
import { headTruncate, tailTruncate } from './truncate'

export { resetWindowsPowerShellResolutionCache, resolveWindowsPowerShell } from '../windows-powershell'

const log = getLogger('sandbox:manager')

type SandboxState = 'idle' | 'initialized'

type ExecResult = SandboxExecResult

async function captureMxcOutput(result: ExecResult, outputPath?: string): Promise<ExecResult> {
  if (!outputPath) return result
  const capture = createCommandOutputCapture(outputPath)
  capture.append('stdout', Buffer.from(result.stdout))
  capture.append('stderr', Buffer.from(result.stderr))
  const outputFile = await capture.finish()
  return {
    ...result,
    stdout: headTruncate(result.stdout),
    stderr: tailTruncate(result.stderr),
    ...(outputFile ? { outputFile } : {}),
  }
}

interface SandboxStatus {
  state: SandboxState
  workingDirectory: string | null
  platform: string
  homeDirectory: string
  temporaryDirectory?: string
}

// ─── Per-session sandbox instances ───────────────────────────────────

interface WritePathGrant {
  /** Lexical path selected by the user or created for the session sandbox. */
  root: string
  /** Canonical target captured when the grant was created. */
  canonicalRoot: string
}

interface WritePathValidationResult {
  valid: boolean
  error?: string
  canonicalTarget?: string
}

interface SandboxSession {
  state: SandboxState
  mxcWorkspaceSession?: string
  workingDirectory: string | null
  /** Private scratch storage, independent of the selected project directory. */
  temporaryDirectory: string | null
  workingDirectoryGrant: WritePathGrant | null
  /** Real directories explicitly granted by the user for approval-free file-tool writes. */
  userWriteGrants: WritePathGrant[]
  /** Requested configuration used to keep canonical grants stable across repeated initialization. */
  initConfigKey: string | null
  runningChildren: Set<ChildProcess>
  runningChildrenByToolCallId: Map<string, ChildProcess>
  runningUtilities: Set<UtilityProcess>
  runningUtilitiesByToolCallId: Map<string, UtilityProcess>
  pendingCancelledToolCallIds: Set<string>
  /** Per-session sandbox config for wrapWithSandbox customConfig override */
  sandboxConfig: ReturnType<typeof buildConfig> | null
}

// Global SandboxManager ref — initialized once, shared across sessions
let globalSandboxManager: typeof import('@anthropic-ai/sandbox-runtime')['SandboxManager'] | null = null
let globalInitialized = false

const sessions = new Map<string, SandboxSession>()

const DEFAULT_SESSION = '__default__'

function getSession(sessionId?: string): SandboxSession | undefined {
  return sessions.get(sessionId || DEFAULT_SESSION)
}

/**
 * Working directory of a live session, or null when the session is not initialized.
 * Narrow accessor for sibling modules (persist-artifact) — the session registry itself
 * stays private to this module.
 */
export function getSessionWorkingDirectory(sessionId?: string): string | null {
  return getSession(sessionId)?.workingDirectory ?? null
}

export function getMxcTempArtifactReader(sessionId: string, source: string) {
  if (process.platform !== 'win32' || !/^[EFGHXYZ]:\\temp\\.+/i.test(source)) return
  const workspace = getSession(sessionId)?.mxcWorkspaceSession
  if (!workspace || getSandboxAllowedRoots(sessionId).some((root) => isWithinSandboxPath(root, source))) return
  return (outputFd: number) => copyMxcWorkspaceTempFile(workspace, source, outputFd)
}

export async function isSessionFilePathAuthorized(
  sessionId: string,
  file: string,
  access: 'read' | 'write' = 'write'
): Promise<boolean> {
  const session = getSession(sessionId)
  if (!session?.workingDirectory || session.state !== 'initialized') return false
  const resolved = path.resolve(session.workingDirectory, normalizeWindowsShellPath(file))
  if (access === 'write') return (await validateSessionWritePath(session, resolved)).valid
  return (
    await validateWritePathAgainstGrants(
      resolved,
      [session.workingDirectoryGrant, ...session.userWriteGrants].filter(
        (grant): grant is WritePathGrant => grant !== null
      )
    )
  ).valid
}

function getOrCreateSession(sessionId?: string): SandboxSession {
  const id = sessionId || DEFAULT_SESSION
  let session = sessions.get(id)
  if (!session) {
    session = {
      state: 'idle',
      workingDirectory: null,
      temporaryDirectory: null,
      workingDirectoryGrant: null,
      userWriteGrants: [],
      initConfigKey: null,
      runningChildren: new Set(),
      runningChildrenByToolCallId: new Map(),
      runningUtilities: new Set(),
      runningUtilitiesByToolCallId: new Map(),
      pendingCancelledToolCallIds: new Set(),
      sandboxConfig: null,
    }
    sessions.set(id, session)
  }
  return session
}

function terminateTrackedChild(child: ChildProcess): void {
  if (cancelStagedMxc(child)) return
  killProcessTree(child, 'SIGTERM')
  const forceKillHandle = setTimeout(() => killProcessTree(child, 'SIGKILL'), 3_000)
  forceKillHandle.unref()
  const clearForceKill = () => clearTimeout(forceKillHandle)
  child.once('error', clearForceKill)
  child.once('close', clearForceKill)
}

function trackRunningChild(session: SandboxSession, child: ChildProcess, toolCallId?: string): boolean {
  session.runningChildren.add(child)
  if (toolCallId) session.runningChildrenByToolCallId.set(toolCallId, child)

  const cleanup = () => {
    session.runningChildren.delete(child)
    if (toolCallId && session.runningChildrenByToolCallId.get(toolCallId) === child) {
      session.runningChildrenByToolCallId.delete(toolCallId)
    }
  }
  child.once('error', cleanup)
  child.once('close', cleanup)
  return toolCallId ? session.pendingCancelledToolCallIds.delete(toolCallId) : false
}

function trackRunningUtility(session: SandboxSession, child: UtilityProcess, toolCallId?: string): boolean {
  session.runningUtilities.add(child)
  if (toolCallId) session.runningUtilitiesByToolCallId.set(toolCallId, child)

  const cleanup = () => {
    session.runningUtilities.delete(child)
    if (toolCallId && session.runningUtilitiesByToolCallId.get(toolCallId) === child) {
      session.runningUtilitiesByToolCallId.delete(toolCallId)
    }
  }
  child.once('exit', cleanup)
  return toolCallId ? session.pendingCancelledToolCallIds.delete(toolCallId) : false
}

// ─── Helpers ─────────────────────────────────────────────────────────

function isHarmonyBuild(): boolean {
  return process.env.CHATBOX_BUILD_TARGET === 'harmony_app'
}

export { resolveWindowsBash, type WindowsBashResolution } from '../windows-bash'

/**
 * On Windows, bash (Git Bash / WSL / Cygwin) reports POSIX-style paths from `realpath`
 * (`/c/...`, `/mnt/c/...`, `/cygdrive/c/...`). Convert them back to native Windows form so
 * artifact validation against Windows roots works (e.g. create_download). No-op for paths
 * already in Windows form, for relative paths, and on non-Windows platforms.
 */
export function normalizeWindowsShellPath(p: string): string {
  if (process.platform !== 'win32') return p
  return normalizeWindowsAbsolutePath(p) ?? p
}

function createWritePathGrant(root: string): WritePathGrant {
  const resolvedRoot = path.resolve(root)
  return { root: resolvedRoot, canonicalRoot: safeRealpathSync(resolvedRoot) }
}

function createExistingDirectoryGrant(root: string): WritePathGrant | null {
  try {
    const resolvedRoot = path.resolve(root)
    if (!statSync(resolvedRoot).isDirectory()) return null
    return { root: resolvedRoot, canonicalRoot: realpathSync.native(resolvedRoot) }
  } catch {
    return null
  }
}

function getSafeUserWriteGrants(userWritePaths: string[], ownScratch?: string): WritePathGrant[] {
  const safeGrants: WritePathGrant[] = []
  for (const userPath of userWritePaths) {
    const normalized = normalizeWindowsShellPath(userPath)
    if (process.platform === 'win32' && !isLocalWindowsPath(normalized)) continue
    if (!path.isAbsolute(normalized)) {
      log.warn(`Refusing to grant sandbox write access to unsafe directory: ${userPath}`)
      continue
    }
    const grant = createExistingDirectoryGrant(normalized)
    if (!grant) {
      log.warn(`Refusing to grant sandbox write access to unavailable directory: ${userPath}`)
      continue
    }
    // Check both the selected path and its canonical target so a symlink cannot smuggle
    // a broad or sensitive root into allowWrite.
    const sensitiveRoot = /(?:^|[\\/])(?:\.ssh|\.aws|\.gnupg|\.kube|\.docker)(?:[\\/]|$)/i
    if (
      isUnsafeResolvedPath(grant.root) ||
      isUnsafeResolvedPath(grant.canonicalRoot) ||
      (grant.root !== ownScratch &&
        (isSandboxStoragePath(grant.canonicalRoot) ||
          getSandboxStorageRoots().some((root) => isWithinSandboxPath(grant.canonicalRoot, root)))) ||
      sensitiveRoot.test(grant.root) ||
      sensitiveRoot.test(grant.canonicalRoot)
    ) {
      log.warn(`Refusing to grant sandbox write access to unsafe directory: ${userPath}`)
      continue
    }
    if (process.platform === 'win32' && !isLocalWindowsPath(grant.canonicalRoot)) continue
    safeGrants.push(grant)
  }
  return safeGrants.filter(
    (grant, index) => safeGrants.findIndex((candidate) => path.relative(candidate.root, grant.root) === '') === index
  )
}

function getSandboxInitConfigKey(workDir: string, userWritePaths: string[]): string {
  const normalizeRequestedPath = (requestedPath: string) => {
    const normalized = normalizeWindowsShellPath(requestedPath)
    return path.isAbsolute(normalized) ? path.resolve(normalized) : normalized
  }
  return JSON.stringify({
    workDir: path.resolve(workDir),
    userWritePaths: userWritePaths.map(normalizeRequestedPath),
  })
}

// True when `child` is `parent` or lives under it (lexical, after resolution).
function pathContains(parent: string, child: string): boolean {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

export function buildConfig(
  workDir: string,
  // Extra real directories the user granted write access to (sandbox working-directory
  // feature). buildConfig is macOS/Linux-only (Windows skips SRT), so these are POSIX paths.
  userWriteGrants: WritePathGrant[] = [],
  fileAccesses: FileAccessCapability[] = [],
  temporaryDirectory?: string
): SandboxRuntimeConfig {
  // buildConfig is only used by the macOS/Linux SRT path; Windows skips SRT (see initSandbox).
  const isMacOS = process.platform === 'darwin'
  const tempPath = temporaryDirectory ?? path.join(workDir, '.kid-chat', 'tmp')
  const tempWritePaths = [tempPath]
  // Both the lexical and symlink-resolved forms of each granted dir.
  const userWriteVariants = userWriteGrants.flatMap((grant) => [grant.root, grant.canonicalRoot])
  const allowWrite = [
    ...new Set([
      workDir,
      ...tempWritePaths,
      ...userWriteVariants,
      ...fileAccesses.filter((grant) => grant.access === 'write').map((grant) => grant.canonicalPath),
    ]),
  ]

  // Protect sensitive files (.env, etc.) inside granted dirs with ABSOLUTE deny paths.
  // The bare relative patterns in TASK_SANDBOX_DENY_WRITE_PATHS are resolved by
  // sandbox-runtime against the main-process cwd, so they do NOT cover the granted dirs;
  // we must anchor them explicitly (top-level + nested via glob).
  const userDenyWrite = userWriteVariants.flatMap((base) =>
    TASK_SANDBOX_DENY_WRITE_PATHS.flatMap((name) => [`${base}/${name}`, `${base}/**/${name}`])
  )
  // Top-level Git metadata protection (see TASK_SANDBOX_PROTECTED_GIT_METADATA_PATHS):
  // anchored per granted root, deliberately without `**` so `git clone`/`git init` in
  // subdirectories still work — only the user's own repo root is protected.
  const userGitMetadataDenyWrite = userWriteVariants.flatMap((base) =>
    TASK_SANDBOX_PROTECTED_GIT_METADATA_PATHS.flatMap((name) => [`${base}/${name}`, `${base}/${name}/**`])
  )
  const denyWrite = [
    ...new Set([
      ...TASK_SANDBOX_DENY_WRITE_PATHS,
      ...userDenyWrite,
      ...userGitMetadataDenyWrite,
      ...protectedApplicationPaths(),
    ]),
  ]
  const captureRoot = getCommandOutputCaptureRoot()

  // Agent processes remain offline; approved HTTP/S uses the main-owned broker.
  return {
    ...(isMacOS ? { ripgrep: { command: 'sh' } } : {}),
    network: { allowedDomains: [], deniedDomains: [] },
    filesystem: {
      denyRead: [
        // SRT allowRead re-allows paths inside denied regions; it is not a
        // standalone allowlist. Deny the host root before adding scoped reads.
        '/',
        ...TASK_SANDBOX_DENY_READ_PATHS.map((file) =>
          file.startsWith('~/') ? path.join(userInfo().homedir, file.slice(2)) : file
        ),
        ...protectedApplicationPaths(),
        captureRoot,
        safeRealpathSync(captureRoot),
      ],
      allowRead: [
        ...allowWrite,
        ...fileAccesses.map((grant) => grant.canonicalPath),
        path.dirname(process.execPath),
        ...(process.platform === 'darwin' ? [path.resolve(path.dirname(process.execPath), '../Frameworks')] : []),
        '/usr',
        '/bin',
        '/sbin',
        '/lib',
        '/lib64',
        '/System',
        '/Library/Frameworks',
        '/etc/ssl',
        '/etc/resolv.conf',
        '/etc/hosts',
        '/etc/localtime',
        '/dev/null',
        '/dev/urandom',
        ...readUnixManagedWorkPolicy().runtimeReadPaths,
      ],
      allowWrite,
      denyWrite,
    },
  }
}

function getSandboxRuntimeImportTarget(): string {
  if (!app.isPackaged) {
    return '@anthropic-ai/sandbox-runtime'
  }

  const candidateEntries = [
    path.join(
      process.resourcesPath,
      'app.asar.unpacked',
      'node_modules',
      '@anthropic-ai',
      'sandbox-runtime',
      'dist',
      'index.js'
    ),
    path.join(
      process.resourcesPath,
      'app.asar',
      'node_modules',
      '@anthropic-ai',
      'sandbox-runtime',
      'dist',
      'index.js'
    ),
  ]

  for (const candidate of candidateEntries) {
    if (existsSync(candidate)) {
      return pathToFileURL(candidate).href
    }
  }

  return '@anthropic-ai/sandbox-runtime'
}

/** @deprecated Use shellQuote from '@shared/utils/shell' instead. Kept for backwards compat. */
export const shellEscape = shellQuote

/**
 * Validate that a resolved target path is inside the sandbox working directory.
 * Defense-in-depth: also checks for symlinks that could redirect writes outside the sandbox.
 */
async function validateWritePathAgainstGrants(
  resolved: string,
  allowedRoots: WritePathGrant[]
): Promise<WritePathValidationResult> {
  const targetPath = path.resolve(resolved)
  if (process.platform === 'win32' && !isLocalWindowsPath(targetPath))
    return { valid: false, error: 'Network filesystem access is unavailable through Work Mode' }

  for (const grant of allowedRoots) {
    if (!pathContains(grant.root, targetPath)) continue

    // Resolve the nearest existing ancestor so junctions/symlinks in any parent component
    // cannot redirect a new file outside the user-granted root.
    let existingAncestor = targetPath
    const missingSegments: string[] = []
    while (!existsSync(existingAncestor)) {
      const parent = path.dirname(existingAncestor)
      if (parent === existingAncestor) break
      missingSegments.unshift(path.basename(existingAncestor))
      existingAncestor = parent
    }

    try {
      const realRoot = await fsRealpath(grant.root)
      // The selected root itself may be replaced with a symlink/junction after initialization.
      // Keep the grant pinned to the canonical target that the user originally selected.
      if (path.relative(grant.canonicalRoot, realRoot) !== '') continue
      const realAncestor = await fsRealpath(existingAncestor)
      const realTarget = path.resolve(realAncestor, ...missingSegments)
      if (pathContains(grant.canonicalRoot, realTarget)) return { valid: true, canonicalTarget: realTarget }
    } catch {
      // A selected directory can disappear or change while the app is running. Fail closed
      // instead of recreating or following a path whose canonical boundary is now unknown.
    }
  }
  return { valid: false, error: 'Invalid path: outside sandbox or granted working directories' }
}

export async function validateWritePath(
  resolved: string,
  workDir: string,
  userWritePaths: string[] = []
): Promise<{ valid: boolean; error?: string }> {
  const grants = [createWritePathGrant(workDir), ...userWritePaths.map(createWritePathGrant)]
  const validation = await validateWritePathAgainstGrants(resolved, grants)
  return validation.valid ? { valid: true } : { valid: false, error: validation.error }
}

function isProtectedUserWritePath(
  resolved: string,
  canonicalTarget: string | undefined,
  grants: WritePathGrant[]
): boolean {
  const normalizeName = (name: string) => {
    if (process.platform !== 'win32') return name
    // NTFS exposes streams as `filename:stream:type`; `filename::$DATA` is the
    // default stream and is equivalent to writing the file itself. Compare the
    // base filename so stream syntax cannot bypass protected-name checks.
    const streamSeparator = name.indexOf(':')
    const baseName = streamSeparator >= 0 ? name.slice(0, streamSeparator) : name
    return baseName.replace(/[. ]+$/u, '').toLowerCase()
  }
  const deniedNames = new Set(TASK_SANDBOX_DENY_WRITE_PATHS.map(normalizeName))
  const containsProtectedSegment = (root: string, target: string) => {
    if (!pathContains(root, target)) return false
    const relativeSegments = path.relative(root, target).split(path.sep)
    return relativeSegments.some((segment) => deniedNames.has(normalizeName(segment)))
  }

  const targetPath = path.resolve(resolved)
  return grants.some(
    (grant) =>
      containsProtectedSegment(grant.root, targetPath) ||
      (canonicalTarget !== undefined && containsProtectedSegment(grant.canonicalRoot, canonicalTarget))
  )
}

// Mirror protected Git metadata during direct-tool validation before sandbox execution.
function isProtectedGitMetadataPath(
  resolved: string,
  canonicalTarget: string | undefined,
  grants: WritePathGrant[]
): boolean {
  const normalizeRel = (rel: string) => {
    const posix = rel.split(path.sep).join('/')
    return process.platform === 'win32' ? posix.toLowerCase() : posix
  }
  const matchesProtectedMetadata = (root: string, target: string) => {
    if (!pathContains(root, target)) return false
    const rel = normalizeRel(path.relative(root, target))
    return TASK_SANDBOX_PROTECTED_GIT_METADATA_PATHS.some((name) => rel === name || rel.startsWith(`${name}/`))
  }

  const targetPath = path.resolve(resolved)
  return grants.some(
    (grant) =>
      matchesProtectedMetadata(grant.root, targetPath) ||
      (canonicalTarget !== undefined && matchesProtectedMetadata(grant.canonicalRoot, canonicalTarget))
  )
}

async function validateSessionWritePath(session: SandboxSession, resolved: string): Promise<WritePathValidationResult> {
  const allowedRoots = [session.workingDirectoryGrant, ...session.userWriteGrants].filter(
    (grant): grant is WritePathGrant => grant !== null
  )
  const validation = await validateWritePathAgainstGrants(resolved, allowedRoots)
  if (!validation.valid) {
    return session.userWriteGrants.length > 0 ? validation : { valid: false, error: 'Invalid path: outside sandbox' }
  }
  if (
    isProtectedUserWritePath(resolved, validation.canonicalTarget, session.userWriteGrants) ||
    isProtectedGitMetadataPath(resolved, validation.canonicalTarget, session.userWriteGrants) ||
    pathContainsAttachmentSeedManifest(resolved)
  ) {
    return { valid: false, error: 'Write access denied for protected file' }
  }
  return validation
}

/**
 * Write content to a file, handling data URLs (base64) and plain text.
 * Creates parent directories as needed.
 */
/** Decode copy-in content (a data URL or plain text) into the exact bytes written to disk. */
function contentToFileBuffer(content: string): Buffer {
  if (content.startsWith('data:')) {
    const base64Match = content.match(/^data:[^;]*;base64,(.*)$/)
    if (base64Match) return Buffer.from(base64Match[1], 'base64')
    const commaIndex = content.indexOf(',')
    return Buffer.from(commaIndex >= 0 ? content.slice(commaIndex + 1) : content, 'utf-8')
  }
  return Buffer.from(content, 'utf-8')
}

/**
 * View a Buffer's bytes as a plain Uint8Array. Node types `Buffer.buffer` as
 * `ArrayBufferLike`, which no longer satisfies the `Uint8Array` parameters of
 * `fs.writeFile` and `Buffer#equals`, so byte APIs take this zero-copy view.
 */
function toByteView(buffer: Buffer): Uint8Array {
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
}

async function writeContentToFile(targetPath: string, content: string, sessionId?: string): Promise<void> {
  const bytes = contentToFileBuffer(content)
  // Bound each stdin request, including large binary attachments. Every chunk is
  // written by a confined process, so replacing a parent link cannot enlist main.
  const chunkSize = 2 * 1024 * 1024
  for (let offset = 0; offset < bytes.length || offset === 0; offset += chunkSize) {
    const payload = bytes.subarray(offset, offset + chunkSize).toString('base64')
    const result = await execCode({
      sessionId,
      language: 'node',
      timeout: 30_000,
      code: `const fs=require('node:fs'),p=require('node:path');const target=${sandboxFilePathExpression(targetPath)};fs.mkdirSync(p.dirname(target),{recursive:true});fs.writeFileSync(target,Buffer.from(${JSON.stringify(payload)},'base64'),{flag:${JSON.stringify(offset === 0 ? 'w' : 'a')}});`,
    })
    if (result.exitCode !== 0) throw new Error(result.stderr || 'Sandboxed attachment write failed')
  }
}

// ─── Sandbox lifecycle ───────────────────────────────────────────────

export async function initSandbox(
  workDir: string,
  sessionId?: string,
  userWritePaths: string[] = []
): Promise<{ success: boolean; acceptedWorkingDirectories?: string[]; error?: string }> {
  protectApplicationPath(app.getPath('userData'))
  if (process.platform === 'win32' && !isLocalWindowsPath(workDir))
    return { success: false, error: 'The workspace must be a local filesystem' }
  if (isUnsafeResolvedPath(path.resolve(workDir)) || isUnsafeResolvedPath(safeRealpathSync(workDir)))
    return { success: false, error: 'The workspace cannot be a protected or broad system/application resource' }
  let session = getOrCreateSession(sessionId)
  const initConfigKey = getSandboxInitConfigKey(workDir, userWritePaths)

  if (session.state === 'initialized') {
    if (session.initConfigKey === initConfigKey) {
      return { success: true, acceptedWorkingDirectories: session.userWriteGrants.map((grant) => grant.root) }
    }
    log.info(`Sandbox session ${sessionId || DEFAULT_SESSION} already initialized, resetting first`)
    await resetSandbox(sessionId)
    // resetSandbox deletes the session from the Map, so re-create it
    session = getOrCreateSession(sessionId)
  }

  const safeUserWriteGrants = getSafeUserWriteGrants(
    userWritePaths,
    sessionId ? path.join(getSandboxTmpRoot(), sessionId) : undefined
  )
  const workingDirectoryGrant = createWritePathGrant(workDir)

  // Native Windows and HarmonyOS paths skip @anthropic-ai/sandbox-runtime. HarmonyOS reports
  // process.platform=linux, but cannot run bubblewrap/socat inside a HAP; Node code is launched
  // through Electron's utilityProcess instead (see execHarmonyNodeCode below).
  if (process.platform === 'win32' || isHarmonyBuild()) {
    if (isHarmonyBuild())
      return {
        success: false,
        error:
          'Work Mode requires an enforceable filesystem and network sandbox; this platform backend is unavailable.',
      }
    const selectedBackend = effectiveSandboxBackend()
    if (selectedBackend === 'mxc') {
      const health = probeMxc()
      if (!health.available) return { success: false, error: health.reason }
    }
    try {
      readWindowsManagedWorkPolicy()
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Managed policy is invalid' }
    }
    session.workingDirectory = workDir
    session.workingDirectoryGrant = workingDirectoryGrant
    session.userWriteGrants = safeUserWriteGrants
    session.initConfigKey = initConfigKey
    session.state = 'initialized'
    const backend =
      selectedBackend === 'legacy'
        ? 'Windows legacy execution (application path checks; no OS containment)'
        : 'Windows MXC ProcessContainer'
    log.info(`Sandbox session ${sessionId || DEFAULT_SESSION} initialized (${backend})`)
    return { success: true, acceptedWorkingDirectories: safeUserWriteGrants.map((grant) => grant.root) }
  }

  // Warm the login-shell PATH cache so the first exec doesn't pay the shell-fork latency.
  void getLoginShellPath()

  try {
    // Initialize the global SandboxManager once (shared across sessions).
    // Per-session config is passed via customConfig to wrapWithSandbox().
    if (!globalSandboxManager) {
      const { SandboxManager } = await import(getSandboxRuntimeImportTarget())
      globalSandboxManager = SandboxManager
    }

    const config = buildConfig(workDir, safeUserWriteGrants)
    log.info(
      `Initializing sandbox session=${sessionId || DEFAULT_SESSION} workDir=${workDir} platform=${process.platform} extraWritePaths=${userWritePaths.length}`
    )

    if (!globalInitialized && globalSandboxManager) {
      await globalSandboxManager.initialize(config as Parameters<typeof globalSandboxManager.initialize>[0])
      globalInitialized = true
    }

    session.sandboxConfig = config
    session.workingDirectory = workDir
    session.workingDirectoryGrant = workingDirectoryGrant
    session.userWriteGrants = safeUserWriteGrants
    session.initConfigKey = initConfigKey
    session.state = 'initialized'
    log.info(`Sandbox session ${sessionId || DEFAULT_SESSION} initialized successfully`)
    return { success: true, acceptedWorkingDirectories: safeUserWriteGrants.map((grant) => grant.root) }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    log.error('Sandbox initialization failed:', msg)
    return { success: false, error: msg }
  }
}

export const HARMONY_UTILITY_RUNNER_SOURCE = `'use strict'
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const util = require('node:util')

// HarmonyOS Electron currently crashes in uv_set_process_title. User code should not be
// able to trigger that native failure while running inside the utility process.
try {
  Object.defineProperty(process, 'title', {
    configurable: true,
    get: () => 'chatbox-code',
    set: () => {},
  })
} catch {}

const codePath = path.resolve(process.argv[2])
const resultPath = path.resolve(process.argv[3])
const code = fs.readFileSync(codePath, 'utf8').replace(/^#!.*\\r?\\n/, '')
const userModule = new Module(codePath)
userModule.filename = codePath
userModule.paths = Module._nodeModulePaths(path.dirname(codePath))
// Materialize stdio before taking the baseline; Node creates these handles lazily on first
// access, and they must not be mistaken for user-created background work.
void process.stdout
void process.stderr
const baselineHandles = new Set(process._getActiveHandles())
const maxCaptureBytes = 10 * 1024 * 1024
const capturedOutput = {
  stdout: { chunks: [], bytes: 0, capped: false },
  stderr: { chunks: [], bytes: 0, capped: false },
}

function captureOutput(stream, chunk, encoding) {
  const buffer = Buffer.isBuffer(chunk)
    ? chunk
    : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8')
  const capture = capturedOutput[stream]
  capture.bytes += buffer.byteLength
  if (!capture.capped) {
    if (capture.bytes > maxCaptureBytes) capture.capped = true
    else capture.chunks.push(buffer)
  }
}

function createOutputProxy(stream, output) {
  return new Proxy(output, {
    get(target, property) {
      if (property === 'write') {
        return (chunk, encoding, callback) => {
          let normalizedEncoding = encoding
          let normalizedCallback = callback
          if (typeof normalizedEncoding === 'function') {
            normalizedCallback = normalizedEncoding
            normalizedEncoding = undefined
          }
          captureOutput(stream, chunk, normalizedEncoding)
          return target.write(chunk, normalizedEncoding, normalizedCallback)
        }
      }
      const value = Reflect.get(target, property, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

const userStdout = createOutputProxy('stdout', process.stdout)
const userStderr = createOutputProxy('stderr', process.stderr)
const userProcess = new Proxy(process, {
  get(target, property) {
    if (property === 'stdout') return userStdout
    if (property === 'stderr') return userStderr
    const value = Reflect.get(target, property, target)
    return typeof value === 'function' ? value.bind(target) : value
  },
  set(target, property, value) {
    return Reflect.set(target, property, value, target)
  },
})
const stdoutConsoleMethods = new Set(['log', 'info', 'debug'])
const stderrConsoleMethods = new Set(['error', 'warn'])
const userConsole = new Proxy(console, {
  get(target, property) {
    if (stdoutConsoleMethods.has(property) || stderrConsoleMethods.has(property)) {
      return (...args) => {
        captureOutput(stdoutConsoleMethods.has(property) ? 'stdout' : 'stderr', util.format(...args) + '\\n')
        return target[property](...args)
      }
    }
    const value = Reflect.get(target, property, target)
    return typeof value === 'function' ? value.bind(target) : value
  },
})
global.__chatboxUserConsole = userConsole
global.__chatboxUserProcess = userProcess

// HarmonyOS Electron does not currently deliver utilityProcess stdout/stderr pipes reliably.
// Its Module._compile implementation also ignores injected source prefixes, so execute through
// AsyncFunction and pass controlled globals explicitly instead.
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
const userFunction = new AsyncFunction(
  'exports',
  'require',
  'module',
  '__filename',
  '__dirname',
  'console',
  'process',
  code
)
userModule.exports = userFunction(
  userModule.exports,
  userModule.require.bind(userModule),
  userModule,
  codePath,
  path.dirname(codePath),
  userConsole,
  userProcess
)

function reportCompletion(exitCode) {
  // HarmonyOS utilityProcess reliably signals completion but drops stdio and additional message
  // fields. Persist the bounded result inside the app sandbox and use parentPort only as a signal.
  fs.writeFileSync(resultPath, JSON.stringify({
    exitCode,
    stdout: Buffer.concat(capturedOutput.stdout.chunks).toString('base64'),
    stderr: Buffer.concat(capturedOutput.stderr.chunks).toString('base64'),
    stdoutBytes: capturedOutput.stdout.bytes,
    stderrBytes: capturedOutput.stderr.bytes,
    stdoutCapped: capturedOutput.stdout.capped,
    stderrCapped: capturedOutput.stderr.capped,
  }), 'utf8')
  process.parentPort.postMessage({ type: 'chatbox-exec-complete', exitCode })
}

function waitForUserWorkToSettle(exitCode) {
  let idlePasses = 0
  const poll = () => {
    const userHandles = process._getActiveHandles().filter((handle) => !baselineHandles.has(handle))
    const activeRequests = process._getActiveRequests()
    if (userHandles.length === 0 && activeRequests.length === 0) idlePasses += 1
    else idlePasses = 0

    if (idlePasses >= 3) reportCompletion(exitCode)
    else setTimeout(poll, 10)
  }
  poll()
}

Promise.resolve(userModule.exports).then(
  () => waitForUserWorkToSettle(process.exitCode || 0),
  (error) => {
    userConsole.error(error && error.stack ? error.stack : error)
    waitForUserWorkToSettle(1)
  }
)
`

async function ensureHarmonyUtilityRunner(): Promise<string> {
  const runtimeDir = path.join(app.getPath('userData'), 'KidChatSandbox-sandbox', 'runtime')
  mkdirSync(runtimeDir, { recursive: true })
  const runnerPath = path.join(runtimeDir, 'harmony-node-runner.cjs')
  await fsWriteFile(runnerPath, HARMONY_UTILITY_RUNNER_SOURCE, 'utf-8')
  return runnerPath
}

async function execHarmonyNodeCode(params: {
  code: string
  cwd?: string
  timeout: number
  session: SandboxSession
  operationId: string
  startedAt: number
  toolCallId?: string
}): Promise<ExecResult> {
  const cwd = params.cwd ?? process.cwd()
  const runnerPath = await ensureHarmonyUtilityRunner()
  const codePath = path.join(cwd, `.chatbox-exec-${randomUUID()}.cjs`)
  const resultPath = `${codePath}.result.json`
  await fsWriteFile(codePath, params.code, 'utf-8')

  const cacheDir = path.join(cwd, '.cache')
  mkdirSync(cacheDir, { recursive: true })
  // Unlike the desktop path, HarmonyOS has no OS sandbox wrapping the child, so the
  // HOME/TMPDIR redirect is the only thing steering tools away from the app's real
  // directories. Keep it.
  const env = Object.fromEntries(
    Object.entries({
      ...process.env,
      HOME: cwd,
      TMPDIR: cwd,
      TMP: cwd,
      TEMP: cwd,
      XDG_CACHE_HOME: cacheDir,
    }).filter((entry): entry is [string, string] => entry[1] !== undefined)
  )
  const MAX_BUFFER_BYTES = 10 * 1024 * 1024

  return await new Promise((resolve) => {
    const stdoutChunks: string[] = []
    const stderrChunks: string[] = []
    const stdoutDecoder = new StringDecoder('utf8')
    const stderrDecoder = new StringDecoder('utf8')
    let stdoutBytes = 0
    let stderrBytes = 0
    let stdoutCapped = false
    let stderrCapped = false
    let timedOut = false
    let settled = false
    let completedExitCode: number | undefined
    let child: UtilityProcess | undefined

    const finish = (code: number) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      rmSync(codePath, { force: true })
      rmSync(resultPath, { force: true })

      stdoutChunks.push(stdoutDecoder.end())
      stderrChunks.push(stderrDecoder.end())
      let stdout = tailTruncate(stdoutChunks.join(''))
      let stderr = tailTruncate(stripCodesignNoise(stderrChunks.join('')))
      const exitCode = timedOut ? 124 : (completedExitCode ?? code)
      if (stdoutCapped) stdout += `\n[Output truncated: exceeded ${MAX_BUFFER_BYTES / 1024 / 1024}MB buffer limit]`
      if (stderrCapped) stderr += `\n[Stderr truncated: exceeded ${MAX_BUFFER_BYTES / 1024 / 1024}MB buffer limit]`
      if (timedOut) stderr += `\n[Process timed out after ${params.timeout}ms]`

      const finishLog = buildOperationFinishLog({
        operationId: params.operationId,
        success: exitCode === 0,
        exitCode,
        durationMs: Date.now() - params.startedAt,
        timedOut,
        stdout,
        stderr,
        stdoutBytes,
        stderrBytes,
      })
      if (exitCode === 0) log.info(finishLog)
      else log.warn(finishLog)
      resolve({ stdout, stderr, exitCode })
    }

    const timer = setTimeout(() => {
      timedOut = true
      child?.kill()
    }, params.timeout)

    try {
      child = utilityProcess.fork(runnerPath, [codePath, resultPath], {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        serviceName: 'Chatbox Code Execution',
      })
      const cancelAfterRegistration = trackRunningUtility(params.session, child, params.toolCallId)

      // Drain the platform pipes to avoid backpressure, but receive user output over parentPort.
      // HarmonyOS Electron currently exposes these streams without delivering their data events.
      child.stdout?.resume()
      child.stderr?.resume()
      child.on('error', (type, location, report) => {
        const message = `${type}${location ? ` at ${location}` : ''}${report ? `\n${report}` : ''}`
        stderrBytes += Buffer.byteLength(message)
        if (!stderrCapped) {
          if (stderrBytes > MAX_BUFFER_BYTES) stderrCapped = true
          else stderrChunks.push(message)
        }
      })
      child.on('message', (message) => {
        if (typeof message !== 'object' || message === null) return
        const utilityMessage = message as {
          type?: unknown
          exitCode?: unknown
        }
        if (utilityMessage.type === 'chatbox-exec-complete' && typeof utilityMessage.exitCode === 'number') {
          try {
            const result = JSON.parse(readFileSync(resultPath, 'utf8')) as {
              stdout?: unknown
              stderr?: unknown
              stdoutBytes?: unknown
              stderrBytes?: unknown
              stdoutCapped?: unknown
              stderrCapped?: unknown
            }
            if (typeof result.stdout === 'string') {
              stdoutChunks.push(stdoutDecoder.write(Buffer.from(result.stdout, 'base64')))
            }
            if (typeof result.stderr === 'string') {
              stderrChunks.push(stderrDecoder.write(Buffer.from(result.stderr, 'base64')))
            }
            if (typeof result.stdoutBytes === 'number') stdoutBytes += result.stdoutBytes
            if (typeof result.stderrBytes === 'number') stderrBytes += result.stderrBytes
            if (result.stdoutCapped === true) stdoutCapped = true
            if (result.stderrCapped === true) stderrCapped = true
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            stderrChunks.push(message)
            stderrBytes += Buffer.byteLength(message)
          }
          completedExitCode = utilityMessage.exitCode
          child?.kill()
        }
      })
      child.on('exit', finish)
      if (cancelAfterRegistration) child.kill()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      stderrChunks.push(message)
      stderrBytes += Buffer.byteLength(message)
      finish(1)
    }
  })
}

/**
 * Execute agent code inside the sandbox. The program is fed to the child via stdin (see
 * {@link buildSandboxStdinScript}), so the user's bytes never touch a host shell command line —
 * there is no shell escaping and no base64 round-trip.
 *
 * macOS/Linux: the spawn argv comes from SandboxManager.wrapWithSandboxArgv() and runs with
 * {shell:false}, applying SRT confinement. Windows uses MXC ProcessContainer.
 * HarmonyOS initialization is disabled until an enforceable backend is available.
 */
export async function execCode(params: {
  commandIdentity?: string
  code: string
  language: SandboxExecLanguage
  timeout?: number
  cwd?: string
  sessionId?: string
  toolCallId?: string
  outputFilePath?: string
  /** Internal main-process field; IPC accepts only a consumed file-access token. */
  fileAccess?: FileAccessCapability
  maxOutputBytes?: number
  fileAccesses?: FileAccessCapability[]
  approvalSource?: import('../../shared/types/user-exec').UserExecApprovalSource
  /** Set by the command entry point after validating its original project cwd. */
  stageApprovedProjectFile?: boolean
  /** Set by the structured Windows search and listing tools. */
  ripgrepExecutable?: string
}): Promise<ExecResult> {
  const session = getSession(params.sessionId)
  if (
    params.maxOutputBytes !== undefined &&
    (!Number.isSafeInteger(params.maxOutputBytes) ||
      params.maxOutputBytes < 1 ||
      params.maxOutputBytes > 64 * 1024 * 1024)
  )
    throw new Error('Output limit must be a positive integer no larger than 64 MB')
  if (!session || session.state !== 'initialized') {
    throw new Error('Sandbox not initialized. Call initSandbox first.')
  }
  const isWindows = process.platform === 'win32'
  const legacyWindows = isWindows && effectiveSandboxBackend() === 'legacy'
  if (!isWindows && session.workingDirectory)
    session.sandboxConfig = buildConfig(
      session.workingDirectory,
      session.userWriteGrants,
      [params.fileAccess, ...(params.fileAccesses ?? [])].filter(
        (grant): grant is FileAccessCapability => grant !== undefined
      ),
      session.temporaryDirectory ?? undefined
    )
  if (isWindows && !legacyWindows && params.language === 'bash')
    return {
      stdout: '',
      stderr:
        'Bash/WSL execution is unavailable under the Windows MXC policy because its host IPC requirements cannot be safely confined. Use PowerShell or Node.js.',
      exitCode: 127,
      errorCode: SANDBOX_EXEC_ERROR_CODES.BASH_NOT_AVAILABLE,
      launchFailed: true,
    }
  const cwd = params.cwd ?? session.workingDirectory ?? undefined
  let authorization: ReturnType<typeof describeCommandAuthorization> | undefined
  if (params.commandIdentity !== undefined) {
    if (!cwd) throw new Error('Command authorization requires a working directory')
    authorization = describeCommandAuthorization({
      command: params.code, cwd, shell: params.language, executionMode: 'work-mode',
    })
    if (authorization.identity !== params.commandIdentity)
      throw new Error('Command authorization context changed. Review the command in its current execution mode and policy.')
  }
  const powerShellPlan = isWindows && params.language === 'powershell' && cwd ? classifyPowerShell(params.code, cwd) : undefined
  if (powerShellPlan) {
    if (powerShellPlan.failed) throw new Error('PowerShell planning failed; the command was not attempted')
    if (powerShellPlan.destructive)
      throw new Error(
        'Use delete_files for explicitly requested deletions. PowerShell deletion commands require the dedicated deletion approval path.'
      )
  }
  const timeout = params.timeout ?? 30_000
  const operationId = createOperationId()
  const startedAt = Date.now()

  log.info(
    buildOperationStartLog({
      operationId,
      kind: 'sandbox_exec_code',
      executionMode: legacyWindows ? 'legacy' : 'sandbox',
      approvalSource: params.approvalSource ?? 'workspace',
      approvalScope: params.fileAccess?.path ?? cwd,
      sessionId: params.sessionId,
      toolCallId: params.toolCallId,
      cwd,
      timeoutMs: timeout,
      language: params.language,
      code: params.code,
    })
  )

  const unavailableResult = (stderr: string, errorCode: SandboxExecErrorCode): ExecResult => {
    log.warn(
      buildOperationFinishLog({
        operationId,
        success: false,
        exitCode: 127,
        durationMs: Date.now() - startedAt,
        stdout: '',
        stderr,
      })
    )
    return { stdout: '', stderr, exitCode: 127, errorCode, ...(legacyWindows ? { sandboxed: false } : {}) }
  }

  if (isHarmonyBuild()) {
    if (params.language !== 'node') {
      return unavailableResult(
        'HarmonyOS code execution currently supports Node.js only. Use the node language on this platform.',
        params.language === 'powershell'
          ? SANDBOX_EXEC_ERROR_CODES.POWERSHELL_NOT_AVAILABLE
          : SANDBOX_EXEC_ERROR_CODES.BASH_NOT_AVAILABLE
      )
    }
    return await execHarmonyNodeCode({
      code: params.code,
      cwd: params.cwd ?? session.workingDirectory ?? undefined,
      timeout,
      session,
      operationId,
      startedAt,
      toolCallId: params.toolCallId,
    })
  }

  // Session env overrides. On the SRT platforms (macOS/Linux) HOME stays the user's real
  // home (matching Codex/Claude Code): confinement never depended on it — SRT bakes deny
  // rules from the main process's os.homedir(), reads are default-allowed minus
  // TASK_SANDBOX_DENY_READ_PATHS, and writes outside allowWrite are denied regardless of
  // what HOME says. Rewriting HOME to the working directory silently hid every $HOME-based
  // user config (git identity, line endings, mirrors…) and let repo-root files (.gitconfig,
  // .ssh/config) masquerade as the user's global config. Cache/npm redirects below keep
  // $HOME itself write-free.
  const envOverrides: NodeJS.ProcessEnv = {}
  const approvedCommand = params.approvalSource === 'user' || params.approvalSource === 'persistent' ||
    params.approvalSource === 'workspace'
  const scopedAccess = [...(params.fileAccess ? [params.fileAccess] : []), ...(params.fileAccesses ?? [])]
  if (isWindows && !legacyWindows) {
    try {
      for (const capability of scopedAccess) validateMxcFileWrite(capability)
    } catch (error) {
      log.warn('MXC scoped file validation failed', error)
      return {
        stdout: '',
        stderr: 'Could not revalidate the approved file. Review the resource and current policy before trying again.',
        exitCode: 1,
        errorCode: SANDBOX_EXEC_ERROR_CODES.CONFINEMENT_SCOPE_REFUSED,
        policyRefused: true,
      }
    }
  }
  const implicitProjectEdit = params.stageApprovedProjectFile && authorization?.projectEdit && cwd && approvedCommand &&
    session.workingDirectoryGrant &&
    path.relative(session.workingDirectoryGrant.canonicalRoot, authorization.canonicalCwd) === '' &&
    path.relative(authorization.canonicalCwd, cwd) === '' &&
    session.temporaryDirectory && path.relative(session.temporaryDirectory, cwd) !== ''
      ? authorization.projectEdit : undefined
  let projectEdit = isWindows && !legacyWindows && params.language === 'powershell' && cwd && scopedAccess.length
    ? scopedProjectEdit(path.resolve(cwd), scopedAccess)
    : implicitProjectEdit
  if (isWindows && !legacyWindows && params.language === 'powershell' && cwd &&
      !projectEdit && scopedAccess.length === 1 && !powerShellPlan?.unknown && powerShellPlan?.operations.length === 1) {
    const grant = scopedAccess[0]
    const operation = powerShellPlan.operations[0]
    if (grant.access === 'read' && operation.operation === 'read' &&
        !path.relative(grant.canonicalPath, operation.path) && !pathContains(cwd, grant.canonicalPath))
      projectEdit = outsideFileProjectEdit(cwd, grant)
  }
  const nodeFile = params.language === 'node' && scopedAccess.length === 1 && scopedAccess[0].resourceType === 'file'
    ? scopedAccess[0] : undefined
  if (isWindows && !legacyWindows && !params.stageApprovedProjectFile && (!scopedAccess.length || nodeFile) &&
      cwd && session.workingDirectoryGrant && !path.relative(session.workingDirectoryGrant.root, cwd) &&
      (params.language !== 'powershell' || resolveWindowsPowerShell() !== null)) {
    const validation = await validateSessionWritePath(session, cwd)
    if (validation.valid && validation.canonicalTarget === session.workingDirectoryGrant.canonicalRoot) {
      const project = validation.canonicalTarget
      if (nodeFile) {
        projectEdit = scopedProjectEdit(project, [nodeFile])
        if (!projectEdit && !pathContains(project, nodeFile.canonicalPath))
          projectEdit = outsideFileProjectEdit(project, nodeFile)
      } else {
        projectEdit = powerShellPlan && !powerShellPlan.unknown
          ? reviewedProjectEdit(params.code, project, powerShellPlan)
          : scopedProjectEdit(project, [describeFileAccess(project, 'write', true)])
      }
    }
  }
  if (projectEdit && cwd) {
    session.mxcWorkspaceSession ??= randomUUID()
    const powerShellWithNode = params.language === 'powershell' && powerShellPlan?.usesBundledNode === true
    const result = await runMxc({
      argv: [],
      script: powerShellWithNode
        ? buildPowerShellStdinScript(params.code, undefined, true)
        : buildSandboxStdinScript(params.code, params.language, process.execPath, false),
      cwd,
      readPaths: [],
      writePaths: [],
      denyPaths: [path.dirname(mxcRunnerPath()), ...protectedApplicationPaths()],
      env: {},
      timeout,
      maxOutputBytes: params.maxOutputBytes,
      projectEdit: {
        ...projectEdit,
        session: session.mxcWorkspaceSession,
        ...(params.language === 'node' || powerShellWithNode ? { nodeExecutable: process.execPath } : {}),
        ...(powerShellWithNode ? { powerShellWithNode } : {}),
        ...(params.ripgrepExecutable ? { ripgrepExecutable: params.ripgrepExecutable } : {}),
      },
      onChild: (child) => {
        if (trackRunningChild(session, child, params.toolCallId)) terminateTrackedChild(child)
      },
    })
    return captureMxcOutput({ ...result, cwd }, params.outputFilePath)
  }
  if (session.workingDirectory) {
    const cacheDir = path.join(session.temporaryDirectory ?? session.workingDirectory, '.cache')
    mkdirSync(cacheDir, { recursive: true })
    envOverrides.XDG_CACHE_HOME = cacheDir
    // npm's cache defaults to ~/.npm, which is not writable under SRT now that HOME is
    // real; redirect it so `npm install` keeps working inside the sandbox.
    envOverrides.npm_config_cache = path.join(cacheDir, 'npm')
    const isolatedTemp = session.temporaryDirectory ?? path.join(session.workingDirectory, '.kid-chat', 'tmp')
    mkdirSync(isolatedTemp, { recursive: true })
    envOverrides.HOME = session.workingDirectory
    envOverrides.TMPDIR = envOverrides.TMP = envOverrides.TEMP = isolatedTemp
    envOverrides.GIT_CONFIG_NOSYSTEM = '1'
    envOverrides.GIT_CONFIG_GLOBAL = path.join(session.workingDirectory, '.kid-chat', 'gitconfig')
    if (isWindows) {
      const systemPaths = mxcSystemPaths()
      envOverrides.LOCALAPPDATA = systemPaths.localAppData
      envOverrides.APPDATA = systemPaths.roamingAppData
      // Windows known-folder APIs expand USERPROFILE, not just LOCALAPPDATA.
      // Cwd and private TEMP remain independent of the real Windows profile.
      envOverrides.USERPROFILE = envOverrides.HOME = systemPaths.userProfile
    }
  }

  // Resolve the program that reads the code from stdin.
  let cmd: string
  let args: string[]
  if (params.language === 'node') {
    // The bundled Electron binary runs as Node via ELECTRON_RUN_AS_NODE; with no script arg and
    // piped (non-TTY) stdin it executes the piped program.
    cmd = process.execPath
    args = []
    envOverrides.ELECTRON_RUN_AS_NODE = '1'
  } else if (params.language === 'powershell') {
    if (!isWindows) {
      return unavailableResult(
        'PowerShell code execution is only available on Windows. Use Node.js or Bash on this platform.',
        SANDBOX_EXEC_ERROR_CODES.POWERSHELL_NOT_AVAILABLE
      )
    }
    const powershell = resolveWindowsPowerShell()
    if (!powershell) {
      return unavailableResult(
        'PowerShell is not available on this Windows host. Install PowerShell 7 or enable Windows PowerShell, or use Node.js.',
        SANDBOX_EXEC_ERROR_CODES.POWERSHELL_NOT_AVAILABLE
      )
    }
    cmd = powershell.cmd
    args = powershell.args
  } else if (isWindows) {
    // Native Windows has no bash; use Git Bash / WSL if present.
    const bash = resolveWindowsBash()
    if (!bash) {
      const stderr = 'bash is not available on this Windows host. Install Git Bash or enable WSL, or use node.'
      return unavailableResult(stderr, SANDBOX_EXEC_ERROR_CODES.BASH_NOT_AVAILABLE)
    }
    cmd = bash.cmd
    args = bash.args
  } else {
    cmd = 'bash'
    args = []
  }

  if (isWindows && !legacyWindows) {
    if (!cwd) throw new Error('MXC requires an authorized working directory')
    const validation = await validateSessionWritePath(session, cwd)
    if (!validation.valid)
      return unavailableResult(
        validation.error ?? 'Unauthorized working directory',
        SANDBOX_EXEC_ERROR_CODES.SANDBOX_UNAVAILABLE
      )
    const roots = [session.workingDirectoryGrant, ...session.userWriteGrants].filter(
      (grant): grant is WritePathGrant => grant !== null
    )
    const writes = roots.flatMap((grant) => [grant.root, grant.canonicalRoot])
    const policy = readWindowsManagedWorkPolicy()
    const systemPaths = mxcSystemPaths()
    envOverrides.SystemRoot = envOverrides.WINDIR = systemPaths.systemRoot
    envOverrides.SystemDrive = systemPaths.systemDrive
    envOverrides.ProgramFiles = systemPaths.programFiles
    envOverrides.LOCALAPPDATA = systemPaths.localAppData
    const runtimeRoots = [
      systemPaths.systemRoot,
      systemPaths.programFiles,
      path.dirname(process.execPath),
      getRipgrepBinaryPath(),
      ...policy.runtimeReadPaths,
    ]
    const deniedPaths = roots.flatMap((grant) =>
      [...TASK_SANDBOX_DENY_WRITE_PATHS, ...TASK_SANDBOX_PROTECTED_GIT_METADATA_PATHS].map((name) =>
        path.join(grant.root, name)
      )
    )
    const result = await runMxc({
      argv: [cmd, ...args],
      script: buildSandboxStdinScript(params.code, params.language, process.execPath, false, true, envOverrides.TEMP),
      cwd,
      readPaths: [
        ...runtimeRoots,
        ...deniedPaths,
        ...[params.fileAccess, ...(params.fileAccesses ?? [])].flatMap((grant) =>
          grant?.access === 'read' ? [grant.canonicalPath] : []
        ),
      ],
      writePaths: [
        ...writes,
        ...[params.fileAccess, ...(params.fileAccesses ?? [])].flatMap((grant) =>
          grant?.access === 'write' ? [grant.canonicalPath] : []
        ),
      ],
      denyPaths: [path.dirname(mxcRunnerPath()), ...protectedApplicationPaths()],
      maxOutputBytes: params.maxOutputBytes,
      reviewedIdentities: Object.assign({}, ...[params.fileAccess, ...(params.fileAccesses ?? [])].flatMap((grant) =>
        grant ? [grant.directoryIdentities, ...(grant.fileIdentity ? [{ [grant.canonicalPath.replaceAll('\\', '/').toLowerCase()]: grant.fileIdentity }] : [])] : []
      )),
      env: { ...sanitizedWorkEnvironment(process.env), ...envOverrides } as Record<string, string>,
      timeout,
      onChild: (child) => {
        if (trackRunningChild(session, child, params.toolCallId)) terminateTrackedChild(child)
      },
    })
    return captureMxcOutput(result, params.outputFilePath)
  }
  // macOS/Linux keep the existing native sandbox backend.
  let spawnCmd: string
  let spawnArgs: string[]
  let spawnEnv: NodeJS.ProcessEnv
  if (isWindows) {
    spawnCmd = cmd
    spawnArgs = args
    spawnEnv = { ...sanitizedWorkEnvironment(process.env), ...envOverrides }
  } else {
    const mgr = globalSandboxManager
    if (!mgr) {
      throw new Error('Sandbox not initialized. Call initSandbox first.')
    }
    // Per-session config is passed as customConfig so each session's allowWrite is respected.
    const customConfig = session.sandboxConfig
    const innerCommand = [cmd, ...args].map((token) => shellQuote(token)).join(' ')
    const { argv, env: wrappedEnv } = await mgr.wrapWithSandboxArgv(innerCommand, undefined, customConfig ?? undefined)
    spawnCmd = argv[0]
    spawnArgs = argv.slice(1)
    // On macOS/Linux wrappedEnv is process.env with proxy vars baked in; layer overrides on top.
    spawnEnv = { ...sanitizedWorkEnvironment(wrappedEnv), ...envOverrides }
    // GUI-launched Electron inherits launchd's minimal PATH (missing /opt/homebrew/bin,
    // ~/.local/bin, version-manager shims, …), so user-installed commands would not resolve.
    const loginShellPath = await getLoginShellPath()
    if (loginShellPath) spawnEnv.PATH = loginShellPath
  }

  // Windows Bash (especially WSL) must keep resolving `node` from its own PATH; a Windows
  // process.execPath is not executable inside WSL. PowerShell reads its script directly.
  // macOS/Linux Bash needs the bundled-node shim.
  const script = buildSandboxStdinScript(params.code, params.language, process.execPath, !isWindows, isWindows)
  const MAX_BUFFER_BYTES = params.outputFilePath ? 6_000 : (params.maxOutputBytes ?? 10 * 1024 * 1024)
  const outputCapture = params.outputFilePath ? createCommandOutputCapture(params.outputFilePath) : undefined

  return new Promise((resolve, reject) => {
    const stdoutChunks: string[] = []
    const stderrChunks: string[] = []
    const stdoutDecoder = new StringDecoder('utf8')
    const stderrDecoder = new StringDecoder('utf8')
    let stdoutBytes = 0
    let stderrBytes = 0
    let stdoutCapped = false
    let stderrCapped = false
    let outputLimitExceeded = false

    const child = spawn(spawnCmd, spawnArgs, {
      cwd,
      env: spawnEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true,
      // POSIX needs its own process group so we can signal the whole tree via -pid.
      // On Windows the tree is killed via taskkill /T, so detaching is unnecessary.
      detached: !isWindows,
    })
    const cancelAfterRegistration = trackRunningChild(session, child, params.toolCallId)

    let timedOut = false
    let settled = false
    const timer = setTimeout(() => {
      timedOut = true
      killProcessTree(child, 'SIGTERM')
      setTimeout(() => killProcessTree(child, 'SIGKILL'), 3_000)
    }, timeout)

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.byteLength
      if (outputCapture && !outputCapture.append('stdout', chunk)) {
        child.stdout.pause()
        outputCapture.onDrain(() => child.stdout.resume())
      }
      if (outputCapture?.isLimitExceeded() && !outputLimitExceeded) {
        outputLimitExceeded = true
        terminateTrackedChild(child)
      }
      if (!stdoutCapped) {
        const remaining = MAX_BUFFER_BYTES - (stdoutBytes - chunk.byteLength)
        if (remaining > 0) stdoutChunks.push(stdoutDecoder.write(chunk.slice(0, remaining)))
        if (stdoutBytes > MAX_BUFFER_BYTES) stdoutCapped = true
      }
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderrBytes += chunk.byteLength
      if (outputCapture && !outputCapture.append('stderr', chunk)) {
        child.stderr.pause()
        outputCapture.onDrain(() => child.stderr.resume())
      }
      if (outputCapture?.isLimitExceeded() && !outputLimitExceeded) {
        outputLimitExceeded = true
        terminateTrackedChild(child)
      }
      if (!stderrCapped) {
        const remaining = MAX_BUFFER_BYTES - (stderrBytes - chunk.byteLength)
        if (remaining > 0) stderrChunks.push(stderrDecoder.write(chunk.slice(0, remaining)))
        if (stderrBytes > MAX_BUFFER_BYTES) stderrCapped = true
      }
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      if (settled) return
      settled = true
      void (async () => {
        await outputCapture?.finish()
        log.warn(
          buildOperationFinishLog({
            operationId,
            success: false,
            exitCode: null,
            durationMs: Date.now() - startedAt,
            stdout: stdoutChunks.join('') + stdoutDecoder.end(),
            stderr: err.message,
            stdoutBytes,
            stderrBytes,
          })
        )
        reject(err)
      })()
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (settled) return
      settled = true
      void (async () => {
        const outputFile = await outputCapture?.finish()
        const captureFailed = outputCapture?.isFailed() === true
        let stdout = tailTruncate(stdoutChunks.join('') + stdoutDecoder.end())
        let stderr = tailTruncate(stripCodesignNoise(stderrChunks.join('') + stderrDecoder.end()))
        const exitCode = timedOut ? 124 : outputLimitExceeded ? 1 : (code ?? 1)
        if (stdoutCapped) {
          stdout +=
            params.outputFilePath && !captureFailed
              ? '\n[Inline stdout preview truncated; see full output file]'
              : `\n[Output truncated: exceeded ${MAX_BUFFER_BYTES / 1024 / 1024}MB buffer limit]`
        }
        if (stderrCapped) {
          stderr +=
            params.outputFilePath && !captureFailed
              ? '\n[Inline stderr preview truncated; see full output file]'
              : `\n[Stderr truncated: exceeded ${MAX_BUFFER_BYTES / 1024 / 1024}MB buffer limit]`
        }
        if (captureFailed) stderr += `\n${COMMAND_OUTPUT_CAPTURE_FAILED_MESSAGE}`
        if (timedOut) stderr += `\n[Process timed out after ${timeout}ms]`
        if (outputLimitExceeded) stderr += '\n[Command terminated: output exceeded the 10MB capture limit]'
        const finishLog = buildOperationFinishLog({
          operationId,
          success: exitCode === 0,
          exitCode,
          durationMs: Date.now() - startedAt,
          timedOut,
          stdout,
          stderr,
          stdoutBytes,
          stderrBytes,
        })
        if (exitCode === 0) log.info(finishLog)
        else log.warn(finishLog)
        resolve({
          stdout,
          stderr,
          exitCode,
          ...(legacyWindows ? { sandboxed: false } : {}),
          ...(outputFile ? { outputFile } : {}),
        })
      })()
    })

    // Feed the program via stdin only after cancellation listeners are ready: node executes
    // the piped script; bash runs the piped commands.
    child.stdin.on('error', () => {})
    if (cancelAfterRegistration) {
      terminateTrackedChild(child)
    } else {
      child.stdin.write(script)
      child.stdin.end()
    }
  })
}

const SANDBOX_DENIAL_PATTERNS = [
  /operation not permitted/i,
  /permission denied/i,
  /read-only file system/i,
  /\bEACCES\b/i,
  /\bEPERM\b/i,
  /\bEROFS\b/i,
]

/** Execute one model-facing shell command under confinement and retain failed-call identity for an optional retry. */
export async function runSandboxCommand(params: {
  commandIdentity?: string
  command: string
  shell: 'bash' | 'powershell'
  workdir?: string
  timeout?: number
  sessionId?: string
  toolCallId: string
  fileAccesses?: FileAccessCapability[]
  approvalSource?: import('../../shared/types/user-exec').UserExecApprovalSource
}): Promise<import('../../shared/sandbox-provider').SandboxRunCommandResult> {
  const session = getSession(params.sessionId)
  if (!session || session.state !== 'initialized' || !session.workingDirectory) {
    throw new Error('Sandbox not initialized. Call initSandbox first.')
  }
  if (!params.sessionId) throw new Error('Session ID is required for run_command')
  if (params.shell !== 'bash' && !(process.platform === 'win32' && params.shell === 'powershell')) {
    throw new Error('Sandbox command shell does not match the platform')
  }

  const defaultCwd = session.userWriteGrants[0]?.root ?? session.workingDirectory
  const cwd = params.workdir ? path.resolve(defaultCwd, normalizeWindowsShellPath(params.workdir)) : defaultCwd
  const cwdValidation = await validateSessionWritePath(session, cwd)
  if (!cwdValidation.valid || !existsSync(cwd) || !statSync(cwd).isDirectory()) {
    return {
      stdout: '',
      stderr: cwdValidation.error ?? 'Working directory does not exist or is not an authorized directory',
      exitCode: 1,
      cwd,
      sandboxed: !(process.platform === 'win32' && effectiveSandboxBackend() === 'legacy'),
    }
  }

  const result = await execCode({
    code: params.command,
    commandIdentity: params.commandIdentity,
    language: params.shell,
    timeout: params.timeout,
    cwd,
    sessionId: params.sessionId,
    toolCallId: params.toolCallId,
    outputFilePath: createCommandOutputCapturePath(params.toolCallId),
    fileAccesses: params.fileAccesses,
    approvalSource: params.approvalSource,
    stageApprovedProjectFile: true,
  })
  const denied =
    result.policyRefused === true || (result.sandboxed !== false &&
    result.exitCode !== 0 &&
    SANDBOX_DENIAL_PATTERNS.some((pattern) => pattern.test(result.stderr)))
  const retryOf =
    result.launchFailed === true && !result.policyRefused
      ? recordFailedSandboxCommand({
          sessionId: params.sessionId,
          toolCallId: params.toolCallId,
          command: params.command,
          cwd,
          canonicalCwd: cwdValidation.canonicalTarget ?? cwd,
          shell: params.shell,
        })
      : undefined
  return {
    ...result,
    cwd,
    executionMode: result.sandboxed === false ? 'legacy' : 'sandbox',
    sandboxed: result.sandboxed ?? true,
    ...(retryOf ? { retryOf } : {}),
    sandbox: { denied, ...(denied ? { confidence: result.policyRefused ? 'high' as const : 'heuristic' as const } : {}) },
  }
}

export function killRunningCommand(sessionId?: string, toolCallId?: string): { killed: boolean } {
  const session = getSession(sessionId)
  if (!session) return { killed: false }

  const utilities = toolCallId
    ? [session.runningUtilitiesByToolCallId.get(toolCallId)].filter(
        (child): child is UtilityProcess => child !== undefined
      )
    : [...session.runningUtilities]
  const children = toolCallId
    ? [session.runningChildrenByToolCallId.get(toolCallId)].filter(
        (child): child is ChildProcess => child !== undefined
      )
    : [...session.runningChildren]

  if (toolCallId && utilities.length === 0 && children.length === 0) {
    // Cancellation can arrive while execCode is still preparing the sandbox wrapper.
    // Remember it so a child registered moments later is terminated immediately.
    session.pendingCancelledToolCallIds.add(toolCallId)
  }

  let killed = false
  for (const utility of utilities) {
    killed = utility.kill() || killed
  }
  for (const child of children) {
    if (child.killed) continue
    terminateTrackedChild(child)
    killed = true
  }
  if (killed) {
    log.info(
      `Killed running sandbox command${toolCallId ? ` ${toolCallId}` : ''} for session ${sessionId || DEFAULT_SESSION}`
    )
  }
  return { killed }
}

// ─── File operations ─────────────────────────────────────────────────

function operationError(result: ExecResult, fallback: string): Pick<SandboxOperationResult, 'error' | 'errorCode'> {
  return {
    error: result.stderr || result.stdout || fallback,
    ...(result.errorCode ? { errorCode: result.errorCode } : {}),
  }
}

const SANDBOX_READ_DEFAULT_LINES = 500
const SANDBOX_READ_MAX_LINES = 2000
const SANDBOX_MAX_LINE_LENGTH = 2000
const SANDBOX_LIST_MAX_ENTRIES = 200

export async function readFile(
  filePath: string,
  sessionId?: string,
  options?: { offset?: number; limit?: number }
): Promise<SandboxReadResult> {
  try {
    const startLine = Math.max(1, Math.floor(options?.offset ?? 1))
    const limit = Math.min(
      SANDBOX_READ_MAX_LINES,
      Math.max(1, Math.floor(options?.limit ?? SANDBOX_READ_DEFAULT_LINES))
    )
    const result = await execCode({
      language: 'node',
      sessionId,
      timeout: 10_000,
      code: buildSandboxReadScript({
        filePath,
        startLine,
        limit,
        maxLineLength: SANDBOX_MAX_LINE_LENGTH,
      }),
    })
    if (result.exitCode !== 0) {
      return { success: false, ...operationError(result, `Exit code ${result.exitCode}`) }
    }
    const output = JSON.parse(result.stdout) as {
      content: string
      startLine: number
      endLine: number
      totalLines: number
      truncatedLineCount?: number
    }
    return { success: true, ...output }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export async function writeFile(
  filePath: string,
  content: string,
  sessionId?: string
): Promise<{ success: boolean; error?: string }> {
  const session = getSession(sessionId)
  if (!session?.workingDirectory) {
    return { success: false, error: 'Sandbox not initialized' }
  }
  try {
    // Write directly via fs to avoid ARG_MAX limits with shell commands.
    // Relative paths resolve inside the session temp directory. Absolute paths are accepted
    // only when they are inside a user-granted working directory.
    const normalizedPath = normalizeWindowsShellPath(filePath)
    const resolved = path.isAbsolute(normalizedPath)
      ? path.resolve(normalizedPath)
      : path.resolve(session.workingDirectory, normalizedPath)
    const validation = await validateSessionWritePath(session, resolved)
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }
    {
      const result = await execCode({
        sessionId,
        language: 'node',
        code: `const fs=require('fs'),path=require('path');const file=${sandboxFilePathExpression(resolved)};fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,${JSON.stringify(content)},'utf8');`,
      })
      return result.exitCode === 0 ? { success: true } : { success: false, error: result.stderr }
    }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export async function editFile(
  filePath: string,
  input: Omit<FileEditRequest, 'filePath'>,
  sessionId?: string
): Promise<FileEditResult> {
  try {
    const session = getSession(sessionId)
    if (!session?.workingDirectory) {
      return fileEditError('SANDBOX_UNAVAILABLE')
    }
    const normalizedPath = normalizeWindowsShellPath(filePath)
    const resolved = path.isAbsolute(normalizedPath)
      ? path.resolve(normalizedPath)
      : path.resolve(session.workingDirectory, normalizedPath)
    const validation = await validateSessionWritePath(session, resolved)
    if (!validation.valid) {
      return fileEditError('PATH_REJECTED')
    }
    {
      const edits =
        input.edits ??
        (input.search !== undefined && input.replace !== undefined
          ? [{ search: input.search, replace: input.replace }]
          : [])
      const result = await execCode({
        sessionId,
        language: 'node',
        code: `
const fs=require('fs'),crypto=require('crypto');const file=${sandboxFilePathExpression(resolved)};
const fd=fs.openSync(file,'r');const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size>${MAX_EDIT_FILE_BYTES})throw new Error('File is not an editable regular file');
const buffer=Buffer.alloc(${MAX_EDIT_FILE_BYTES + 1});let size=0;while(size<buffer.length){const n=fs.readSync(fd,buffer,size,buffer.length-size,null);if(!n)break;size+=n;}fs.closeSync(fd);
if(size>${MAX_EDIT_FILE_BYTES})throw new Error('File exceeds edit limit');const before=buffer.toString('utf8',0,size),version=crypto.createHash('sha256').update(before).digest('hex');
const expected=${JSON.stringify(input.expectedVersion ?? null)}, apply=(${applyTextEdits.toString()});
const result=expected&&expected!==version?{success:false,errorCode:'STALE_CONTENT',error:'The file changed after review'}:apply(before,${JSON.stringify(edits)});
if(!result.success)console.log(JSON.stringify(result));else{if(!${input.dryRun === true}&&result.content!==before)fs.writeFileSync(file,result.content,'utf8');console.log(JSON.stringify({success:true,before,after:result.content,version}));}
`,
      })
      if (result.exitCode !== 0) return fileEditError('RESULT_UNCONFIRMED')
      const output = JSON.parse(result.stdout)
      return output.success
        ? { ...summarizeFileEdit(output.before, output.after, edits.length), version: output.version }
        : output
    }
  } catch {
    return fileEditError('SANDBOX_UNAVAILABLE')
  }
}

export async function listDir(dirPath: string, sessionId?: string): Promise<SandboxOperationResult> {
  try {
    const result = await execCode({
      language: 'node',
      sessionId,
      timeout: 10_000,
      code: `
const fs = require('fs')
const path = require('path')
const dirPath = ${sandboxFilePathExpression(dirPath)}
const entries = fs.readdirSync(dirPath, { withFileTypes: true })
const rows = entries.slice(0, ${SANDBOX_LIST_MAX_ENTRIES}).map((entry) => {
  let size = 0
  try { size = fs.statSync(path.join(dirPath, entry.name)).size } catch {}
  const type = entry.isDirectory() ? 'dir' : entry.isFile() ? 'file' : 'other'
  return type + '\\t' + size + '\\t' + entry.name
})
if (entries.length > ${SANDBOX_LIST_MAX_ENTRIES}) {
  rows.push('... ' + (entries.length - ${SANDBOX_LIST_MAX_ENTRIES}) + ' more entries')
}
process.stdout.write(rows.join('\\n'))
`,
    })
    if (result.exitCode !== 0) {
      return { success: false, ...operationError(result, `Exit code ${result.exitCode}`) }
    }
    return { success: true, content: headTruncate(result.stdout) }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) }
  }
}

async function execWindowsRipgrep(
  session: SandboxSession,
  root: string,
  args: string[],
  sessionId?: string
): Promise<SandboxOperationResult> {
  const validation = await validateSessionWritePath(session, root)
  if (!validation.valid) return { success: false, error: validation.error ?? 'Search directory is outside the workspace' }
  const executable = getRipgrepBinaryPath()
  const staged = effectiveSandboxBackend() === 'mxc'
  if (staged && !isLocalWindowsPath(executable)) return { success: false, error: 'Bundled ripgrep must use a local path' }
  if (!existsSync(executable)) return { success: false, error: 'Bundled ripgrep is unavailable' }
  const result = await execCode({
    sessionId,
    language: 'node',
    timeout: 10_000,
    ...(staged ? { ripgrepExecutable: realpathSync.native(executable) } : {}),
    code: `
const { spawnSync } = require('node:child_process')
const executable = process.env.KID_CHAT_RIPGREP ?? ${JSON.stringify(executable)}
const cwd = ${sandboxFilePathExpression(root)}
const result = spawnSync(executable, ${JSON.stringify(args)}, { cwd, encoding: 'utf8', maxBuffer: 2000000, windowsHide: true })
if (result.error) throw result.error
process.stdout.write(result.stdout || '')
process.stderr.write(result.stderr || '')
process.exitCode = result.status === 1 ? 0 : (result.status ?? 1)
`,
  })
  return result.exitCode === 0 ? { success: true, content: result.stdout } : { success: false, error: result.stderr }
}

export async function searchFiles(
  pattern: string,
  dirPath?: string,
  options?: { regex?: boolean; include?: string },
  sessionId?: string
): Promise<SandboxOperationResult> {
  const session = getSession(sessionId)
  if (!session?.workingDirectory || session.state !== 'initialized') {
    return { success: false, error: 'Sandbox not initialized' }
  }

  const root = path.resolve(session.workingDirectory, dirPath ?? '.')
  if (process.platform === 'win32') {
    const args = buildRipgrepArgs({ root, pattern, regex: options?.regex, include: options?.include })
    return execWindowsRipgrep(session, root, args, sessionId)
  }
  return await runRipgrepSearch(
    { root, pattern, regex: options?.regex, include: options?.include },
    {
      prepareCommand: async (command, args) => {
        if (process.platform === 'win32') return { command, args }
        if (!globalSandboxManager || !session.sandboxConfig) {
          throw new Error('Sandbox not initialized')
        }
        const innerCommand = [command, ...args].map((token) => shellQuote(token)).join(' ')
        const customConfig = session.sandboxConfig as Parameters<typeof globalSandboxManager.wrapWithSandboxArgv>[2]
        const wrapped = await globalSandboxManager.wrapWithSandboxArgv(innerCommand, undefined, customConfig)
        return {
          command: wrapped.argv[0],
          args: wrapped.argv.slice(1),
          env: wrapped.env,
          detached: true,
        }
      },
      terminate: killProcessTree,
      onChild: (child) => {
        if (child) trackRunningChild(session, child)
      },
    }
  )
}

export async function findFiles(
  dirPath: string,
  pattern?: string,
  sessionId?: string
): Promise<SandboxOperationResult> {
  const session = getSession(sessionId)
  if (!session?.workingDirectory || session.state !== 'initialized') {
    return { success: false, error: 'Sandbox not initialized' }
  }

  if (process.platform === 'win32') {
    const root = path.resolve(session.workingDirectory, dirPath)
    const args = ['--no-config', '--files', '--hidden', ...(pattern ? ['--glob', pattern] : []), '--', '.']
    return execWindowsRipgrep(session, root, args, sessionId)
  }
  return await runRipgrepFileList(
    { root: session.workingDirectory, path: dirPath, pattern },
    {
      prepareCommand: async (command, args) => {
        if (process.platform === 'win32') return { command, args }
        if (!globalSandboxManager || !session.sandboxConfig) {
          throw new Error('Sandbox not initialized')
        }
        const innerCommand = [command, ...args].map((token) => shellQuote(token)).join(' ')
        const customConfig = session.sandboxConfig as Parameters<typeof globalSandboxManager.wrapWithSandboxArgv>[2]
        const wrapped = await globalSandboxManager.wrapWithSandboxArgv(innerCommand, undefined, customConfig)
        return {
          command: wrapped.argv[0],
          args: wrapped.argv.slice(1),
          env: wrapped.env,
          detached: true,
        }
      },
      terminate: killProcessTree,
      onChild: (child) => {
        if (child) trackRunningChild(session, child)
      },
    }
  )
}

// ─── Sandbox lifecycle (continued) ───────────────────────────────────

export async function resetSandbox(sessionId?: string): Promise<{ success: boolean; error?: string }> {
  const id = sessionId || DEFAULT_SESSION
  clearFailedCommandRetries(id)
  const session = sessions.get(id)
  if (!session) {
    return { success: true }
  }

  try {
    const children = session.mxcWorkspaceSession
      ? [...session.runningChildren].map((child) => new Promise<void>((resolve) => {
          child.once('close', () => resolve())
          child.once('error', () => resolve())
        }))
      : []
    killRunningCommand(sessionId)
    sessions.delete(id)
    if (session.mxcWorkspaceSession) {
      await Promise.all(children)
      await closeMxcWorkspaceSession(session.mxcWorkspaceSession)
    }
    log.info(`Sandbox session ${id} reset`)
    return { success: true }
  } catch (error) {
    sessions.delete(id)
    const msg = error instanceof Error ? error.message : String(error)
    log.error('Sandbox reset error:', msg)
    return { success: false, error: msg }
  }
}

/** Reset all active sandbox sessions. Called on app quit to clean up. */
export function resetAllSessions(): Promise<void> | undefined {
  clearFailedCommandRetries()
  const ids = [...sessions.keys()]
  const workspaces = []
  for (const id of ids) {
    if (sessions.get(id)?.mxcWorkspaceSession) {
      workspaces.push(resetSandbox(id))
      continue
    }
    try {
      killRunningCommand(id)
      sessions.delete(id)
    } catch {
      sessions.delete(id)
    }
  }
  if (ids.length > 0) {
    log.info(`Closing ${ids.length} sandbox session(s) on quit`)
  }
  if (workspaces.length) return Promise.all(workspaces).then(() => undefined)
}

export function getStatus(sessionId?: string): SandboxStatus {
  const session = getSession(sessionId)
  return {
    state: session?.state ?? 'idle',
    workingDirectory: session?.workingDirectory ?? null,
    platform: process.platform,
    homeDirectory: homedir(),
    ...(session?.temporaryDirectory ? { temporaryDirectory: session.temporaryDirectory } : {}),
  }
}

export async function checkAvailability(): Promise<{ available: boolean; reason?: string }> {
  if (isHarmonyBuild()) {
    // The HAP cannot launch bubblewrap/socat, but Electron's utility process provides the
    // packaged Node runtime without going through the blocked child_process/appspawn path.
    return { available: false, reason: 'An enforceable Work Mode sandbox is unavailable on HarmonyOS' }
  }

  if (process.platform === 'darwin') {
    return { available: true }
  }

  if (process.platform === 'linux') {
    // Linux sandbox-runtime requires bubblewrap (bwrap) and socat
    try {
      if (!globalSandboxManager) {
        const { SandboxManager } = await import(getSandboxRuntimeImportTarget())
        globalSandboxManager = SandboxManager
      }
      const deps = globalSandboxManager?.checkDependencies()
      if (!deps) return { available: false, reason: 'Sandbox runtime did not provide dependency status' }
      if (deps.errors.length > 0) {
        return { available: false, reason: `Missing Linux dependencies: ${deps.errors.join('; ')}` }
      }
      return { available: true }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return { available: false, reason: `Dependency check failed: ${msg}` }
    }
  }

  if (process.platform === 'win32') {
    const status = getSandboxBackendStatus()
    return status.unavailableReason ? { available: false, reason: status.unavailableReason } : { available: true }
  }

  return { available: false, reason: `Unsupported platform: ${process.platform}` }
}

// ─── Temp directory management ───────────────────────────────────────

/**
 * Initialize a sandbox with a temporary directory for a given session.
 * Uses the first accepted user directory for work and a private session directory for scratch storage.
 */
export async function initSandboxWithTempDir(
  sessionId: string,
  userWritePaths: string[] = []
): Promise<{
  success: boolean
  workingDirectory?: string
  acceptedWorkingDirectories?: string[]
  error?: string
}> {
  // Validate sessionId to prevent path traversal
  if (!isSandboxSessionId(sessionId)) {
    return { success: false, error: 'Invalid session ID' }
  }

  const tempBase = path.join(getSandboxTmpRoot(), sessionId)
  try {
    if (process.platform === 'win32' && !isLocalWindowsPath(tempBase))
      return {
        success: false,
        error: 'The sandbox temporary root must be a local filesystem without remote reparse targets',
      }
    mkdirSync(getSandboxTmpRoot(), { recursive: true })
    createSandboxStorageDirectory(tempBase)
    if (!getOwnedSandboxDirectory(getSandboxTmpRoot(), sessionId))
      return { success: false, error: 'The session temporary directory must belong to this chat' }
    const workingDirectory = getSafeUserWriteGrants(userWritePaths)[0]?.root ?? tempBase
    const result = await initSandbox(workingDirectory, sessionId, [...userWritePaths, tempBase])
    if (result.success) {
      getOrCreateSession(sessionId).temporaryDirectory = path.join(tempBase, '.kid-chat', 'tmp')
      return {
        success: true,
        workingDirectory,
        acceptedWorkingDirectories: result.acceptedWorkingDirectories?.filter((directory) => directory !== tempBase),
      }
    }
    return result
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    log.error('initSandboxWithTempDir failed:', msg)
    return { success: false, error: msg }
  }
}

/**
 * Compute the working directory for a session without
 * creating it or initializing the sandbox. Mirrors the tempBase path used by
 * initSandboxWithTempDir, so callers can tell the model its working directory before the
 * sandbox lazily initializes on first tool call. Returns null for invalid session ids.
 */
export function resolveSandboxWorkingDir(sessionId: string, userWritePaths: string[] = []): string | null {
  if (!isSandboxSessionId(sessionId)) {
    return null
  }
  return getSafeUserWriteGrants(userWritePaths)[0]?.root ?? path.join(getSandboxTmpRoot(), sessionId)
}

type SandboxCopyTarget = { ok: true; workDir: string; targetPath: string } | { ok: false; error: string }

/**
 * Shared prologue for copy-into-sandbox entry points: resolve the session working
 * directory, reject invalid filenames, and validate the target against path traversal,
 * protected paths, and the attachment seed manifest.
 */
async function resolveSandboxCopyTarget(targetFilename: string, sessionId?: string): Promise<SandboxCopyTarget> {
  const session = getSession(sessionId)
  if (!session?.workingDirectory) {
    return { ok: false, error: 'Sandbox not initialized' }
  }
  const workDir = session.workingDirectory

  // Reject empty or invalid filenames
  if (!targetFilename || targetFilename === '.' || targetFilename === '..') {
    return { ok: false, error: 'Invalid filename' }
  }

  // Prevent path traversal (with symlink check)
  const targetPath = path.resolve(workDir, targetFilename)
  const validation = await validateWritePath(targetPath, workDir)
  if (!validation.valid) {
    return { ok: false, error: validation.error || 'Invalid filename: path traversal detected' }
  }
  if (pathContainsAttachmentSeedManifest(targetPath)) {
    return { ok: false, error: 'Invalid filename' }
  }
  return { ok: true, workDir, targetPath }
}

/**
 * Copy a file into the sandbox working directory.
 * Content can be a data URL (base64 encoded) or plain text.
 */
export async function copyFileToSandbox(
  content: string,
  targetFilename: string,
  sessionId?: string
): Promise<{ success: boolean; sandboxPath?: string; error?: string }> {
  const target = await resolveSandboxCopyTarget(targetFilename, sessionId)
  if (!target.ok) {
    return { success: false, error: target.error }
  }

  try {
    await writeContentToFile(target.targetPath, content, sessionId)
    return { success: true, sandboxPath: target.targetPath }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    log.error('copyFileToSandbox failed:', msg)
    return { success: false, error: msg }
  }
}

/**
 * Copy a file from the blob store directly into the sandbox working directory.
 * Reads the blob from disk in the main process — avoids sending large content through IPC.
 */
export async function copyBlobToSandbox(
  blobKey: string,
  targetFilename: string,
  sessionId?: string
): Promise<{ success: boolean; sandboxPath?: string; error?: string }> {
  try {
    return await seedAttachmentBlob(blobKey, targetFilename, sessionId, false)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    log.error('copyBlobToSandbox failed:', msg)
    return { success: false, error: msg }
  }
}

/**
 * Seed many attachment blobs in one call. Already-seeded destinations (same blob
 * still on disk) are skipped without reading the blob store. First-time or
 * relocated attachments still go through seedAttachmentBlob.
 */
export async function seedBlobsToSandbox(
  items: SandboxSeedBlobItem[],
  sessionId?: string
): Promise<{ success: boolean; results: SandboxSeedBlobResult[]; error?: string }> {
  const results: SandboxSeedBlobResult[] = []
  if (items.length === 0) {
    return { success: true, results }
  }

  const session = getSession(sessionId)
  if (!session?.workingDirectory) {
    return { success: false, error: 'Sandbox not initialized', results }
  }

  const workDir = session.workingDirectory
  const manifest = readAttachmentSeedManifest(workDir)
  const pending: SandboxSeedBlobItem[] = []

  for (const item of items) {
    const target = await resolveSandboxCopyTarget(item.targetFilename, sessionId)
    if (!target.ok) {
      results.push({ targetFilename: item.targetFilename, success: false, skipped: false, error: target.error })
      continue
    }
    const { action } = classifyAttachmentSeedCopyAgainstManifest(workDir, target.targetPath, item.blobKey, manifest)
    if (action === 'skip') {
      results.push({
        targetFilename: item.targetFilename,
        success: true,
        skipped: true,
        sandboxPath: target.targetPath,
      })
      continue
    }
    pending.push(item)
  }

  for (const item of pending) {
    try {
      const seeded = await seedAttachmentBlob(item.blobKey, item.targetFilename, sessionId, false)
      results.push({
        targetFilename: item.targetFilename,
        success: seeded.success,
        skipped: false,
        sandboxPath: seeded.sandboxPath,
        error: seeded.error,
      })
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      log.error('seedBlobsToSandbox item failed:', msg)
      results.push({ targetFilename: item.targetFilename, success: false, skipped: false, error: msg })
    }
  }

  const success = results.every((result) => result.success)
  return success ? { success: true, results } : { success: false, results, error: 'Some attachments failed to seed' }
}

/**
 * Seed one attachment blob. When the requested name is already occupied by a
 * different file, write the incoming blob to an identity-derived path so both
 * uploads remain. `alreadyRelocated` prevents a second hop if that unique path
 * is also occupied.
 */
async function seedAttachmentBlob(
  blobKey: string,
  targetFilename: string,
  sessionId: string | undefined,
  alreadyRelocated: boolean
): Promise<{ success: boolean; sandboxPath?: string; error?: string }> {
  const target = await resolveSandboxCopyTarget(targetFilename, sessionId)
  if (!target.ok) {
    return { success: false, error: target.error }
  }
  const { workDir, targetPath } = target
  const { action, seedKey } = classifyAttachmentSeedCopy(workDir, targetPath, blobKey)
  if (action === 'skip') {
    return { success: true, sandboxPath: targetPath }
  }

  const { getStoreBlob } = await import('../store-node')
  const content = await getStoreBlob(blobKey)
  if (!content) {
    if (action === 'reconcile') {
      // The working copy stays untouched either way; a missing blob is not an error here.
      return { success: true, sandboxPath: targetPath }
    }
    return { success: false, error: `Blob not found for key: ${blobKey}` }
  }

  if (action === 'reconcile') {
    // Untracked existing file: a workdir seeded before the manifest existed, a file the
    // model created, or a seed whose manifest entry was lost. Never overwrite it.
    // Matching bytes mean this is the unedited seed of the same attachment — record that
    // baseline so later reseeds can skip. Different bytes mean another file needs this
    // name; relocate the incoming blob, keeping the working copy if there is nowhere
    // else for the blob to go.
    const expected = contentToFileBuffer(content)
    const digest = createHash('sha256').update(toByteView(expected)).digest('hex')
    const comparison = await execCode({
      sessionId,
      language: 'node',
      timeout: 30_000,
      code: `const fs=require('node:fs'),crypto=require('node:crypto');const fd=fs.openSync(${JSON.stringify(targetPath)},'r');try{const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size!==${expected.length})console.log('different');else{const hash=crypto.createHash('sha256'),buffer=Buffer.alloc(65536);let size=0,n;while((n=fs.readSync(fd,buffer,0,buffer.length,null))>0){size+=n;if(size>${expected.length})throw new Error('Attachment changed during comparison');hash.update(buffer.subarray(0,n));}console.log(hash.digest('hex')===${JSON.stringify(digest)}?'same':'different');}}finally{fs.closeSync(fd);}`,
    })
    if (comparison.exitCode !== 0) throw new Error(comparison.stderr || 'Sandboxed attachment comparison failed')
    if (comparison.stdout.trim() === 'same') {
      recordAttachmentSeed(workDir, seedKey, blobKey)
      return { success: true, sandboxPath: targetPath }
    }
    return writeOrRelocateAttachmentSeed({
      blobKey,
      content,
      workDir,
      targetPath,
      targetFilename,
      sessionId,
      seedKey,
      alreadyRelocated,
      neverOverwrite: true,
    })
  }

  if (action === 'relocate') {
    return writeOrRelocateAttachmentSeed({
      blobKey,
      content,
      workDir,
      targetPath,
      targetFilename,
      sessionId,
      seedKey,
      alreadyRelocated,
      neverOverwrite: false,
    })
  }

  await writeContentToFile(targetPath, content, sessionId)
  recordAttachmentSeed(workDir, seedKey, blobKey)
  return { success: true, sandboxPath: targetPath }
}

async function writeOrRelocateAttachmentSeed(params: {
  blobKey: string
  content: string
  workDir: string
  targetPath: string
  targetFilename: string
  sessionId: string | undefined
  seedKey: string
  alreadyRelocated: boolean
  /** From `reconcile`: the destination holds an untracked working copy that must survive. */
  neverOverwrite: boolean
}): Promise<{ success: boolean; sandboxPath?: string; error?: string }> {
  const {
    blobKey,
    content,
    workDir,
    targetPath,
    targetFilename,
    sessionId,
    seedKey,
    alreadyRelocated,
    neverOverwrite,
  } = params
  const uniqueRel = sandboxAttachmentRelPath(path.basename(targetFilename), blobKey)
  const currentRel = path.relative(workDir, targetPath).split(path.sep).join('/')
  if (alreadyRelocated || uniqueRel === currentRel) {
    if (neverOverwrite) {
      // The blob's own identity path is the occupied destination, so there is nowhere to
      // relocate it. This is an edited seed whose manifest entry was lost (deleted sidecar,
      // or a crash between write and record). Keep the working copy and restore the
      // baseline so later reseeds skip without rereading bytes.
      recordAttachmentSeed(workDir, seedKey, blobKey)
      return { success: true, sandboxPath: targetPath }
    }
    await writeContentToFile(targetPath, content, sessionId)
    recordAttachmentSeed(workDir, seedKey, blobKey)
    return { success: true, sandboxPath: targetPath }
  }
  return seedAttachmentBlob(blobKey, uniqueRel, sessionId, true)
}

/**
 * Transient sandbox working directories live in the OS temp dir and are reaped by
 * cleanupStaleSandboxDirs(). Persisted download artifacts live under userData so they
 * survive OS temp eviction and the 7-day cleanup, keeping create_download outputs
 * downloadable indefinitely. The path intentionally contains `KidChatSandbox-sandbox` so the
 * renderer's sandbox-path detection (preview gating) keeps working.
 */
export function getSandboxTmpRoot(): string {
  return getChatboxQaPaths()?.sandboxTmpRoot ?? path.join(tmpdir(), 'KidChatSandbox-sandbox')
}

export function getSandboxArtifactsRoot(): string {
  return (
    getChatboxQaPaths()?.sandboxArtifactsRoot ??
    path.join(app.getPath('userData'), 'KidChatSandbox-sandbox', 'artifacts')
  )
}

/** Resolve a storage directory only if the named chat owns the actual directory entry. */
export function getOwnedSandboxDirectory(root: string, sessionId: string): string | undefined {
  if (!isSandboxSessionId(sessionId)) return undefined
  try {
    const canonicalRoot = realpathSync.native(root)
    const candidate = path.join(canonicalRoot, sessionId)
    if (!lstatSync(candidate).isDirectory()) return undefined
    const directory = realpathSync.native(candidate)
    if (directory === candidate) return directory
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
  }
}

export function createSandboxStorageDirectory(directory: string): void {
  try {
    mkdirSync(directory)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
}

function getSandboxStorageRoots(): string[] {
  return [
    getSandboxArtifactsRoot(),
    getSandboxTmpRoot(),
    ...(!getChatboxQaPaths()
      ? [path.join(app.getPath('userData'), 'chatbox-sandbox', 'artifacts'), path.join(tmpdir(), 'chatbox-sandbox')]
      : []),
  ].map(safeRealpathSync)
}

export function isSandboxStoragePath(file: string): boolean {
  return getSandboxStorageRoots().some((root) => isWithinSandboxPath(root, file))
}

/** A project's approved root plus this chat's current and older on-disk storage. */
export function getSandboxAllowedRoots(sessionId: string): string[] {
  if (!isSandboxSessionId(sessionId)) return []
  const storageRoots = getSandboxStorageRoots()
  const roots = storageRoots.flatMap((root) => {
    const owned = getOwnedSandboxDirectory(root, sessionId)
    return owned ? [owned] : []
  })
  const project = getSession(sessionId)?.workingDirectoryGrant?.canonicalRoot
  if (project && !storageRoots.some((root) => isWithinSandboxPath(root, project) || isWithinSandboxPath(project, root)))
    roots.push(project)
  return [...new Set(roots)]
}

function isWithinSandboxPath(root: string, file: string): boolean {
  const relative = path.relative(root, file)
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative))
}

/**
 * Extra roots the sandbox is allowed to write to beyond per-session working dirs
 * (e.g. /tmp and the OS temp dir). create_download may persist files produced here
 * too, since the sandbox can legitimately write outputs to them. Kept in sync with the
 * allowWrite list built in initSandbox() (TASK_SANDBOX_EXTRA_WRITE_PATHS + temp dirs).
 */
export function getSandboxExtraWriteRoots(): string[] {
  if (process.platform === 'win32') return []
  const roots = new Set<string>()
  for (const p of [tmpdir(), '/tmp', ...TASK_SANDBOX_EXTRA_WRITE_PATHS]) {
    roots.add(p)
    roots.add(safeRealpathSync(p))
  }
  return [...roots]
}

/**
 * Export a file from the sandbox to a user-chosen location.
 * Opens a save dialog and copies the file.
 */
export async function exportFileFromSandbox(
  sandboxPath: string,
  sessionId: string,
  suggestedName?: string
): Promise<{ success: boolean; localPath?: string; error?: string }> {
  try {
    const { dialog } = await import('electron')

    const input = normalizeWindowsShellPath(sandboxPath)
    const root = getSessionWorkingDirectory(sessionId) ?? path.join(getSandboxTmpRoot(), sessionId)
    const candidate = path.resolve(root, input)
    if (process.platform === 'win32' && !isLocalWindowsPath(candidate))
      return { success: false, error: 'Network filesystem access is unavailable through Work Mode' }
    const resolvedPath = await fsRealpath(candidate)
    if (!getSandboxAllowedRoots(sessionId).some((allowed) => isWithinSandboxPath(allowed, resolvedPath))) {
      return { success: false, error: 'Access denied: path is outside this chat’s sandbox' }
    }

    const defaultPath = suggestedName || path.basename(resolvedPath)
    const result = await dialog.showSaveDialog({
      defaultPath,
      title: 'Save File',
    })

    if (result.canceled || !result.filePath) {
      return { success: false, error: 'Save dialog cancelled' }
    }

    await fsCopyFile(resolvedPath, result.filePath)
    return { success: true, localPath: result.filePath }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    log.error('exportFileFromSandbox failed:', msg)
    return { success: false, error: msg }
  }
}

// ─── Temp directory cleanup ──────────────────────────────────────────

const SANDBOX_ROOT = getSandboxTmpRoot()
const STALE_DIR_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

/**
 * Clean up stale sandbox temp directories older than 7 days.
 * Called on app startup. Only touches the transient temp root — persisted download
 * artifacts under userData (getSandboxArtifactsRoot) are intentionally never cleaned.
 */
export function cleanupStaleSandboxDirs(): void {
  try {
    if (!existsSync(SANDBOX_ROOT)) return

    const now = Date.now()
    const entries = readdirSync(SANDBOX_ROOT)

    for (const entry of entries) {
      const dirPath = path.join(SANDBOX_ROOT, entry)
      try {
        const stat = statSync(dirPath)
        if (stat.isDirectory() && now - stat.mtimeMs > STALE_DIR_MAX_AGE_MS) {
          // Don't delete dirs belonging to active sessions
          if (!sessions.has(entry)) {
            rmSync(dirPath, { recursive: true, force: true })
            log.info(`Cleaned up stale sandbox dir: ${entry}`)
          }
        }
      } catch {
        // Skip entries we can't stat
      }
    }
  } catch (error) {
    log.error('Failed to clean up stale sandbox dirs:', error)
  }
}
