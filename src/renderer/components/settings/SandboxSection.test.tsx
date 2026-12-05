// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import type { SandboxPreferences } from '@shared/work-mode-policy'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  policy: vi.fn(),
  availability: vi.fn(),
  validate: vi.fn(),
  choose: vi.fn(),
  flush: vi.fn(),
  error: vi.fn(),
}))
const state = vi.hoisted(() => ({
  sandbox: { backend: 'mxc', trustedFolders: [] } as SandboxPreferences,
  setSettings: vi.fn(),
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (select: (value: typeof state) => unknown) => select(state),
}))
vi.mock('@/settings-runtime', () => ({ settingsService: { getSettings: () => state, flushPersistence: mocks.flush } }))
vi.mock('@/platform', () => ({
  default: {
    sandboxManagedPolicy: mocks.policy,
    sandboxCheckAvailability: mocks.availability,
    sandboxValidateTrustedFolder: mocks.validate,
    openDirectoryDialog: mocks.choose,
  },
}))
vi.mock('@/lib/utils', () => ({ getLogger: () => ({ error: mocks.error }) }))
vi.mock('@/stores/toastActions', () => ({ add: vi.fn() }))
vi.mock('react-i18next', () => {
  const t = (key: string) => key
  return { useTranslation: () => ({ t }) }
})

import { SandboxSection } from './SandboxSection'

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn(() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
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
  state.sandbox = { backend: 'mxc', trustedFolders: [] }
  state.setSettings.mockImplementation((update) => Object.assign(state, update))
  mocks.flush.mockResolvedValue(undefined)
  mocks.policy.mockResolvedValue({ backend: 'mxc', policy: { allowSandboxSwitching: false } })
  mocks.availability.mockResolvedValue({ available: true })
  mocks.choose.mockResolvedValue({ canceled: false, path: 'C:/Trusted' })
  mocks.validate.mockResolvedValue({ path: 'C:/Trusted', canonicalPath: 'C:/Trusted', allowWrites: false })
})
afterEach(cleanup)
function show() {
  return render(
    <MantineProvider>
      <SandboxSection />
    </MantineProvider>
  )
}
describe('sandbox settings', () => {
  test('fallback disables the Legacy-selected dropdown even when administrator switching is enabled', async () => {
    mocks.policy.mockResolvedValue({
      backend: 'legacy',
      fallbackReason: 'Unsupported Windows',
      policy: { allowSandboxSwitching: true },
    })
    show()
    expect(await screen.findByText('Legacy Windows fallback active')).toBeTruthy()
    const input = screen.getByRole('textbox', { name: 'Sandbox system' }) as HTMLInputElement
    expect(input.value).toBe('Legacy Windows')
    expect(input.disabled).toBe(true)
    expect(screen.queryByText(/Host execution requires both administrator policy flags/)).toBeNull()
    expect(screen.getByText(/Approved host commands run outside/)).toBeTruthy()
  })
  test('shows effective Legacy fallback while manual switching stays disabled and preference is preserved', async () => {
    mocks.policy.mockResolvedValue({
      backend: 'legacy',
      fallbackReason: 'Unsupported Windows build',
      policy: { allowSandboxSwitching: false },
    })
    show()
    expect(await screen.findByText('Legacy Windows fallback active')).toBeTruthy()
    expect(screen.getByText('Unsupported Windows build')).toBeTruthy()
    const input = screen.getByRole('textbox', { name: 'Sandbox system' }) as HTMLInputElement
    expect(input.disabled).toBe(true)
    expect(input.value).toBe('Legacy Windows')
    expect(state.sandbox.backend).toBe('mxc')
    expect(mocks.flush).not.toHaveBeenCalled()
  })
  test('shows the actual unavailable backend reason alongside the configured selector', async () => {
    mocks.availability.mockResolvedValue({
      available: false,
      reason: 'Windows build 26100.8246 requires a supported update',
    })
    show()
    expect(await screen.findByText('Sandbox unavailable')).toBeTruthy()
    expect(screen.getByText('Windows build 26100.8246 requires a supported update')).toBeTruthy()
  })
  test('administrator-enabled selection persists the chosen legacy backend', async () => {
    mocks.policy.mockResolvedValue({ backend: 'mxc', policy: { allowSandboxSwitching: true } })
    show()
    const input = screen.getByRole('textbox', { name: 'Sandbox system' }) as HTMLInputElement
    await waitFor(() => expect(input.disabled).toBe(false))
    fireEvent.click(input)
    fireEvent.click(await screen.findByRole('option', { name: 'Legacy Windows' }))
    await waitFor(() => expect(state.sandbox.backend).toBe('legacy'))
    expect(state.sandbox.backendOverride).toBe('legacy')
    expect(mocks.flush).toHaveBeenCalled()
  })
  test.each([false, true])(
    'administrator Legacy default is selected with switching=%s',
    async (allowSandboxSwitching) => {
      mocks.policy.mockResolvedValue({
        backend: 'legacy',
        policy: { allowSandboxSwitching, useLegacyWindowsSandbox: true },
      })
      show()
      const input = screen.getByRole('textbox', { name: 'Sandbox system' }) as HTMLInputElement
      await waitFor(() => expect(input.value).toBe('Legacy Windows'))
      expect(input.disabled).toBe(!allowSandboxSwitching)
    }
  )
  test('backend selection is disabled unless administrator policy permits it', async () => {
    show()
    await waitFor(() => expect(mocks.policy).toHaveBeenCalled())
    expect((screen.getByRole('textbox', { name: 'Sandbox system' }) as HTMLInputElement).disabled).toBe(true)
  })
  test('adds a validated read-only folder, toggles writes, and removes its automatic permissions', async () => {
    const view = show()
    fireEvent.click(screen.getByRole('button', { name: 'Add Folder' }))
    await waitFor(() => expect(state.sandbox.trustedFolders).toHaveLength(1))
    expect(state.sandbox.trustedFolders[0].allowWrites).toBe(false)
    await waitFor(() => expect(mocks.flush).toHaveBeenCalled())
    view.rerender(
      <MantineProvider>
        <SandboxSection />
      </MantineProvider>
    )
    fireEvent.click(screen.getByRole('switch', { name: 'Allow writes' }))
    await waitFor(() => expect(state.sandbox.trustedFolders[0].allowWrites).toBe(true))
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Remove' }) as HTMLButtonElement).disabled).toBe(false)
    )
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(state.sandbox.trustedFolders).toEqual([]))
  })
  test('failed persistence restores the previous configuration', async () => {
    mocks.flush.mockRejectedValueOnce(new Error('disk fixture failure')).mockResolvedValue(undefined)
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Add Folder' }))
    await waitFor(() => expect(mocks.error).toHaveBeenCalled())
    expect(state.sandbox.trustedFolders).toEqual([])
    expect(mocks.flush).toHaveBeenCalledTimes(2)
  })
})
