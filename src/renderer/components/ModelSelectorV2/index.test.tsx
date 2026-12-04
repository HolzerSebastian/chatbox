// @vitest-environment jsdom

import { MantineProvider } from '@mantine/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { atom } from 'jotai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatboxAIModelList } from '@/packages/remote'
import { ModelSelectorV2 } from './index'
import type { FavoriteModel, FilteredProvider } from './types'

const state = vi.hoisted(() => ({
  mobile: true,
  catalog: null as ChatboxAIModelList | null,
  providers: [] as FilteredProvider[],
  favoritedModels: [] as FavoriteModel[],
  cachedModels: [] as NonNullable<FilteredProvider['models']>,
  accessToken: 'fixture' as string | null,
  refreshToken: 'fixture' as string | null,
}))
const settings = {
  licenseKey: 'trial-fixture',
  favoritedModels: [],
  providers: {} as Record<string, { excludedModels?: string[] }>,
}
const ui = { modelSelectorTab: 'all', setModelSelectorTab: () => undefined }

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}))
vi.mock('@/hooks/useScreenChange', () => ({ useIsSmallScreen: () => state.mobile }))
vi.mock('@/hooks/useChatboxAIModels', () => ({
  default: () => ({ chatboxAIModelList: state.catalog, chatboxAIModels: state.cachedModels, refetch: vi.fn() }),
}))
vi.mock('@/hooks/useProviders', () => ({
  useProviders: () => ({
    providers: state.providers,
    favoritedModels: state.favoritedModels,
    favoriteModel: vi.fn(),
    unfavoriteModel: vi.fn(),
    isFavoritedModel: () => false,
  }),
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: <T,>(select: (value: typeof settings) => T) => select(settings),
}))
vi.mock('@/stores/uiStore', () => ({
  useUIStore: <T,>(select: (value: typeof ui) => T) => select(ui),
}))
vi.mock('@/stores/authInfoStore', () => ({
  useAuthInfoStore: <T,>(select: (value: { accessToken: string | null; refreshToken: string | null }) => T) =>
    select(state),
}))
vi.mock('@/stores/atoms/uiAtoms', () => ({ collapsedProvidersAtom: atom({}) }))
vi.mock('@/analytics/model-selection', () => ({
  trackListModelClick: vi.fn(),
  trackProTrialClaimClick: vi.fn(),
  trackSelectModelClick: vi.fn(),
  trackUpgradeModelClick: vi.fn(),
  trackProTrialUpgradeClick: vi.fn(),
}))
vi.mock('@/packages/remote', () => ({ recordAdvancedModelListClick: vi.fn() }))
vi.mock('@/platform', () => ({ default: { openLink: vi.fn() } }))
vi.mock('./DetailCard', () => ({ DetailCard: () => null }))
vi.mock('./ProviderRowHeader', () => ({
  ProviderRowHeader: ({ provider }: { provider: { name: string } }) => <header>{provider.name}</header>,
}))
vi.mock('./ModelRow', () => ({
  ModelRow: ({ detail, locked, onSelect }: { detail: { name: string }; locked: boolean; onSelect: () => void }) => (
    <button data-locked={String(locked)} onClick={onSelect}>
      {detail.name}
    </button>
  ),
}))

const startsAt = '2026-11-13T07:00:00Z'
const expiresAt = '2026-11-20T07:00:00Z'

beforeEach(() => {
  state.providers = []
  state.favoritedModels = []
  state.cachedModels = []
  state.accessToken = 'fixture'
  state.refreshToken = 'fixture'
  settings.licenseKey = 'trial-fixture'
  ui.modelSelectorTab = 'all'
  vi.setSystemTime(Date.parse(startsAt) - 1000)
  state.catalog = {
    provider: { id: 'chatbox-ai', name: 'Chatbox AI' },
    license: { plan: 'lite', proTrial: { canClaim: false, startsAt, expiresAt } },
    imageModels: [],
    groups: [{ id: 'advanced', modelIds: ['advanced-one', 'advanced-two'], featuredModelIds: ['advanced-one'] }],
    models: Object.fromEntries(
      ['advanced-one', 'advanced-two'].map((modelId) => [
        modelId,
        {
          modelId,
          modelName: modelId,
          costLevel: '',
          description: '',
          access: { available: true },
        },
      ])
    ),
  }
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }),
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Chatbox AI visibility', () => {
  function configureProviders() {
    const customProvider = { id: 'custom', name: 'Custom Provider', models: [{ modelId: 'custom-model' }] }
    const chatboxProvider = { id: 'chatbox-ai', name: 'Chatbox AI', models: [{ modelId: 'cached-model' }] }
    state.providers = [chatboxProvider, customProvider]
    state.cachedModels = chatboxProvider.models
    state.favoritedModels = [
      { provider: chatboxProvider, model: chatboxProvider.models[0] },
      { provider: customProvider, model: customProvider.models[0] },
    ]
  }

  function openSelector() {
    render(
      <MantineProvider>
        <ModelSelectorV2>
          <button>Choose model</button>
        </ModelSelectorV2>
      </MantineProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Choose model' }))
  }

  it.each([
    { loggedIn: false, licenseKey: '', visible: false },
    { loggedIn: false, licenseKey: 'manual-license', visible: true },
    { loggedIn: true, licenseKey: '', visible: true },
    { loggedIn: true, licenseKey: 'account-license', visible: true },
  ])('uses account or license state: %o', ({ loggedIn, licenseKey, visible }) => {
    state.mobile = false
    state.accessToken = loggedIn ? 'access' : null
    state.refreshToken = loggedIn ? 'refresh' : null
    settings.licenseKey = licenseKey
    configureProviders()
    openSelector()
    expect(Boolean(screen.queryByText('Chatbox AI'))).toBe(visible)
    expect(Boolean(screen.queryByText('More Providers'))).toBe(visible)
    expect(screen.queryByText('Custom Provider')).not.toBeNull()
    expect(screen.queryByText('custom-model')).not.toBeNull()
  })

  it.each([
    { mobile: false, catalog: true, tab: 'all' },
    { mobile: false, catalog: false, tab: 'all' },
    { mobile: false, catalog: true, tab: 'favorite' },
    { mobile: false, catalog: false, tab: 'favorite' },
    { mobile: true, catalog: true, tab: 'all' },
    { mobile: true, catalog: false, tab: 'all' },
    { mobile: true, catalog: true, tab: 'favorite' },
    { mobile: true, catalog: false, tab: 'favorite' },
  ])('hides unavailable catalog, cached, and favorite models: %o', ({ mobile, catalog, tab }) => {
    state.mobile = mobile
    if (!catalog) state.catalog = null
    state.accessToken = null
    state.refreshToken = null
    settings.licenseKey = ''
    ui.modelSelectorTab = tab
    configureProviders()
    openSelector()
    expect(screen.queryByText('Chatbox AI')).toBeNull()
    expect(screen.queryByText('More Providers')).toBeNull()
    expect(screen.queryByText('advanced-one')).toBeNull()
    expect(screen.queryByText('cached-model')).toBeNull()
    expect(screen.queryByText('custom-model')).not.toBeNull()
  })

  it('does not count unavailable Chatbox AI favorites as visible models', () => {
    state.mobile = false
    state.accessToken = 'partial-login'
    state.refreshToken = null
    settings.licenseKey = '   '
    ui.modelSelectorTab = 'favorite'
    configureProviders()
    state.favoritedModels = state.favoritedModels.filter((favorite) => favorite.provider?.id === 'chatbox-ai')
    openSelector()
    expect(screen.queryByText('No favorite models')).not.toBeNull()
    expect(screen.queryByText('Chatbox AI')).toBeNull()
  })
})

describe('Pro trial model selector', () => {
  it.each([true, false])('unlocks advanced models when opening after trial start, mobile=%s', (mobile) => {
    state.mobile = mobile
    const onSelect = vi.fn()
    render(
      <MantineProvider>
        <ModelSelectorV2 onSelect={onSelect}>
          <button>Choose model</button>
        </ModelSelectorV2>
      </MantineProvider>
    )
    vi.setSystemTime(Date.parse(startsAt) + 1000)
    fireEvent.click(screen.getByRole('button', { name: 'Choose model' }))
    expect(screen.queryByText('On trial: ends {{time}}')).not.toBeNull()
    expect(screen.queryByText('Upgrade to Pro')).toBeNull()
    expect(screen.getByRole('button', { name: 'advanced-one' }).getAttribute('data-locked')).toBe('false')
    expect(screen.getByRole('button', { name: 'advanced-two' }).getAttribute('data-locked')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'advanced-two' }))
    expect(onSelect).toHaveBeenCalledWith('chatbox-ai', 'advanced-two')
  })
  it.each([true, false])('restores the upgrade entry when opening after trial expiry, mobile=%s', (mobile) => {
    state.mobile = mobile
    vi.setSystemTime(Date.parse(startsAt) + 1000)
    render(
      <MantineProvider>
        <ModelSelectorV2>
          <button>Choose model</button>
        </ModelSelectorV2>
      </MantineProvider>
    )
    vi.setSystemTime(Date.parse(expiresAt) + 1000)
    fireEvent.click(screen.getByRole('button', { name: 'Choose model' }))
    expect(screen.queryByText('On trial: ends {{time}}')).toBeNull()
    expect(screen.queryByText('Upgrade to Pro')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'advanced-one' }).getAttribute('data-locked')).toBe('true')
    expect(screen.queryByRole('button', { name: 'advanced-two' })).toBeNull()
  })
})
