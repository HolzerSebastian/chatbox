// @vitest-environment jsdom
import NiceModal from '@ebay/nice-modal-react'
import { MantineProvider } from '@mantine/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConfirmModal from '@/modals/ConfirmModal'
import platform from '@/platform'
import { RouteComponent } from './settings/about'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@/hooks/useScreenChange', () => ({ useIsSmallScreen: () => false }))
vi.mock('@/hooks/useVersion', () => ({ default: () => ({ version: '1.0', needCheckUpdate: false }) }))
vi.mock('@/stores/settingsStore', () => ({ useLanguage: () => 'en', useSettingsStore: () => undefined }))
vi.mock('@/packages/remote', () => ({ buildChatboxUrl: (path: string) => `https://chatboxai.app${path}` }))
vi.mock('@/platform', () => ({ default: { openLink: vi.fn() } }))
vi.mock('@/packages/navigator', () => ({ copyToClipboard: vi.fn() }))
vi.mock('@/components/common/AdaptiveModal', () => {
  const Modal = ({
    opened,
    title,
    children,
    onClose,
  }: {
    opened: boolean
    title: string
    children: ReactNode
    onClose: () => void
  }) =>
    opened ? (
      <div role="dialog" aria-label={title}>
        {children}
        <button type="button" onClick={onClose}>
          Dismiss
        </button>
      </div>
    ) : null
  return {
    AdaptiveModal: Object.assign(Modal, { Actions: ({ children }: { children: ReactNode }) => <div>{children}</div> }),
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  NiceModal.register('confirm', ConfirmModal)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function showAbout() {
  return render(
    <MantineProvider>
      <NiceModal.Provider>
        <RouteComponent />
      </NiceModal.Provider>
    </MantineProvider>
  )
}

describe('upstream About links', () => {
  it('shows the desktop product name on the consolidated About page', () => {
    showAbout()
    expect(screen.getByRole('heading', { name: 'KID-Chat Desktop' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy()
  })

  it.each([
    ['Official Site', 'https://chatboxai.app/redirect_app/homepage/en'],
    ['Feedback', 'https://chatboxai.app/redirect_app/feedback/en'],
    ['Changelog', 'https://chatboxai.app/en/help-center/changelog'],
    ['FAQs', 'https://chatboxai.app/en/help-center/chatbox-ai-service-faqs'],
  ])('opens %s only from the confirmation button', async (title, url) => {
    showAbout()
    fireEvent.click(screen.getByRole('button', { name: new RegExp(title) }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(
      screen.getByText("You are about to visit the upstream project 'Chatbox' website. Do you want to continue?")
    ).toBeTruthy()
    expect(platform.openLink).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(platform.openLink).toHaveBeenCalledExactlyOnceWith(url)
  })

  it.each(['Cancel', 'Dismiss'])('does not open a website after %s', async (button) => {
    showAbout()
    fireEvent.click(screen.getByRole('button', { name: 'Official Site' }))
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: button }))
    expect(platform.openLink).not.toHaveBeenCalled()
  })

  it('opens the fork repository directly', () => {
    showAbout()
    fireEvent.click(screen.getByRole('button', { name: /github/i }))
    expect(platform.openLink).toHaveBeenCalledExactlyOnceWith('https://github.com/HolzerSebastian/chatbox')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
