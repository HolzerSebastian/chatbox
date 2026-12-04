import { tmpdir, userInfo } from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { isUnsafeResolvedPath, protectApplicationPath, safeRealpathSync } from './path-safety'

describe('protected scopes and disposable temporary paths', () => {
  test('permits disposable temporary children while rejecting whole roots and profile secrets', () => {
    const temporary = path.resolve(tmpdir())
    expect(isUnsafeResolvedPath(path.join(temporary, 'kid-chat-disposable', 'test.txt'))).toBe(false)
    expect(isUnsafeResolvedPath(temporary)).toBe(true)
    expect(isUnsafeResolvedPath(safeRealpathSync(temporary))).toBe(true)
    expect(isUnsafeResolvedPath(userInfo().homedir)).toBe(true)
    for (const name of ['.ssh', '.aws', '.gnupg', '.codex', '.config'])
      expect(isUnsafeResolvedPath(path.join(userInfo().homedir, name, 'secret'))).toBe(true)
    expect(isUnsafeResolvedPath(path.join(userInfo().homedir, 'AppData', 'Roaming', 'credentials'))).toBe(true)
  })
  test('denies app storage even when it is configured under an otherwise usable temporary root', () => {
    const storage = path.join(tmpdir(), 'kid-chat-protected-path-test')
    protectApplicationPath(storage)
    expect(isUnsafeResolvedPath(path.join(storage, 'attachment-seeds', 'test.json'))).toBe(true)
    expect(isUnsafeResolvedPath(path.join(tmpdir(), 'kid-chat-other-disposable'))).toBe(false)
  })
})
