/**
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { render, waitFor } from '@/test-utils'

vi.mock('@/analytics/jk', () => ({
  trackJkAutoEvent: vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/packages/navigator', () => ({
  copyToClipboard: vi.fn(),
}))

vi.mock('@/platform', () => ({
  default: { type: 'desktop' },
}))

vi.mock('@/stores/uiStore', () => ({
  useUIStore: () => vi.fn(),
}))

vi.mock('../stores/toastActions', () => ({
  add: vi.fn(),
}))

import { MessageMermaid } from './Mermaid'

describe('MessageMermaid with real Pele', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('renders a diagram with links and images stripped', async () => {
    const source = 'graph TD\nA["<img src=x>"] --> B\nclick B "https://example.com"'
    const { container } = render(<MessageMermaid source={source} />)

    const selector = 'img[alt="Mermaid diagram"]'
    await waitFor(() => expect(container.querySelector(selector)).not.toBeNull(), { timeout: 10_000 })
    const image = container.querySelector<HTMLImageElement>(selector)!
    const svg = new DOMParser().parseFromString(atob(image.src.split(',')[1]), 'image/svg+xml')
    expect(svg.querySelector('svg.pele')).not.toBeNull()
    expect(svg.querySelector('image, a')).toBeNull()
    expect(container.querySelector('svg, a')).toBeNull()
  })

  test('shows the local error fallback for invalid source', async () => {
    const source = 'graph TD\nA -->'
    const { container } = render(<MessageMermaid source={source} />)

    await waitFor(() => expect(container.querySelector('code')?.textContent).toBe(source), { timeout: 10_000 })
  })
})
