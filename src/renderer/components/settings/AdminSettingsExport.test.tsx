// @vitest-environment jsdom

import NiceModal from '@ebay/nice-modal-react'
import { MantineProvider } from '@mantine/core'
import { settings as defaults } from '@shared/defaults'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { AdminSettingsExport } from './AdminSettingsExport'

const mocks = vi.hoisted(() => ({ save: vi.fn().mockResolvedValue(undefined), getSettings: vi.fn() }))
vi.mock('@/utils/export-json', () => ({ exportJsonFile: mocks.save }))
vi.mock('@/app/renderer-application', () => ({ rendererApplication: { settings: { getSettings: mocks.getSettings } } }))
vi.mock('@/stores/authInfoStore', () => ({ authInfoStore: { getState: () => ({ accessToken: null }) } }))
vi.mock('@/stores/toastActions', () => ({ add: vi.fn() }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (text: string) => text }) }))
vi.mock('@/components/common/AdaptiveModal', () => ({
  AdaptiveModal: Object.assign(({ children }: { children: ReactNode }) => <div role="dialog">{children}</div>, {
    Actions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    CloseButton: (props: { onClick: () => void }) => (
      <button type="button" {...props}>
        Cancel
      </button>
    ),
  }),
}))
Object.defineProperty(window, 'matchMedia', {
  value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
})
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

it('starts unchecked, cascades parent selections, permits child overrides and saves only the selected path', async () => {
  mocks.getSettings.mockReturnValue(defaults())
  const { container } = render(
    <MantineProvider>
      <NiceModal.Provider>
        <AdminSettingsExport />
      </NiceModal.Provider>
    </MantineProvider>
  )
  fireEvent.click(screen.getByText('Admin Settings Export'))
  const enabled = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).filter(
    (checkbox) => !checkbox.disabled
  )
  expect(enabled.every((checkbox) => !checkbox.checked)).toBe(true)
  fireEvent.click(screen.getAllByLabelText('Web Search')[0])
  expect(screen.getByLabelText<HTMLInputElement>('Tavily API Key').checked).toBe(true)
  fireEvent.click(screen.getByLabelText('Tavily API Key'))
  expect(screen.getByLabelText<HTMLInputElement>('Tavily API Key').checked).toBe(false)
  expect(screen.getAllByLabelText<HTMLInputElement>('Web Search')[0].indeterminate).toBe(true)
  fireEvent.click(screen.getByText('Select all'))
  expect(enabled.every((checkbox) => checkbox.checked)).toBe(true)
  fireEvent.click(screen.getByText('Unselect all'))
  expect(enabled.every((checkbox) => !checkbox.checked)).toBe(true)
  fireEvent.click(screen.getByLabelText('Language'))
  fireEvent.click(screen.getByText('Export JSON'))
  await waitFor(() =>
    expect(mocks.save).toHaveBeenCalledWith('admin-settings.json', {
      format: 'kidchat-admin-settings',
      version: 1,
      operations: [{ path: ['settings', 'language'], value: 'en' }],
    })
  )
  fireEvent.click(screen.getByText('Admin Settings Export'))
  expect(
    Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).every(
      (checkbox) => !checkbox.checked
    )
  ).toBe(true)
}, 30000)

it('controls every expansion level independently without changing selections', () => {
  mocks.getSettings.mockReturnValue(defaults())
  const { container } = render(
    <MantineProvider>
      <NiceModal.Provider>
        <AdminSettingsExport />
      </NiceModal.Provider>
    </MantineProvider>
  )
  fireEvent.click(screen.getByText('Admin Settings Export'))
  const branches = Array.from(container.querySelectorAll<HTMLDetailsElement>('details'))
  expect(branches.every((node) => node.open)).toBe(true)
  fireEvent.click(screen.getByText('Collapse all'))
  expect(branches.every((node) => !node.open)).toBe(true)
  fireEvent.click(branches[0].querySelector('summary')!)
  expect(branches[0].open).toBe(true)
  expect(branches.slice(1).every((node) => !node.open)).toBe(true)
  fireEvent.click(screen.getByText('Expand all'))
  expect(branches.every((node) => node.open)).toBe(true)
  fireEvent.click(screen.getByText('Collapse root nodes'))
  for (const branch of branches) {
    const isRoot = !branch.parentElement?.closest('details')
    expect(branch.open).toBe(!isRoot)
  }
  expect(
    Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')).every((node) => !node.checked)
  ).toBe(true)
  for (const label of ['Collapse all', 'Expand all', 'Collapse root nodes'])
    expect(screen.getByText(label).style.textDecoration).toBe('underline')
}, 30000)

it('keeps the open dialog and selections when the Settings page trigger is remounted', () => {
  mocks.getSettings.mockReturnValue(defaults())
  const ui = (showTrigger: boolean) => (
    <MantineProvider>
      <NiceModal.Provider>{showTrigger && <AdminSettingsExport />}</NiceModal.Provider>
    </MantineProvider>
  )
  const { rerender } = render(ui(true))
  fireEvent.click(screen.getByText('Admin Settings Export'))
  fireEvent.click(screen.getByLabelText('Language'))
  rerender(ui(false))
  expect(screen.getByText('Export JSON')).toBeDefined()
  expect(screen.getByLabelText<HTMLInputElement>('Language').checked).toBe(true)
  rerender(ui(true))
  expect(screen.getByLabelText<HTMLInputElement>('Language').checked).toBe(true)
  fireEvent.click(screen.getByText('Cancel'))
  expect(screen.queryByText('Export JSON')).toBeNull()
}, 30000)
