// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { settings as defaults } from '@shared/defaults'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { AdminSettingsExport } from './AdminSettingsExport'

const mocks = vi.hoisted(() => ({ save: vi.fn().mockResolvedValue(undefined), getSettings: vi.fn() }))
vi.mock('@/utils/export-json', () => ({ exportJsonFile: mocks.save }))
vi.mock('@/stores/settingsStore', () => ({ settingsService: { getSettings: mocks.getSettings } }))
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
      <AdminSettingsExport />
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
