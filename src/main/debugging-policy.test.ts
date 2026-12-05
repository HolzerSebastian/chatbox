import { expect, it, vi } from 'vitest'
import { disablePackagedDebugging } from './debugging-policy'

it('removes debugging transports and closes an active inspector in packaged applications', () => {
  const switches = new Map([
    ['remote-debugging-port', '9333'],
    ['remote-debugging-pipe', ''],
    ['remote-debugging-address', '0.0.0.0'],
    ['inspect', '0.0.0.0:9229'],
    ['inspect-brk', ''],
    ['inspect-wait', ''],
    ['inspect-port', '9229'],
    ['user-data-dir', 'local-profile'],
  ])
  const close = vi.fn()
  disablePackagedDebugging(true, { removeSwitch: (name) => switches.delete(name) }, close)
  expect([...switches.keys()]).toEqual(['user-data-dir'])
  expect(close).toHaveBeenCalledOnce()
})

it('preserves deliberate development and isolated QA debugging', () => {
  const removeSwitch = vi.fn()
  const close = vi.fn()
  disablePackagedDebugging(false, { removeSwitch }, close)
  expect(removeSwitch).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
})
