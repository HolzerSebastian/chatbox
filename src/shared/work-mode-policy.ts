import { z } from 'zod'
import type { FolderTrustTier } from './folder-trust'

export const WORK_NETWORK_MODES = [
  'internet_only',
  'internet_and_localhost',
  'whitelisted_internal',
  'unrestricted',
] as const
const endpoint = z
  .object({
    host: z
      .string()
      .min(1)
      .max(253)
      .refine((host) => /^[a-zA-Z0-9.:-]+$/.test(host)),
    port: z.number().int().min(1).max(65535),
    protocol: z.enum(['http', 'https']),
    /** Optional exact IP pins; also identify internal services hosted on public IPs. */
    addresses: z.array(z.string().min(1).max(45)).max(32).optional(),
  })
  .strict()

/** Loaded by the main process from protected machine configuration, never user settings. */
export const ManagedWorkPolicySchema = z
  .object({
    version: z.literal(1),
    networkMode: z.enum(WORK_NETWORK_MODES).default('internet_only'),
    essentialServices: z.array(endpoint).max(128).default([]),
    internalServices: z.array(endpoint).max(128).default([]),
    allowHostExecution: z.boolean().default(false),
    // Host execution cannot enforce restricted network/filesystem policy. This is an explicit admin exception.
    allowUnrestrictedHostExecution: z.boolean().default(false),
    runtimeReadPaths: z.array(z.string().min(1)).max(128).default([]),
    allowLocalMcp: z.boolean().default(false),
    // Manual user selection only; unavailable MXC automatically uses Legacy Windows.
    allowSandboxSwitching: z.boolean().default(false),
    useLegacyWindowsSandbox: z.boolean().default(false),
  })
  .strict()
export type ManagedWorkPolicy = z.infer<typeof ManagedWorkPolicySchema>
export const DEFAULT_MANAGED_WORK_POLICY = ManagedWorkPolicySchema.parse({ version: 1 })

export const FileAccessCapabilitySchema = z
  .object({
    kind: z.literal('filesystem'),
    access: z.enum(['read', 'write']),
    path: z.string().min(1),
    canonicalPath: z.string().min(1),
    resourceType: z.enum(['file', 'directory']),
    platform: z.enum(['win32', 'darwin', 'linux']),
    policyKey: z.string().regex(/^[a-f0-9]{64}$/),
    executionMode: z.enum(['sandbox', 'legacy']),
    // Native directory object identities invalidate grants after local replacement.
    // Optional for reading historical settings; fresh main-owned plans always supply it.
    directoryIdentities: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)).optional(),
    fileIdentity: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict()
export type FileAccessCapability = z.infer<typeof FileAccessCapabilitySchema>

/** IPC/schema parsing may reorder fields. Compare validated identities, not wire key order. */
export function sameFileAccessCapability(left: unknown, right: unknown): boolean {
  const a = FileAccessCapabilitySchema.safeParse(left)
  const b = FileAccessCapabilitySchema.safeParse(right)
  const ordered = (value: FileAccessCapability) => ({
    ...value,
    ...(value.directoryIdentities
      ? {
          directoryIdentities: Object.fromEntries(
            Object.entries(value.directoryIdentities).sort(([x], [y]) => x.localeCompare(y))
          ),
        }
      : {}),
  })
  return a.success && b.success && JSON.stringify(ordered(a.data)) === JSON.stringify(ordered(b.data))
}
export interface WorkUrlResult {
  status: number
  content: string
  base64?: string
  contentType?: string
  redirect?: string
}

export function hostExecutionPermitted(policy: ManagedWorkPolicy): boolean {
  return policy.allowHostExecution && policy.allowUnrestrictedHostExecution
}

export const SandboxPreferencesSchema = z
  .object({
    backend: z.enum(['mxc', 'legacy']).default('mxc'),
    /** Explicit selection; absent means use the administrator's default. */
    backendOverride: z.enum(['mxc', 'legacy']).optional(),
    trustedFolders: z
      .array(
        z
          .object({
            path: z.string().min(1),
            canonicalPath: z.string().min(1),
            allowWrites: z.boolean().default(false),
          })
          .strict()
      )
      .max(128)
      .default([]),
  })
  .strict()
export type SandboxPreferences = z.infer<typeof SandboxPreferencesSchema>
export const DEFAULT_SANDBOX_PREFERENCES = SandboxPreferencesSchema.parse({})
export interface FileAccessPlan {
  authorized: boolean
  autoAuthorized?: boolean
  tier?: FolderTrustTier
  capability: FileAccessCapability
}
export interface WorkCommandPlan {
  unknown: boolean
  destructive?: boolean
  operations: { operation: 'read' | 'write'; path: string }[]
  assessment?: { automatic: boolean; risk: 'low' | 'medium' | 'unknown' }
  backend?: 'mxc' | 'legacy' | 'srt'
  projectPathNotice?: string
}

/** Never forward arbitrary parent environment variables or application credentials. */
export function sanitizedWorkEnvironment(source: Record<string, string | undefined>): Record<string, string> {
  const allowed = new Set([
    'PATH',
    'PATHEXT',
    'SYSTEMROOT',
    'WINDIR',
    'SYSTEMDRIVE',
    'COMSPEC',
    'LANG',
    'LC_ALL',
    'TERM',
  ])
  return Object.fromEntries(
    Object.entries(source).filter(([key, value]) => allowed.has(key.toUpperCase()) && value !== undefined)
  ) as Record<string, string>
}
