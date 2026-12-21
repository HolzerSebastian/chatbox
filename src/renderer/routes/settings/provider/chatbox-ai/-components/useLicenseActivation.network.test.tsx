// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { type ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { useLicenseActivation } from './useLicenseActivation'

const mocks = vi.hoisted(() => ({
  detail: vi.fn().mockResolvedValue({ data: { plan: 'pro' } }),
  activate: vi.fn().mockResolvedValue({ valid: true }),
  saved: {
    licenseKey: 'saved-key',
    memorizedManualLicenseKey: 'saved-key',
    licenseActivationMethod: 'manual' as const,
    licenseInstances: { 'saved-key': 'instance' },
    licenseDetail: { plan: 'pro' },
  },
}))
vi.mock('@/packages/remote', () => ({ getLicenseDetailRealtime: mocks.detail }))
vi.mock('@/hooks/useChatboxAIModels', () => ({ useRefreshChatboxAIModelsOnLicenseChange: vi.fn() }))
vi.mock('@/stores/premiumActions', () => ({ useHasValidatedLicense: () => true, activate: mocks.activate }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: typeof mocks.saved) => unknown) => selector(mocks.saved),
  settingsStore: { setState: vi.fn() },
}))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('keeps saved license state and edited keys offline until the corresponding action', async () => {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => useLicenseActivation({ settings: mocks.saved }), { wrapper })
  expect(result.current.licenseDetail).toEqual({ plan: 'pro' })
  expect(mocks.detail).not.toHaveBeenCalled()
  await act(async () => result.current.setMemorizedManualLicenseKey('another-key-with-at-least-36-characters-long'))
  expect(mocks.activate).not.toHaveBeenCalled()
  expect(mocks.detail).not.toHaveBeenCalled()
  await act(async () => {
    await result.current.activate()
  })
  expect(mocks.activate).toHaveBeenCalledOnce()
  expect(mocks.detail).not.toHaveBeenCalled()
  await act(async () => {
    await result.current.refreshLicense()
  })
  expect(mocks.detail).toHaveBeenCalledOnce()
  cleanup()
  client.clear()
})
