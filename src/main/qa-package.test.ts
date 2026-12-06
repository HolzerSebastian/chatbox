import { expect, test } from 'vitest'
import { packageUpdatesDisabled } from './qa-package'

test('QA package update lock cannot be enabled by user settings or malformed package metadata', () => {
  expect(packageUpdatesDisabled(true, () => ({ kidChatQaOnly: true, autoUpdate: true }))).toBe(true)
  expect(packageUpdatesDisabled(true, () => ({ kidChatQaOnly: 'true' }))).toBe(true)
  expect(packageUpdatesDisabled(true, () => { throw new Error('damaged package') })).toBe(true)
  expect(packageUpdatesDisabled(true, () => null)).toBe(true)
  expect(packageUpdatesDisabled(true, () => ({}))).toBe(false)
  expect(packageUpdatesDisabled(true, () => ({ kidChatQaOnly: false }))).toBe(false)
  expect(packageUpdatesDisabled(false, () => { throw new Error('development needs no package metadata') })).toBe(false)
})
