import { randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { hostExecutionPermitted } from '../shared/work-mode-policy'
import { assertCommandIdentity, describeCommandIdentity } from './sandbox/command-identity'
import { readWindowsManagedWorkPolicy } from './sandbox/mxc'
import { resolveUserExecCwd, type UserExecParams } from './skills/user-exec-runner'
import { readUnixManagedWorkPolicy } from './work-mode-policy'

export function assertHostExecutionPermitted(): void {
  const policy = process.platform === 'win32' ? readWindowsManagedWorkPolicy(true) : readUnixManagedWorkPolicy()
  if (!hostExecutionPermitted(policy))
    throw new Error(
      'Host execution is disabled by managed policy. Both allowHostExecution and allowUnrestrictedHostExecution must be true. Restricted permissions cannot be enforced outside the sandbox.'
    )
}

function identity(owner: number, params: UserExecParams): string {
  if (
    typeof params.cwd !== 'string' ||
    !params.cwd ||
    params.cwd.includes('\0') ||
    [params.command, params.sessionId, params.toolCallId].some(
      (value) => typeof value !== 'string' || !value || value.includes('\0')
    )
  )
    throw new Error('Host execution requires an exact command, working directory, chat and invocation')
  const shell = params.shell ?? (process.platform === 'win32' ? 'powershell' : 'bash')
  if (shell !== 'bash' && !(process.platform === 'win32' && shell === 'powershell'))
    throw new Error('This host execution backend requires a supported shell')
  if (
    params.timeout !== undefined &&
    (!Number.isSafeInteger(params.timeout) || params.timeout <= 0 || params.timeout > 2_147_483_647)
  )
    throw new Error('Host execution requires a valid positive timeout')
  const cwd = resolveUserExecCwd(params)
  assertCommandIdentity(
    { command: params.command, cwd, shell, executionMode: 'host' },
    params.commandIdentity
  )
  const nativeIdentity = describeCommandIdentity({
    command: params.command,
    cwd,
    shell,
    executionMode: 'host',
  })
  return JSON.stringify([
    owner,
    params.sessionId,
    params.toolCallId,
    params.command,
    cwd,
    realpathSync.native(cwd),
    shell,
    params.timeout ?? 120_000,
    params.retryOf ?? null,
    params.injectBundledNode === true,
    nativeIdentity,
  ])
}

/** Owned by main; renderer audit strings, remembered approvals and AI assessments are not execution capabilities. */
export class HostExecutionApprovals {
  private grants = new Map<string, { owner: number; sessionId?: string; identity: string; expires: number }>()
  revokeSession(owner: number, sessionId: string): void {
    for (const [token, grant] of this.grants) {
      if (grant.owner === owner && grant.sessionId === sessionId) this.grants.delete(token)
    }
  }

  issue(owner: number, params: UserExecParams): string {
    assertHostExecutionPermitted()
    for (const [key, value] of this.grants) if (value.expires < Date.now()) this.grants.delete(key)
    if (this.grants.size >= 256) throw new Error('Too many pending host approvals')
    const token = randomUUID()
    this.grants.set(token, {
      owner,
      sessionId: params.sessionId,
      identity: identity(owner, params),
      expires: Date.now() + 60_000,
    })
    return token
  }
  consume(owner: number, params: UserExecParams & { hostApprovalToken?: string }): void {
    assertHostExecutionPermitted()
    const token = params.hostApprovalToken ?? ''
    const grant = this.grants.get(token)
    if (!grant || grant.expires < Date.now() || grant.identity !== identity(owner, params))
      throw new Error('A fresh Allow Once decision is required for this exact host invocation')
    this.grants.delete(token)
  }
}
export const hostExecutionApprovals = new HostExecutionApprovals()
