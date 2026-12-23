// @vitest-environment jsdom

import { MantineProvider } from '@mantine/core'
import { cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const h = vi.hoisted(() => ({
  smallScreen: false,
  pathname: '/settings/provider',
  navigate: vi.fn(),
}))

vi.mock('@/platform', () => ({ default: { type: 'web' } }))
vi.mock('@/hooks/useAppTheme', () => ({ getThemeDesign: () => ({ breakpoints: { values: { sm: 640 } } }) }))
vi.mock('@/hooks/useScreenChange', () => ({ useIsSmallScreen: () => h.smallScreen }))
vi.mock('@/hooks/useProviders', () => ({ useProviders: () => ({ providers: [] }) }))
vi.mock('@/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/navigation')>()),
  navigateToDynamicPath: h.navigate,
  getRouter: () => ({ state: { location: { pathname: '/session/chat' } } }),
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: Record<string, unknown>) => unknown) => selector({}),
}))
vi.mock('@/components/settings/SettingsLayout', () => ({
  SettingsDensityProvider: ({ children }: { children: ReactNode }) => children,
  settingsHighlightStore: { getState: () => ({ highlight: vi.fn() }) },
}))
vi.mock('@/components/settings/settingsNav', () => ({
  getSettingsNavGroups: () => [],
  SETTINGS_SEARCH_ENTRIES: [],
  settingsNavKeyForSection: (section: string) => section,
  useSettingsNavMeta: () => ({}),
}))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => () => ({}),
  useNavigate: () => h.navigate,
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => unknown }) =>
    select({ location: { pathname: h.pathname } }),
  Link: () => null,
  Outlet: () => null,
}))

import { SettingsRoot } from '@/routes/settings/route'
import { uiStore } from '@/stores/uiStore'
import { navigateToSettings } from './settings-navigation'

beforeEach(() => {
  vi.clearAllMocks()
  h.smallScreen = false
  h.pathname = '/settings/provider'
  uiStore.setState({ lastSettingsPath: '/settings/provider' })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({ matches: h.smallScreen, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  })
})

afterEach(cleanup)

describe('Settings entry and in-memory page history', () => {
  test.each([false, true])('opens Model Provider on the first visit (small screen: %s)', (smallScreen) => {
    h.smallScreen = smallScreen
    navigateToSettings()
    expect(h.navigate).toHaveBeenCalledWith(
      smallScreen
        ? { to: '/settings/provider' }
        : { to: '/session/chat', search: { settings: '/settings/provider' }, mask: { to: '/settings' } }
    )
  })

  test('remembers the visited page after settings and the chat are closed', () => {
    h.pathname = '/settings/agent'
    const view = render(
      <MantineProvider>
        <SettingsRoot />
      </MantineProvider>
    )
    expect(uiStore.getState().lastSettingsPath).toBe('/settings/agent')
    view.unmount()
    navigateToSettings()
    expect(h.navigate).toHaveBeenCalledWith(expect.objectContaining({ search: { settings: '/settings/agent' } }))
    expect(JSON.parse(localStorage.getItem('ui-store') ?? '{}').state).not.toHaveProperty('lastSettingsPath')
  })

  test('records subsequent settings navigation and preserves the last page on the settings index', () => {
    const view = render(
      <MantineProvider>
        <SettingsRoot />
      </MantineProvider>
    )
    h.pathname = '/settings/appearance'
    view.rerender(
      <MantineProvider>
        <SettingsRoot />
      </MantineProvider>
    )
    expect(uiStore.getState().lastSettingsPath).toBe('/settings/appearance')
    h.pathname = '/settings/'
    view.rerender(
      <MantineProvider>
        <SettingsRoot />
      </MantineProvider>
    )
    expect(uiStore.getState().lastSettingsPath).toBe('/settings/appearance')
  })

  test('reopens Model Provider at its default selection after visiting a specific provider', () => {
    h.pathname = '/settings/provider/claude'
    render(
      <MantineProvider>
        <SettingsRoot />
      </MantineProvider>
    )
    navigateToSettings()
    expect(h.navigate).toHaveBeenCalledWith(expect.objectContaining({ search: { settings: '/settings/provider' } }))
  })

  test('explicit settings links override the remembered page', () => {
    uiStore.getState().setLastSettingsPath('/settings/agent')
    navigateToSettings('/appearance')
    expect(h.navigate).toHaveBeenCalledWith(expect.objectContaining({ search: { settings: '/settings/appearance' } }))
  })
})
