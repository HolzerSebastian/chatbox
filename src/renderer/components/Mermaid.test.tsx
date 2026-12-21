/** @vitest-environment jsdom */

import { MantineProvider } from '@mantine/core'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@/test-utils'

const mocks = vi.hoisted(() => ({
  renderAsync: vi.fn(),
  trackJkAutoEvent: vi.fn(),
}))

vi.mock('pele/lazy', () => ({
  renderAsync: mocks.renderAsync,
}))

vi.mock('@/analytics/jk', () => ({
  trackJkAutoEvent: mocks.trackJkAutoEvent,
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/packages/navigator', () => ({
  copyToClipboard: vi.fn(),
}))

vi.mock('@/packages/pic_utils', () => ({
  svgCodeToBase64: vi.fn(),
  svgToPngBase64: vi.fn(),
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
import { svgCodeToBase64 } from '@/packages/pic_utils'

describe('MessageMermaid', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.renderAsync.mockReset()
    mocks.trackJkAutoEvent.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  test('shows the source and error reason when rendering fails', async () => {
    const source = 'graph TD\nA --> B'
    mocks.renderAsync.mockRejectedValue(new Error('Parse error on line 2'))

    render(
      <MantineProvider>
        <MessageMermaid source={source} />
      </MantineProvider>
    )

    expect(await screen.findByText('Parse error on line 2')).toBeTruthy()
    expect(document.querySelector('code')?.textContent).toBe(source)
    expect(mocks.renderAsync).toHaveBeenCalledWith(source, expect.objectContaining({ links: false, images: false }))
    expect(mocks.trackJkAutoEvent).not.toHaveBeenCalled()
  })

  test('keeps generated SVG scripts, event handlers and remote resources out of the app document', async () => {
    vi.mocked(svgCodeToBase64).mockImplementation((value) => `data:image/svg+xml;base64,${btoa(value)}`)
    mocks.renderAsync.mockResolvedValue({
      width: 200,
      height: 100,
      svg: '<svg><script>steal()</script><image href="https://evil.example/ping" onload="steal()" /></svg>',
    })
    const { container } = render(
      <MantineProvider>
        <MessageMermaid source="graph TD; A-->B" />
      </MantineProvider>
    )
    const diagram = await screen.findByAltText('Mermaid diagram')
    expect(diagram.getAttribute('src')).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(container.querySelector('svg, script, image, [onload]')).toBeNull()
  })
})
