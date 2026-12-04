// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), highlight: vi.fn() }))
vi.mock('@/components/ui/tooltip', () => ({ AppTooltip: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/modals/settings-navigation', () => ({ navigateToSettings: mocks.navigate }))
vi.mock('@/components/settings/SettingsLayout', () => ({
  settingsHighlightStore: { getState: () => ({ highlight: mocks.highlight }) },
}))
vi.mock('./useAgentModeSettingsState', () => ({ getDirectoryName: (path: string) => path }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

import { CommandApprovalOptions } from './AgentModeSettingsContent'

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('approval policy shortcut', () => {
  it('closes the menu and navigates to the approval policy without changing execution mode', () => {
    const onSelect = vi.fn()
    const onClose = vi.fn()
    render(
      <MantineProvider>
        <CommandApprovalOptions mode="always_ask" onSelect={onSelect} onClose={onClose} />
      </MantineProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Approval Policy settings' }))
    expect(onSelect).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledOnce()
    expect(mocks.navigate).toHaveBeenCalledWith('/agent')
    expect(mocks.highlight).toHaveBeenCalledWith('approval-auto-response-timer')
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(mocks.navigate.mock.invocationCallOrder[0])
  })
})
