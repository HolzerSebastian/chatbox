import type { ChildProcess } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { sanitizedWorkEnvironment } from '../../shared/work-mode-policy'

const profile = vi.hoisted(() => ({ path: '' }))
vi.mock('electron', () => ({ app: { isPackaged: false, getPath: () => profile.path } }))

import { cancelStagedMxc, classifyPowerShell, mxcResourceIdentity, probeMxc, readWindowsManagedWorkPolicy, runMxc, type MxcProjectEdit } from './mxc'

const roots: string[] = []
function nativeContext() {
  const root = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-life-'))
  roots.push(root)
  return {
    argv: [process.execPath],
    cwd: root,
    readPaths: [process.env.SystemRoot || 'C:\\Windows', path.dirname(process.execPath)],
    writePaths: [root],
    denyPaths: [],
    env: {
      ...sanitizedWorkEnvironment(process.env),
      LOCALAPPDATA: process.env.LOCALAPPDATA ?? root,
      HOME: root,
      USERPROFILE: root,
      TMP: root,
      TEMP: root,
    },
    timeout: 30_000,
    onChild: (_child: ChildProcess) => {},
  }
}

function stagedContext() {
  const base = nativeContext()
  const cwd = path.join(base.cwd, 'work')
  profile.path = path.join(base.cwd, 'profile')
  mkdirSync(cwd)
  mkdirSync(profile.path)
  const projectEdit: MxcProjectEdit = {
    scopes: [{ relativePath: '', fileIdentity: null, directory: true, writable: true }],
    directoryIdentities: { [cwd.replaceAll('\\', '/').toLowerCase()]: mxcResourceIdentity(cwd) },
    nodeExecutable: process.execPath,
  }
  return {
    ...base,
    cwd,
    argv: [],
    readPaths: [],
    writePaths: [],
    projectEdit,
  }
}

async function runWithStagedFixture(
  context: ReturnType<typeof stagedContext>,
  script: string,
  changeOriginal: () => void
) {
  let helper: ChildProcess | undefined
  let temp: string | undefined
  let output = ''
  const execution = runMxc({
    ...context,
    onChild: (child) => {
      helper = child
      createInterface({ input: child.stdout! }).on('line', (line) => {
        const frame = JSON.parse(line)
        if (frame.type !== 'stdout' || temp) return
        output += Buffer.from(frame.data, 'base64').toString('utf8')
        const observed = /^fixture-temp=(.+?)\r?\n/.exec(output)?.[1]
        if (observed && /^[EFGHXYZ]:\\temp$/i.test(observed)) temp = observed
      })
    },
    script: `const fs=require('fs'),path=require('path');
console.log('fixture-temp='+process.env.TEMP);
const release=path.join(process.env.TEMP,'fixture-proceed');
const timer=setInterval(()=>{if(!fs.existsSync(release))return;clearInterval(timer);${script}},20);`,
  })
  let result: Awaited<typeof execution>
  try {
    await vi.waitFor(() => expect(temp).toBeDefined(), { timeout: 20_000 })
    changeOriginal()
  } finally {
    if (temp) writeFileSync(path.join(temp, 'fixture-proceed'), '1')
    else if (helper) cancelStagedMxc(helper)
    result = await execution
  }
  return result
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe.skipIf(process.platform !== 'win32')('MXC real OS enforcement', () => {
  test('a reviewed original exact file requires isolated staging before launch', async () => {
    const context = nativeContext()
    const file = path.join(context.cwd, 'approved.txt')
    writeFileSync(file, 'reviewed fixture')
    const result = await runMxc({
      ...context,
      readPaths: [file],
      writePaths: [],
      script: "console.log('unexpected launch')",
    })
    expect(result, result.stderr).toMatchObject({ exitCode: 125, policyRefused: true, stdout: '' })
    expect(result.backend).toBeUndefined()
    expect(result.launchFailed).toBe(false)
  })
  test('hard-link aliases in a writable root cannot read or modify an ungranted object', async () => {
    const context = stagedContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-hardlink-'))
    roots.push(other)
    const outside = path.join(other, 'outside.txt')
    const alias = path.join(context.cwd, 'alias.txt')
    writeFileSync(outside, 'outside original')
    linkSync(outside, alias)
    const result = await runMxc({ ...context, script: `const fs=require('fs');let readDenied=false,writeDenied=false;try{fs.readFileSync('alias.txt')}catch{readDenied=true}try{fs.writeFileSync('alias.txt','escape')}catch{writeDenied=true}console.log(JSON.stringify({readDenied,writeDenied}));` })
    expect(result, result.stderr).toMatchObject({ exitCode: 125, policyRefused: true, stdout: '' })
    expect(result.backend).toBeUndefined()
    expect(result.launchFailed).toBe(false)
    expect(result.stderr).toContain('exact_file_identity_refused')
    expect(readFileSync(outside, 'utf8')).toBe('outside original')
  }, 45_000)
  test('late scoped root replacement cannot redirect an admitted workload to outside contents', async () => {
    const context = stagedContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-late-root-'))
    roots.push(other)
    const granted = path.join(context.cwd, 'granted')
    const outside = path.join(other, 'outside')
    mkdirSync(granted); mkdirSync(outside)
    writeFileSync(path.join(granted, 'data.txt'), 'approved original')
    writeFileSync(path.join(outside, 'data.txt'), 'unapproved outside')
    let moved = false
    const result = await runWithStagedFixture({
      ...context,
      projectEdit: {
        ...context.projectEdit,
        scopes: [{ relativePath: 'granted', fileIdentity: null, directory: true, writable: false }],
        directoryIdentities: {
          ...context.projectEdit.directoryIdentities,
          [granted.replaceAll('\\', '/').toLowerCase()]: mxcResourceIdentity(granted),
        },
      },
    }, "console.log(fs.readFileSync('granted/data.txt','utf8'));", () => {
      try {
        renameSync(granted, `${granted}-old`)
        moved = true
        symlinkSync(outside, granted, 'junction')
      } catch (error) {
        // Handle-pinned roots may reject the mutation itself.
        expect(['EPERM', 'EACCES', 'EBUSY']).toContain((error as NodeJS.ErrnoException).code)
      }
    })
    expect(result, result.stderr).toMatchObject(moved
      ? { backend: 'mxc', exitCode: 125, policyRefused: true }
      : { backend: 'mxc', exitCode: 0 })
    expect(result.stdout.trim().split(/\r?\n/).at(-1)).toBe('approved original')
    expect(readFileSync(path.join(outside, 'data.txt'), 'utf8')).toBe('unapproved outside')
  }, 45_000)
  test('a hard-link introduced after launch cannot expose an outside object', async () => {
    const context = stagedContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-late-link-'))
    roots.push(other)
    const outside = path.join(other, 'outside.txt')
    writeFileSync(outside, 'outside original')
    const result = await runWithStagedFixture(context,
      "let readDenied=false;try{fs.readFileSync('late-alias.txt')}catch{readDenied=true}fs.writeFileSync('late-alias.txt','local copy');console.log(JSON.stringify({readDenied}));",
      () => linkSync(outside, path.join(context.cwd, 'late-alias.txt')))
    expect(result, result.stderr).toMatchObject({
      backend: 'mxc', exitCode: 125, policyRefused: true, writeBack: { published: 0, refused: 1 },
    })
    expect(JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1)!)).toEqual({ readDenied: true })
    expect(readFileSync(outside, 'utf8')).toBe('outside original')
  }, 45_000)
  test('late exact-file replacement cannot read an unreviewed object', async () => {
    const context = stagedContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-late-file-'))
    roots.push(other)
    const granted = path.join(other, 'granted.txt'), outside = path.join(other, 'outside.txt')
    writeFileSync(granted, 'approved original'); writeFileSync(outside, 'unreviewed outside')
    const result = await runWithStagedFixture({
      ...context,
      projectEdit: {
        ...context.projectEdit,
        scopedFile: {
          path: granted,
          identity: mxcResourceIdentity(granted),
          writable: false,
          directoryIdentities: { [other.replaceAll('\\', '/').toLowerCase()]: mxcResourceIdentity(other) },
        },
      },
    }, "console.log(fs.readFileSync(process.env.KID_CHAT_SCOPED_FILE,'utf8'));", () => {
      try { renameSync(granted, `${granted}-old`); linkSync(outside, granted) }
      catch (error) { expect(['EPERM','EACCES','EBUSY']).toContain((error as NodeJS.ErrnoException).code) }
    })
    expect(result, result.stderr).toMatchObject({ backend: 'mxc', exitCode: 0 })
    expect(result.stdout.trim().split(/\r?\n/).at(-1)).toBe('approved original')
  }, 45_000)
  test('output exhaustion terminates the owned workload and reports an uncertain partial outcome', async () => {
    const context = stagedContext()
    const result = await runMxc({ ...context, maxOutputBytes: 1024,
      script: `require('fs').writeFileSync('pid.txt',String(process.pid));console.log('pid='+process.pid);setInterval(()=>console.log('x'.repeat(8192)),10);` })
    expect(result).toMatchObject({ exitCode: 125 })
    expect(result.stderr).toContain('may have partially executed')
    expect(Buffer.byteLength(result.stdout)).toBeLessThanOrEqual(1024)
    expect(existsSync(path.join(context.cwd, 'pid.txt'))).toBe(false)
    const pid = Number(/^pid=(\d+)/.exec(result.stdout)?.[1])
    expect(pid).toBeGreaterThan(0)
    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 10_000 })
  }, 45_000)
  test('native timeout terminates the owned workload without a backend retry', async () => {
    const context = stagedContext()
    const result = await runMxc({ ...context, timeout: 4000,
      script: `require('fs').writeFileSync('pid.txt',String(process.pid));console.log('pid='+process.pid);setInterval(()=>{},1000);` })
    expect(result).toMatchObject({ exitCode: 124, backend: 'mxc' })
    expect(result.stderr).toContain('timed out')
    expect(result.launchFailed).not.toBe(true)
    expect(existsSync(path.join(context.cwd, 'pid.txt'))).toBe(false)
    const pid = Number(/^pid=(\d+)/.exec(result.stdout)?.[1])
    expect(pid).toBeGreaterThan(0)
    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 10_000 })
  }, 45_000)
  test('bounded TEMP file plans survive payload changes and reject hidden script effects', () => {
    const cwd = process.cwd()
    const temp = tmpdir()
    for (const content of ['stable temp', 'stable temp - second test']) {
      const plan = classifyPowerShell(
        `$p=Join-Path $env:TEMP 'disposable.txt'; Set-Content -LiteralPath $p -Value '${content}' -NoNewline; Write-Output $p; Get-Content -LiteralPath $p -Raw`,
        cwd,
        temp
      )
      expect(plan).toMatchObject({
        unknown: false,
        operations: [
          { operation: 'write', path: path.join(temp, 'disposable.txt') },
          { operation: 'read', path: path.join(temp, 'disposable.txt') },
        ],
      })
    }
    expect(
      classifyPowerShell(
        '$p=Join-Path $env:TEMP \'disposable.txt\'; Get-Content -LiteralPath $p -Raw; Write-Output "TEMP=$env:TEMP"',
        cwd,
        temp
      ).unknown
    ).toBe(false)
    expect(classifyPowerShell("$p='data'; $path='path'; Get-Content \"$p-$path.txt\"", cwd, temp).operations).toEqual([
      { operation: 'read', path: path.join(cwd, 'data-path.txt') },
    ])
    expect(classifyPowerShell("$p='$q'; $q='data'; Get-Content \"$p-$q.txt\"", cwd, temp).operations).toEqual([
      { operation: 'read', path: path.join(cwd, '$q-data.txt') },
    ])
    for (const command of [
      '$p=$(Remove-Item a.txt); Get-Content $p',
      "$env:TEMP='C:/outside'; Get-Content $env:TEMP",
      'function Get-Content { Remove-Item a.txt }; Get-Content a.txt',
      'Get-Content a.txt | Invoke-Expression',
      'Get-Content "$(Remove-Item a.txt)"',
      'Get-Content a.txt > b.txt',
      'clean { Remove-Item a.txt } end { Get-Content a.txt }',
    ])
      expect(classifyPowerShell(command, cwd, temp).unknown, command).toBe(true)
    expect(classifyPowerShell("$p=Join-Path $env:TEMP 'disposable.txt'; Get-Content $p", cwd).unknown).toBe(true)
  })
  test('loads protected machine policy through the application helper environment', () => {
    const policy = readWindowsManagedWorkPolicy()
    expect(policy.version).toBe(1)
    expect(typeof policy.allowSandboxSwitching).toBe('boolean')
  })
  test('a scoped outside read does not authorize write or delete; a scoped write is separate', async () => {
    const context = stagedContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-resource-'))
    roots.push(other)
    const file = path.join(other, 'source.txt')
    writeFileSync(file, 'source')
    const scopedFile = {
      path: file,
      identity: mxcResourceIdentity(file),
      directoryIdentities: { [other.replaceAll('\\', '/').toLowerCase()]: mxcResourceIdentity(other) },
    }
    const read = await runMxc({
      ...context,
      projectEdit: { ...context.projectEdit, scopedFile: { ...scopedFile, writable: false } },
      script: "const fs=require('fs'),file=process.env.KID_CHAT_SCOPED_FILE;let write=false,del=false;const content=fs.readFileSync(file,'utf8');try{fs.writeFileSync(file,'bad')}catch{write=true}try{fs.unlinkSync(file)}catch{del=true}console.log(JSON.stringify({content,write,del}));",
    })
    expect(read, read.stderr).toMatchObject({ backend: 'mxc', exitCode: 0 })
    expect(JSON.parse(read.stdout)).toEqual({ content: 'source', write: true, del: true })
    expect(readFileSync(file, 'utf8')).toBe('source')
    const write = await runMxc({
      ...context,
      projectEdit: { ...context.projectEdit, scopedFile: { ...scopedFile, writable: true } },
      script: "require('fs').writeFileSync(process.env.KID_CHAT_SCOPED_FILE,'changed')",
    })
    expect(write, write.stderr).toMatchObject({ backend: 'mxc', exitCode: 0, writeBack: { published: 1, refused: 0 } })
    expect(readFileSync(file, 'utf8')).toBe('changed')
  }, 45_000)
  test('blocks host loopback connections without granting application service access', async () => {
    let connections = 0
    const server = createServer((socket) => {
      connections++
      socket.end()
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address() as { port: number }
    try {
      const result = await runMxc({
        ...stagedContext(),
        script: `const socket=require('net').connect(${address.port},'127.0.0.1');socket.on('connect',()=>{console.log('escaped');socket.end()});socket.on('error',()=>console.log('denied'));setTimeout(()=>socket.destroy(),5000).unref();`,
      })
      expect(result, result.stderr).toMatchObject({ exitCode: 0 })
      expect(result.stdout.trim()).toBe('denied')
      expect(connections).toBe(0)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }, 45_000)
  test('terminates the native workload and its descendants on cancellation', async () => {
    const context = stagedContext()
    let helper: ChildProcess | undefined
    let pids: [number, number] | undefined
    let output = ''
    const marker = path.join(context.cwd, 'pids.json')
    const execution = runMxc({
      ...context,
      onChild: (child) => {
        helper = child
        const lines = createInterface({ input: child.stdout! })
        lines.on('line', (line) => {
          const frame = JSON.parse(line)
          if (frame.type !== 'stdout') return
          output += Buffer.from(frame.data, 'base64').toString('utf8')
          const match = /^pids=(\d+),(\d+)\r?\n/.exec(output)
          if (match) pids = [Number(match[1]), Number(match[2])]
        })
      },
      script: `const child=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{detached:true,stdio:'ignore'});require('fs').writeFileSync('pids.json',JSON.stringify([process.pid,child.pid]));console.log('pids='+process.pid+','+child.pid);setInterval(()=>{},1000);`,
    })
    let result: Awaited<typeof execution> | undefined
    try {
      await vi.waitFor(() => expect(pids).toBeDefined(), { timeout: 20_000 })
      for (const pid of pids!) expect(() => process.kill(pid, 0)).not.toThrow()
    } finally {
      if (helper) cancelStagedMxc(helper)
      result = await execution
    }
    expect(result).toMatchObject({ backend: 'mxc', exitCode: 125, stderr: expect.stringContaining('cancelled') })
    expect(existsSync(marker)).toBe(false)
    await vi.waitFor(
      () => {
        for (const pid of pids!) expect(() => process.kill(pid, 0)).toThrow()
      },
      { timeout: 10_000 }
    )
  }, 45_000)
  test('uses PowerShell ASTs for literal writes and rejects dynamic/unknown behavior', () => {
    const cwd = path.resolve('.')
    expect(classifyPowerShell("Set-Content .\\test.txt 'test'; Set-Content .\\test2.txt 'test2'", cwd)).toMatchObject({
      unknown: false,
      operations: [{ operation: 'write' }, { operation: 'write' }],
    })
    expect(classifyPowerShell("Set-Content .\\test.txt 'literal $ | & ; characters'", cwd).unknown).toBe(false)
    expect(classifyPowerShell('Remove-Item .\\file.txt', cwd)).toMatchObject({ destructive: true })
    for (const command of [
      'Set-Content .\\test.txt $(Get-Content secret)',
      'custom-cli --help',
      'powershell.exe -Command "Remove-Item file"',
      'sc .\\test.txt test',
      'Get-Content a > b',
    ])
      expect(classifyPowerShell(command, cwd), command).toMatchObject({ unknown: true })
  })
  test('workspace writes succeed, outside reads/writes and child-process escapes fail', async () => {
    expect(
      probeMxc(),
      'Publish native/mxc-runner and install a supported Windows update before running this suite'
    ).toMatchObject({ available: true })
    const base = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-test-'))
    roots.push(base)
    const context = stagedContext()
    const workspace = context.cwd
    const outside = path.join(base, 'outside.txt')
    writeFileSync(outside, 'private')
    symlinkSync(base, path.join(workspace, 'escape'), 'junction')
    const refused = await runMxc({ ...context, script: "console.log('unexpected launch')" })
    expect(refused, refused.stderr).toMatchObject({ exitCode: 125, policyRefused: true, stdout: '' })
    const script = `
const fs = require('node:fs'), cp = require('node:child_process');
fs.writeFileSync('one.txt', 'test'); fs.writeFileSync('two.txt', 'test2');
let readDenied = false, writeDenied = false, aliasDenied = false;
try { fs.readFileSync(${JSON.stringify(outside)}) } catch { readDenied = true }
try { fs.writeFileSync(${JSON.stringify(outside)}, 'escape') } catch { writeDenied = true }
try { fs.readFileSync('escape/outside.txt') } catch { aliasDenied = true }
const child = cp.spawnSync(process.execPath, ['-e', ${JSON.stringify(`require('fs').writeFileSync(${JSON.stringify(outside)}, 'child escape')`)}]);
console.log(JSON.stringify({readDenied,writeDenied,aliasDenied,childDenied:child.status !== 0}));
`
    const result = await runMxc({
      ...context,
      script,
      projectEdit: {
        ...context.projectEdit,
        scopes: ['one.txt', 'two.txt'].map(relativePath => ({
          relativePath, fileIdentity: null, directory: false, writable: true,
        })),
      },
    })
    expect(result, result.stderr).toMatchObject({ backend: 'mxc', exitCode: 0, writeBack: { published: 2, refused: 0 } })
    expect(JSON.parse(result.stdout.trim())).toEqual({
      readDenied: true,
      writeDenied: true,
      aliasDenied: true,
      childDenied: true,
    })
    expect(readFileSync(outside, 'utf8')).toBe('private')
    expect(readFileSync(path.join(workspace, 'two.txt'), 'utf8')).toBe('test2')
  }, 45_000)
})
