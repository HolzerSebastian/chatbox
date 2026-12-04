// @vitest-environment jsdom

import { MantineProvider } from '@mantine/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SidebarLowQuotaReminder } from './LowQuotaReminder'

const mocks = vi.hoisted(() => ({
  getLicenseDetailRealtime: vi.fn(),
  settings: { licenseKey: 'active-key', licenseDetail: undefined as typeof lowQuota | undefined },
  ui: { lowQuotaReminderDismissedPeriod: null as string | null },
}))

vi.mock('@/packages/remote', () => ({
  getLicenseDetailRealtime: mocks.getLicenseDetailRealtime,
  buildChatboxUrl: (path: string) => path,
}))
vi.mock('@/platform', () => ({ default: { openLink: vi.fn() } }))
vi.mock('@/stores/settingsStore', () => ({
  useLanguage: () => 'en',
  useSettingsStore: (selector: (state: typeof mocks.settings) => unknown) => selector(mocks.settings),
}))
vi.mock('@/stores/uiStore', () => ({
  uiStore: { setState: vi.fn() },
  useUIStore: (selector: (state: typeof mocks.ui) => unknown) => selector(mocks.ui),
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}))

const lowQuota = {
  plan: 'pro_plus',
  unified_token_limit: 30_000_000,
  unified_token_usage: 29_900_000,
  remaining_quota_unified: 1 / 300,
  expansion_pack_limit: 0,
  expansion_pack_usage: 0,
  token_refreshed_time: '2026-10-01',
}

let client: QueryClient

function mount() {
  return render(
    <QueryClientProvider client={client}>
      <MantineProvider>
        <SidebarLowQuotaReminder />
      </MantineProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mocks.settings.licenseKey = 'active-key'
  mocks.ui.lowQuotaReminderDismissedPeriod = null
  mocks.settings.licenseDetail = lowQuota
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  })
})

afterEach(() => {
  cleanup()
  client.clear()
  vi.useRealTimers()
})

describe('local quota reminder', () => {
  it('shows cached quota without contacting the service on mount, elapsed time or focus', async () => {
    vi.useFakeTimers()
    mount()
    expect(screen.getByText('Points running low')).toBeTruthy()
    await act(async () => vi.advanceTimersByTimeAsync(60 * 60_000))
    await act(async () => client.getQueryCache().onFocus())
    expect(mocks.getLicenseDetailRealtime).not.toHaveBeenCalled()
  })
  it.each([30_000_000, 30_000_001])('shows cached used-up points at %i usage', (usage) => {
    mocks.settings.licenseDetail = { ...lowQuota, unified_token_usage: usage }
    mount()
    expect(screen.getByText('Your points are used up')).toBeTruthy()
    expect(screen.queryByText('Points running low')).toBeNull()
  })
  it('does not show a low-points reminder when expansion-pack points remain', () => {
    mocks.settings.licenseDetail = { ...lowQuota, expansion_pack_limit: 1 }
    mount()
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('does not show a dismissed reminder for the same period', () => {
    mocks.ui.lowQuotaReminderDismissedPeriod = 'active-key:' + lowQuota.token_refreshed_time
    mount()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
