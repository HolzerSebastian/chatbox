import { z } from 'zod'

export const ApprovalAssessmentSchema = z.object({
  summary: z.string().min(1).max(500),
  reason: z.string().max(500),
  riskLevel: z.enum(['low', 'medium', 'high', 'unknown']),
  critical: z.boolean(),
  decision: z.enum(['approve', 'review']),
  model: z.string(),
  provider: z.string(),
  executionMode: z.enum(['sandbox', 'legacy', 'host']).optional(),
  failed: z.boolean().optional(),
})
export type ApprovalAssessment = z.infer<typeof ApprovalAssessmentSchema>
export function approvalExecutionModeLabel(mode: NonNullable<ApprovalAssessment['executionMode']>): string {
  return { sandbox: 'OS sandbox', legacy: 'Legacy Windows (no OS containment)', host: 'Unrestricted host execution' }[
    mode
  ]
}
export function approvalRiskLabel(risk: ApprovalAssessment['riskLevel']): string {
  return { low: '🟢 Low risk', medium: '🟡 Medium risk', high: '🔴 High risk', unknown: '⚠️ Unknown risk' }[risk]
}
