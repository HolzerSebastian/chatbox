import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { buildPowerShellStdinScript } from './exec-script'
import { resetWindowsPowerShellResolutionCache, resolveWindowsPowerShell } from '../windows-powershell'

const electronNode = path.resolve('node_modules/electron/dist/electron.exe')
const shells = [
  path.join(process.env.SystemRoot || 'C:/Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
  path.join(process.env.ProgramFiles || 'C:/Program Files', 'PowerShell/7/pwsh.exe'),
]
let root: string
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-bundled-node-exit-'))
})
afterEach(() => {
  vi.unstubAllEnvs()
  resetWindowsPowerShellResolutionCache()
  if (root) rmSync(root, { recursive: true, force: true })
})

describe.skipIf(process.platform !== 'win32' || !existsSync(electronNode))(
  'bundled GUI Node runtime PowerShell exit qualification',
  () => {
    test.for(shells)('$0 preserves syntax failures, native exit codes and Unicode output', (shell, context) => {
      if (!existsSync(shell)) return context.skip()
      vi.stubEnv('CHATBOX_POWERSHELL_PATH', shell)
      resetWindowsPowerShellResolutionCache()
      const resolved = resolveWindowsPowerShell()!
      expect(resolved.cmd).toBe(shell)
      const env = { ...process.env }
      delete env.PSModulePath
      const run = (code: string) => {
        // Use the actual UTF-8 stdin bootstrap, without an execution-policy override.
        return spawnSync(resolved.cmd, resolved.args, {
          input: buildPowerShellStdinScript(code, electronNode),
          cwd: root,
          env,
          encoding: 'utf8',
          windowsHide: true,
          timeout: 15000,
        })
      }
      const syntax = run("node -e 'console.log(' # disposable syntax failure")
      expect(syntax.status, syntax.stderr).toBe(1)
      expect(syntax.stderr).toContain('SyntaxError')
      const failure = run("node -e 'process.exitCode=7'; Write-Output 'after native failure'")
      expect(failure.status, failure.stderr).toBe(7)
      expect(failure.stdout).toContain('after native failure')
      // A UTF-8 source file tests output forwarding independently of PowerShell
      // stdin decoding and the older shell's native nested-quote conventions.
      writeFileSync(path.join(root, 'unicode.cjs'), "console.log('grüße')", 'utf8')
      const unicode = run("node './unicode.cjs'")
      expect(
        unicode.status,
        JSON.stringify({ stdout: unicode.stdout, stderr: unicode.stderr, error: unicode.error?.message })
      ).toBe(0)
      expect(unicode.stdout.trim()).toBe('grüße')
    })
  }
)
