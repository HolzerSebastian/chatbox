import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
import { FileAccessCapabilitySchema } from '@shared/work-mode-policy'
import { z } from 'zod'
import type { ApprovalPauseReason } from '../../message-approval'

const approvalKey = z.string().regex(/^[a-f0-9]{64}$/)
const scopeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('global') }),
  z.object({ type: z.literal('chat'), id: z.string().min(1) }),
  z.object({ type: z.literal('project'), id: z.string().min(1) }),
])
const datedApprovalRulesSchema = z
  .object({
    v: z.literal(2),
    allow: z.record(approvalKey, z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)),
    /** Optional metadata for inspectable capabilities; legacy exact grants stay compact. */
    details: z.record(approvalKey, z.object({ scope: scopeSchema, task: z.string().max(10000) })).optional(),
  })
  .strict()
/** One SHA-256 key and grant timestamp per decision. Zero means an undated legacy grant. */
export const ApprovalRulesSchema = z
  .union([
    datedApprovalRulesSchema,
    z
      .object({ v: z.literal(1), allow: z.record(approvalKey, z.literal(1)) })
      .strict()
      .transform((legacy) => ({
        v: 2 as const,
        allow: Object.fromEntries(Object.keys(legacy.allow).map((key) => [key, 0])),
      })),
  ])
  .pipe(datedApprovalRulesSchema)
export type ApprovalRules = z.infer<typeof ApprovalRulesSchema>
export type ApprovalScope = { type: 'global' } | { type: 'chat'; id: string } | { type: 'project'; id: string }
export interface ApprovalRuleContext {
  sessionId?: string
  /** Stable project identity supplied by the host, never inferred from a command's workdir. */
  projectId?: string
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)])
    )
  }
  return value
}

/** Excludes call IDs, explanations, retry IDs and file versions, which change between identical tasks. */
export function approvalTaskIdentity(toolName: string, args: unknown, pause: ApprovalPauseReason): string {
  // Main binds exact command bytes, actual shell, canonical cwd, mode and policy.
  // Optional/default shell arguments and retry prose cannot change that boundary.
  if ((pause.type === 'user_exec_approval' || pause.type === 'command_escalation_approval') && pause.commandIdentity)
    return JSON.stringify([3, toolName, pause.commandIdentity])
  // A validated file capability covers the requested resource and operation, independent of text payload.
  // Execution mode, canonical resource and current machine policy remain part of the match.
  if (pause.type === 'file_mutation_approval' && pause.capability)
    return JSON.stringify(canonical([2, pause.capability]))
  // The resolved workdir below is authoritative. Retry prose and timing do not change the authorized command.
  const taskArgs =
    toolName === 'run_command' && args && typeof args === 'object' && !Array.isArray(args)
      ? Object.fromEntries(
          Object.entries(args).filter(
            ([key]) => !['workdir', 'timeout', 'justification', 'sandbox_permissions'].includes(key)
          )
        )
      : args
  const boundary =
    pause.type === 'user_exec_approval' || pause.type === 'command_escalation_approval'
      ? {
          command: pause.command,
          workdir: pause.workdir,
          ...(pause.commandIdentity ? { commandIdentity: pause.commandIdentity } : {}),
        }
      : pause.type === 'file_mutation_approval'
        ? { title: pause.title }
        : { action: pause.action, preview: pause.preview, details: pause.details }
  return JSON.stringify(canonical([1, toolName, taskArgs, pause.type, boundary]))
}

export function approvalTaskIdentities(toolName: string, args: unknown, pause: ApprovalPauseReason): string[] {
  return pause.type === 'file_mutation_approval' && pause.capabilities
    ? pause.capabilities.map((capability) =>
        approvalTaskIdentity(toolName, args, { ...pause, capabilities: undefined, capability })
      )
    : [approvalTaskIdentity(toolName, args, pause)]
}

function ruleKey(task: string, scope: ApprovalScope): string {
  if (scope.type !== 'global' && !scope.id) throw new Error('A scoped approval requires an identity')
  return bytesToHex(sha256(JSON.stringify([scope.type, scope.type === 'global' ? null : scope.id, task])))
}

function hasGrant(rules: ApprovalRules | undefined, key: string): boolean {
  const grantedAt = rules?.allow?.[key]
  return (
    rules?.v === 2 &&
    !!rules.allow &&
    Object.hasOwn(rules.allow, key) &&
    typeof grantedAt === 'number' &&
    Number.isSafeInteger(grantedAt) &&
    grantedAt >= 0
  )
}

export function rememberApproval(
  rules: ApprovalRules | undefined,
  task: string,
  scope: ApprovalScope,
  now = Date.now()
): ApprovalRules {
  const key = ruleKey(task, scope)
  const capability = fileCapability(task)
  if (rules && hasGrant(rules, key)) {
    // Older Legacy Windows exact grants omitted capability metadata. A reviewed
    // re-grant can add it without changing the original grant date or scope.
    if (capability && !rules.details?.[key]) return { ...rules, details: { ...rules.details, [key]: { scope, task } } }
    return rules
  }
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('Invalid approval date')
  return {
    v: 2,
    allow: { ...rules?.allow, [key]: now },
    ...(capability
      ? { details: { ...rules?.details, [key]: { scope, task } } }
      : rules?.details
        ? { details: rules.details }
        : {}),
  }
}

/** Includes the cutoff date and undated grants; revocation does not refresh surviving grants. */
export function revokeApprovalRules(
  rules: ApprovalRules | undefined,
  olderThanDays?: number,
  now = Date.now()
): ApprovalRules {
  if (
    olderThanDays !== undefined &&
    (!Number.isSafeInteger(olderThanDays) || olderThanDays < 1 || olderThanDays > Number.MAX_SAFE_INTEGER / 86_400_000)
  )
    throw new Error('Days must be a positive whole number')
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('Invalid approval date')
  if (olderThanDays === undefined) return { v: 2, allow: {} }
  const cutoff = now - olderThanDays * 86_400_000
  const allow = Object.fromEntries(
    Object.entries(rules?.allow ?? {}).filter(([, grantedAt]) => grantedAt !== 0 && grantedAt > cutoff)
  )
  if (rules && Object.keys(allow).length === Object.keys(rules.allow).length) return rules
  return {
    v: 2,
    allow,
    ...(rules?.details
      ? { details: Object.fromEntries(Object.entries(rules.details).filter(([key]) => Object.hasOwn(allow, key))) }
      : {}),
  }
}

export function hasRememberedApproval(
  rules: ApprovalRules | undefined,
  task: string,
  context: ApprovalRuleContext
): boolean {
  if (!rules || rules.v !== 2) return false
  return (
    hasGrant(rules, ruleKey(task, { type: 'global' })) ||
    (!!context.sessionId && hasGrant(rules, ruleKey(task, { type: 'chat', id: context.sessionId }))) ||
    (!!context.projectId && hasGrant(rules, ruleKey(task, { type: 'project', id: context.projectId }))) ||
    matchesFileCapability(rules, task, context)
  )
}

function fileCapability(task: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(task)
    if (value[0] === 2) {
      const capability = FileAccessCapabilitySchema.safeParse(value[1])
      if (capability.success) return capability.data
    }
  } catch {
    return undefined
  }
  return undefined
}

function matchesFileCapability(rules: ApprovalRules, task: string, context: ApprovalRuleContext): boolean {
  const requested = fileCapability(task)
  if (!requested) return false
  const normalized = (value: unknown) =>
    typeof value === 'string'
      ? (requested.platform === 'win32' ? value.replaceAll('\\', '/').toLowerCase() : value).replace(/\/+$/, '')
      : ''
  return Object.entries(rules.details ?? {}).some(([key, detail]) => {
    if (!hasGrant(rules, key) || ruleKey(detail.task, detail.scope) !== key) return false
    if (detail.scope.type === 'chat' && detail.scope.id !== context.sessionId) return false
    if (detail.scope.type === 'project' && detail.scope.id !== context.projectId) return false
    const allowed = fileCapability(detail.task)
    if (
      !allowed ||
      allowed.resourceType !== 'directory' ||
      allowed.access !== requested.access ||
      allowed.executionMode !== requested.executionMode ||
      allowed.policyKey !== requested.policyKey ||
      allowed.platform !== requested.platform
    )
      return false
    const root = normalized(allowed.canonicalPath),
      target = normalized(requested.canonicalPath)
    const allowedIdentities = allowed.directoryIdentities as Record<string, string> | undefined
    const requestedIdentities = requested.directoryIdentities as Record<string, string> | undefined
    // A fresh native plan cannot inherit an old grant lacking object identities.
    if (!!allowedIdentities !== !!requestedIdentities) return false
    if (
      allowedIdentities &&
      (!requestedIdentities ||
        Object.entries(allowedIdentities).some(([resource, identity]) => requestedIdentities[resource] !== identity))
    )
      return false
    // Native planning canonicalizes each request; only path-segment containment can inherit a directory capability.
    return root.length > 1 && (target === root || target.startsWith(`${root}/`))
  })
}

export function revokeApprovalKey(rules: ApprovalRules | undefined, key: string): ApprovalRules {
  const allow = { ...rules?.allow }
  delete allow[key]
  const details = { ...rules?.details }
  delete details[key]
  return { v: 2, allow, ...(rules?.details ? { details } : {}) }
}
