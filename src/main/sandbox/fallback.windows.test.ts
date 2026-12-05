import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({ supported: false }))
vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => path.join(tmpdir(), `KidChatSandbox-fallback-app-${process.pid}`),
  },
}))
vi.mock('../util', () => ({ getLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('./mxc', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./mxc')>()),
  readWindowsManagedWorkPolicy: () => DEFAULT_MANAGED_WORK_POLICY,
  probeMxc: () => ({ available: state.supported, reason: 'Unsupported Windows build' }),
}))

import { DEFAULT_MANAGED_WORK_POLICY } from '../../shared/work-mode-policy'
import { assertHostExecutionPermitted } from '../host-execution-approval'
import { describeCommandIdentity } from './command-identity'
import { describeFileAccess } from './file-access'
import {
  checkAvailability,
  execCode,
  getSessionWorkingDirectory,
  getStatus,
  initSandboxWithTempDir,
  resetSandbox,
  runSandboxCommand,
  writeFile,
} from './manager'
import { mxcSystemPaths } from './mxc'
import { configureSandboxPreferences, getSandboxBackendStatus } from './preferences'

let sessionId: string | undefined
let root: string | undefined
afterEach(async () => {
  if (sessionId) {
    const scratch = getStatus(sessionId).temporaryDirectory
    await resetSandbox(sessionId)
    if (scratch) {
      const sessionRoot = path.dirname(path.dirname(scratch))
      if (path.basename(sessionRoot) !== sessionId) throw new Error('Unexpected disposable session root')
      rmSync(sessionRoot, { recursive: true, force: true })
    }
  }
  if (root) rmSync(root, { recursive: true, force: true })
  configureSandboxPreferences(() => undefined)
  sessionId = root = undefined
  state.supported = false
})

describe.skipIf(process.platform !== 'win32')('automatic Legacy fallback with native local fixtures', () => {
  test('runs project commands and bundled Node with private TEMP while every administrator flag is false', async () => {
    root = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-fallback-local-'))
    sessionId = `fallback-${randomUUID()}`
    const preferences = { backend: 'mxc' as const, trustedFolders: [] }
    configureSandboxPreferences(() => preferences)
    expect(DEFAULT_MANAGED_WORK_POLICY.allowSandboxSwitching).toBe(false)
    expect(() => assertHostExecutionPermitted()).toThrow('Host execution is disabled')
    expect(getSandboxBackendStatus()).toMatchObject({ backend: 'legacy' })
    expect(await checkAvailability()).toEqual({ available: true })
    expect(await initSandboxWithTempDir(sessionId, [root])).toMatchObject({
      success: true,
      acceptedWorkingDirectories: [root],
    })
    expect(getSessionWorkingDirectory(sessionId)).toBe(root)
    const result = await runSandboxCommand({
      sessionId,
      toolCallId: 'powershell',
      command: "Set-Content -LiteralPath 'project.txt' -Value 'legacy fixture'",
      shell: 'powershell',
    })
    expect(result, result.stderr).toMatchObject({ exitCode: 0, sandboxed: false, cwd: root })
    expect(readFileSync(path.join(root, 'project.txt'), 'utf8').trim()).toBe('legacy fixture')
    const profile = await runSandboxCommand({
      sessionId,
      toolCallId: 'profile',
      shell: 'powershell',
      command:
        "[pscustomobject]@{LocalAppData=$env:LOCALAPPDATA;KnownFolder=[Environment]::GetFolderPath('LocalApplicationData')} | ConvertTo-Json -Compress",
    })
    expect(profile, profile.stderr).toMatchObject({ exitCode: 0, sandboxed: false })
    const directories = JSON.parse(profile.stdout.trim())
    expect(path.relative(mxcSystemPaths().localAppData, directories.LocalAppData)).toBe('')
    expect(path.relative(mxcSystemPaths().localAppData, directories.KnownFolder)).toBe('')
    expect(
      existsSync(path.join(root, 'AppData', 'Local', 'Microsoft', 'PowerShell', 'StartupProfileData-NonInteractive'))
    ).toBe(false)
    const tempResult = await execCode({
      sessionId,
      language: 'node',
      code: "const fs=require('fs'),p=require('path');fs.writeFileSync(p.join(process.env.TEMP,'stable.txt'),'stable');console.log(process.env.TEMP)",
    })
    expect(tempResult, tempResult.stderr).toMatchObject({ exitCode: 0, sandboxed: false })
    expect(tempResult.stdout.trim()).toBe(getStatus(sessionId).temporaryDirectory)
    expect(tempResult.stdout.trim()).not.toBe(tmpdir())
    const repeat = await execCode({
      sessionId,
      language: 'node',
      code: "console.log(require('fs').readFileSync(require('path').join(process.env.TEMP,'stable.txt'),'utf8'))",
    })
    expect(repeat.stdout.trim()).toBe('stable')
    expect(await writeFile(path.join(root, '..', 'outside.txt'), 'denied', sessionId)).toMatchObject({ success: false })
    expect(describeFileAccess(path.join(root, 'project.txt'), 'read').executionMode).toBe('legacy')
    expect(preferences.backend).toBe('mxc')
    const guardedCode = "require('fs').writeFileSync('should-not-run.txt','wrong mode')"
    const commandIdentity = describeCommandIdentity({
      command: guardedCode,
      cwd: root,
      shell: 'node',
      executionMode: 'work-mode',
    })
    state.supported = true
    expect(getSandboxBackendStatus()).toEqual({ backend: 'mxc' })
    await expect(execCode({ sessionId, language: 'node', code: guardedCode, commandIdentity })).rejects.toThrow(
      'authorization context changed'
    )
    expect(existsSync(path.join(root, 'should-not-run.txt'))).toBe(false)
  }, 30_000)
})
