import { createHash } from 'node:crypto'
import { realpathSync, statSync, lstatSync } from 'node:fs'
import path from 'node:path'
import type { FileAccessCapability } from '../../shared/work-mode-policy'
import { describeFileAccess } from './file-access'
import { classifyPowerShell, isLocalWindowsPath, type MxcProjectEdit } from './mxc'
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
  let projectEdit: MxcProjectEdit | undefined
  if (mode === 'mxc' && params.shell === 'powershell') {
    const plan = classifyPowerShell(params.command, canonicalCwd)
    projectEdit = plan.unknown && !plan.destructive
      ? scopedProjectEdit(canonicalCwd, [describeFileAccess(canonicalCwd, 'write', true)])
      : reviewedProjectEdit(params.command, canonicalCwd, plan) ?? scopedProjectEdit(canonicalCwd, [])
  }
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

export function scopedProjectEdit(project: string, grants: FileAccessCapability[]): MxcProjectEdit | undefined {
  const scopes: MxcProjectEdit['scopes'] = []
  if (!grants.length)
    return { scopes, directoryIdentities: describeFileAccess(project, 'read', true).directoryIdentities ?? {} }
  const directoryIdentities: Record<string, string> = {}
  for (const grant of grants) {
    const relativePath = path.relative(project, grant.canonicalPath)
    const directory = grant.resourceType === 'directory'
    if ((!relativePath && !directory) || path.isAbsolute(relativePath) || relativePath === '..' ||
        relativePath.startsWith('..\\') || relativePath.includes(':') ||
        path.relative(grant.path, grant.canonicalPath)) return undefined
    const parent = directory ? grant.canonicalPath : path.dirname(grant.canonicalPath)
    if (!grant.directoryIdentities?.[parent.replaceAll('\\', '/').toLowerCase()]) return undefined
    scopes.push({ relativePath, directory, writable: grant.access === 'write', fileIdentity: grant.fileIdentity ?? null })
    Object.assign(directoryIdentities, grant.directoryIdentities)
  }
  return { scopes, directoryIdentities }
}

export function outsideFileProjectEdit(project: string, grant: FileAccessCapability): MxcProjectEdit | undefined {
  if (grant.resourceType !== 'file') return undefined
  const exact = scopedProjectEdit(path.dirname(grant.canonicalPath), [grant])
  const workspace = exact && scopedProjectEdit(project, [])
  if (!exact || !workspace) return undefined
  return {
    ...workspace,
    scopedFile: {
      path: grant.canonicalPath,
      identity: grant.fileIdentity ?? null,
      writable: grant.access === 'write',
      directoryIdentities: exact.directoryIdentities,
    },
  }
}

export function reviewedProjectEdit(command: string, project: string, plan = classifyPowerShell(command, project)): MxcProjectEdit | undefined {
  if (plan.unknown || plan.destructive) return undefined
  const operations = new Map<string, { target: string; access: 'read' | 'write' }>()
  for (const { path: target, operation } of plan.operations) {
    const relative = path.relative(project, target)
    if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..\\') ||
        relative.includes(':') || !isLocalWindowsPath(target)) return undefined
    const key = target.toLowerCase()
    if (operation === 'write' || !operations.has(key)) operations.set(key, { target, access: operation })
  }
  const grants: FileAccessCapability[] = []
  for (const { target, access } of operations.values()) {
    const file = lstatSync(target, { throwIfNoEntry: false })
    if ((file && !file.isDirectory() && (!file.isFile() || file.nlink !== 1)) || (!file && access === 'read'))
      return undefined
    grants.push(describeFileAccess(target, access, path.relative(project, target) === ''))
  }
  return scopedProjectEdit(project, grants)
}
