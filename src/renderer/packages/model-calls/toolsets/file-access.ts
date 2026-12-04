import type { SandboxProvider } from '@shared/sandbox-provider'
import { type FileAccessCapability, sameFileAccessCapability } from '@shared/work-mode-policy'
import { FileMutationApprovalPausedError } from '@/packages/user-exec-approval'
import platform from '@/platform'

interface FileAccessGrant {
  path: string
  token?: string
  receipt?: {
    path: string
    access: 'read' | 'write'
    approvalRequired: boolean
    approvalSource: 'workspace' | 'trusted_folder' | 'persistent' | 'invocation'
  }
}

/** Report the actual planned resource and authorization, without claiming a dialog was seen. */
export function fileAccessResult<T extends object>(
  grant: FileAccessGrant,
  result: T
): T & { fileAccess?: FileAccessGrant['receipt'] } {
  return grant.receipt ? { ...result, fileAccess: grant.receipt } : result
}

/** Authorize before reading content, including edit previews and image decoding. */
export async function ensureFileAccess(
  context: { sessionId?: string; provider?: SandboxProvider },
  path: string,
  access: 'read' | 'write',
  options: {
    toolCallId: string
    approved?: boolean
    approvalCapability?: FileAccessCapability
    abortSignal?: AbortSignal
    forceApproval?: boolean
    approvalSource?: unknown
  }
): Promise<FileAccessGrant> {
  options.abortSignal?.throwIfAborted()
  if (context.provider?.type !== 'local') return { path }
  if (!context.sessionId || !platform.sandboxPlanFileAccess || !platform.sandboxApproveFileAccess)
    throw new Error('Scoped local file access is unavailable')
  const setup = await context.provider.init(context.sessionId)
  if (!setup.success) throw new Error(setup.error ?? 'Sandbox is unavailable')
  const plan = await platform.sandboxPlanFileAccess({ sessionId: context.sessionId, path, access })
  options.abortSignal?.throwIfAborted()
  const receipt: NonNullable<FileAccessGrant['receipt']> = {
    path: plan.capability.canonicalPath,
    access,
    approvalRequired: false,
    approvalSource: 'workspace',
  }
  if (plan.authorized) return { path: plan.capability.canonicalPath, receipt }
  if (plan.autoAuthorized && !options.forceApproval) {
    const token = await platform.sandboxApproveFileAccess({
      sessionId: context.sessionId,
      toolCallId: options.toolCallId,
      capability: plan.capability,
      automatic: true,
    })
    return { path: plan.capability.canonicalPath, token, receipt: { ...receipt, approvalSource: 'trusted_folder' } }
  }
  if (!options.approved || !sameFileAccessCapability(options.approvalCapability, plan.capability)) {
    throw new FileMutationApprovalPausedError(
      options.toolCallId,
      `${access === 'read' ? 'Read' : 'Write'} access: ${plan.capability.path}`,
      `Capability: filesystem ${access}\nResource: ${plan.capability.canonicalPath}\nExecution: ${plan.capability.executionMode === 'legacy' ? 'Legacy Windows application path checks (no OS containment)' : 'OS sandbox'}\nAllow Once applies to this operation. Persistent approval applies only to this resource and access type.`,
      undefined,
      undefined,
      'rememberable',
      plan.capability
    )
  }
  const token = await platform.sandboxApproveFileAccess({
    sessionId: context.sessionId,
    toolCallId: options.toolCallId,
    capability: plan.capability,
  })
  options.abortSignal?.throwIfAborted()
  return {
    path: plan.capability.canonicalPath,
    token,
    receipt: {
      ...receipt,
      approvalRequired: options.approvalSource !== 'persistent',
      approvalSource: options.approvalSource === 'persistent' ? 'persistent' : 'invocation',
    },
  }
}

export function withFileAccess<T extends { provider?: SandboxProvider }>(
  context: T,
  token: string | undefined,
  toolCallId: string,
  audit?: { approvalSource?: unknown }
): T {
  if (!token || !context.provider) return context
  const provider = context.provider
  return {
    ...context,
    provider: new Proxy(provider, {
      get(target, key) {
        if (key === 'exec')
          return (params: Parameters<SandboxProvider['exec']>[0]) =>
            provider.exec({
              ...params,
              toolCallId,
              fileAccessToken: token,
              approvalSource: audit?.approvalSource === 'persistent' ? 'persistent' : 'user',
            })
        const value = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    }),
  }
}

export async function ensureFileAccesses(
  context: { sessionId?: string; provider?: SandboxProvider },
  operations: { operation: 'read' | 'write'; path: string }[],
  options: {
    toolCallId: string
    approved?: boolean
    approvalCapability?: FileAccessCapability
    approvalCapabilities?: FileAccessCapability[]
    abortSignal?: AbortSignal
    forceApproval?: boolean
  }
): Promise<string[]> {
  if (!operations.length) return []
  if (operations.length === 1) {
    const access = await ensureFileAccess(context, operations[0].path, operations[0].operation, options)
    return access.token ? [access.token] : []
  }
  if (
    operations.length > 32 ||
    !context.sessionId ||
    !context.provider ||
    !platform.sandboxPlanFileAccess ||
    !platform.sandboxApproveFileAccess
  )
    throw new Error('Bundled scoped access is unavailable')
  const setup = await context.provider.init(context.sessionId)
  if (!setup.success) throw new Error(setup.error ?? 'Sandbox is unavailable')
  const missing: FileAccessCapability[] = []
  const automatic: FileAccessCapability[] = []
  for (const operation of operations) {
    options.abortSignal?.throwIfAborted()
    const plan = await platform.sandboxPlanFileAccess({
      sessionId: context.sessionId,
      path: operation.path,
      access: operation.operation,
    })
    if (
      !plan.authorized &&
      ![...missing, ...automatic].some((capability) => sameFileAccessCapability(capability, plan.capability))
    )
      (plan.autoAuthorized && !options.forceApproval ? automatic : missing).push(plan.capability)
  }
  if (!missing.length && !automatic.length) return []
  if (
    missing.length > 0 &&
    (!options.approved ||
      options.approvalCapabilities?.length !== missing.length ||
      !missing.every((capability, index) =>
        sameFileAccessCapability(options.approvalCapabilities?.[index], capability)
      ))
  )
    throw new FileMutationApprovalPausedError(
      options.toolCallId,
      'Scoped filesystem access',
      missing.map((capability) => `${capability.access}: ${capability.canonicalPath}`).join('\n') +
        '\nThese permissions extend one OS sandbox invocation. Read does not grant write or delete access.',
      undefined,
      undefined,
      'rememberable',
      undefined,
      missing
    )
  const tokens: string[] = []
  for (const capability of [...missing, ...automatic]) {
    options.abortSignal?.throwIfAborted()
    tokens.push(
      await platform.sandboxApproveFileAccess({
        sessionId: context.sessionId,
        toolCallId: options.toolCallId,
        capability,
        ...(automatic.includes(capability) ? { automatic: true } : {}),
      })
    )
  }
  return tokens
}
