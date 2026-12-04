// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

vi.mock('../../router', () => ({ router: { navigate: vi.fn() } }))

it('shows a local error fallback and allows retry without sending a report', () => {
  let shouldThrow = true
  const onError = vi.fn()
  const request = vi.fn()
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', request)
  function Child() {
    if (shouldThrow) throw new Error('render failed')
    return <div>Recovered</div>
  }
  try {
    render(
      <ErrorBoundary onError={onError}>
        <Child />
      </ErrorBoundary>
    )
    expect(screen.getByText('Something went wrong!')).toBeTruthy()
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'render failed' }))
    expect(request).not.toHaveBeenCalled()
    shouldThrow = false
    fireEvent.click(screen.getByText('Try Again'))
    expect(screen.getByText('Recovered')).toBeTruthy()
  } finally {
    consoleError.mockRestore()
    vi.unstubAllGlobals()
  }
})
