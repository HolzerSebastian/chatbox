import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
import { z } from 'zod'
import type { ApprovalPauseReason } from '../../message-approval'

const approvalKey = z.string().regex(/^[a-f0-9]{64}$/)
const datedApprovalRulesSchema = z
  .object({
    v: z.literal(2),
    allow: z.record(approvalKey, z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)),
  })
  .strict()
/** One SHA-256 key and grant timestamp per decision. Zero means an undated legacy grant. */
export const ApprovalRulesSchema = z.union([
  datedApprovalRulesSchema,
  z
    .object({ v: z.literal(1), allow: z.record(approvalKey, z.literal(1)) })
    .strict()
    .transform((legacy) => ({
      v: 2 as const,
      allow: Object.fromEntries(Object.keys(legacy.allow).map((key) => [key, 0])),
    })),
])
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
      ? { command: pause.command, workdir: pause.workdir }
      : pause.type === 'file_mutation_approval'
        ? { title: pause.title }
        : { action: pause.action, preview: pause.preview, details: pause.details }
  return JSON.stringify(canonical([1, toolName, taskArgs, pause.type, boundary]))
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
  if (rules && hasGrant(rules, key)) return rules
  if (!Number.isSafeInteger(now) || now < 0) throw new Error('Invalid approval date')
  return { v: 2, allow: { ...rules?.allow, [key]: now } }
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
  return { v: 2, allow }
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
    (!!context.projectId && hasGrant(rules, ruleKey(task, { type: 'project', id: context.projectId })))
  )
}
