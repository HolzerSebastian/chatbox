import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'

const settings = vi.hoisted(() => ({ legacy: false, administrator: false }))
vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => path.join(tmpdir(), `KidChatSandbox-legacy-test-app-${process.pid}`),
  },
}))
vi.mock('../util', () => ({ getLogger: () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() }) }))
vi.mock('./preferences', async (original) => ({
  ...await original<typeof import('./preferences')>(),
  effectiveSandboxBackend: () => (settings.legacy && settings.administrator ? 'legacy' : 'mxc'),
}))

import { describeCommandIdentity } from './command-identity'
import { initSandboxWithTempDir, resetSandbox, runSandboxCommand } from './manager'

const roots: string[] = []
afterEach(async () => {
  await resetSandbox('legacy-test')
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  settings.legacy = settings.administrator = false
})
describe.skipIf(process.platform !== 'win32')('native Windows legacy compatibility', () => {
  test('legacy is gated, reports lack of containment, and administrator revocation restores MXC on the next launch', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-legacy-local-'))
    roots.push(root)
    const workspace = path.join(root, 'workspace')
    const outside = path.join(root, 'outside')
    mkdirSync(workspace)
    mkdirSync(outside)
    mkdirSync(path.join(tmpdir(), `KidChatSandbox-legacy-test-app-${process.pid}`), { recursive: true })
    settings.legacy = true
    await expect(initSandboxWithTempDir('legacy-test', [workspace])).resolves.toMatchObject({ success: true })
    const target = path.join(outside, 'disposable.txt').replaceAll("'", "''")
    const command = `Set-Content -LiteralPath '${target}' -Value 'legacy fixture'`
    const blocked = await runSandboxCommand({
      sessionId: 'legacy-test',
      toolCallId: 'blocked',
      shell: 'powershell',
      command,
      workdir: workspace,
    })
    expect(blocked.sandboxed).toBe(true)
    expect(blocked.exitCode, JSON.stringify(blocked)).not.toBe(0)
    settings.administrator = true
    const legacy = await runSandboxCommand({
      sessionId: 'legacy-test',
      toolCallId: 'legacy',
      shell: 'powershell',
      command,
      workdir: workspace,
    })
    expect(legacy, legacy.stderr).toMatchObject({ sandboxed: false, exitCode: 0 })
    expect(readFileSync(path.join(outside, 'disposable.txt'), 'utf8').trim()).toBe('legacy fixture')
    settings.administrator = false
    const restoredCommand = 'Write-Output restored'
    const restored = await runSandboxCommand({
      sessionId: 'legacy-test',
      toolCallId: 'restored',
      shell: 'powershell',
      command: restoredCommand,
      commandIdentity: describeCommandIdentity({ command: restoredCommand, cwd: workspace, shell: 'powershell', executionMode: 'work-mode' }),
      approvalSource: 'user',
      workdir: workspace,
    })
    expect(restored, restored.stderr).toMatchObject({ backend: 'mxc', sandboxed: true, exitCode: 0 })
  }, 30_000)
})
