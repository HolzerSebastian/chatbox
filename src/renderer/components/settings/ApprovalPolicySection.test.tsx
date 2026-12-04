// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  approvalRules: { v: 2, allow: { a: 1, b: 2, c: 3 } },
  smartApprovalPolicy: { autoResponseTimer: true, timeoutSeconds: 180, approveOnTimeout: false },
  setSettings: vi.fn(),
}))
const mocks = vi.hoisted(() => ({ revoke: vi.fn(), toast: vi.fn(), error: vi.fn() }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (select: (value: typeof state) => unknown) => select(state),
}))
vi.mock('@/packages/remembered-approvals', () => ({ revokePersistentApprovals: mocks.revoke }))
vi.mock('@/stores/toastActions', () => ({ add: mocks.toast }))
vi.mock('@/lib/utils', () => ({ getLogger: () => ({ error: mocks.error }) }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values?.[name] ?? '')),
  }),
}))

import { ApprovalPolicySection } from './ApprovalPolicySection'

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
  Object.defineProperty(globalThis, 'ResizeObserver', {
    writable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  })
})
beforeEach(() => {
  vi.clearAllMocks()
  state.smartApprovalPolicy = { autoResponseTimer: true, timeoutSeconds: 180, approveOnTimeout: false }
  mocks.revoke.mockResolvedValue(3)
  state.approvalRules = { v: 2, allow: { a: 1, b: 2, c: 3 } }
})
afterEach(cleanup)
function show() {
  return render(
    <MantineProvider>
      <ApprovalPolicySection />
    </MantineProvider>
  )
}
describe('approval policy settings', () => {
  it('shows safe defaults and commits the duration only after editing finishes', () => {
    show()
    expect((screen.getByRole('switch', { name: 'Approval Auto-Response Timer' }) as HTMLInputElement).checked).toBe(
      true
    )
    expect((screen.getByRole('switch', { name: 'Approve on Timeout' }) as HTMLInputElement).checked).toBe(false)
    const input = screen.getByLabelText('Timeout for Auto-Response')
    expect((input as HTMLInputElement).value).toBe('180 seconds')
    fireEvent.change(input, { target: { value: '360' } })
    expect(state.setSettings).not.toHaveBeenCalled()
    fireEvent.blur(input)
    expect(state.setSettings).toHaveBeenCalledWith({
      smartApprovalPolicy: { ...state.smartApprovalPolicy, timeoutSeconds: 360 },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Approval Auto-Response Timer' }))
    expect(state.setSettings).toHaveBeenLastCalledWith({
      smartApprovalPolicy: { ...state.smartApprovalPolicy, autoResponseTimer: false },
    })
  })
  it('disables timeout controls when requests wait indefinitely', () => {
    state.smartApprovalPolicy.autoResponseTimer = false
    show()
    expect((screen.getByLabelText('Timeout for Auto-Response') as HTMLInputElement).disabled).toBe(true)
    expect(
      screen.getByText('Timeout for Auto-Response').closest('[data-setting-id]')?.getAttribute('aria-disabled')
    ).toBe('true')
    expect((screen.getByRole('switch', { name: 'Approve on Timeout' }) as HTMLInputElement).disabled).toBe(true)
  })
  it('renders two sibling bubbles and keeps the timer description concise', () => {
    show()
    const revokeBubble = screen.getByText('All persistent approvals').closest('.settings-section-body')
    const smartBubble = screen.getByText('Smart Approval Policy').closest('.settings-section-body')
    expect(revokeBubble).not.toBe(smartBubble)
    expect(revokeBubble?.parentElement?.parentElement).toBe(smartBubble?.parentElement?.parentElement)
    expect(revokeBubble?.contains(smartBubble)).toBe(false)
    expect(screen.queryByText(/Waiting for approval consumes/)).toBeNull()
  })
  it('starts with 30 days and uses the edited age', async () => {
    show()
    expect((screen.getByLabelText('Days') as HTMLInputElement).value).toBe('30')
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '90' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Revoke Approvals Older Than 90 Days' })))
    expect(mocks.revoke).toHaveBeenCalledWith(90)
  })
  it('revokes all scopes and displays the remaining approval count', async () => {
    mocks.revoke.mockImplementation(async () => {
      state.approvalRules.allow = {} as typeof state.approvalRules.allow
      return 3
    })
    const view = show()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Revoke All Persistent Approvals' })))
    expect(mocks.revoke).toHaveBeenCalledWith(undefined)
    // The simple settings mock has no subscription; simulate the store's published update.
    view.rerender(
      <MantineProvider>
        <ApprovalPolicySection />
      </MantineProvider>
    )
    expect(screen.getByText('Persistent approvals: 0')).toBeTruthy()
  })
  it('blocks empty ages and prevents concurrent button requests', async () => {
    let finish: (() => void) | undefined
    mocks.revoke.mockImplementationOnce(
      () =>
        new Promise<number>((resolve) => {
          finish = () => resolve(3)
        })
    )
    show()
    fireEvent.change(screen.getByLabelText('Days'), { target: { value: '' } })
    expect(
      (screen.getByRole('button', { name: 'Revoke Approvals Older Than N Days' }) as HTMLButtonElement).disabled
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Revoke All Persistent Approvals' }))
    expect((screen.getByLabelText('Days') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Revoke All Persistent Approvals' }))
    expect(mocks.revoke).toHaveBeenCalledOnce()
    await act(async () => finish!())
  })
  it('reports a persistence failure and leaves the controls usable', async () => {
    mocks.revoke.mockRejectedValueOnce(new Error('Disk full'))
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Revoke All Persistent Approvals' }))
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Failed to revoke approvals. Please try again.'))
    expect(mocks.error).toHaveBeenCalled()
    expect(
      (screen.getByRole('button', { name: 'Revoke All Persistent Approvals' }) as HTMLButtonElement).disabled
    ).toBe(false)
  })
})
