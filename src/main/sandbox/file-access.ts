import { createHash, randomUUID } from 'node:crypto'
import { closeSync, existsSync, openSync, realpathSync, statSync } from 'node:fs'
import { userInfo } from 'node:os'
import path from 'node:path'
import {
  type FileAccessCapability,
  FileAccessCapabilitySchema,
  sameFileAccessCapability,
} from '../../shared/work-mode-policy'
import { readUnixManagedWorkPolicy } from '../work-mode-policy'
import { isLocalWindowsPath, mxcResourceIdentity, readWindowsManagedWorkPolicy } from './mxc'
import { unsafeResolvedPathReason } from './path-safety'
import { effectiveSandboxBackend } from './preferences'
import { trustedFileAccess } from './trusted-folders'

function canonicalTarget(file: string): string {
  let ancestor = file
  const suffix: string[] = []
  while (!existsSync(ancestor)) {
    const parent = path.dirname(ancestor)
    if (parent === ancestor) throw new Error('Resource has no accessible local ancestor')
    suffix.unshift(path.basename(ancestor))
    ancestor = parent
  }
  return path.join(realpathSync.native(ancestor), ...suffix)
}

function resourceIdentity(file: string): string {
  if (process.platform === 'win32') return mxcResourceIdentity(file)
  const metadata = statSync(file, { bigint: true })
  return createHash('sha256').update(`${metadata.dev}:${metadata.ino}:${metadata.birthtimeNs}`).digest('hex')
}

function directoryIdentities(file: string): Record<string, string> {
  const identities: Record<string, string> = {}
  let directory = existsSync(file) && statSync(file).isDirectory() ? file : path.dirname(file)
  while (!existsSync(directory)) directory = path.dirname(directory)
  for (;;) {
    const canonical = realpathSync.native(directory)
    const key = process.platform === 'win32' ? canonical.replaceAll('\\', '/').toLowerCase() : canonical
    identities[key] = resourceIdentity(canonical)
    const parent = path.dirname(directory)
    if (parent === directory) return identities
    directory = parent
  }
}

export function describeFileAccess(
  file: string,
  access: 'read' | 'write',
  authorizedWorkspace = false
): FileAccessCapability {
  const resolved = path.resolve(file)
  // Do this before any metadata read. Ordinary web/service exceptions never authorize SMB.
  if (process.platform === 'win32' && !isLocalWindowsPath(resolved))
    throw new Error('Network filesystem access is unavailable through this Work Mode backend')
  const canonicalPath = canonicalTarget(resolved)
  const startupFiles = ['.bashrc', '.bash_profile', '.profile', '.zshrc', '.zprofile', '.gitconfig'].map((name) =>
    path.join(userInfo().homedir, name)
  )
  if (access === 'write' && startupFiles.some((file) => path.relative(file, canonicalPath) === ''))
    throw new Error('Automatic host startup files cannot be modified through scoped agent permissions')
  if (process.platform === 'win32' && !isLocalWindowsPath(canonicalPath))
    throw new Error('Network filesystem aliases are not authorized')
  if (!authorizedWorkspace) {
    const reason = unsafeResolvedPathReason(resolved) ?? unsafeResolvedPathReason(canonicalPath)
    if (reason) throw new Error(`This protected or broad resource cannot be granted: ${resolved}. ${reason}`)
  }
  const sensitive = /(?:^|[\\/])(?:\.ssh|\.aws|\.gnupg|\.kube|\.docker|\.npmrc|\.netrc|\.env(?:\.[^\\/]*)?)(?:[\\/]|$)/i
  if (sensitive.test(resolved) || sensitive.test(canonicalPath))
    throw new Error(
      `Access to credentials or protected files is denied: ${resolved}. Choose a folder without credential or protected configuration components.`
    )
  if (access === 'write' && /(?:^|[\\/])\.git[\\/](?:config|hooks)(?:[\\/]|$)/i.test(canonicalPath))
    throw new Error('Git startup configuration and hooks cannot be modified through scoped permissions')
  if (existsSync(canonicalPath) && statSync(canonicalPath).isFile() && statSync(canonicalPath).nlink > 1)
    throw new Error('Scoped access to hard-linked files cannot be safely enforced')
  const policy = process.platform === 'win32' ? readWindowsManagedWorkPolicy() : readUnixManagedWorkPolicy()
  // A newly introduced disabled option does not invalidate existing MXC grants.
  const { allowSandboxSwitching, useLegacyWindowsSandbox, ...previousPolicyFields } = policy
  const policyIdentity = {
    ...previousPolicyFields,
    ...(allowSandboxSwitching ? { allowSandboxSwitching } : {}),
    ...(useLegacyWindowsSandbox ? { useLegacyWindowsSandbox } : {}),
  }
  const backend = effectiveSandboxBackend(undefined, policy)
  return {
    kind: 'filesystem',
    access,
    path: resolved,
    canonicalPath,
    resourceType: existsSync(canonicalPath) && statSync(canonicalPath).isDirectory() ? 'directory' : 'file',
    platform: process.platform as FileAccessCapability['platform'],
    executionMode: backend === 'legacy' ? 'legacy' : 'sandbox',
    policyKey: createHash('sha256')
      .update(JSON.stringify([1, policyIdentity, backend]))
      .digest('hex'),
    directoryIdentities: directoryIdentities(canonicalPath),
    ...(access === 'read' && existsSync(canonicalPath) && statSync(canonicalPath).isFile()
      ? { fileIdentity: resourceIdentity(canonicalPath) }
      : {}),
  }
}

/** MXC cannot create a missing file through an exact-file policy entry. */
export function prepareMxcFileAccess(capability: FileAccessCapability): void {
  if (capability.access !== 'write' || capability.resourceType !== 'file') return
  // Called only with main-owned, consumed approvals, immediately before the MXC launch.
  // Revalidate before any host mutation; never provision a parent or truncate existing data.
  if (!sameFileAccessCapability(describeFileAccess(capability.path, capability.access), capability))
    throw new Error('Resource or policy changed before file creation')
  if (!existsSync(capability.canonicalPath)) {
    try {
      closeSync(openSync(capability.canonicalPath, 'wx'))
    } catch (error) {
      // Another invocation may have created the target. It must still pass revalidation below.
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST'))
        throw new Error('Could not prepare the approved file. Its parent must exist and permit file creation.', {
          cause: error,
        })
    }
  }
  if (!sameFileAccessCapability(describeFileAccess(capability.path, capability.access), capability))
    throw new Error('Resource or policy changed during file creation')
}

/** A freshly reviewed capability extends one sandbox launch, never host execution. */
export class FileAccessApprovals {
  private grants = new Map<
    string,
    {
      owner: number
      sessionId: string
      toolCallId: string
      capability: FileAccessCapability
      automatic: boolean
      resourceIdentity?: string
      expires: number
    }
  >()
  issue(owner: number, sessionId: string, toolCallId: string, value: FileAccessCapability, automatic = false): string {
    if (!sessionId || !toolCallId) throw new Error('Resource approval requires a chat and invocation')
    const capability = FileAccessCapabilitySchema.parse(value)
    if (!sameFileAccessCapability(describeFileAccess(capability.path, capability.access), capability))
      throw new Error('The resource or policy changed; review it again')
    if (automatic && !trustedFileAccess(capability.path, capability.access).automatic)
      throw new Error('Automatic trusted-folder access is no longer available')
    for (const [key, grant] of this.grants) if (grant.expires < Date.now()) this.grants.delete(key)
    if (this.grants.size >= 256) throw new Error('Too many pending resource approvals')
    const token = randomUUID()
    this.grants.set(token, {
      owner,
      sessionId,
      toolCallId,
      capability,
      automatic,
      resourceIdentity: existsSync(capability.canonicalPath) ? resourceIdentity(capability.canonicalPath) : undefined,
      expires: Date.now() + 60_000,
    })
    return token
  }
  consume(owner: number, sessionId: string, toolCallId: string, token: string): FileAccessCapability {
    const grant = this.grants.get(token)
    if (
      !grant ||
      grant.owner !== owner ||
      grant.sessionId !== sessionId ||
      grant.toolCallId !== toolCallId ||
      grant.expires < Date.now()
    )
      throw new Error('A fresh scoped resource approval is required')
    this.grants.delete(token)
    const currentIdentity = existsSync(grant.capability.canonicalPath)
      ? resourceIdentity(grant.capability.canonicalPath)
      : undefined
    if (currentIdentity !== grant.resourceIdentity) throw new Error('Resource was replaced after approval')
    if (!sameFileAccessCapability(describeFileAccess(grant.capability.path, grant.capability.access), grant.capability))
      throw new Error('Resource or policy changed after approval')
    if (grant.automatic && !trustedFileAccess(grant.capability.path, grant.capability.access).automatic)
      throw new Error('Trusted-folder automatic access was removed before execution')
    return grant.capability
  }
}
export const fileAccessApprovals = new FileAccessApprovals()
