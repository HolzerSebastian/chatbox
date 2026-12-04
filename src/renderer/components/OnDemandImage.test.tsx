// @vitest-environment jsdom
import { fireEvent, render, screen, cleanup } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { OnDemandImage } from './OnDemandImage'

afterEach(cleanup)
it('does not expose a remote image source until the user requests it, including after the source changes', () => {
  const { container, rerender } = render(<OnDemandImage src="https://remote.example/image.png" alt="Remote" />)
  expect(container.querySelector('img')).toBeNull()
  fireEvent.click(screen.getByText('Load external image: Remote'))
  expect(container.querySelector('img')?.getAttribute('src')).toBe('https://remote.example/image.png')
  expect(container.querySelector('img')?.getAttribute('referrerpolicy')).toBe('no-referrer')
  rerender(<OnDemandImage src="https://another.example/image.png" alt="Remote" />)
  expect(container.querySelector('img')).toBeNull()
})
it('keeps local images automatic and prevents srcSet from bypassing the remote source gate', () => {
  const { container, rerender } = render(<OnDemandImage src="data:image/png;base64,AAAA" />)
  expect(container.querySelector('img')).not.toBeNull()
  rerender(<OnDemandImage src="/local.png" srcSet="https://remote.example/image.png 2x" />)
  expect(container.querySelector('img')).toBeNull()
})
