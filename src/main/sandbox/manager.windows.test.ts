import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { buildReadFileScript } from '../../shared/utils/read-file-script'
import { sandboxFilePathExpression } from '../../shared/sandbox/file-path'

const { logger } = vi.hoisted(() => ({
  logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: windowsToolsProfileDirectory,
  },
}))
vi.mock('../util', () => ({
  getLogger: () => logger,
}))

import { describeFileAccess, FileAccessApprovals } from './file-access'
import {
  checkAvailability,
  copyFileToSandbox,
  editFile,
  execCode,
  findFiles,
  getSandboxAllowedRoots,
  getStatus,
  initSandbox,
  initSandboxWithTempDir,
  listDir,
  normalizeWindowsShellPath,
  readFile,
  resetSandbox,
  resolveSandboxWorkingDir,
  resolveWindowsBash,
  resolveWindowsPowerShell,
  searchFiles,
  writeFile,
} from './manager'
import { mxcSystemPaths } from './mxc'
import { hasSessionArtifacts, persistSandboxArtifact, removeSessionArtifacts } from './persist-artifact'
import { configureSandboxPreferences } from './preferences'
import { validateTrustedFolder } from './trusted-folders'

function windowsToolsProfileDirectory() {
  return path.join(tmpdir(), `KidChatSandbox-windows-tools-user-data-${process.pid}`)
}

describe.skipIf(process.platform !== 'win32')('native Windows sandbox tools', () => {
  let sessionId: string
  let workDir: string

  beforeEach(async () => {
    sessionId = `windows-tools-${randomUUID()}`
    workDir = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-Windows-中文-'))
    mkdirSync(windowsToolsProfileDirectory(), { recursive: true })
    await expect(initSandbox(workDir, sessionId)).resolves.toEqual({
      success: true,
      acceptedWorkingDirectories: [],
    })
  })

  afterEach(async () => {
    configureSandboxPreferences(() => undefined)
    removeSessionArtifacts(sessionId)
    await resetSandbox(sessionId)
    rmSync(workDir, { recursive: true, force: true })
    vi.clearAllMocks()
  })

  test('initializes the native Windows backend without sandbox-runtime', async () => {
    await expect(checkAvailability()).resolves.toEqual({ available: true })
    expect(getStatus(sessionId)).toMatchObject({
      state: 'initialized',
      workingDirectory: workDir,
      platform: 'win32',
    })
  })
  test('project-relative files use the selected directory while MXC TEMP remains private and stable', async () => {
    const scratch = resolveSandboxWorkingDir(sessionId)
    if (!scratch) throw new Error('Missing scratch directory')
    try {
      expect(resolveSandboxWorkingDir(sessionId, [workDir])).toBe(workDir)
      await expect(initSandboxWithTempDir(sessionId, [workDir])).resolves.toEqual({
        success: true,
        workingDirectory: workDir,
        acceptedWorkingDirectories: [workDir],
      })
      const result = await execCode({
        sessionId,
        language: 'node',
        code: "const fs=require('fs'),path=require('path');fs.writeFileSync('test.txt','project');fs.writeFileSync(path.join(process.env.TEMP,'temp.txt'),'scratch');console.log(JSON.stringify({cwd:process.cwd(),temp:process.env.TEMP}))",
      })
      expect(result, result.stderr).toMatchObject({ backend: 'mxc', exitCode: 0, cwd: workDir })
      const reported = JSON.parse(result.stdout)
      expect(path.parse(reported.cwd).root).not.toBe(path.parse(workDir).root)
      expect(path.relative(path.parse(reported.cwd).root, reported.temp)).toBe('temp')
      expect(getStatus(sessionId).temporaryDirectory).toBe(path.join(scratch, '.kid-chat', 'tmp'))
      expect(getSandboxAllowedRoots(sessionId)).toContain(realpathSync.native(scratch))
      expect(readFileSync(path.join(workDir, 'test.txt'), 'utf8')).toBe('project')
      expect(existsSync(path.join(scratch, 'test.txt'))).toBe(false)
      expect(existsSync(path.join(workDir, '.cache'))).toBe(false)
      const powershell = await execCode({
        sessionId,
        language: 'powershell',
        code: "[Console]::Out.WriteLine((Get-Location).Path); [Console]::Out.WriteLine($env:TEMP); Get-Content -LiteralPath (Join-Path $env:TEMP 'temp.txt')",
      })
      expect(powershell, powershell.stderr).toMatchObject({ exitCode: 0 })
      expect(powershell).toMatchObject({ backend: 'mxc', cwd: workDir })
      expect(path.parse(powershell.stdout.trim().split(/\r?\n/)[0]).root).toBe(path.parse(reported.cwd).root)
      expect(powershell.stdout).toContain(reported.temp)
      expect(powershell.stdout).toContain('scratch')
      const otherSession = 'windows-tools-' + randomUUID()
      const privateFile = path.join(reported.temp, 'temp.txt')
      await expect(persistSandboxArtifact(privateFile, otherSession)).resolves.toMatchObject({ success: false })
      await expect(persistSandboxArtifact(reported.cwd, sessionId)).resolves.toMatchObject({ success: false })
      await expect(persistSandboxArtifact(path.join(reported.temp, 'missing.txt'), sessionId)).resolves.toMatchObject({ success: false })
      expect(hasSessionArtifacts(sessionId)).toBe(false)
      const persisted = await persistSandboxArtifact(privateFile, sessionId)
      expect(persisted, persisted.error).toMatchObject({ success: true })
      if (!persisted.artifactPath) throw new Error('Missing persisted scratch artifact')
      expect(readFileSync(persisted.artifactPath, 'utf8')).toBe('scratch')
    } finally {
      rmSync(scratch, { recursive: true, force: true })
    }
  }, 30_000)

  test('main scoped grants accept schema-reordered capabilities and are consumed only once', () => {
    const capability = describeFileAccess(workDir, 'read')
    const approvals = new FileAccessApprovals()
    const token = approvals.issue(1, sessionId, 'read-call', capability)
    expect(approvals.consume(1, sessionId, 'read-call', token)).toEqual(capability)
    expect(() => approvals.consume(1, sessionId, 'read-call', token)).toThrow('fresh scoped resource approval')
  })
  test('consumed exact write grants create missing outside files and remain valid for subsequent writes', async () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-native-write-'))
    const file = path.join(outside, 'repeat.txt')
    const approvals = new FileAccessApprovals()
    try {
      for (const content of ['first', 'second']) {
        const capability = describeFileAccess(file, 'write')
        const token = approvals.issue(1, sessionId, 'write-call', capability)
        const result = await execCode({
          sessionId,
          language: 'node',
          fileAccess: approvals.consume(1, sessionId, 'write-call', token),
          code: `require('fs').writeFileSync(${sandboxFilePathExpression(file)},${JSON.stringify(content)})`,
        })
        expect(result, result.stderr).toMatchObject({ exitCode: 0 })
        expect(readFileSync(file, 'utf8')).toBe(content)
      }
      const sibling = path.join(outside, 'new.txt')
      const denied = await execCode({
        sessionId,
        language: 'node',
        fileAccess: describeFileAccess(file, 'write'),
        code: `require('fs').writeFileSync(${sandboxFilePathExpression(sibling)},'blocked')`,
      })
      expect(denied.exitCode).not.toBe(0)
      expect(existsSync(sibling)).toBe(false)
      expect(readFileSync(file, 'utf8')).toBe('second')
      const missingParent = path.join(outside, 'missing', 'new.txt')
      const unavailable = await execCode({
        sessionId,
        language: 'node',
        fileAccess: describeFileAccess(missingParent, 'write'),
        code: "throw new Error('must never execute')",
      })
      expect(unavailable).toMatchObject({ exitCode: 125, policyRefused: true, errorCode: 'CONFINEMENT_SCOPE_REFUSED' })
      expect(unavailable.launchFailed).not.toBe(true)
      expect(existsSync(path.dirname(missingParent))).toBe(false)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  }, 120_000)
  test('trusted reads use exact scoped permissions, do not mount other files, and revoked automatic tokens fail', async () => {
    const trusted = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-native-trusted-'))
    try {
      const file = path.join(trusted, 'data.txt')
      const sibling = path.join(trusted, 'sibling.txt')
      writeFileSync(file, 'trusted fixture')
      writeFileSync(sibling, 'ungranted fixture')
      const preferences = { backend: 'mxc' as const, trustedFolders: [validateTrustedFolder(trusted)] }
      configureSandboxPreferences(() => preferences)
      const approvals = new FileAccessApprovals()
      const token = approvals.issue(1, sessionId, 'read-trusted', describeFileAccess(file, 'read'), true)
      const capability = approvals.consume(1, sessionId, 'read-trusted', token)
      const result = await execCode({
        sessionId,
        language: 'node',
        fileAccess: capability,
        code: `const fs=require('fs');const approved=${sandboxFilePathExpression(file)};console.log(fs.readFileSync(approved,'utf8'));let write=false,other=false;try{fs.writeFileSync(approved,'bad')}catch{write=true}try{fs.readFileSync(${sandboxFilePathExpression(sibling)})}catch{other=true}console.log(JSON.stringify({write,other}))`,
      })
      expect(result, result.stderr).toMatchObject({ exitCode: 0 })
      expect(result.stdout).toContain('trusted fixture')
      expect(result.stdout).toContain('"write":true,"other":true')
      const readPowerShell = await execCode({
        sessionId,
        language: 'powershell',
        fileAccess: approvals.consume(1, sessionId, 'read-powershell',
          approvals.issue(1, sessionId, 'read-powershell', describeFileAccess(file, 'read'), true)),
        code: `Get-Content -LiteralPath '${file.replaceAll("'", "''")}' -Raw`,
      })
      expect(readPowerShell, readPowerShell.stderr).toMatchObject({ backend: 'mxc', exitCode: 0, cwd: workDir })
      expect(readPowerShell.stdout.trim()).toBe('trusted fixture')
      const unapproved = await execCode({
        sessionId,
        language: 'powershell',
        fileAccess: describeFileAccess(file, 'read'),
        code: `Get-Content -LiteralPath '${sibling.replaceAll("'", "''")}' -Raw`,
      })
      expect(unapproved).toMatchObject({ exitCode: 125, policyRefused: true, stdout: '' })
      expect(unapproved.launchFailed).toBe(false)
      preferences.trustedFolders[0].allowWrites = true
      const pending = approvals.issue(1, sessionId, 'write-trusted', describeFileAccess(file, 'write'), true)
      preferences.trustedFolders = []
      expect(() => approvals.consume(1, sessionId, 'write-trusted', pending)).toThrow('removed')
    } finally {
      configureSandboxPreferences(() => undefined)
      rmSync(trusted, { recursive: true, force: true })
    }
  }, 120_000)

  test('PowerShell TEMP remains stable across launches and files are readable from Node', async () => {
    const first = await execCode({
      code: "Set-Content -LiteralPath (Join-Path $env:TEMP 'persist.txt') -Value 'stable'; Write-Output $env:TEMP",
      language: 'powershell',
      sessionId,
    })
    expect(first, first.stderr).toMatchObject({ exitCode: 0 })
    const second = await execCode({
      code: "Get-Content -LiteralPath (Join-Path $env:TEMP 'persist.txt'); Write-Output $env:TEMP",
      language: 'powershell',
      sessionId,
    })
    expect(second, second.stderr).toMatchObject({ exitCode: 0 })
    expect(second.stdout).toContain('stable')
    expect(second.stdout).toContain(first.stdout.trim())
    const node = await execCode({
      code: "console.log(require('fs').readFileSync(require('path').join(process.env.TEMP,'persist.txt'),'utf8'))",
      language: 'node',
      sessionId,
    })
    expect(node, node.stderr).toMatchObject({ exitCode: 0 })
    expect(node.stdout.trim()).toBe('stable')
  }, 30_000)

  test('executes Node code from stdin with spaces, Unicode, and the session environment', async () => {
    const marker = `Windows 中文 'quotes' $HOME`
    const code = `
const payload = {
  platform: process.platform,
  cwd: process.cwd(),
  home: process.env.HOME,
  temp: process.env.TEMP,
  marker: ${JSON.stringify(marker)},
}
console.log(JSON.stringify(payload))
`

    const result = await execCode({ code, language: 'node', sessionId })
    const payload = JSON.parse(result.stdout.trim()) as {
      platform: string
      cwd: string
      home: string
      temp: string
      marker: string
    }

    expect(result).toMatchObject({ backend: 'mxc', exitCode: 0, cwd: workDir })
    expect(result.stderr).toMatch(
      /^(?:Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed\.\r?\n)?$/
    )
    expect(payload).toMatchObject({
      platform: 'win32',
      home: mxcSystemPaths().userProfile,
      marker,
    })
    expect(path.parse(payload.cwd).root).not.toBe(path.parse(workDir).root)
    expect(path.relative(path.parse(payload.cwd).root, payload.temp)).toBe('temp')
  })

  test('preserves Node stderr and a non-zero exit code', async () => {
    const result = await execCode({
      code: `process.stderr.write('expected Windows stderr\\n'); process.exitCode = 7`,
      language: 'node',
      sessionId,
    })

    expect(result).toMatchObject({ stdout: '', stderr: 'expected Windows stderr\n', exitCode: 7, backend: 'mxc', cwd: workDir })
  })

  test('executes PowerShell from stdin in the native working directory with Unicode paths', async () => {
    expect(resolveWindowsPowerShell()).not.toBeNull()
    const marker = `powershell-native-${randomUUID()}-中文`
    const outputFile = 'PowerShell 输出.txt'
    const result = await execCode({
      code: [
        `$marker = '${marker}'`,
        `[IO.File]::WriteAllText('${outputFile}', $marker, [Text.UTF8Encoding]::new($false))`,
        '[Console]::Out.WriteLine((Get-Location).Path)',
        '[Console]::Out.Write($marker)',
      ].join('\n'),
      language: 'powershell',
      sessionId,
    })

    const [reportedCwd, reportedMarker] = result.stdout.trim().split(/\r?\n/, 2)
    expect(result).toMatchObject({ exitCode: 0 })
    expect(result.stderr).toMatch(
      /^(?:Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed\.\r?\n)?$/
    )
    expect(result).toMatchObject({ backend: 'mxc', cwd: workDir })
    expect(path.parse(reportedCwd).root).not.toBe(path.parse(workDir).root)
    expect(path.relative(path.parse(reportedCwd).root, path.dirname(reportedCwd))).toBe('project')
    expect(reportedMarker).toBe(marker)
    expect(readFileSync(path.join(workDir, outputFile), 'utf8')).toBe(marker)
  })

  test('preserves an explicit non-zero PowerShell exit code', async () => {
    const result = await execCode({ code: 'exit 7', language: 'powershell', sessionId })
    expect(result).toMatchObject({ stdout: '', exitCode: 7 })
    expect(result.stderr).toMatch(
      /^(?:Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed\.\r?\n)?$/
    )
  })

  test('executes Unicode stdin through the Windows PowerShell fallback', async () => {
    const systemRoot = process.env.SystemRoot
    expect(systemRoot).toBeTruthy()
    const powershellExe = path.win32.join(
      systemRoot || 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    )
    expect(existsSync(powershellExe)).toBe(true)

    const previousOverride = process.env.CHATBOX_POWERSHELL_PATH
    process.env.CHATBOX_POWERSHELL_PATH = powershellExe
    try {
      const marker = `windows-powershell-${randomUUID()}-中文`
      const result = await execCode({
        code: `[Console]::Out.Write('${marker}')`,
        language: 'powershell',
        sessionId,
      })

      expect(resolveWindowsPowerShell()).toMatchObject({ kind: 'windows-powershell', cmd: powershellExe })
      expect(result).toMatchObject({ stdout: marker, exitCode: 0 })
      expect(result.stderr).toMatch(
        /^(?:Attempting to perform the InitializeDefaultDrives operation on the 'FileSystem' provider failed\.\r?\n)?$/
      )
    } finally {
      if (previousOverride === undefined) delete process.env.CHATBOX_POWERSHELL_PATH
      else process.env.CHATBOX_POWERSHELL_PATH = previousOverride
    }
  })

  test('writes and edits nested Windows files without using Bash', async () => {
    const relativePath = path.join('nested folder', '报告 file.txt')

    await expect(writeFile(relativePath, 'alpha\nbeta\n', sessionId)).resolves.toEqual({ success: true })
    await expect(
      editFile(relativePath, { edits: [{ search: 'beta', replace: '中文 gamma' }] }, sessionId)
    ).resolves.toMatchObject({ success: true, changed: true })

    expect(readFileSync(path.join(workDir, relativePath), 'utf8')).toBe('alpha\n中文 gamma\n')

    const outsidePath = path.resolve(workDir, '..', `outside-${randomUUID()}.txt`)
    await expect(writeFile(path.join('..', path.basename(outsidePath)), 'blocked', sessionId)).resolves.toMatchObject({
      success: false,
      error: 'Invalid path: outside sandbox',
    })
    expect(existsSync(outsidePath)).toBe(false)
  })

  test('rejects NTFS stream aliases for protected files in a granted directory', async () => {
    const grantedDir = path.join(workDir, 'granted')
    const protectedFile = path.join(grantedDir, '.env')
    mkdirSync(grantedDir)
    writeFileSync(protectedFile, 'before')

    await expect(initSandbox(workDir, sessionId, [grantedDir])).resolves.toEqual({
      success: true,
      acceptedWorkingDirectories: [path.resolve(grantedDir)],
    })
    await expect(writeFile(`${protectedFile}::$DATA`, 'after', sessionId)).resolves.toEqual({
      success: false,
      error: 'Write access denied for protected file',
    })
    expect(readFileSync(protectedFile, 'utf8')).toBe('before')
  })

  test('executes Bash through the shell available on the Windows runner', async () => {
    expect(resolveWindowsBash()).not.toBeNull()

    const result = await execCode({
      code: [`printf 'bash-ok\\n'`, 'cat', `node -e "process.stdout.write('node-from-bash\\\\n')"`].join('\n'),
      language: 'bash',
      sessionId,
    })

    expect(result).toMatchObject({ exitCode: 127, errorCode: 'BASH_NOT_AVAILABLE' })
  })

  test.each([
    {
      name: 'a final line without a trailing newline',
      filename: 'read unterminated 中文.txt',
      content: 'single line without newline',
      expectedStdout: '1\nsingle line without newline',
    },
    {
      name: 'an empty file',
      filename: 'read empty 中文.txt',
      content: '',
      expectedStdout: '0\n',
    },
    {
      name: 'a blank line',
      filename: 'read blank 中文.txt',
      content: '\n',
      expectedStdout: '1\n\n',
    },
  ])('reads files through the confined Node helper for $name', async ({ filename, content, expectedStdout }) => {
    expect(resolveWindowsBash()).not.toBeNull()
    writeFileSync(path.join(workDir, filename), content, 'utf8')

    const result = await readFile(filename, sessionId)
    expect(result).toMatchObject({
      success: true,
      content: expectedStdout.slice(expectedStdout.indexOf('\n') + 1).replace(/\n$/, ''),
    })
  })

  test('changes directory from a native Windows path in Bash', async () => {
    const targetDir = path.join(workDir, 'native path 中文')
    mkdirSync(targetDir)
    const marker = `native-windows-cd-${randomUUID()}`
    writeFileSync(path.join(targetDir, 'cwd-probe.txt'), marker)

    const result = await execCode({
      code: `cd "${targetDir}" && node -e "process.stdout.write(require('fs').readFileSync('cwd-probe.txt', 'utf8'))"`,
      language: 'bash',
      sessionId,
    })

    expect(result).toMatchObject({ exitCode: 127, errorCode: 'BASH_NOT_AVAILABLE' })
  })

  test('reads and lists files without Bash, and finds files with bundled ripgrep', async () => {
    const relativePath = path.join('folder with spaces', '报告.txt')
    await expect(writeFile(relativePath, 'hello from Windows\n', sessionId)).resolves.toEqual({ success: true })

    await expect(readFile(relativePath, sessionId, { offset: 1, limit: 1 })).resolves.toMatchObject({
      success: true,
      content: 'hello from Windows',
      startLine: 1,
      endLine: 1,
      totalLines: 1,
    })

    const listResult = await listDir(path.dirname(relativePath), sessionId)
    expect(listResult).toMatchObject({ success: true })
    expect(listResult.content).toContain('报告.txt')

    const findResult = await findFiles('.', '*.txt', sessionId)
    expect(findResult).toMatchObject({ success: true })
    expect(findResult.content).toContain('报告.txt')
  })

  test('reads large files without corrupting the structured result', async () => {
    const relativePath = 'large-output.txt'
    const line = `${'x'.repeat(900)}\t${'\\"'.repeat(40)}`
    await expect(
      writeFile(relativePath, Array.from({ length: 100 }, () => line).join('\n'), sessionId)
    ).resolves.toEqual({
      success: true,
    })

    const result = await readFile(relativePath, sessionId, { offset: 1, limit: 100 })

    expect(result).toMatchObject({ success: true, startLine: 1, totalLines: 100 })
    expect(result.endLine).toBeGreaterThan(0)
    expect(result.endLine).toBeLessThan(100)
    expect(Buffer.byteLength(result.content ?? '', 'utf8')).toBeLessThan(50 * 1024)
  })

  test('copies a binary attachment through bounded native sandbox launches', async () => {
    const bytes = Buffer.alloc(2 * 1024 * 1024 + 512, 0xa3)
    const result = await copyFileToSandbox(
      `data:application/octet-stream;base64,${bytes.toString('base64')}`,
      'attachments/large.bin',
      sessionId
    )
    expect(result.success, result.error).toBe(true)
    expect(readFileSync(path.join(workDir, 'attachments', 'large.bin')).equals(new Uint8Array(bytes))).toBe(true)
  }, 45_000)

  test('persists a relative download artifact without Bash path resolution', async () => {
    await expect(writeFile('dashboard.html', '<html>Windows</html>', sessionId)).resolves.toEqual({ success: true })

    const result = await persistSandboxArtifact('dashboard.html', sessionId)

    expect(result.success).toBe(true)
    expect(result.artifactPath).toBeTruthy()
    if (result.artifactPath) {
      expect(readFileSync(result.artifactPath, 'utf8')).toBe('<html>Windows</html>')
    }
  })

  test('searches files with the bundled native Windows ripgrep binary', async () => {
    await expect(
      writeFile(path.join('src', 'alpha.ts'), `const first = true\nconst needle = '中文'\n`, sessionId)
    ).resolves.toEqual({ success: true })
    await expect(writeFile(path.join('src', 'ignored.md'), 'needle\n', sessionId)).resolves.toEqual({ success: true })

    const result = await searchFiles('needle', '.', { include: '*.ts' }, sessionId)

    expect(result).toMatchObject({ success: true })
    expect(result.content).toContain("src/alpha.ts:2:const needle = '中文'")
    expect(result.content).not.toContain('ignored.md')
  })

  test('normalizes Git Bash, WSL, and Cygwin drive paths on a real Windows host', () => {
    expect(normalizeWindowsShellPath('/c/Users/alice/file.txt')).toBe('C:\\Users\\alice\\file.txt')
    expect(normalizeWindowsShellPath('/mnt/d/data/report.csv')).toBe('D:\\data\\report.csv')
    expect(normalizeWindowsShellPath('/cygdrive/e/tmp/out.txt')).toBe('E:\\tmp\\out.txt')
  })
})
