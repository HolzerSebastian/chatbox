import type { SandboxProvider } from '@shared/sandbox-provider'
import type { SessionSettings } from '@shared/types'
import { describe, expect, test, vi } from 'vitest'
import { resolveContextSandbox } from './context'

describe('sandbox availability diagnostics', () => {
  test.each([false, true])('preserves unavailable reason (probe throws=%s)', async (throws) => {
    const reason = 'Windows build 26100.8246 requires a supported Windows update'
    const checkAvailability = throws
      ? vi.fn().mockRejectedValue(new Error(reason))
      : vi.fn().mockResolvedValue({ available: false, reason })
    const provider = { type: 'local', checkAvailability, setExtraWritableDirs: vi.fn() } as unknown as SandboxProvider
    const result = await resolveContextSandbox({
      enabled: true,
      model: { isSupportToolUse: () => true },
      settings: {} as SessionSettings,
      createProvider: () => provider,
      isPro: () => true,
    })
    expect(result).toEqual({ sandboxProvider: provider, canExecuteCode: false, sandboxUnavailableReason: reason })
  })
})
