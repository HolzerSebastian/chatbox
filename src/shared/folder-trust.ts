export type FolderTrustTier = 'workspace' | 'trusted' | 'regular'
const executableResource = /\.(?:ps1|psm1|psd1|sh|bash|zsh|bat|cmd|exe|dll|com|mjs|cjs|js|ts|py|rb|pl|vbs|hta|lnk)$/i
const dataResource = /\.(?:txt|md|csv|tsv|log|rst|json|yaml|yml|xml|png|jpg|jpeg|webp|gif|pdf)$/i
export const PROTECTED_RESOURCE_NAME =
  /^(?:\.ssh|\.aws|\.gnupg|\.kube|\.docker|\.config|\.codex|\.claude|\.npmrc|\.netrc|\.env(?:\..*)?)$/i

/** Trust does not turn scripts, unknown behavior, or multi-resource changes into low-risk operations. */
export function automaticTrustedAccess(path: string, access: 'read' | 'write', allowWrites: boolean): boolean {
  return access === 'read' || (allowWrites && dataResource.test(path) && !executableResource.test(path))
}
export function assessFileCommand(
  operations: { operation: 'read' | 'write'; path: string; tier: FolderTrustTier; automatic: boolean }[],
  unknown: boolean,
  command: string
): { automatic: boolean; risk: 'low' | 'medium' | 'unknown' } {
  if (unknown || !operations.length) return { automatic: false, risk: 'unknown' }
  const medium =
    operations.filter((item) => item.operation === 'write').length > 1 ||
    /\badd-content\b/i.test(command) ||
    command.length > 50_000
  const risk = medium ? 'medium' : 'low'
  return { risk, automatic: operations.every((item) => item.automatic && (item.tier === 'workspace' || !medium)) }
}
