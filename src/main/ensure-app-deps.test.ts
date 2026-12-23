import fs from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, test } from 'vitest'

interface EnsureAppDepsModule {
  getProjectRegistry: (projectDir: string, options?: { readRegistry?: (projectDir: string) => string }) => string
}

const require = createRequire(import.meta.url)
const { getProjectRegistry } = require('../../.erb/scripts/ensure-app-deps.cjs') as EnsureAppDepsModule

describe('ensure-app-deps registry', () => {
  test('uses the effective registry from the workspace root', () => {
    expect(
      getProjectRegistry('/workspace', {
        readRegistry: (projectDir) => {
          expect(projectDir).toBe('/workspace')
          return 'https://registry.npmjs.org/\n'
        },
      })
    ).toBe('https://registry.npmjs.org/')
  })

  test('fails when the effective registry is empty', () => {
    expect(() =>
      getProjectRegistry('/workspace', {
        readRegistry: () => '\n',
      })
    ).toThrow('[ensure-app-deps] npm returned an empty default registry')
  })

  test('keeps the release lockfile switchable by the configured registry', () => {
    const lockfile = fs.readFileSync(new URL('../../release/app/package-lock.json', import.meta.url), 'utf8')
    expect(lockfile).not.toContain('registry.npmmirror.com')
  })
})
