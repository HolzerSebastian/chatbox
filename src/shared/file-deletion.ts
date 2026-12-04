import { z } from 'zod'

export const MAX_DELETION_TARGETS = 100
export const FileDeletionTargetSchema = z.object({
  path: z.string(),
  type: z.enum(['file', 'folder', 'symlink']),
  files: z.number().int().nonnegative(),
  folders: z.number().int().nonnegative(),
  bytes: z.number().nonnegative(),
})
export type FileDeletionTarget = z.infer<typeof FileDeletionTargetSchema>
export const FileDeletionApprovalDetailsSchema = z.object({
  type: z.literal('file_deletion'),
  approvalToken: z.string().min(1),
  version: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  targets: z.array(FileDeletionTargetSchema).min(1).max(MAX_DELETION_TARGETS),
})
export type FileDeletionApprovalDetails = z.infer<typeof FileDeletionApprovalDetailsSchema>
export interface FileDeletionRequest {
  paths: string[]
  sessionId: string
  toolCallId: string
}
export type FileDeletionErrorCode = 'INVALID_REQUEST' | 'PREVIEW_FAILED' | 'STALE_APPROVAL' | 'DELETE_FAILED'
export interface FileDeletionError {
  success: false
  errorCode: FileDeletionErrorCode
  error: string
  deletedPaths?: string[]
  failedPaths?: { path: string; error: string }[]
}
export type FileDeletionPreview =
  | { success: true; approvalToken: string; version: string; targets: FileDeletionTarget[] }
  | FileDeletionError
export type FileDeletionResult = { success: true; deletedPaths: string[] } | FileDeletionError
