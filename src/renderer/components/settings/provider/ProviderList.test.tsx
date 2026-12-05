// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { ModelProviderEnum, ModelProviderType } from '@shared/types'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { ProviderList } from './ProviderList'

const mocks = vi.hoisted(() => ({
  write: vi.fn().mockResolvedValue(undefined),
  save: vi.fn().mockResolvedValue(undefined),
}))
const provider = { id: 'my-provider', name: 'My Provider', type: ModelProviderType.OpenAI, isCustom: true as const }
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (text: string) => text }) }))
vi.mock('@/hooks/useScreenChange', () => ({ useIsSmallScreen: () => false }))
vi.mock('@tanstack/react-router', () => ({
  useRouterState: () => ({ location: { pathname: '/settings/provider' } }),
  Link: ({ children, onContextMenu }: { children: ReactNode; onContextMenu: React.MouseEventHandler }) => (
    <a href="#provider" onContextMenu={onContextMenu}>
      {children}
    </a>
  ),
}))
vi.mock('@/hooks/useProviders', () => ({ useProviders: () => ({ providers: [{ id: 'my-provider' }] }) }))
vi.mock('@/stores/settingsStore', () => ({
  settingsStore: {
    getState: () => ({
      providers: {
        'my-provider': { apiKey: 'private-key', apiHost: 'https://example.com', models: [{ modelId: 'my-model' }] },
      },
    }),
  },
}))
vi.mock('@/stores/toastActions', () => ({ add: vi.fn() }))
vi.mock('@/utils/export-json', () => ({ exportJsonFile: mocks.save }))
Object.defineProperty(window, 'matchMedia', {
  value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
})
Object.defineProperty(navigator, 'clipboard', { value: { writeText: mocks.write }, configurable: true })
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it('offers both right-click actions and exports the same credential-free JSON', async () => {
  render(
    <MantineProvider>
      <ProviderList providers={[provider]} onAddProvider={() => {}} />
    </MantineProvider>
  )
  fireEvent.contextMenu(screen.getByRole('link'), { clientX: 20, clientY: 30 })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Copy to Clipboard' }))
  await waitFor(() => expect(mocks.write).toHaveBeenCalledOnce())
  const json = JSON.parse(mocks.write.mock.calls[0][0])
  expect(json.settings.models).toEqual([{ modelId: 'my-model' }])
  expect(json.settings).not.toHaveProperty('apiKey')
  fireEvent.contextMenu(screen.getByRole('link'), { clientX: 20, clientY: 30 })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Export JSON' }))
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith('my-provider.json', json))
})

it('does not expose the export menu for an unconfigured Chatbox AI preset', () => {
  render(
    <MantineProvider>
      <ProviderList
        providers={[{ id: ModelProviderEnum.ChatboxAI, name: 'Chatbox AI', type: ModelProviderType.ChatboxAI }]}
        onAddProvider={() => {}}
      />
    </MantineProvider>
  )
  fireEvent.contextMenu(screen.getByRole('link'))
  expect(screen.queryByRole('menuitem', { name: 'Copy to Clipboard' })).toBeNull()
  expect(mocks.write).not.toHaveBeenCalled()
})
