import { createHash } from 'node:crypto'
import { realpathSync, statSync, lstatSync } from 'node:fs'
import path from 'node:path'
import { describeFileAccess } from './file-access'
import { classifyPowerShell, isLocalWindowsPath, mxcResourceIdentity } from './mxc'
import { effectiveSandboxBackend, getManagedWorkPolicy } from './preferences'

export function assertCommandIdentity(params: Parameters<typeof describeCommandIdentity>[0], expected?: string): void {
  if (expected !== undefined && (!/^[a-f0-9]{64}$/.test(expected) || describeCommandIdentity(params) !== expected))
    throw new Error(
      'Command authorization context changed. Review the command in its current execution mode and policy.'
    )
}

export function describeCommandIdentity(params: Parameters<typeof describeCommandAuthorization>[0]): string {
  return describeCommandAuthorization(params).identity
}

export function describeCommandAuthorization(params: {
  command: string
  cwd: string
  shell: string
  executionMode: 'host' | 'work-mode'
}) {
  if (
    !params.command ||
    !path.isAbsolute(params.cwd) ||
    !['powershell', 'bash', 'node'].includes(params.shell) ||
    !['host', 'work-mode'].includes(params.executionMode)
  )
    throw new Error('Command approval requires an exact command, absolute directory, shell and execution mode')
  if (process.platform === 'win32' && !isLocalWindowsPath(params.cwd))
    throw new Error('Command approval requires a local directory')
  const canonicalCwd = realpathSync.native(params.cwd)
  const directory = statSync(canonicalCwd, { bigint: true })
  if (!directory.isDirectory()) throw new Error('Command approval requires an existing directory')
  const policy = getManagedWorkPolicy()
  // Preserve existing exact grants when the new policy option is omitted/disabled.
  const { useLegacyWindowsSandbox, ...previousPolicyFields } = policy
  const policyIdentity = { ...previousPolicyFields, ...(useLegacyWindowsSandbox ? { useLegacyWindowsSandbox } : {}) }
  const mode = params.executionMode === 'host' ? 'host' : effectiveSandboxBackend(undefined, policy)
  const projectEdit = mode === 'mxc' && params.shell === 'powershell'
    ? reviewedProjectEdit(params.command, canonicalCwd)
    : undefined
  const identity = createHash('sha256')
    .update(
      JSON.stringify([
        2,
        params.command,
        canonicalCwd,
        `${directory.dev}:${directory.ino}:${directory.birthtimeNs}`,
        params.shell,
        mode,
        policyIdentity,
        ...(projectEdit ? [projectEdit] : []),
      ])
    )
    .digest('hex')
  return { identity, canonicalCwd, projectEdit }
}

export function reviewedProjectEdit(command: string, project: string, plan = classifyPowerShell(command, project)) {
  const write = plan.operations.find(({ operation }) => operation === 'write')
  if (plan.unknown || plan.destructive || !write ||
      plan.operations.some(({ path: target }) => path.relative(write.path, target) !== ''))
    return undefined
  const relativePath = path.relative(project, write.path)
  if (!relativePath || path.isAbsolute(relativePath) || relativePath === '..' || relativePath.startsWith('..\\') ||
      relativePath.includes(':') || !isLocalWindowsPath(write.path))
    return undefined
  const file = lstatSync(write.path, { throwIfNoEntry: false })
  if (!file?.isFile() || file.nlink !== 1 || file.size > 64 * 1024) return undefined
  const review = describeFileAccess(write.path, 'write')
  if (path.relative(write.path, review.canonicalPath) || !review.directoryIdentities) return undefined
  return {
    relativePath,
    fileIdentity: mxcResourceIdentity(review.canonicalPath),
    directoryIdentities: review.directoryIdentities,
  }
}
