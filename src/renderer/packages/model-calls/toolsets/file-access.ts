import type { SandboxProvider } from '@shared/sandbox-provider'
import { type FileAccessCapability, sameFileAccessCapability } from '@shared/work-mode-policy'
import { FileMutationApprovalPausedError } from '@/packages/user-exec-approval'
import platform from '@/platform'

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
  }
): Promise<{ path: string; token?: string }> {
  options.abortSignal?.throwIfAborted()
  if (context.provider?.type !== 'local') return { path }
  if (!context.sessionId || !platform.sandboxPlanFileAccess || !platform.sandboxApproveFileAccess)
    throw new Error('Scoped local file access is unavailable')
  const setup = await context.provider.init(context.sessionId)
  if (!setup.success) throw new Error(setup.error ?? 'Sandbox is unavailable')
  const plan = await platform.sandboxPlanFileAccess({ sessionId: context.sessionId, path, access })
  options.abortSignal?.throwIfAborted()
  if (plan.authorized) return { path: plan.capability.canonicalPath }
  if (!options.approved || !sameFileAccessCapability(options.approvalCapability, plan.capability)) {
    throw new FileMutationApprovalPausedError(
      options.toolCallId,
      `${access === 'read' ? 'Read' : 'Write'} access: ${plan.capability.path}`,
      `Capability: filesystem ${access}\nResource: ${plan.capability.canonicalPath}\nExecution: OS sandbox\nAllow Once applies to this operation. Persistent approval applies only to this resource and access type.`,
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
  return { path: plan.capability.canonicalPath, token }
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
  for (const operation of operations) {
    options.abortSignal?.throwIfAborted()
    const plan = await platform.sandboxPlanFileAccess({
      sessionId: context.sessionId,
      path: operation.path,
      access: operation.operation,
    })
    if (!plan.authorized && !missing.some((capability) => sameFileAccessCapability(capability, plan.capability)))
      missing.push(plan.capability)
  }
  if (!missing.length) return []
  if (
    !options.approved ||
    options.approvalCapabilities?.length !== missing.length ||
    !missing.every((capability, index) => sameFileAccessCapability(options.approvalCapabilities?.[index], capability))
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
  for (const capability of missing) {
    options.abortSignal?.throwIfAborted()
    tokens.push(
      await platform.sandboxApproveFileAccess({
        sessionId: context.sessionId,
        toolCallId: options.toolCallId,
        capability,
      })
    )
  }
  return tokens
}
