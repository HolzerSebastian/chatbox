// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Artifact } from './Artifact'

vi.mock('@/app/renderer-application', () => ({ rendererApplication: {} }))
vi.mock('@/hooks/useScreenChange', () => ({ useIsSmallScreen: () => false }))
vi.mock('@/lib/utils', () => ({ cn: (...values: string[]) => values.join(' ') }))
afterEach(cleanup)

it('renders HTML locally and blocks external resources until requested', () => {
  const html = '<html><body><script src="https://cdn.example/library.js"></script><p>Local preview</p></body></html>'
  const { container } = render(<Artifact htmlCode={html} />)
  const frame = container.querySelector('iframe')
  expect(frame?.getAttribute('src')).toBeNull()
  expect(frame?.getAttribute('srcdoc')).toContain('Content-Security-Policy')
  expect(frame?.getAttribute('srcdoc')).toContain('connect-src &#39;none&#39;')
  expect(frame?.getAttribute('sandbox')).not.toContain('allow-scripts')
  fireEvent.click(screen.getByText('Load external resources'))
  expect(frame?.getAttribute('srcdoc')).toBe(html)
  expect(frame?.getAttribute('src')).toBeNull()
})

it('removes automatic navigation from a saved HTML preview', () => {
  const { container } = render(
    <Artifact htmlCode='<meta http-equiv="refresh" content="0;url=https://tracker.example"><p>Saved preview</p>' />
  )
  expect(container.querySelector('iframe')?.getAttribute('srcdoc')).not.toContain('http-equiv="refresh"')
})
