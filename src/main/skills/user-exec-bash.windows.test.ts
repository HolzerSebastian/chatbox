import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, test, vi } from 'vitest'

vi.mock('../util', () => ({ getLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('../windows-bash', () => ({
  resolveWindowsBash: () => ({
    kind: 'git-bash',
    cmd: path.join(process.env.ProgramFiles || 'C:/Program Files', 'Git', 'bin', 'bash.exe'),
    args: [],
  }),
}))

import { executeUserExecCommand } from './user-exec-runner'

describe.skipIf(
  process.platform !== 'win32' ||
    !existsSync(path.join(process.env.ProgramFiles || 'C:/Program Files', 'Git', 'bin', 'bash.exe'))
)('Windows host Bash execution', () => {
  test('uses Bash syntax and the exact local Unicode working directory', async () => {
    const cwd = mkdtempSync(path.join(tmpdir(), "kid-chat Bash 中文 'quoted'-"))
    try {
      const result = await executeUserExecCommand({
        command: "printf 'bash fixture' > marker.txt; printf 'BASH_OK'",
        cwd,
        shell: 'bash',
        timeout: 10_000,
      })
      expect(result, result.stderr).toMatchObject({ success: true, stdout: 'BASH_OK', exitCode: 0, cwd })
      expect(readFileSync(path.join(cwd, 'marker.txt'), 'utf8')).toBe('bash fixture')
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  }, 15_000)
})
