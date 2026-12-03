import { sha256 } from '@noble/hashes/sha256'
import { bytesToHex } from '@noble/hashes/utils'
import { z } from 'zod'
import type { ApprovalPauseReason } from '../../message-approval'

/** One SHA-256 key per grant; commands, file contents and paths are not duplicated in settings. */
export const ApprovalRulesSchema = z
  .object({
    v: z.literal(1),
    allow: z.record(z.string().regex(/^[a-f0-9]{64}$/), z.literal(1)),
  })
  .strict()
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

export function rememberApproval(rules: ApprovalRules | undefined, task: string, scope: ApprovalScope): ApprovalRules {
  return { v: 1, allow: { ...rules?.allow, [ruleKey(task, scope)]: 1 } }
}

export function hasRememberedApproval(
  rules: ApprovalRules | undefined,
  task: string,
  context: ApprovalRuleContext
): boolean {
  if (!rules || rules.v !== 1) return false
  return (
    rules.allow[ruleKey(task, { type: 'global' })] === 1 ||
    (!!context.sessionId && rules.allow[ruleKey(task, { type: 'chat', id: context.sessionId })] === 1) ||
    (!!context.projectId && rules.allow[ruleKey(task, { type: 'project', id: context.projectId })] === 1)
  )
}
