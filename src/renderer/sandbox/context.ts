import type { ModelInterface } from '@shared/models/types'
import type { SandboxProvider } from '@shared/sandbox-provider'
import type { SessionSettings } from '@shared/types'

/** Resolve the sandbox capabilities used to prepare a conversation context. */
export async function resolveContextSandbox(options: {
  enabled: boolean
  model: Pick<ModelInterface, 'isSupportToolUse'>
  settings: SessionSettings
  createProvider: () => SandboxProvider | null
  isPro: () => boolean
}): Promise<{ sandboxProvider: SandboxProvider | null; canExecuteCode: boolean; sandboxUnavailableReason?: string }> {
  const sandboxProvider = options.enabled ? options.createProvider() : null
  const workingDirectories =
    options.settings.workingDirectories?.filter((directory) => directory.trim().length > 0) ?? []
  if (sandboxProvider && workingDirectories.length > 0) {
    sandboxProvider.setExtraWritableDirs(workingDirectories)
  }
  let canExecuteCode = Boolean(sandboxProvider && options.model.isSupportToolUse('agent'))
  let sandboxUnavailableReason: string | undefined
  if (canExecuteCode && sandboxProvider?.type === 'cloud' && !options.isPro()) {
    canExecuteCode = false
  }
  if (canExecuteCode && sandboxProvider) {
    try {
      const availability = await sandboxProvider.checkAvailability()
      canExecuteCode = availability.available
      if (!canExecuteCode) sandboxUnavailableReason = availability.reason ?? 'Sandbox availability check failed'
    } catch (error) {
      canExecuteCode = false
      sandboxUnavailableReason = error instanceof Error ? error.message : 'Sandbox availability check failed'
    }
  }
  return { sandboxProvider, canExecuteCode, ...(sandboxUnavailableReason ? { sandboxUnavailableReason } : {}) }
}
