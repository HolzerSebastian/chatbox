import { existsSync, lstatSync, readFileSync } from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_MANAGED_WORK_POLICY,
  type ManagedWorkPolicy,
  ManagedWorkPolicySchema,
} from '../shared/work-mode-policy'

export function managedWorkPolicyPath(): string {
  if (process.platform === 'win32')
    return path.join(process.env.ProgramData || 'C:\\ProgramData', 'KID-Chat-Desktop', 'policy.json')
  return process.platform === 'darwin'
    ? '/Library/Application Support/KID-Chat-Desktop/policy.json'
    : '/etc/kid-chat-desktop/policy.json'
}

/** Unix machine policy must have root-owned, non-writable, non-link ancestors. Windows is read by the ACL-validating helper. */
export function readUnixManagedWorkPolicy(): ManagedWorkPolicy {
  const file = managedWorkPolicyPath()
  if (!existsSync(file)) return DEFAULT_MANAGED_WORK_POLICY
  for (let current = file; ; current = path.dirname(current)) {
    const stat = lstatSync(current)
    if (stat.isSymbolicLink() || stat.uid !== 0 || (stat.mode & 0o022) !== 0)
      throw new Error('Managed Work Mode policy is not protected by system ownership and permissions')
    if (current === path.dirname(current)) break
  }
  return ManagedWorkPolicySchema.parse(JSON.parse(readFileSync(file, 'utf8')))
}
