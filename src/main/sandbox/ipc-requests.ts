import { z } from 'zod'
import { FileAccessCapabilitySchema } from '../../shared/work-mode-policy'
import { isSandboxSessionId } from './session-id'

const filePath = z.string().min(1).refine((value) => !value.includes('\0'))
const sessionId = z.string().refine(isSandboxSessionId)
const session = { sessionId: sessionId.optional() }
const workingDirectories = z.array(filePath).optional()
const toolCallId = z.string().min(1)
const token = z.uuid()
const shell = z.enum(['bash', 'powershell'])
const language = z.enum(['bash', 'powershell', 'node'])
const timeout = z.number().int().nonnegative().max(2_147_483_647).optional()
const commandIdentity = z.string().regex(/^[a-f0-9]{64}$/).optional()
const approvalSource = z.enum(['whitelist', 'ai', 'user', 'full_access', 'workspace', 'persistent']).optional()
const invocation = { sessionId, toolCallId }
const file = { filePath, ...session }
const filePreview = z.strictObject({ filePath, sessionId, maxBytes: z.number().int().positive().optional() })
const blob = z.strictObject({ blobKey: z.string().min(1), targetFilename: filePath })
const edit = z.strictObject({ search: z.string(), replace: z.string() })
const editOptions = { dryRun: z.boolean().optional(), expectedVersion: z.string().optional() }

export const sandboxRequests = {
  'sandbox:qa-isolation': z.undefined(),
  'sandbox:command-identity': z.strictObject({
    command: z.string().min(1), cwd: filePath, shell: language, executionMode: z.enum(['host', 'work-mode']),
  }),
  'sandbox:managed-policy': z.undefined(),
  'sandbox:validate-trusted-folder': filePath,
  'sandbox:plan-command': z.strictObject({ command: z.string(), cwd: filePath, ...session, shell: shell.optional() }),
  'sandbox:approve-url': z.strictObject({ ...invocation, url: z.string().min(1) }),
  'sandbox:fetch-url': z.strictObject({ ...invocation, url: z.string().min(1), token }),
  'sandbox:plan-file-access': z.strictObject({ sessionId, path: filePath, access: z.enum(['read', 'write']) }),
  'sandbox:approve-file-access': z.strictObject({
    ...invocation, capability: FileAccessCapabilitySchema, automatic: z.boolean().optional(),
  }),
  'sandbox:exec-code': z.strictObject({
    code: z.string(), commandIdentity, language, timeout, ...session, toolCallId: toolCallId.optional(),
    fileAccessToken: token.optional(), maxOutputBytes: z.number().int().positive().max(64 * 1024 * 1024).optional(), approvalSource,
  }),
  'sandbox:run-command': z.strictObject({
    command: z.string().min(1), commandIdentity, shell, workdir: filePath.optional(), timeout, ...invocation,
    fileAccessTokens: z.array(token).max(256).optional(), approvalSource,
  }),
  'sandbox:read': z.strictObject({ ...file, offset: z.number().optional(), limit: z.number().optional() }),
  'sandbox:write': z.strictObject({ ...file, content: z.string() }),
  'sandbox:edit': z.union([
    z.strictObject({ ...file, ...edit.shape, ...editOptions }),
    z.strictObject({ ...file, edits: z.array(edit).min(1), ...editOptions }),
  ]),
  'sandbox:ls': z.strictObject({ dirPath: filePath, ...session }),
  'sandbox:search': z.strictObject({
    pattern: z.string(), dirPath: filePath.optional(), regex: z.boolean().optional(), include: z.string().optional(), ...session,
  }),
  'sandbox:find': z.strictObject({ dirPath: filePath, pattern: z.string().optional(), ...session }),
  'sandbox:kill': z.strictObject({ ...session, toolCallId: toolCallId.optional() }).optional(),
  'sandbox:reset': z.strictObject(session).optional(),
  'sandbox:status': z.strictObject(session).optional(),
  'sandbox:resolve-working-dir': z.strictObject({ sessionId, workingDirectories }),
  'sandbox:check-availability': z.undefined(),
  'sandbox:init-temp': z.strictObject({ sessionId, workingDirectories }),
  'sandbox:copy-file': z.strictObject({ content: z.string(), targetFilename: filePath, ...session }),
  'sandbox:copy-blob': z.strictObject({ ...blob.shape, ...session }),
  'sandbox:seed-blobs': z.strictObject({ items: z.array(blob), ...session }),
  'sandbox:export-file': z.strictObject({ sandboxPath: filePath, sessionId, suggestedName: z.string().optional() }),
  'sandbox:persist-artifact': z.strictObject({ sandboxPath: filePath, sessionId, displayName: z.string().optional() }),
  'sandbox:has-artifacts': z.strictObject({ sessionId }),
  'sandbox:remove-artifacts': z.strictObject({ sessionId }),
  'sandbox:read-file-base64': filePreview,
  'sandbox:read-file-bytes': filePreview,
  'sandbox:create-html-preview': z.strictObject({ filePath, sessionId }),
} as const
