const assert = require('node:assert/strict')
const test = require('node:test')
const { packagePlatforms } = require('./package-all-try.cjs')

test('skips macOS on Windows and keeps going after a failed target', () => {
  const attempted = []
  const messages = []
  const exitCode = packagePlatforms(
    'win32',
    (target) => {
      attempted.push(target)
      return { status: target === 'win' ? 1 : 0 }
    },
    (message) => messages.push(message),
  )

  assert.deepEqual(attempted, ['win', 'linux'])
  assert.equal(exitCode, 0)
  assert.match(messages.join('\n'), /win: packaging failed.*\nmacOS skipped:.*\nlinux: packaging succeeded/s)
})

test('attempts all three platforms on macOS even when commands fail to start', () => {
  const attempted = []
  const messages = []
  const exitCode = packagePlatforms(
    'darwin',
    (target) => {
      attempted.push(target)
      return { status: null, error: new Error('could not start') }
    },
    (message) => messages.push(message),
  )

  assert.deepEqual(attempted, ['win', 'mac', 'linux'])
  assert.equal(exitCode, 1)
  assert.match(messages.join('\n'), /mac: packaging failed \(could not start\)/)
})
