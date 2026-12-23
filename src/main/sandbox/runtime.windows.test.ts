import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest'

const state = vi.hoisted(() => ({ mxc: true, supported: false }))
vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: runtimeProfileDirectory,
  },
}))
vi.mock('../util', () => ({ getLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }) }))
vi.mock('./mxc', async (importOriginal) => {
  const native = await importOriginal<typeof import('./mxc')>()
  if (process.platform === 'win32') state.supported = native.probeMxc().available
  return {
    ...native,
    readWindowsManagedWorkPolicy: () => DEFAULT_MANAGED_WORK_POLICY,
    probeMxc: () => ({ available: state.mxc && state.supported, reason: 'Local runtime qualification fixture' }),
  }
})

import { DEFAULT_MANAGED_WORK_POLICY } from '../../shared/work-mode-policy'
import { describeCommandIdentity } from './command-identity'
import { getStatus, initSandboxWithTempDir, resetSandbox, runSandboxCommand } from './manager'
import { mxcSystemPaths } from './mxc'
import { configureSandboxPreferences } from './preferences'

let root: string | undefined
let sessionId: string | undefined
function runtimeProfileDirectory() {
  return path.join(tmpdir(), `KidChatSandbox-runtime-app-${process.pid}`)
}
const pipelineReceipts: { mode: string; toolCallId: string; result: Awaited<ReturnType<typeof runSandboxCommand>> }[] =
  []
afterAll(() => {
  if (process.env.SANDBOX_VALIDATION_NATIVE_REPORT) {
    writeFileSync(process.env.SANDBOX_VALIDATION_NATIVE_REPORT, JSON.stringify(pipelineReceipts, null, 2))
  }
})
afterEach(async () => {
  if (sessionId) {
    const temporary = getStatus(sessionId).temporaryDirectory
    await resetSandbox(sessionId)
    if (temporary) {
      const sessionRoot = path.resolve(path.dirname(path.dirname(temporary)))
      const expectedRoot = path.resolve(tmpdir(), 'KidChatSandbox-sandbox', sessionId)
      if (path.relative(expectedRoot, sessionRoot) !== '') throw new Error('Unexpected disposable session root')
      rmSync(sessionRoot, { recursive: true, force: true })
    }
  }
  if (root) rmSync(root, { recursive: true, force: true })
  root = sessionId = undefined
  configureSandboxPreferences(() => undefined)
})
function psString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

describe.skipIf(process.platform !== 'win32')('PowerShell bundled runtime: Prompt 2 functional steps', () => {
  test.for(['mxc', 'legacy'] as const)(
    '%s runs temp reads, bundled Node, children and reports actual network behavior',
    { timeout: 60_000 },
    async (mode, context) => {
      if (mode === 'mxc' && !state.supported) return context.skip()
      state.mxc = mode === 'mxc'
      const project = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-powershell-runtime-'))
      root = project
      mkdirSync(runtimeProfileDirectory(), { recursive: true })
      sessionId = `runtime-${randomUUID()}`
      configureSandboxPreferences(() => ({ backend: 'mxc', trustedFolders: [] }))
      expect(await initSandboxWithTempDir(sessionId, [root])).toMatchObject({ success: true })
      let calls = 0
      const run = async (command: string, exitCode = 0) => {
        const result = await runSandboxCommand({
          sessionId,
          toolCallId: `call-${++calls}`,
          command,
          commandIdentity: describeCommandIdentity({ command, cwd: project, shell: 'powershell', executionMode: 'work-mode' }),
          approvalSource: 'user',
          shell: 'powershell',
          timeout: 15_000,
        })
        pipelineReceipts.push({ mode, toolCallId: `call-${calls}`, result })
        expect(result, result.stderr).toMatchObject({
          exitCode,
          executionMode: mode === 'legacy' ? 'legacy' : 'sandbox',
          sandboxed: mode !== 'legacy',
          cwd: project,
        })
        return result
      }
      const output = async (command: string) => (await run(command)).stdout.trim()
      const first = await output(
        "$p=Join-Path $env:TEMP 'stable.txt'; Set-Content -LiteralPath $p -Value 'stable temp' -NoNewline; Write-Output $p"
      )
      const repeated = JSON.parse(
        await output(
          "[pscustomobject]@{temp=$env:TEMP;content=[string](Get-Content -LiteralPath (Join-Path $env:TEMP 'stable.txt') -Raw)} | ConvertTo-Json -Compress"
        )
      )
      expect(path.dirname(first)).toBe(repeated.temp)
      expect(repeated.content).toBe('stable temp')
      const node = JSON.parse(
        await output(
          `$env:PATH='C:\\kid-chat-nonexistent-runtime'; node -e ${psString("const fs=require('fs'),p=require('path');console.log(JSON.stringify({temp:process.env.TEMP,content:fs.readFileSync(p.join(process.env.TEMP,'stable.txt'),'utf8'),runtime:process.execPath}))")}`
        )
      )
      expect(node.content).toBe('stable temp')
      expect(node.temp).toBe(repeated.temp)
      if (mode === 'legacy') expect(path.relative(process.execPath, node.runtime)).toBe('')
      else {
        expect(path.parse(node.runtime).root).toBe(path.parse(repeated.temp).root)
        expect(path.basename(path.dirname(node.runtime))).toBe('runtime')
        expect(path.basename(node.runtime)).toBe(path.basename(process.execPath))
      }
      const childCode = "require('fs').writeFileSync('child.txt','child node')"
      const child = JSON.parse(
        await output(
          `node -e ${psString(`const c=require('child_process').spawnSync(process.execPath,['-e',${JSON.stringify(childCode)}]);console.log(JSON.stringify({status:c.status,stderr:String(c.stderr)}))`)}`
        )
      )
      expect(child, child.stderr).toMatchObject({ status: 0 })
      expect(readFileSync(path.join(root, 'child.txt'), 'utf8')).toBe('child node')
      const profile = JSON.parse(
        await output(
          "[pscustomobject]@{local=$env:LOCALAPPDATA;known=[Environment]::GetFolderPath('LocalApplicationData');roaming=$env:APPDATA;user=$env:USERPROFILE} | ConvertTo-Json -Compress"
        )
      )
      const system = mxcSystemPaths()
      for (const value of [profile.local, profile.known]) {
        const relative = path.relative(system.localAppData, value)
        if (mode === 'legacy') expect(relative).toBe('')
        else {
          // MXC virtualizes LocalAppData into its package beneath the real profile.
          expect(path.isAbsolute(relative)).toBe(false)
          expect(relative.split(path.sep)).not.toContain('..')
          expect(relative).toMatch(/^Packages[\\/]sandbox\.[^\\/]+[\\/]AC$/i)
        }
      }
      expect(path.relative(system.roamingAppData, profile.roaming)).toBe('')
      expect(path.relative(system.userProfile, profile.user)).toBe('')
      expect(existsSync(path.join(root, 'AppData'))).toBe(false)
      const failedNode = await run("node -e 'console.error(\"expected failure\");process.exitCode=7'; Write-Output 'after failure'", 7)
      expect(failedNode.stderr).toContain('expected failure')
      expect(failedNode.stdout).toContain('after failure')
      let hits = 0
      const server = createServer((_request, response) => {
        hits++
        response.end('local fixture')
      })
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
      try {
        const address = server.address()
        if (!address || typeof address === 'string') throw new Error('No local fixture port')
        const url = `http://127.0.0.1:${address.port}/fixture`
        const network = JSON.parse(
          await output(
            `node -e ${psString(`try { const req=require('http').get(${JSON.stringify(url)},r=>{r.resume();r.on('end',()=>console.log(JSON.stringify({result:'success',status:r.statusCode})));});req.setTimeout(5000,()=>req.destroy(new Error('timeout')));req.on('error',e=>console.log(JSON.stringify({result:'blocked',code:e.code||e.message}))); } catch(e) { console.log(JSON.stringify({result:'blocked',code:e.code||e.message})); }`)}`
          )
        )
        expect(network.result).toBe(mode === 'legacy' ? 'success' : 'blocked')
        expect(hits).toBe(mode === 'legacy' ? 1 : 0)
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()))
      }
    }
  )
})
