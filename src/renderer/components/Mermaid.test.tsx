/**
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { render, screen } from '@/test-utils'

const mocks = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(),
  trackJkAutoEvent: vi.fn(),
}))

vi.mock('mermaid', () => ({
  default: {
    initialize: mocks.initialize,
    render: mocks.render,
  },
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

import { JK_EVENTS, JK_PAGE_NAMES } from '@/analytics/jk-events'
import { MessageMermaid } from './Mermaid'
import { svgCodeToBase64 } from '@/packages/pic_utils'

describe('MessageMermaid', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.initialize.mockReset()
    mocks.render.mockReset()
    mocks.trackJkAutoEvent.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('shows the source and error reason when rendering fails', async () => {
    const source = 'graph TD\nA --> B'
    mocks.render.mockRejectedValue(new Error('structuredClone is not a function'))

    render(<MessageMermaid source={source} theme="light" />)

    expect(await screen.findByText('structuredClone is not a function')).toBeTruthy()
    expect(document.querySelector('code')?.textContent).toBe(source)
    expect(mocks.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ theme: 'default', suppressErrorRendering: true, securityLevel: 'strict' })
    )
    expect(mocks.trackJkAutoEvent).not.toHaveBeenCalled()
  })

  test('keeps generated SVG scripts, event handlers and remote resources out of the app document', async () => {
    vi.mocked(svgCodeToBase64).mockImplementation((value) => `data:image/svg+xml;base64,${btoa(value)}`)
    mocks.render.mockResolvedValue({
      svg: '<svg><script>steal()</script><image href="https://evil.example/ping" onload="steal()" /></svg>',
    })
    const { container } = render(<MessageMermaid source="graph TD; A-->B" theme="light" />)
    const diagram = await screen.findByAltText('Mermaid diagram')
    expect(diagram.getAttribute('src')).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(container.querySelector('svg, script, image, [onload]')).toBeNull()
  })
})
