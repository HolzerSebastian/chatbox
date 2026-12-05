import { createHash } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { isLocalWindowsPath } from './mxc'
import { effectiveSandboxBackend, getManagedWorkPolicy } from './preferences'

export function assertCommandIdentity(params: Parameters<typeof describeCommandIdentity>[0], expected?: string): void {
  if (expected !== undefined && (!/^[a-f0-9]{64}$/.test(expected) || describeCommandIdentity(params) !== expected))
    throw new Error(
      'Command authorization context changed. Review the command in its current execution mode and policy.'
    )
}

export function describeCommandIdentity(params: {
  command: string
  cwd: string
  shell: string
  executionMode: 'host' | 'work-mode'
}): string {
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
  return createHash('sha256')
    .update(
      JSON.stringify([
        2,
        params.command,
        canonicalCwd,
        `${directory.dev}:${directory.ino}:${directory.birthtimeNs}`,
        params.shell,
        mode,
        policyIdentity,
      ])
    )
    .digest('hex')
}
