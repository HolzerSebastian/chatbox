import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

describe.skipIf(process.platform !== 'win32')('administrator instruction deployment script', () => {
  it('validates payloads, environment precedence, and language-independent ACL descriptors', () => {
    const output = execFileSync('pwsh.exe', ['-NoProfile', '-File', 'scripts/deploy-global-agents-md.tests.ps1'], {
      encoding: 'utf8',
      timeout: 30_000,
    })
    expect(output).toContain('locale-independent SID ACL tests passed')
  })
  it('runs standalone with no arguments using the same-name WhatIf environment variable', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'kid-standalone-deployment-'))
    try {
      const script = path.join(root, 'deploy-global-agents-md.ps1')
      copyFileSync('scripts/deploy-global-agents-md.ps1', script)
      const output = execFileSync('pwsh.exe', ['-NoProfile', '-File', script], {
        cwd: root,
        encoding: 'utf8',
        timeout: 30_000,
        env: { ...process.env, SourcePath: '', ContentBase64: '', ExpectedSha256: '', WhatIf: 'true' },
      })
      expect(output).toContain('WhatIf: deploy')
      expect(output).toContain('KidChat\\AGENTS.md')
      expect(output).toContain('S-1-5-32-544')
    } finally {
      if (
        path.dirname(path.resolve(root)) === path.resolve(tmpdir()) &&
        path.basename(root).startsWith('kid-standalone-deployment-')
      ) {
        rmSync(root, { recursive: true, force: true })
      }
    }
  })
  it('parses on Windows PowerShell 5.1 without changing endpoint execution policy', () => {
    const command = `$tokens = $null; $errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($env:KidDeploymentScript, [ref]$tokens, [ref]$errors); if ($errors.Count) { $errors; exit 1 }; 'PowerShell 5.1 syntax validated'`
    const output = execFileSync('powershell.exe', ['-NoProfile', '-Command', command], {
      encoding: 'utf8',
      timeout: 30_000,
      env: { ...process.env, KidDeploymentScript: path.resolve('scripts/deploy-global-agents-md.ps1') },
    })
    expect(output).toContain('PowerShell 5.1 syntax validated')
  })
})
