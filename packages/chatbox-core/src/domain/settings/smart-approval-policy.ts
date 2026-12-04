import { z } from 'zod'

export const DEFAULT_SMART_APPROVAL_POLICY = {
  autoResponseTimer: true,
  timeoutSeconds: 180,
  approveOnTimeout: false,
}

export const MAX_APPROVAL_TIMEOUT_SECONDS = Math.floor(Number.MAX_SAFE_INTEGER / 1000)
export const SmartApprovalPolicySchema = z.object({
  autoResponseTimer: z.boolean(),
  timeoutSeconds: z.number().int().min(1).max(MAX_APPROVAL_TIMEOUT_SECONDS),
  approveOnTimeout: z.boolean(),
})
export type SmartApprovalPolicy = z.infer<typeof SmartApprovalPolicySchema>

/** Invalid or legacy settings must never silently enable automatic approval. */
export function resolveSmartApprovalPolicy(value: unknown): SmartApprovalPolicy {
  const parsed = SmartApprovalPolicySchema.safeParse(value)
  return parsed.success ? parsed.data : { ...DEFAULT_SMART_APPROVAL_POLICY }
}
