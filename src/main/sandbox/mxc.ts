import { type ChildProcess, execFile, spawn, spawnSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { StringDecoder } from 'node:string_decoder'
import { app } from 'electron'
import type { ManagedWorkPolicy } from '../../shared/work-mode-policy'
import { MXC_PROJECT_PATH_NOTICE, SANDBOX_EXEC_ERROR_CODES, type SandboxExecErrorCode, type WorkspaceWriteBack } from '../../shared/sandbox-provider'
import {
  DEFAULT_MANAGED_WORK_POLICY,
  ManagedWorkPolicySchema,
  sanitizedWorkEnvironment,
} from '../../shared/work-mode-policy'
import { killProcessTree } from '../process-tree'
import type { BoundDeletionBackend } from '../file-deletion'

export function mxcRunnerPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'mxc', 'KidChat.MxcRunner.exe')
    : path.resolve(
        `native/mxc-runner/bin/Release/net10.0-windows/win-${process.arch === 'arm64' ? 'arm64' : 'x64'}/publish/KidChat.MxcRunner.exe`
      )
}

export async function closeMxcWorkspaceSession(session: string): Promise<void> {
  const child = spawn(validatedRunner(true), ['--close-workspace-session', session], {
    env: sanitizedWorkEnvironment(process.env),
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  })
  child.unref()
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error('MXC workspace session cleanup was not confirmed.')))
  })
}

export async function copyMxcWorkspaceTempFile(session: string, source: string, outputFd: number): Promise<void> {
  const child = spawn(validatedRunner(true), ['--copy-workspace-temp-file', session, source], {
    env: sanitizedWorkEnvironment(process.env),
    stdio: ['ignore', outputFd, 'ignore'],
    windowsHide: true,
  })
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error('MXC could not read this chat’s private TEMP file.')))
  })
}

function validatedRunner(requireManagedInstallation = false): string {
  const runner = mxcRunnerPath()
  if (!existsSync(runner)) throw new Error('Windows MXC runner is not installed. Repair the managed installation.')
  const resolved = realpathSync.native(runner)
  if (app.isPackaged && requireManagedInstallation) {
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files'
    const relative = path.relative(programFiles, resolved)
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
      throw new Error('Windows MXC requires an administrator-installed runner under Program Files')
  }
  return resolved
}

function boundDeletionOperation<Result>(mode: '--review-deletion' | '--commit-deletion', paths: string[], version?: string) {
  return new Promise<Result>((resolve, reject) => {
    const child = execFile(validatedRunner(), [mode], {
      encoding: 'utf8',
      env: sanitizedWorkEnvironment(process.env),
      maxBuffer: 1024 * 1024,
      timeout: 60_000,
      windowsHide: true,
    }, (error, stdout) => {
      if (error) {
        reject(new Error('Windows could not bind the reviewed deletion targets. Check whether they changed or are in use.'))
        return
      }
      try {
        resolve(JSON.parse(stdout) as Result)
      } catch {
        reject(new Error('Windows deletion returned an invalid receipt. Inspect the target before trying again.'))
      }
    })
    child.stdin?.on('error', reject)
    child.stdin?.end(JSON.stringify({ paths, version }) + '\n')
  })
}

export const windowsBoundDeletion: BoundDeletionBackend = {
  review: (paths) => boundDeletionOperation('--review-deletion', paths),
  commit: (paths, version) => boundDeletionOperation('--commit-deletion', paths, version),
}

function helperOperation(
  operation: '--probe' | '--read-policy' | '--system-paths',
  requireManagedInstallation = false
): unknown {
  const result = spawnSync(validatedRunner(requireManagedInstallation), [operation], {
    encoding: 'utf8',
    timeout: 15_000,
    windowsHide: true,
    maxBuffer: 1_000_000,
    env: sanitizedWorkEnvironment(process.env),
  })
  if (result.error || result.status !== 0) {
    if (operation === '--read-policy' && !result.error) {
      const reasons: Record<string, string> = {
        unsafe_permissions: 'has unsafe write, delete, or permission-change access',
        untrusted_owner: 'has an untrusted owner',
        reparse_point: 'contains a reparse point',
        unavailable: 'could not be inspected',
      }
      let diagnostic: { type?: string; code?: string; reason?: string; path?: string } | undefined
      try {
        diagnostic = JSON.parse(result.stdout)
      } catch {
        /* The operation failure is reported below. */
      }
      if (
        diagnostic?.type === 'error' &&
        diagnostic.code === 'ManagedPolicyValidation' &&
        typeof diagnostic.reason === 'string' &&
        Object.hasOwn(reasons, diagnostic.reason) &&
        typeof diagnostic.path === 'string' &&
        diagnostic.path.length <= 4096 &&
        !/[\r\n\0]/.test(diagnostic.path)
      )
        throw new Error(`Managed Work Mode policy ${reasons[diagnostic.reason]} at ${diagnostic.path}.`)
    }
    throw new Error('Windows MXC helper or protected policy validation failed')
  }
  return JSON.parse(result.stdout)
}

let systemPathsCache:
  | {
      systemRoot: string
      programFiles: string
      localAppData: string
      roamingAppData: string
      userProfile: string
      systemDrive: string
    }
  | undefined
export function mxcSystemPaths(): {
  systemRoot: string
  programFiles: string
  localAppData: string
  roamingAppData: string
  userProfile: string
  systemDrive: string
} {
  if (systemPathsCache) return systemPathsCache
  const result = helperOperation('--system-paths') as Record<string, unknown>
  for (const key of ['systemRoot', 'programFiles', 'localAppData', 'roamingAppData', 'userProfile', 'systemDrive'])
    if (typeof result[key] !== 'string' || !path.isAbsolute(result[key] as string))
      throw new Error('Windows did not provide valid native runtime paths')
  systemPathsCache = Object.freeze(
    result as {
      systemRoot: string
      programFiles: string
      localAppData: string
      roamingAppData: string
      userProfile: string
      systemDrive: string
    }
  )
  return systemPathsCache
}

export function readWindowsManagedWorkPolicy(requireManagedInstallation = false): ManagedWorkPolicy {
  // With no runner no host exceptions can be authorized. Invalid policy never falls back to permissive defaults.
  if (!existsSync(mxcRunnerPath())) return DEFAULT_MANAGED_WORK_POLICY
  return ManagedWorkPolicySchema.parse(helperOperation('--read-policy', requireManagedInstallation))
}

export function probeMxc(): { available: boolean; reason?: string; failed?: boolean } {
  try {
    validatedRunner()
    try {
      validatedRunner(true)
    } catch (error) {
      // A per-user installation can use the helper's local checks, but cannot launch MXC.
      return {
        available: false,
        reason: error instanceof Error ? error.message : 'MXC requires a managed installation',
      }
    }
    const result = helperOperation('--probe') as { available?: unknown; reason?: unknown }
    if (typeof result.available !== 'boolean') throw new Error('Windows MXC helper returned an invalid probe result')
    return {
      available: result.available === true,
      ...(typeof result.reason === 'string' ? { reason: result.reason } : {}),
    }
  } catch (error) {
    return {
      available: false,
      reason: error instanceof Error ? error.message : 'Windows MXC is unavailable',
      failed: true,
    }
  }
}

export function isLocalWindowsPath(file: string): boolean {
  if (/^\\\\/.test(file)) return false
  const result = spawnSync(validatedRunner(), ['--is-local-path', file], {
    encoding: 'utf8',
    timeout: 10_000,
    windowsHide: true,
    maxBuffer: 4096,
    env: sanitizedWorkEnvironment(process.env),
  })
  if (result.error || result.status !== 0) return false
  return JSON.parse(result.stdout).local === true
}

export function classifyPowerShell(
  command: string,
  cwd: string,
  temporaryDirectory?: string
): {
  unknown: boolean
  failed?: boolean
  destructive?: boolean
  usesBundledNode?: boolean
  operations: { operation: 'read' | 'write'; path: string }[]
} {
  const result = spawnSync(validatedRunner(), ['--classify-powershell'], {
    input: `${JSON.stringify({ command, workingDirectory: cwd, temporaryDirectory })}\n`,
    encoding: 'utf8',
    timeout: 10_000,
    windowsHide: true,
    maxBuffer: 65536,
    env: sanitizedWorkEnvironment(process.env),
  })
  if (result.error || result.status !== 0) return { unknown: true, failed: true, operations: [] }
  const plan = JSON.parse(result.stdout)
  if (typeof plan.unknown !== 'boolean' || !Array.isArray(plan.operations))
    return { unknown: true, failed: true, operations: [] }
  return plan
}

/** Windows CreateProcess quoting, not shell escaping. The executable is resolved by the trusted caller. */
export function quoteWindowsArg(value: string): string {
  if (value.includes('\0')) throw new Error('Invalid Windows argument')
  return `"${value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/g, '$1$1')}"`
}

export interface MxcResult {
  stdout: string
  stderr: string
  exitCode: number
  launchFailed?: boolean
  policyRefused?: boolean
  errorCode?: SandboxExecErrorCode
  backend?: 'mxc'
  pathNotice?: string
  writeBack?: WorkspaceWriteBack
}

const stagedCancellations = new WeakMap<ChildProcess, () => void>()

export function cancelStagedMxc(child: ChildProcess): boolean {
  const cancel = stagedCancellations.get(child)
  cancel?.()
  return cancel !== undefined
}

/** Native volume/object identity shared by Windows approval review and use. */
export function mxcResourceIdentity(file: string): string {
  const result = spawnSync(validatedRunner(), ['--resource-identity', file], {
    env: sanitizedWorkEnvironment(process.env), encoding: 'utf8', windowsHide: true, timeout: 15_000, maxBuffer: 4096,
  })
  if (result.status === 0) {
    try {
      const { identity } = JSON.parse(result.stdout)
      if (typeof identity === 'string' && /^[a-f0-9]{64}$/.test(identity)) return identity
    } catch { /* Keep raw helper diagnostics private. */ }
  }
  throw new Error('Native Windows resource identity is unavailable; review the local resource after repair')
}

export interface MxcProjectScope {
  relativePath: string
  fileIdentity: string | null
  directory: boolean
  writable: boolean
}

export interface MxcProjectEdit {
  scopes: MxcProjectScope[]
  directoryIdentities: Record<string, string>
  session?: string
  nodeExecutable?: string
  ripgrepExecutable?: string
  powerShellWithNode?: boolean
  scopedFile?: {
    path: string
    identity: string | null
    writable: boolean
    directoryIdentities: Record<string, string>
  }
}

function readWriteBack(value: unknown): WorkspaceWriteBack | undefined {
  if (!value || typeof value !== 'object') return undefined
  const { published, unchanged, refused } = value as WorkspaceWriteBack
  if ([published, unchanged, refused].every((count) => Number.isSafeInteger(count) && count >= 0))
    return { published, unchanged, refused }
}

export function runMxc(params: {
  argv: string[]
  script: string
  cwd: string
  readPaths: string[]
  writePaths: string[]
  denyPaths: string[]
  env: Record<string, string>
  timeout: number
  maxOutputBytes?: number
  onChild: (child: ChildProcess) => void
  reviewedIdentities?: Record<string, string>
  projectEdit?: MxcProjectEdit
}): Promise<MxcResult> {
  const runner = validatedRunner(true)
  const reviewedIdentities: Record<string, string> = { ...params.reviewedIdentities }
  for (const file of [...params.readPaths, ...params.writePaths]) {
    const key = path.resolve(file).replaceAll('\\', '/').toLowerCase()
    if (reviewedIdentities[key]) continue
    if (!existsSync(file)) continue
    reviewedIdentities[key] = mxcResourceIdentity(file)
  }
  const request = JSON.stringify({
    command: params.argv.map(quoteWindowsArg).join(' '),
    script: params.script,
    workingDirectory: params.cwd,
    readonlyPaths: params.readPaths,
    readwritePaths: params.writePaths,
    deniedPaths: params.denyPaths,
    environment: params.env,
    timeoutMs: params.timeout,
    reviewedIdentities,
    projectEdit: params.projectEdit && {
      ...params.projectEdit,
      recoveryDirectory: path.join(app.getPath('userData'), 'workspace-write-back'),
    },
  })
  if (Buffer.byteLength(request) > 8_000_000) throw new Error('MXC launch request exceeds its size limit')
  return new Promise((resolve, reject) => {
    const child = spawn(runner, [], {
      cwd: path.dirname(runner),
      env: sanitizedWorkEnvironment(process.env),
      windowsHide: true,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let outputBytes = 0
    const stdoutDecoder = new StringDecoder('utf8')
    const stderrDecoder = new StringDecoder('utf8')
    let terminal: MxcResult | undefined
    let started = false
    let invalid = false
    const cancel = () => {
      if (!child.stdin.destroyed && !child.stdin.writableEnded) child.stdin.end('cancel\n')
    }
    let timer: NodeJS.Timeout | undefined = params.projectEdit
      ? undefined : setTimeout(() => killProcessTree(child, 'SIGKILL'), params.timeout + 15_000)
    const lines = createInterface({ input: child.stdout })
    const fail = () => {
      invalid = true
      if (params.projectEdit) cancel()
      else killProcessTree(child, 'SIGKILL')
    }
    lines.on('line', (line) => {
      if (invalid) return
      try {
        if (line.length > 20_000 || terminal) {
          fail()
          return
        }
        const frame = JSON.parse(line)
        const writeBack = readWriteBack(frame.writeBack)
        if (frame.type === 'started' && !started) {
          started = true
          if (params.projectEdit) timer = setTimeout(cancel, params.timeout + 15_000)
        } else if (frame.type === 'workload-stopped' && started && params.projectEdit) {
          clearTimeout(timer)
        } else if (['stdout', 'stderr'].includes(frame.type) && started && typeof frame.data === 'string') {
          const content = Buffer.from(frame.data, 'base64')
          const allowed = content.subarray(0, (params.maxOutputBytes ?? 10 * 1024 * 1024) - outputBytes)
          if (frame.type === 'stdout') stdout += stdoutDecoder.write(allowed)
          else stderr += stderrDecoder.write(allowed)
          outputBytes += allowed.length
          if (allowed.length < content.length) fail()
        } else if (frame.type === 'result' && (started || (params.projectEdit && frame.cancelled)) &&
            Number.isInteger(frame.exitCode)) {
          stdout += stdoutDecoder.end()
          stderr += stderrDecoder.end()
          terminal = {
            stdout,
            stderr: stderr +
              (frame.timedOut ? '\nSandbox command timed out' : '') +
              (frame.cancelled ? '\nMXC command cancelled. Any files already published are recorded in the receipt.' : '') +
              (frame.writeBackRefused ? '\nMXC could not write back the staged edit because the approved file changed. No backend or host retry was attempted.' : ''),
            exitCode: frame.timedOut ? 124 : frame.exitCode,
            ...(started && frame.backend === 'mxc' ? { backend: 'mxc' as const } : {}),
            ...(frame.stagedWorkspace ? { pathNotice: MXC_PROJECT_PATH_NOTICE } : {}),
            ...(writeBack ? { writeBack } : {}),
            ...(frame.writeBackRefused ? { policyRefused: true, errorCode: SANDBOX_EXEC_ERROR_CODES.CONFINEMENT_SCOPE_REFUSED } : {}),
          }
        } else if (frame.type === 'error' && typeof frame.launched === 'boolean') {
          const policyRefused = frame.code === 'ConfinementScopeRefused' || (!!params.projectEdit && !started)
          const code =
            typeof frame.code === 'string' && /^[a-zA-Z0-9_]{1,80}$/.test(frame.code) ? ` (${frame.code})` : ''
          terminal = {
            stdout,
            stderr: frame.code === 'WorkspaceCleanupIncomplete'
              ? `MXC workspace cleanup could not be confirmed. ${frame.applied ? 'The approved edit was written back. ' : ''}No backend or host retry was attempted.`
              : frame.code === 'WorkspaceCapacityExceeded'
              ? 'MXC ran out of local disk space. Free space and check the write-back receipt before trying again.'
              : frame.code === 'WorkspaceRecoveryRequired'
              ? 'An interrupted MXC write-back needs review. The recovery files were retained. No backend or host retry was attempted.'
              : policyRefused
              ? params.projectEdit
                ? `MXC refused the staged project edit (${/^[a-z_]{1,80}$/.test(frame.reason ?? '') ? frame.reason : 'workspace_lease_failed'}). No backend or host retry was attempted.`
                : 'MXC filesystem policy refused this scope before execution. Filesystem grants require a reviewed, isolated workspace. No backend or host retry was attempted.'
              : `MXC ${frame.launched ? 'execution' : 'initialization'} failed${code}. No host retry was attempted.`,
            exitCode: 125,
            launchFailed: !policyRefused && !started && !frame.launched,
            ...(started && params.projectEdit ? { backend: 'mxc' as const, pathNotice: MXC_PROJECT_PATH_NOTICE } : {}),
            ...(writeBack ? { writeBack } : {}),
            ...(policyRefused ? { policyRefused: true, errorCode: SANDBOX_EXEC_ERROR_CODES.CONFINEMENT_SCOPE_REFUSED } : {}),
          }
        } else fail()
      } catch {
        fail()
      }
    })
    // Native diagnostics are never forwarded: they can contain command/environment data.
    child.stderr.resume()
    child.once('error', (error) => {
      clearTimeout(timer)
      stagedCancellations.delete(child)
      reject(error)
    })
    child.once('close', () => {
      clearTimeout(timer)
      stagedCancellations.delete(child)
      if (invalid || !terminal)
        resolve({
          stdout,
          stderr:
            'MXC did not confirm a terminal outcome. The command may have partially executed; inspect before retrying.',
          exitCode: 125,
        })
      else resolve(terminal)
    })
    child.stdin.on('error', fail)
    if (params.projectEdit) {
      stagedCancellations.set(child, cancel)
      child.stdin.write(`${request}\n`)
    } else {
      child.stdin.end(`${request}\n`)
    }
    params.onChild(child)
  })
}
