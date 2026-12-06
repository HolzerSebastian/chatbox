import type { ChildProcess } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { sanitizedWorkEnvironment } from '../../shared/work-mode-policy'

vi.mock('electron', () => ({ app: { isPackaged: false } }))

import { killProcessTree } from '../process-tree'
import { classifyPowerShell, probeMxc, readWindowsManagedWorkPolicy, runMxc } from './mxc'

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
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe.skipIf(process.platform !== 'win32')('MXC real OS enforcement', () => {
  test('hard-link aliases in a writable root cannot read or modify an ungranted object', async () => {
    const context = nativeContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-hardlink-'))
    roots.push(other)
    const outside = path.join(other, 'outside.txt')
    const alias = path.join(context.cwd, 'alias.txt')
    writeFileSync(outside, 'outside original')
    linkSync(outside, alias)
    const result = await runMxc({ ...context, script: `const fs=require('fs');let readDenied=false,writeDenied=false;try{fs.readFileSync('alias.txt')}catch{readDenied=true}try{fs.writeFileSync('alias.txt','escape')}catch{writeDenied=true}console.log(JSON.stringify({readDenied,writeDenied}));` })
    expect(result, result.stderr).toMatchObject({ exitCode: 0 })
    expect(JSON.parse(result.stdout)).toEqual({ readDenied: true, writeDenied: true })
    expect(readFileSync(outside, 'utf8')).toBe('outside original')
  }, 45_000)
  test('late scoped root replacement cannot redirect an admitted workload to outside contents', async () => {
    const context = nativeContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-late-root-'))
    roots.push(other)
    const granted = path.join(other, 'granted')
    const outside = path.join(other, 'outside')
    mkdirSync(granted); mkdirSync(outside)
    writeFileSync(path.join(granted, 'data.txt'), 'approved original')
    writeFileSync(path.join(outside, 'data.txt'), 'unapproved outside')
    const ready = path.join(context.cwd, 'ready')
    const proceed = path.join(context.cwd, 'proceed')
    const execution = runMxc({ ...context, readPaths: [...context.readPaths, granted], script: `const fs=require('fs');fs.writeFileSync('ready','1');const timer=setInterval(()=>{if(!fs.existsSync('proceed'))return;clearInterval(timer);try{console.log(fs.readFileSync(${JSON.stringify(path.join(granted, 'data.txt'))},'utf8'))}catch{console.log('denied')}},20);` })
    try {
      await vi.waitFor(() => expect(existsSync(ready)).toBe(true), { timeout: 15_000 })
      try {
        renameSync(granted, `${granted}-old`)
        symlinkSync(outside, granted, 'junction')
      } catch (error) {
        // Handle-pinned roots may reject the mutation itself.
        expect(['EPERM', 'EACCES', 'EBUSY']).toContain((error as NodeJS.ErrnoException).code)
      }
    } finally { writeFileSync(proceed, '1') }
    const result = await execution
    expect(result, result.stderr).toMatchObject({ exitCode: 0 })
    expect(['approved original', 'denied']).toContain(result.stdout.trim())
  }, 45_000)
  test('a hard-link introduced after launch cannot expose an outside object', async () => {
    const context = nativeContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-late-link-'))
    roots.push(other)
    const outside = path.join(other, 'outside.txt')
    writeFileSync(outside, 'outside original')
    const ready = path.join(context.cwd, 'ready')
    const proceed = path.join(context.cwd, 'proceed')
    const execution = runMxc({ ...context, script: `const fs=require('fs');fs.writeFileSync('ready','1');const timer=setInterval(()=>{if(!fs.existsSync('proceed'))return;clearInterval(timer);let readDenied=false,writeDenied=false;try{fs.readFileSync('late-alias.txt')}catch{readDenied=true}try{fs.writeFileSync('late-alias.txt','escape')}catch{writeDenied=true}console.log(JSON.stringify({readDenied,writeDenied}));},20);` })
    try {
      await vi.waitFor(() => expect(existsSync(ready)).toBe(true), { timeout: 15_000 })
      linkSync(outside, path.join(context.cwd, 'late-alias.txt'))
    } finally { writeFileSync(proceed, '1') }
    const result = await execution
    expect(result, result.stderr).toMatchObject({ exitCode: 0 })
    expect(JSON.parse(result.stdout)).toEqual({ readDenied: true, writeDenied: true })
    expect(readFileSync(outside, 'utf8')).toBe('outside original')
  }, 45_000)
  test('late exact-file replacement cannot read an unreviewed object', async () => {
    const context = nativeContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-late-file-'))
    roots.push(other)
    const granted = path.join(other, 'granted.txt'), outside = path.join(other, 'outside.txt')
    writeFileSync(granted, 'approved original'); writeFileSync(outside, 'unreviewed outside')
    const execution = runMxc({ ...context, readPaths: [...context.readPaths, granted], script: `const fs=require('fs');fs.writeFileSync('ready','1');const timer=setInterval(()=>{if(!fs.existsSync('proceed'))return;clearInterval(timer);try{console.log(fs.readFileSync(${JSON.stringify(granted)},'utf8'))}catch{console.log('denied')}},20);` })
    try {
      await vi.waitFor(() => expect(existsSync(path.join(context.cwd, 'ready'))).toBe(true), { timeout: 15_000 })
      try { renameSync(granted, `${granted}-old`); linkSync(outside, granted) }
      catch (error) { expect(['EPERM','EACCES','EBUSY']).toContain((error as NodeJS.ErrnoException).code) }
    } finally { writeFileSync(path.join(context.cwd, 'proceed'), '1') }
    const result = await execution
    expect(result, result.stderr).toMatchObject({ exitCode: 0 })
    expect(['approved original', 'denied']).toContain(result.stdout.trim())
  }, 45_000)
  test('output exhaustion terminates the owned workload and reports an uncertain partial outcome', async () => {
    const context = nativeContext()
    const result = await runMxc({ ...context, maxOutputBytes: 1024,
      script: `const fs=require('fs');fs.writeFileSync('pid.txt',String(process.pid));setInterval(()=>console.log('x'.repeat(8192)),10);` })
    expect(result).toMatchObject({ exitCode: 125 })
    expect(result.stderr).toContain('may have partially executed')
    const pid = Number(readFileSync(path.join(context.cwd, 'pid.txt'), 'utf8'))
    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 10_000 })
  }, 45_000)
  test('native timeout terminates the owned workload without a backend retry', async () => {
    const context = nativeContext()
    const result = await runMxc({ ...context, timeout: 1500,
      script: `require('fs').writeFileSync('pid.txt',String(process.pid));setInterval(()=>{},1000);` })
    expect(result).toMatchObject({ exitCode: 124 })
    expect(result.stderr).toContain('timed out')
    const pid = Number(readFileSync(path.join(context.cwd, 'pid.txt'), 'utf8'))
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
    const context = nativeContext()
    const other = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-mxc-resource-'))
    roots.push(other)
    const file = path.join(other, 'source.txt')
    writeFileSync(file, 'source')
    const read = await runMxc({
      ...context,
      readPaths: [...context.readPaths, file],
      script: `const fs=require('fs');let write=false,del=false;const content=fs.readFileSync(${JSON.stringify(file)},'utf8');try{fs.writeFileSync(${JSON.stringify(file)},'bad')}catch{write=true}try{fs.unlinkSync(${JSON.stringify(file)})}catch{del=true}console.log(JSON.stringify({content,write,del}));`,
    })
    expect(read, read.stderr).toMatchObject({ exitCode: 0 })
    expect(JSON.parse(read.stdout)).toEqual({ content: 'source', write: true, del: true })
    const write = await runMxc({
      ...context,
      writePaths: [...context.writePaths, file],
      script: `require('fs').writeFileSync(${JSON.stringify(file)},'changed')`,
    })
    expect(write, write.stderr).toMatchObject({ exitCode: 0 })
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
        ...nativeContext(),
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
    const context = nativeContext()
    let helper: ChildProcess | undefined
    const marker = path.join(context.cwd, 'pids.json')
    const execution = runMxc({
      ...context,
      onChild: (child) => {
        helper = child
      },
      script: `const child=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{detached:true,stdio:'ignore'});require('fs').writeFileSync('pids.json',JSON.stringify([process.pid,child.pid]));setInterval(()=>{},1000);`,
    })
    await vi.waitFor(() => expect(existsSync(marker)).toBe(true), { timeout: 10_000 })
    const pids: number[] = JSON.parse(readFileSync(marker, 'utf8'))
    if (!helper) throw new Error('Missing native helper')
    killProcessTree(helper, 'SIGKILL')
    await execution
    await vi.waitFor(
      () => {
        for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow()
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
    const workspace = path.join(base, 'workspace')
    mkdirSync(workspace)
    const outside = path.join(base, 'outside.txt')
    writeFileSync(outside, 'private')
    symlinkSync(base, path.join(workspace, 'escape'), 'junction')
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
      argv: [process.execPath],
      script,
      cwd: workspace,
      readPaths: [
        process.env.SystemRoot || 'C:\\Windows',
        process.env.ProgramFiles || 'C:\\Program Files',
        path.dirname(process.execPath),
      ],
      writePaths: [workspace],
      denyPaths: [],
      env: {
        ...sanitizedWorkEnvironment(process.env),
        LOCALAPPDATA: process.env.LOCALAPPDATA!,
        USERPROFILE: workspace,
        HOME: workspace,
        TEMP: workspace,
        TMP: workspace,
      },
      timeout: 30_000,
      onChild: () => {},
    })
    expect(result, result.stderr).toMatchObject({ exitCode: 0 })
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
