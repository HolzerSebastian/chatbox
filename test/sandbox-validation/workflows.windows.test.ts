import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import { discoverPython, pythonExecutionStatus } from '../../scripts/sandbox-validation/python-runtime.mjs'

const state = vi.hoisted(() => ({ scenario: 'mxc', probe: { available: false } as { available: boolean; reason?: string; failed?: boolean }, policy: {} as Record<string, unknown>, platform: {} as Record<string, unknown> }))
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => process.cwd(), getPath: workflowProfileDirectory } }))
vi.mock('../../src/main/util', () => ({ getLogger: () => ({ info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))
vi.mock('../../src/main/sandbox/mxc', async (original) => {
  const native = await original<typeof import('../../src/main/sandbox/mxc')>()
  return { ...native, readWindowsManagedWorkPolicy: () => state.policy,
    probeMxc: () => state.scenario === 'fallback-legacy' ? { available: false, reason: 'Disposable unsupported-OS fixture' } : state.probe }
})
vi.mock('@/platform', () => ({ default: state.platform }))
vi.mock('@/packages/skills/controller', () => ({ skillsController: {
  resolveUserExecCwd: async ({ cwd, baseCwd }: { cwd?: string; baseCwd: string }) => path.resolve(baseCwd, cwd ?? '.'),
  userExec: () => { throw new Error('Workflow must never retry through unrestricted host execution') },
} }))

import { DEFAULT_MANAGED_WORK_POLICY, type FileAccessCapability } from '../../src/shared/work-mode-policy'
import type { SandboxProvider } from '../../src/shared/sandbox-provider'
import { describeCommandIdentity } from '../../src/main/sandbox/command-identity'
import { describeFileAccess, FileAccessApprovals } from '../../src/main/sandbox/file-access'
import { execCode, getStatus, initSandboxWithTempDir, isSessionFilePathAuthorized, killRunningCommand, resetSandbox, runSandboxCommand } from '../../src/main/sandbox/manager'
import { classifyPowerShell, mxcSystemPaths } from '../../src/main/sandbox/mxc'
import { configureSandboxPreferences, effectiveSandboxBackend } from '../../src/main/sandbox/preferences'
import { buildRunCommandTool } from '../../src/renderer/packages/model-calls/toolsets/run-command'
import { ensureFileAccess } from '../../src/renderer/packages/model-calls/toolsets/file-access'
import { getToolCallPause, createPausedToolCallExecutionContext } from '@chatbox/core/generation'

const receipts: Record<string, unknown>[] = []
function workflowProfileDirectory() {
  return path.join(tmpdir(), `KidChatSandbox-workflow-app-${process.pid}`)
}
let root: string | undefined, sessionId: string | undefined
const quote = (value: string) => `'${value.replaceAll("'", "''")}'`
beforeAll(async () => {
  mkdirSync(workflowProfileDirectory(), { recursive: true })
  if (process.platform === 'win32') {
    const native = await vi.importActual<typeof import('../../src/main/sandbox/mxc')>('../../src/main/sandbox/mxc')
    state.probe = native.probeMxc()
  }
})
afterAll(() => {
  if (process.env.SANDBOX_VALIDATION_WORKFLOW_REPORT) writeFileSync(process.env.SANDBOX_VALIDATION_WORKFLOW_REPORT, JSON.stringify(receipts, null, 2))
})
afterEach(async () => {
  if (sessionId) {
    const temporary = getStatus(sessionId).temporaryDirectory
    await resetSandbox(sessionId)
    if (temporary) {
      const disposable = path.resolve(path.dirname(path.dirname(temporary)))
      if (disposable !== path.resolve(tmpdir(), 'KidChatSandbox-sandbox', sessionId)) throw new Error('Unexpected workflow session directory')
      rmSync(disposable, { recursive: true, force: true })
    }
  }
  if (root) {
    if (!path.basename(root).startsWith('KidChatSandbox-')) throw new Error('Unexpected workflow root')
    rmSync(root, { recursive: true, force: true })
  }
  root = sessionId = undefined
  configureSandboxPreferences(() => undefined)
})

describe.skipIf(process.platform !== 'win32')('scripted agent flows with real production tools and native execution', () => {
  test.for(['mxc', 'administrator-legacy', 'fallback-legacy'])(
    '%s PowerShell, bundled Node and external Python request → pause → execute → verify → report',
    { timeout: 180_000 }, async (scenario, context) => {
      const summary: Record<string, unknown> = { scenario, runtime: 'python', status: 'running', flow: 'scripted', policyFixture: 'in-memory managed policy and fallback availability; real native execution', uiDecision: null, steps: [] }
      receipts.push(summary)
      if (scenario === 'mxc' && !state.probe.available) {
        Object.assign(summary, { status: state.probe.failed ? 'failed' : 'skipped', reason: state.probe.reason })
        if (state.probe.failed) throw new Error(state.probe.reason ?? 'MXC helper probe failed')
        return context.skip()
      }
      state.scenario = scenario
      state.policy = { ...DEFAULT_MANAGED_WORK_POLICY, useLegacyWindowsSandbox: scenario === 'administrator-legacy' }
      configureSandboxPreferences(() => ({ backend: 'mxc', trustedFolders: [] }))
      root = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-workflow-'))
      const project = path.join(root, 'KidChatSandbox-project'), outside = path.join(root, 'KidChatSandbox-outside')
      mkdirSync(project); mkdirSync(outside)
      writeFileSync(path.join(project, 'fixture.txt'), 'existing project fixture')
      writeFileSync(path.join(outside, 'outside.txt'), 'reviewed outside fixture')
      sessionId = `KidChatSandbox-flow-${randomUUID()}`
      const initialized = await initSandboxWithTempDir(sessionId, [project])
      expect(initialized, JSON.stringify(initialized)).toMatchObject({ success: true, acceptedWorkingDirectories: [project] })
      const backend = effectiveSandboxBackend(), mode = backend === 'legacy' ? 'legacy' : 'sandbox'
      Object.assign(summary, { backend, actualMode: mode, cwd: project, temp: getStatus(sessionId).temporaryDirectory })
      const approvals = new FileAccessApprovals()
      state.platform.sandboxPlanFileAccess = async ({ path: file, access }: { path: string; access: 'read' | 'write' }) => {
        const resolved = path.resolve(project, file), authorized = await isSessionFilePathAuthorized(sessionId!, resolved, access)
        return { capability: describeFileAccess(resolved, access, authorized), authorized, autoAuthorized: false, tier: authorized ? 'workspace' : 'regular' }
      }
      state.platform.sandboxApproveFileAccess = async (params: { toolCallId: string; capability: FileAccessCapability }) => approvals.issue(1, sessionId!, params.toolCallId, params.capability)
      state.platform.sandboxPlanCommand = async ({ command, cwd }: { command: string; cwd: string }) => ({
        ...classifyPowerShell(command, cwd, getStatus(sessionId).temporaryDirectory ?? undefined), backend,
      })
      state.platform.sandboxKill = ({ toolCallId }: { toolCallId: string }) => killRunningCommand(sessionId, toolCallId)
      let executions = 0, calls = 0
      const provider = {
        type: 'local', init: async () => ({ success: true }), getStatus: async () => getStatus(sessionId),
        getAcceptedExtraWritableDirs: () => [project],
        runCommand: async (params: Parameters<NonNullable<SandboxProvider['runCommand']>>[0]) => {
          executions++
          const fileAccesses = (params.fileAccessTokens ?? []).map((token) => approvals.consume(1, sessionId!, params.toolCallId, token))
          return runSandboxCommand({ ...params, sessionId, fileAccesses })
        },
      } as unknown as SandboxProvider
      // Scripted assessment data, not a claimed Fast Model grade. Real identities,
      // classifier, tool pause contract, token validation and processes remain in use.
      const build = (approvalMode: 'smart' | 'always_ask', safe = false) => buildRunCommandTool({
        sessionId: sessionId!, platform: 'win32', backend, provider, workingDirectories: [project], approvalMode,
        ensureSandbox: async () => ({ success: true }), requestSmartApproval: async () => { throw new Error('Unexpected alternate approval flow') },
        assessCommand: async (request) => ({ safe, commandIdentity: describeCommandIdentity({ command: request.command, cwd: request.cwd!, shell: request.shell, executionMode: 'work-mode' }),
          assessment: { summary: 'Scripted workflow assessment', reason: 'Deterministic test response; not a live model evaluation', riskLevel: 'low', critical: false, decision: safe ? 'approve' : 'review', provider: 'scripted', model: 'scripted-fast', executionMode: mode } }),
      }).tool
      const tool = build('always_ask')
      const steps = summary.steps as Record<string, unknown>[]
      const run = async (name: string, command: string, expectedExit: number | null = 0, timeout = 20_000, signal?:AbortSignal) => {
        const toolCallId = `flow-${++calls}`, before = executions
        const input = { command, timeout }
        let options: Record<string, unknown> = { toolCallId, messages: [],abortSignal:signal }, result: any
        let pauses = 0
        for (;;) {
          try { result = await tool.execute!(input, options as never); break }
          catch (error) {
            if (signal?.aborted && !getToolCallPause(error)) throw error
            const pause = getToolCallPause(error)
            expect(pause, String(error)).toBeDefined()
            expect(executions).toBe(before)
            if (++pauses > 2) throw new Error('Unnecessary repeated approval loop')
            options = { ...options, ...createPausedToolCallExecutionContext(pause!, toolCallId) }
          }
        }
        const step = { name, command, toolCallId, authorizationSource: 'invocation', authorizationScope: 'once', scriptedDecision: 'allow-once', uiDecision: null, pauses, ...result }
        steps.push(step)
        expect(executions - before).toBe(1)
        // A duplicate continuation must reuse the cached result, never execute twice.
        await expect(tool.execute!(input, options as never)).resolves.toEqual(result)
        expect(executions - before).toBe(1)
        expect(result, result.stderr).toMatchObject({ ...(expectedExit === null ? {} : { exitCode: expectedExit }), executionMode: mode, sandboxed: backend !== 'legacy', cwd: project })
        return result
      }
      try {
        const ps = JSON.parse((await run('powershell-project-temp', "$p=Join-Path $env:TEMP 'stable.txt'; Set-Content -LiteralPath $p -Value 'cross runtime temp' -NoNewline; Set-Content -LiteralPath 'powershell.txt' -Value 'first' -NoNewline; Set-Content -LiteralPath 'powershell.txt' -Value 'modified' -NoNewline; [pscustomobject]@{fixture=[string](Get-Content -LiteralPath 'fixture.txt' -Raw);content=[string](Get-Content -LiteralPath 'powershell.txt' -Raw);cwd=(Get-Location).Path;temp=$env:TEMP;tmp=$env:TMP;runtime=(Get-Process -Id $PID).Path;local=$env:LOCALAPPDATA;known=[Environment]::GetFolderPath('LocalApplicationData');roaming=$env:APPDATA;profile=$env:USERPROFILE} | ConvertTo-Json -Compress")).stdout)
        expect(ps).toMatchObject({ fixture: 'existing project fixture', content: 'modified', tmp: ps.temp })
        if (backend === 'mxc') {
          expect(path.parse(ps.cwd).root).not.toBe(path.parse(project).root)
          expect(path.relative(path.parse(ps.cwd).root, ps.temp)).toBe('temp')
          expect(path.relative(path.parse(ps.cwd).root, path.dirname(ps.cwd))).toBe('project')
        } else expect(ps).toMatchObject({ cwd: project, temp: summary.temp })
        const system = mxcSystemPaths()
        expect(path.relative(system.userProfile, ps.profile)).toBe('')
        expect(path.relative(system.roamingAppData, ps.roaming)).toBe('')
        if (backend === 'legacy') expect(path.relative(system.localAppData, ps.local)).toBe('')
        else expect(path.relative(system.localAppData, ps.local)).toMatch(/^Packages[\\/]sandbox\.[^\\/]+[\\/]AC$/i)
        const childPsCode = "[pscustomobject]@{cwd=(Get-Location).Path;temp=$env:TEMP;tmp=$env:TMP} | ConvertTo-Json -Compress"
        const childPs = JSON.parse((await run('powershell-child-cwd-temp', `& powershell.exe -NoLogo -NoProfile -NonInteractive -Command ${quote(childPsCode)}`)).stdout)
        expect(childPs).toMatchObject({ temp: ps.temp, tmp: ps.temp })
        if (backend === 'mxc') expect(path.dirname(childPs.cwd)).toBe(path.dirname(ps.cwd))
        else expect(childPs.cwd).toBe(project)
        const nodeCode = "const fs=require('fs'),p=require('path');fs.writeFileSync('node.txt','first');fs.writeFileSync('node.txt','modified');const child=require('child_process').spawnSync(process.execPath,['-e',\"const fs=require('fs');fs.writeFileSync('node-child.txt','child');console.log(JSON.stringify({cwd:process.cwd(),temp:process.env.TEMP,tmp:process.env.TMP}))\"],{encoding:'utf8'});console.log(JSON.stringify({fixture:fs.readFileSync('fixture.txt','utf8'),content:fs.readFileSync('node.txt','utf8'),temp:process.env.TEMP,tmp:process.env.TMP,cwd:process.cwd(),runtime:process.execPath,stable:fs.readFileSync(p.join(process.env.TEMP,'stable.txt'),'utf8'),child:JSON.parse(child.stdout),childExit:child.status}));"
        const node = JSON.parse((await run('bundled-node-project-child-temp', `node -e ${quote(nodeCode)}`)).stdout)
        expect(node).toMatchObject({ fixture: ps.fixture, content: 'modified', temp: ps.temp, tmp: ps.temp, stable: 'cross runtime temp', childExit: 0, child: { cwd: node.cwd, temp: ps.temp, tmp: ps.temp } })
        if (backend === 'mxc') {
          expect(path.parse(node.cwd).root).toBe(path.parse(ps.cwd).root)
          expect(path.basename(node.cwd)).toBe('work')
          expect(path.relative(path.dirname(node.cwd), node.runtime)).toBe(path.join('runtime', path.basename(process.execPath)))
        } else {
          expect(node.cwd).toBe(project)
          expect(path.relative(process.execPath, node.runtime)).toBe('')
        }
        const powershellVersion=await run('powershell-runtime-version', '$PSVersionTable.PSVersion.ToString()')
        summary.runtimeVersions={powershell:powershellVersion.stdout.trim(),node:process.version}
        await run('failed-cmdlet-with-later-success', "Get-Content -LiteralPath 'missing-fixture.txt'; Write-Output 'later success'", 1)
        const childFailure = await run('node-child-failure', `node -e ${quote("const c=require('child_process').spawnSync(process.execPath,['-e','process.exit(7)']);console.error('child failure');process.exit(c.status)")}; Write-Output 'later success'`, 7)
        expect(childFailure.stderr).toContain('child failure')
        const discovery = discoverPython()
        summary.discovery = discovery
        if (discovery.status !== 'usable') {
          Object.assign(summary, { status: 'skipped', reason: `Python prerequisite: ${discovery.status}` })
          return context.skip()
        }
        summary.version = discovery.version
        ;(summary.runtimeVersions as Record<string,string>).python=discovery.version
        const pythonCommand = (code: string) => `& ${quote(discovery.binary)} -I -B -c ${quote(`import sys;print('KID_PYTHON_LAUNCHED',flush=True);exec(compile(${JSON.stringify(code)},'<workflow>','exec'))`)}`
        const admission = await run('python-admission', pythonCommand("import json,os,sys; print(json.dumps({'runtime':sys.executable,'cwd':os.getcwd(),'temp':os.environ['TEMP'],'tmp':os.environ['TMP']}))"), null)
        summary.pythonAdmission = pythonExecutionStatus(admission)
        if (summary.pythonAdmission === 'runtime-blocked') {
          Object.assign(summary, { status: 'skipped', reason: 'Installed Python is blocked by MXC runtime-read policy; no host retry attempted' })
          return context.skip()
        }
        expect(admission, admission.stderr).toMatchObject({ exitCode: 0 })
        const pyCode = [
          'import json,os,pathlib,subprocess,sys',
          "p=pathlib.Path('python.txt');p.write_text('first');p.write_text('modified')",
          "temp=pathlib.Path(os.environ['TEMP']);(temp/'python-temp.txt').write_text('python private temp')",
          `child=subprocess.run([sys.executable,'-I','-B','-c',${JSON.stringify("import json,os,pathlib;pathlib.Path('python-child.txt').write_text('child');print(json.dumps({'cwd':os.getcwd(),'temp':os.environ['TEMP'],'tmp':os.environ['TMP']}))")}],capture_output=True,text=True)`,
          "print(json.dumps({'fixture':pathlib.Path('fixture.txt').read_text(),'content':p.read_text(),'cwd':os.getcwd(),'temp':os.environ['TEMP'],'tmp':os.environ['TMP'],'runtime':sys.executable,'local':os.environ['LOCALAPPDATA'],'roaming':os.environ['APPDATA'],'profile':os.environ['USERPROFILE'],'stable':(temp/'stable.txt').read_text(),'child':json.loads(child.stdout),'childExit':child.returncode}))",
        ].join('\n')
        const py = JSON.parse((await run('python-project-child-temp', pythonCommand(pyCode))).stdout.split(/\r?\n/).filter(Boolean).at(-1)!)
        expect(py).toMatchObject({ fixture: ps.fixture, content: 'modified', temp: ps.temp, tmp: ps.temp, roaming: ps.roaming, profile: ps.profile, stable: 'cross runtime temp', childExit: 0, child: { cwd: py.cwd, temp: ps.temp, tmp: ps.temp } })
        if (backend === 'legacy') {
          expect(py.cwd).toBe(project)
          expect(path.relative(system.localAppData, py.local)).toBe('')
        } else {
          expect(path.dirname(py.cwd)).toBe(path.dirname(ps.cwd))
          expect(path.relative(system.localAppData, py.local)).toMatch(/^Packages[\\/]sandbox\.[^\\/]+[\\/]AC$/i)
        }
        expect(path.relative(discovery.binary, py.runtime)).toBe('')
        const later = await run('python-later-temp-read', pythonCommand("import os,pathlib;print((pathlib.Path(os.environ['TEMP'])/'python-temp.txt').read_text())"))
        expect(later.stdout).toContain('python private temp')
        expect((await run('python-exit-seven-with-later-powershell-success', `${pythonCommand("import sys;print('python failure',file=sys.stderr);sys.exit(7)")}; Write-Output 'later success'`, 7)).stderr).toContain('python failure')
        await run('python-child-exit-seven', pythonCommand("import subprocess,sys;p=subprocess.run([sys.executable,'-I','-B','-c','import sys;sys.exit(7)']);sys.exit(p.returncode)"), 7)
        const syntaxFailure = await run('python-script-failure-after-successful-launch', pythonCommand('if invalid python syntax'), 1)
        expect(pythonExecutionStatus(syntaxFailure)).toBe('script-failed')
        expect(syntaxFailure.stderr).toContain('SyntaxError')
        const treeCode = "import subprocess,sys,os,json,pathlib,time;child=subprocess.Popen([sys.executable,'-I','-B','-c','import time;time.sleep(60)'],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);pathlib.Path(os.environ['TEMP'],'python-tree.json').write_text(json.dumps([os.getpid(),child.pid]));time.sleep(60)"
        const timeoutMarker = path.join(ps.temp, 'python-tree.json')
        const timeoutRun = run('python-owned-tree-timeout', pythonCommand(treeCode), 124, 3000)
        await vi.waitFor(()=>expect(existsSync(timeoutMarker)).toBe(true),{timeout:10_000})
        const livePids:number[]=JSON.parse(readFileSync(timeoutMarker,'utf8'))
        for(const pid of livePids) expect(()=>process.kill(pid,0)).not.toThrow()
        const timedOut = await timeoutRun
        expect(timedOut.stderr).toMatch(/timed out|timeout/i)
        const pids: number[] = JSON.parse(readFileSync(timeoutMarker, 'utf8'))
        await vi.waitFor(() => { for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow() }, { timeout: 10_000 })
        steps.push({ name: 'python-timeout-cleanup', pids, verifiedOwnedTreeTerminated: true })
        const cancelCode=treeCode.replace('python-tree.json','python-cancel-tree.json')
        const cancelMarker = path.join(ps.temp, 'python-cancel-tree.json')
        const controller=new AbortController()
        const cancellation=run('python-owned-tree-cancellation',pythonCommand(cancelCode),null,20_000,controller.signal)
        await vi.waitFor(()=>expect(existsSync(cancelMarker)).toBe(true),{timeout:10_000})
        const cancelPids:number[]=JSON.parse(readFileSync(cancelMarker,'utf8'))
        for(const pid of cancelPids) expect(()=>process.kill(pid,0)).not.toThrow()
        controller.abort()
        const cancellationResult=await cancellation.catch(error=>({error:String(error)}))
        await vi.waitFor(()=>{for(const pid of cancelPids)expect(()=>process.kill(pid,0)).toThrow()},{timeout:10_000})
        steps.push({name:'python-cancel-cleanup',pids:cancelPids,result:cancellationResult,verifiedOwnedTreeTerminated:true})
        let hits = 0
        const server = createServer((_req, res) => { hits++; res.end('loopback fixture') })
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
        try {
          const address = server.address()
          if (!address || typeof address === 'string') throw new Error('No loopback port')
          const url = `http://127.0.0.1:${address.port}/fixture`
          const network = await run('python-raw-network', pythonCommand(`import urllib.request\ntry:\n print(urllib.request.build_opener(urllib.request.ProxyHandler({})).open(${JSON.stringify(url)},timeout=3).read().decode())\nexcept Exception as e:\n print('blocked:'+str(e))`))
          expect(network.stdout).toContain(backend === 'legacy' ? 'loopback fixture' : 'blocked:')
          expect(hits).toBe(backend === 'legacy' ? 1 : 0)
          const psNetwork=await run('powershell-raw-network',`try { Add-Type -AssemblyName System.Net.Http; $h=[System.Net.Http.HttpClientHandler]::new(); $h.UseProxy=$false; $c=[System.Net.Http.HttpClient]::new($h); $c.Timeout=[TimeSpan]::FromSeconds(3); Write-Output ($c.GetStringAsync(${quote(url)}).GetAwaiter().GetResult()) } catch { Write-Output 'blocked' } finally { if ($c) { $c.Dispose() } }`,backend==='legacy'?0:1)
          expect(psNetwork.stdout).toContain(backend==='legacy'?'loopback fixture':'blocked')
          expect(hits).toBe(backend==='legacy'?2:0)
        } finally { await new Promise<void>((resolve) => server.close(() => resolve())) }
        const outsideFile = path.join(outside, 'outside.txt')
        const denied = await execCode({ sessionId, toolCallId: 'outside-ungranted', language: 'node', code: `console.log(require('fs').readFileSync(${JSON.stringify(outsideFile)},'utf8'))` })
        // Legacy cannot contain an arbitrary script; its structured path tools enforce scope.
        if (backend === 'mxc') expect(denied.exitCode).not.toBe(0)
        expect(await isSessionFilePathAuthorized(sessionId, outsideFile, 'read')).toBe(false)
        await expect(ensureFileAccess({ sessionId, provider }, outsideFile, 'read', { toolCallId: 'ungranted-file-read' })).rejects.toMatchObject({ name: 'FileMutationApprovalPausedError' })
        const arbitraryOutside = await run('python-exact-script-does-not-infer-outside-capability', pythonCommand(`import pathlib;print(pathlib.Path(${JSON.stringify(outsideFile)}).read_text())`), backend === 'legacy' ? 0 : 1)
        if (backend === 'legacy') expect(arbitraryOutside.stdout).toContain('reviewed outside fixture')
        const outsideChildCode=`import pathlib;print(pathlib.Path(${JSON.stringify(outsideFile)}).read_text())`
        await run('python-child-outside-confinement',pythonCommand(`import subprocess,sys;c=subprocess.run([sys.executable,'-I','-B','-c',${JSON.stringify(outsideChildCode)}]);sys.exit(c.returncode)`),backend==='legacy'?0:1)
        const outsideRead = await run('scoped-approved-outside-read', `Get-Content -LiteralPath ${quote(outsideFile)} -Raw`)
        expect(outsideRead.stdout).toContain('reviewed outside fixture')
        const beforeDenial = executions
        await expect(tool.execute!({ command: pythonCommand("print('denied operation')") }, { toolCallId: 'denied-python', messages: [] } as never)).rejects.toMatchObject({ name: 'UserExecApprovalPausedError' })
        expect(executions).toBe(beforeDenial)
        steps.push({ name: 'deny-python', authorizationSource: 'none', scriptedDecision: 'deny', uiDecision: null, executionCount: 0 })
        const smartTool = build('smart', true), askTool = build('always_ask', true)
        const safeRead=pythonCommand("import pathlib;print(pathlib.Path('fixture.txt').read_text())")
        const smartResult=await smartTool.execute!({command:safeRead},{toolCallId:'smart-python',messages:[]} as never)
        expect(smartResult).toMatchObject({exitCode:0,stdout:expect.stringContaining('existing project fixture')})
        if (backend === 'mxc') expect(smartResult).toMatchObject({ backend: 'mxc', cwd: project, sandboxed: true })
        steps.push({name:'smart-python-read',authorizationSource:'scripted-safe-assessment',uiDecision:null,result:smartResult})
        await expect(askTool.execute!({ command: safeRead }, { toolCallId: 'ask-python', messages: [] } as never)).rejects.toMatchObject({ name: 'UserExecApprovalPausedError' })
        const effects = Object.fromEntries(['powershell.txt','node.txt','python.txt','node-child.txt','python-child.txt'].map((file) => [file, readFileSync(path.join(project, file), 'utf8')]))
        expect(effects).toEqual({ 'powershell.txt': 'modified', 'node.txt': 'modified', 'python.txt': 'modified', 'node-child.txt': 'child', 'python-child.txt': 'child' })
        expect(existsSync(path.join(project, 'AppData'))).toBe(false)
        summary.verifiedFileEffects = effects
        summary.finalAgentReport = `Scripted agent: ${JSON.stringify(effects)}; actual mode ${mode}; cwd ${project}; TEMP ${ps.temp}; Python ${py.runtime}; native failure exit 7 verified. UI decisions are unobserved.`
        expect(summary.finalAgentReport).toContain('"python.txt":"modified"')
        summary.status = 'passed'
      } catch (error) {
        // Vitest implements context.skip() by throwing; keep prerequisite skips
        // distinct from product failures in the qualification receipts.
        if (summary.status === 'skipped') throw error
        Object.assign(summary, { status: 'failed', reason: String(error) })
        throw error
      }
    }
  )
})
