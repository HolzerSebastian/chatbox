import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir, userInfo } from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mockResourceIdentity } from '../../../test/sandbox-validation/mock-resource-identity'
import { SANDBOX_EXEC_ERROR_CODES } from '../../shared/sandbox-provider'

const { logger, scopeRefusal } = vi.hoisted(() => ({
  logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
  scopeRefusal: { enabled: false },
}))

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => process.cwd(),
    getPath: () => path.join(tmpdir(), 'kid-chat-manager-test-userdata'),
  },
}))
vi.mock('../util', () => ({
  getLogger: () => logger,
}))
vi.mock('node:child_process', () => ({ spawn: vi.fn(), spawnSync: vi.fn() }))
vi.mock('../work-mode-policy', () => ({ readUnixManagedWorkPolicy: () => ({ runtimeReadPaths: [] }) }))
vi.mock('./mxc', () => ({
  mxcResourceIdentity: (file: string) => mockResourceIdentity(file),
  probeMxc: () => ({ available: true }),
  classifyPowerShell: () => ({ unknown: true, operations: [] }),
  mxcSystemPaths: () => ({
    systemRoot: 'C:/Windows',
    programFiles: 'C:/Program Files',
    systemDrive: 'C:/',
    localAppData: 'C:/Users/test/AppData/Local',
    roamingAppData: 'C:/Users/test/AppData/Roaming',
    userProfile: 'C:/Users/test',
  }),
  readWindowsManagedWorkPolicy: () => ({ runtimeReadPaths: [] }),
  isLocalWindowsPath: () => true,
  mxcRunnerPath: () => 'C:/protected/mxc/runner.exe',
  runMxc: async (params: { script: string }) => {
    if (scopeRefusal.enabled) return { stdout: '', stderr: 'MXC filesystem policy refused this scope before execution', exitCode: 125,
      launchFailed: true, policyRefused: true, errorCode: 'CONFINEMENT_SCOPE_REFUSED' as const }
    let stdout = ''
    runInNewContext(params.script, {
      require: createRequire(import.meta.url),
      Buffer,
      process: {
        env: {},
        stdout: {
          write: (value: string) => {
            stdout += value
          },
        },
      },
      console: {
        log: (value: string) => {
          stdout += `${value}\n`
        },
      },
    })
    return { stdout, stderr: '', exitCode: 0 }
  },
}))

import { spawnSync } from 'node:child_process'
import { describeFileAccess } from './file-access'
import {
  buildConfig,
  editFile,
  execCode,
  getStatus,
  initSandbox,
  initSandboxWithTempDir,
  normalizeWindowsShellPath,
  resetSandbox,
  resetWindowsPowerShellResolutionCache,
  resolveSandboxWorkingDir,
  resolveWindowsBash,
  resolveWindowsPowerShell,
  runSandboxCommand,
  shellEscape,
  validateWritePath,
  writeFile,
} from './manager'

const originalPlatform = process.platform
function setPlatform(p: NodeJS.Platform) {
  Object.defineProperty(process, 'platform', { value: p, configurable: true })
}

test('an unenforceable MXC scope reports a policy refusal without issuing a host retry reference', async () => {
  setPlatform('win32')
  const root = mkdtempSync(path.join(process.cwd(), '.tmp-scope-refusal-'))
  const workDir = path.join(root, 'workspace')
  const outsideDir = path.join(root, 'outside')
  const target = path.join(outsideDir, 'new.txt')
  mkdirSync(workDir)
  mkdirSync(outsideDir)
  const sessionId = 'scope-refusal-test'
  scopeRefusal.enabled = true
  try {
    resetWindowsPowerShellResolutionCache()
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockReturnValue({ status: 0, stdout: '', stderr: '' })
    await initSandbox(workDir, sessionId)
    const result = await runSandboxCommand({
      sessionId,
      toolCallId: 'refused',
      command: 'Write-Output 1',
      shell: 'powershell',
      fileAccesses: [describeFileAccess(target, 'write')],
    })
    expect(result).toMatchObject({ exitCode: 125, policyRefused: true, errorCode: 'CONFINEMENT_SCOPE_REFUSED',
      sandbox: { denied: true, confidence: 'high' } })
    expect(result.retryOf).toBeUndefined()
    expect(existsSync(target)).toBe(false)
  } finally {
    scopeRefusal.enabled = false
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockReset()
    resetWindowsPowerShellResolutionCache()
    setPlatform(originalPlatform)
    await resetSandbox(sessionId)
    rmSync(root, { recursive: true, force: true })
  }
})

test('default directory resolution and initialization use the first accepted project, with private scratch storage', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'kid-chat-workdir-default-'))
  const sessionId = path.basename(root)
  const scratch = resolveSandboxWorkingDir(sessionId)
  if (!scratch) throw new Error('Missing scratch directory')
  const first = path.join(root, 'project')
  const second = path.join(root, 'other')
  mkdirSync(first)
  mkdirSync(second)
  const requested = [path.join(root, 'missing'), first, second]
  try {
    setPlatform('win32')
    expect(resolveSandboxWorkingDir(sessionId, requested)).toBe(first)
    const result = await initSandboxWithTempDir(sessionId, requested)
    expect(result).toEqual({ success: true, workingDirectory: first, acceptedWorkingDirectories: [first, second] })
    expect(getStatus(sessionId).workingDirectory).toBe(first)
    await expect(writeFile('test.txt', 'project content', sessionId)).resolves.toEqual({ success: true })
    expect(readFileSync(path.join(first, 'test.txt'), 'utf8')).toBe('project content')
    expect(existsSync(path.join(scratch, 'test.txt'))).toBe(false)
    expect(resolveSandboxWorkingDir(sessionId, [path.join(root, 'missing')])).toBe(scratch)
  } finally {
    await resetSandbox(sessionId)
    setPlatform(originalPlatform)
    rmSync(root, { recursive: true, force: true })
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('Unix sandbox reads deny the host root and re-allow only workspace/runtime paths', () => {
  const workspace = path.join(tmpdir(), 'kid-chat-unix-config-fixture')
  const config = buildConfig(workspace, [])
  expect(config.filesystem.denyRead).toContain('/')
  expect(config.filesystem.allowRead).toContain(workspace)
  expect(config.filesystem.allowRead).not.toContain('/')
  expect(config.filesystem.allowRead).not.toContain(userInfo().homedir)
  expect(config.network.allowedDomains).toEqual([])
})

test('Unix sandbox applies every bundled resource grant while keeping read and write separate', () => {
  const capability = {
    kind: 'filesystem' as const,
    resourceType: 'directory' as const,
    platform: 'linux' as const,
    executionMode: 'sandbox' as const,
    policyKey: '0'.repeat(64),
  }
  const source = { ...capability, access: 'read' as const, path: '/scoped-source', canonicalPath: '/scoped-source' }
  const output = { ...capability, access: 'write' as const, path: '/scoped-output', canonicalPath: '/scoped-output' }
  const config = buildConfig(path.join(tmpdir(), 'kid-chat-unix-config-fixture'), [], [source, output])
  expect(config.filesystem.allowRead).toEqual(expect.arrayContaining([source.canonicalPath, output.canonicalPath]))
  expect(config.filesystem.allowWrite).toContain(output.canonicalPath)
  expect(config.filesystem.allowWrite).not.toContain(source.canonicalPath)
})

describe('shellEscape', () => {
  test('wraps a simple string in single quotes', () => {
    expect(shellEscape('hello')).toBe("'hello'")
  })

  test('escapes embedded single quotes', () => {
    const result = shellEscape("it's")
    // The standard shell-quote approach: end current quote, add escaped quote, restart quote
    expect(result).toBe("'it'\\''s'")
  })

  test('handles empty string', () => {
    expect(shellEscape('')).toBe("''")
  })

  test('handles shell special characters without interpreting them', () => {
    const specials = ['$HOME', '`whoami`', 'a;b', 'a|b', 'a&b', 'a>b', 'a<b']
    for (const s of specials) {
      const result = shellEscape(s)
      // Single-quoted strings prevent shell interpretation, so the value should be wrapped
      expect(result).toBe(`'${s}'`)
    }
  })

  test('handles strings with newlines', () => {
    const result = shellEscape('line1\nline2')
    expect(result).toBe("'line1\nline2'")
  })

  test('handles null bytes without crashing', () => {
    expect(() => shellEscape('a\0b')).not.toThrow()
    const result = shellEscape('a\0b')
    expect(typeof result).toBe('string')
  })

  test('handles string that is only single quotes', () => {
    const result = shellEscape("'''")
    // Each ' becomes '\'' so: '' + \' + '' + \' + '' + \' + ''
    expect(result).toBe("''\\'''\\'''\\'''")
  })

  test('handles spaces and tabs', () => {
    expect(shellEscape('hello world')).toBe("'hello world'")
    expect(shellEscape('hello\tworld')).toBe("'hello\tworld'")
  })
})

describe('resolveWindowsBash', () => {
  const mockShellAvailability = ({
    bash = false,
    wslStatus = 1,
    wslDistros = '',
  }: {
    bash?: boolean
    wslStatus?: number
    wslDistros?: string
  }) => {
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string, args: string[]) => {
      if (cmd === 'bash' && args[0] === '--version') return { status: bash ? 0 : 1 }
      if (cmd === 'where.exe') return { status: 1, stdout: '' }
      if (cmd === 'wsl' && args[0] === '--list') {
        return {
          status: wslStatus,
          stdout: Buffer.from(`\uFEFF${wslDistros}`, 'utf16le'),
        }
      }
      return { status: 1 }
    })
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  test('uses an explicit Git Bash override before auto-discovery', () => {
    const customPath = 'D:\\PortableGit\\bin\\bash.exe'
    vi.stubEnv('CHATBOX_GIT_BASH_PATH', customPath)
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string, args: string[]) => ({
      status: cmd === customPath && args[0] === '--version' ? 0 : 1,
      stdout: '',
    }))

    expect(resolveWindowsBash()).toEqual({ kind: 'git-bash', cmd: customPath, args: [] })
  })

  test('prefers a known Git Bash installation over bash on PATH and WSL', () => {
    vi.stubEnv('ProgramFiles', 'C:\\Program Files')
    const gitBashPath = 'C:\\Program Files\\Git\\bin\\bash.exe'
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string, args: string[]) => {
      if (cmd === gitBashPath && args[0] === '--version') return { status: 0 }
      if (cmd === 'bash' && args[0] === '--version') return { status: 0 }
      return { status: 1, stdout: '' }
    })

    expect(resolveWindowsBash()).toEqual({ kind: 'git-bash', cmd: gitBashPath, args: [] })
  })

  test('derives Git Bash from a git.exe discovered by where.exe', () => {
    const gitPath = 'D:\\PortableGit\\cmd\\git.exe'
    const bashPath = 'D:\\PortableGit\\bin\\bash.exe'
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string, args: string[]) => {
      if (cmd === 'where.exe' && args[0] === 'git.exe') return { status: 0, stdout: `${gitPath}\r\n` }
      if (cmd === bashPath && args[0] === '--version') return { status: 0 }
      return { status: 1, stdout: '' }
    })

    expect(resolveWindowsBash()).toEqual({ kind: 'git-bash', cmd: bashPath, args: [] })
  })

  test('classifies a non-Git bash.exe discovered on PATH separately', () => {
    const bashPath = 'C:\\msys64\\usr\\bin\\bash.exe'
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string, args: string[]) => {
      if (cmd === 'where.exe' && args[0] === 'git.exe') return { status: 1, stdout: '' }
      if (cmd === 'where.exe' && args[0] === 'bash.exe') return { status: 0, stdout: `${bashPath}\r\n` }
      if (cmd === bashPath && args[0] === '--version') return { status: 0 }
      return { status: 1, stdout: '' }
    })

    expect(resolveWindowsBash()).toEqual({ kind: 'path-bash', cmd: bashPath, args: [] })
  })

  test('prefers bash on PATH', () => {
    mockShellAvailability({ bash: true, wslStatus: 0, wslDistros: 'Ubuntu\n' })
    expect(resolveWindowsBash()).toEqual({ kind: 'path-bash', cmd: 'bash', args: [] })
  })

  test('falls back to wsl bash when bash is absent and a distribution is installed', () => {
    mockShellAvailability({ wslStatus: 0, wslDistros: 'Ubuntu\n' })
    expect(resolveWindowsBash()).toEqual({ kind: 'wsl', cmd: 'wsl', args: ['bash'] })
  })

  test('returns null when wsl exists without an installed distribution', () => {
    mockShellAvailability({ wslStatus: 0, wslDistros: '' })
    expect(resolveWindowsBash()).toBeNull()
  })

  test('returns null when neither bash nor wsl is available', () => {
    mockShellAvailability({})
    expect(resolveWindowsBash()).toBeNull()
  })
})

describe('resolveWindowsPowerShell', () => {
  const stdinArgs = [
    '-NoLogo',
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    expect.stringMatching(
      /\[Console\]::InputEncoding.+\[Console\]::In\.ReadToEnd\(\).+\[ScriptBlock\]::Create.+exit \$chatboxExitCode/s
    ),
  ]

  afterEach(() => {
    resetWindowsPowerShellResolutionCache()
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  test('uses an explicit PowerShell override before auto-discovery', () => {
    const customPath = 'D:\\Tools\\pwsh.exe'
    vi.stubEnv('CHATBOX_POWERSHELL_PATH', customPath)
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string) => ({
      status: cmd === customPath ? 0 : 1,
    }))

    expect(resolveWindowsPowerShell()).toEqual({ kind: 'pwsh', cmd: customPath, args: stdinArgs })
  })

  test('allows a slow cold start and caches the successful resolution', () => {
    const customPath = 'D:\\Tools\\pwsh.exe'
    vi.stubEnv('CHATBOX_POWERSHELL_PATH', customPath)
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (_cmd: string, _args: string[], options: { timeout?: number }) => ({
        status: (options.timeout ?? 0) >= 10_000 ? 0 : null,
      })
    )

    const expected = { kind: 'pwsh', cmd: customPath, args: stdinArgs }
    expect(resolveWindowsPowerShell()).toEqual(expected)
    expect(resolveWindowsPowerShell()).toEqual(expected)
    expect(spawnSync).toHaveBeenCalledTimes(1)
  })

  test('prefers a known PowerShell 7 installation over Windows PowerShell', () => {
    vi.stubEnv('ProgramW6432', 'C:\\Program Files')
    vi.stubEnv('SystemRoot', 'C:\\Windows')
    const pwshPath = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe'
    const windowsPowerShellPath = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string) => ({
      status: cmd === pwshPath || cmd === windowsPowerShellPath ? 0 : 1,
      stdout: '',
    }))

    expect(resolveWindowsPowerShell()).toEqual({ kind: 'pwsh', cmd: pwshPath, args: stdinArgs })
  })

  test('discovers PowerShell 7 through where.exe', () => {
    const pwshPath = 'D:\\PowerShell\\pwsh.exe'
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string, args: string[]) => {
      if (cmd === 'where.exe' && args[0] === 'pwsh.exe') return { status: 0, stdout: `${pwshPath}\r\n` }
      if (cmd === pwshPath) return { status: 0, stdout: '' }
      return { status: 1, stdout: '' }
    })

    expect(resolveWindowsPowerShell()).toEqual({ kind: 'pwsh', cmd: pwshPath, args: stdinArgs })
  })

  test('falls back to the Windows PowerShell bundled with Windows', () => {
    vi.stubEnv('SystemRoot', 'C:\\Windows')
    const windowsPowerShellPath = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string) => ({
      status: cmd === windowsPowerShellPath ? 0 : 1,
      stdout: '',
    }))

    expect(resolveWindowsPowerShell()).toEqual({
      kind: 'windows-powershell',
      cmd: windowsPowerShellPath,
      args: stdinArgs,
    })
  })

  test('returns null when neither PowerShell implementation is available', () => {
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockReturnValue({ status: 1, stdout: '' })
    expect(resolveWindowsPowerShell()).toBeNull()
  })
})

describe('execCode on Windows without shell runtimes', () => {
  afterEach(() => {
    setPlatform(originalPlatform)
    vi.clearAllMocks()
  })

  test('returns a stable error code for Bash while native file tools remain independent', async () => {
    setPlatform('win32')
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockImplementation((cmd: string) =>
      cmd === 'wsl' ? { status: 0, stdout: Buffer.alloc(0) } : { status: 1 }
    )
    const workDir = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-no-bash-'))
    const sessionId = 'no-bash-session'
    try {
      await initSandbox(workDir, sessionId)
      const result = await execCode({
        code: 'echo hello',
        language: 'bash',
        sessionId,
        toolCallId: 'tool-call-1',
      })

      expect(result).toEqual({
        stdout: '',
        stderr:
          'Bash/WSL execution is unavailable under the Windows MXC policy because its host IPC requirements cannot be safely confined. Use PowerShell or Node.js.',
        exitCode: 127,
        errorCode: SANDBOX_EXEC_ERROR_CODES.BASH_NOT_AVAILABLE,
        launchFailed: true,
      })
    } finally {
      await resetSandbox(sessionId)
      rmSync(workDir, { recursive: true, force: true })
    }
  })

  test('returns a stable error when PowerShell cannot be resolved', async () => {
    setPlatform('win32')
    ;(spawnSync as unknown as ReturnType<typeof vi.fn>).mockReturnValue({ status: 1, stdout: '' })
    const workDir = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-no-powershell-'))
    const sessionId = 'no-powershell-session'
    try {
      await initSandbox(workDir, sessionId)
      const result = await execCode({ code: "Write-Output 'hello'", language: 'powershell', sessionId })

      expect(result).toEqual({
        stdout: '',
        stderr:
          'PowerShell is not available on this Windows host. Install PowerShell 7 or enable Windows PowerShell, or use Node.js.',
        exitCode: 127,
        errorCode: SANDBOX_EXEC_ERROR_CODES.POWERSHELL_NOT_AVAILABLE,
      })
    } finally {
      await resetSandbox(sessionId)
      rmSync(workDir, { recursive: true, force: true })
    }
  })
})

describe('normalizeWindowsShellPath', () => {
  afterEach(() => setPlatform(originalPlatform))

  test('converts Git Bash, WSL and Cygwin paths to native Windows form on win32', () => {
    setPlatform('win32')
    expect(normalizeWindowsShellPath('/c/Users/a/out.txt')).toBe('C:\\Users\\a\\out.txt')
    expect(normalizeWindowsShellPath('/mnt/c/data/x.csv')).toBe('C:\\data\\x.csv')
    expect(normalizeWindowsShellPath('/cygdrive/d/y')).toBe('D:\\y')
    expect(normalizeWindowsShellPath('/c')).toBe('C:\\')
  })

  test('leaves already-Windows and non-drive POSIX paths unchanged on win32', () => {
    setPlatform('win32')
    expect(normalizeWindowsShellPath('C:\\foo\\bar')).toBe('C:\\foo\\bar')
    expect(normalizeWindowsShellPath('/home/alice/x')).toBe('/home/alice/x')
  })

  test('is a no-op on POSIX platforms', () => {
    setPlatform('linux')
    expect(normalizeWindowsShellPath('/c/x')).toBe('/c/x')
  })
})

describe('validateWritePath with user-granted directories', () => {
  test('accepts a granted directory while rejecting sibling and symlink escapes', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-granted-path-'))
    const workDir = path.join(root, 'sandbox')
    const grantedDir = path.join(root, 'granted')
    const outsideDir = path.join(root, 'outside')
    mkdirSync(workDir)
    mkdirSync(grantedDir)
    mkdirSync(outsideDir)
    symlinkSync(outsideDir, path.join(grantedDir, 'escape'), originalPlatform === 'win32' ? 'junction' : 'dir')

    try {
      await expect(
        validateWritePath(path.join(grantedDir, 'nested', 'out.txt'), workDir, [grantedDir])
      ).resolves.toEqual({ valid: true })
      await expect(validateWritePath(path.join(outsideDir, 'out.txt'), workDir, [grantedDir])).resolves.toEqual({
        valid: false,
        error: 'Invalid path: outside sandbox or granted working directories',
      })
      await expect(
        validateWritePath(path.join(grantedDir, 'escape', 'out.txt'), workDir, [grantedDir])
      ).resolves.toEqual({
        valid: false,
        error: 'Invalid path: outside sandbox or granted working directories',
      })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('native Windows writes to user-granted directories', () => {
  afterEach(() => setPlatform(originalPlatform))

  test('preserves the sandbox-only error when no user directory grant exists', async () => {
    setPlatform('win32')
    const root = mkdtempSync(path.join(process.cwd(), '.tmp-windows-sandbox-only-'))
    const workDir = path.join(root, 'sandbox')
    const outsideFile = path.join(root, 'outside.txt')
    const sessionId = 'windows-sandbox-only-session'
    mkdirSync(workDir)

    try {
      await expect(initSandbox(workDir, sessionId)).resolves.toEqual({
        success: true,
        acceptedWorkingDirectories: [],
      })
      await expect(writeFile(outsideFile, 'blocked', sessionId)).resolves.toEqual({
        success: false,
        error: 'Invalid path: outside sandbox',
      })
      expect(existsSync(outsideFile)).toBe(false)
    } finally {
      await resetSandbox(sessionId)
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('persists the grant on the session and applies it to write/edit operations', async () => {
    setPlatform('win32')
    // The production guard intentionally rejects /var and /private; use the checkout as a
    // representative user project location rather than the OS temp root for this grant test.
    const root = mkdtempSync(path.join(process.cwd(), '.tmp-windows-granted-'))
    const workDir = path.join(root, 'sandbox')
    const grantedDir = path.join(root, 'granted')
    const outsideDir = path.join(root, 'outside')
    const sessionId = 'windows-granted-session'
    mkdirSync(workDir)
    mkdirSync(grantedDir)
    mkdirSync(outsideDir)

    try {
      await expect(initSandbox(workDir, sessionId, [grantedDir])).resolves.toEqual({
        success: true,
        acceptedWorkingDirectories: [path.resolve(grantedDir)],
      })
      const grantedFile = path.join(grantedDir, 'nested', 'out.txt')
      await expect(writeFile(grantedFile, 'before', sessionId)).resolves.toEqual({ success: true })
      await expect(
        editFile(grantedFile, { edits: [{ search: 'before', replace: 'after' }] }, sessionId)
      ).resolves.toMatchObject({ success: true, changed: true })
      expect(readFileSync(grantedFile, 'utf8')).toBe('after')

      await expect(writeFile(path.join(outsideDir, 'out.txt'), 'blocked', sessionId)).resolves.toEqual({
        success: false,
        error: 'Invalid path: outside sandbox or granted working directories',
      })
    } finally {
      await resetSandbox(sessionId)
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('does not report missing paths or regular files as accepted directories', async () => {
    setPlatform('win32')
    const root = mkdtempSync(path.join(process.cwd(), '.tmp-windows-unavailable-'))
    const workDir = path.join(root, 'sandbox')
    const missingDir = path.join(root, 'missing')
    const regularFile = path.join(root, 'file.txt')
    const sessionId = 'windows-unavailable-session'
    mkdirSync(workDir)
    writeFileSync(regularFile, 'not a directory')

    try {
      await expect(initSandbox(workDir, sessionId, [missingDir, regularFile])).resolves.toEqual({
        success: true,
        acceptedWorkingDirectories: [],
      })
    } finally {
      await resetSandbox(sessionId)
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('rejects protected files inside a granted directory', async () => {
    setPlatform('win32')
    const root = mkdtempSync(path.join(process.cwd(), '.tmp-windows-protected-'))
    const workDir = path.join(root, 'sandbox')
    const grantedDir = path.join(root, 'granted')
    const nestedDir = path.join(grantedDir, 'nested')
    const protectedDir = path.join(grantedDir, '.env')
    const protectedAlias = path.join(grantedDir, 'config')
    const sessionId = 'windows-protected-session'
    mkdirSync(workDir)
    mkdirSync(nestedDir, { recursive: true })
    mkdirSync(protectedDir)
    symlinkSync(protectedDir, protectedAlias, process.platform === 'win32' ? 'junction' : 'dir')
    writeFileSync(path.join(nestedDir, '.ENV.LOCAL'), 'before')

    try {
      await expect(initSandbox(workDir, sessionId, [grantedDir])).resolves.toEqual({
        success: true,
        acceptedWorkingDirectories: [path.resolve(grantedDir)],
      })
      await expect(writeFile(path.join(grantedDir, '.env'), 'secret', sessionId)).resolves.toEqual({
        success: false,
        error: 'Write access denied for protected file',
      })
      await expect(writeFile(path.join(grantedDir, '.ENV. '), 'secret', sessionId)).resolves.toEqual({
        success: false,
        error: 'Write access denied for protected file',
      })
      await expect(writeFile(path.join(nestedDir, '.ENV.LOCAL::$DATA'), 'secret', sessionId)).resolves.toEqual({
        success: false,
        error: 'Write access denied for protected file',
      })
      await expect(writeFile(path.join(grantedDir, '.env.production:payload'), 'secret', sessionId)).resolves.toEqual({
        success: false,
        error: 'Write access denied for protected file',
      })
      await expect(writeFile(path.join(protectedAlias, 'secret.txt'), 'secret', sessionId)).resolves.toEqual({
        success: false,
        error: 'Write access denied for protected file',
      })
      await expect(
        editFile(path.join(nestedDir, '.ENV.LOCAL'), { search: 'before', replace: 'after' }, sessionId)
      ).resolves.toMatchObject({
        success: false,
        errorCode: 'PATH_REJECTED',
        error: 'The target is not writable under the sandbox policy. Choose an allowed path or request access.',
      })
      expect(readFileSync(path.join(nestedDir, '.ENV.LOCAL'), 'utf8')).toBe('before')
    } finally {
      await resetSandbox(sessionId)
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('rejects top-level git metadata writes but keeps other .git paths writable', async () => {
    setPlatform('win32')
    const root = mkdtempSync(path.join(process.cwd(), '.tmp-windows-git-meta-'))
    const workDir = path.join(root, 'sandbox')
    const grantedDir = path.join(root, 'granted')
    const sessionId = 'windows-git-meta-session'
    mkdirSync(workDir)
    mkdirSync(path.join(grantedDir, '.git', 'hooks'), { recursive: true })
    mkdirSync(path.join(grantedDir, 'vendor', 'repo', '.git'), { recursive: true })

    try {
      await expect(initSandbox(workDir, sessionId, [grantedDir])).resolves.toEqual({
        success: true,
        acceptedWorkingDirectories: [path.resolve(grantedDir)],
      })
      // Host-escape vectors at the granted root stay read-only…
      await expect(writeFile(path.join(grantedDir, '.git', 'config'), '[probe]', sessionId)).resolves.toEqual({
        success: false,
        error: 'Write access denied for protected file',
      })
      await expect(
        writeFile(path.join(grantedDir, '.git', 'hooks', 'pre-commit'), '#!/bin/sh', sessionId)
      ).resolves.toEqual({
        success: false,
        error: 'Write access denied for protected file',
      })
      // …while ordinary repo metadata and nested repos stay writable (commit/clone flows).
      await expect(writeFile(path.join(grantedDir, '.git', 'COMMIT_EDITMSG'), 'msg', sessionId)).resolves.toEqual({
        success: true,
      })
      await expect(
        writeFile(path.join(grantedDir, 'vendor', 'repo', '.git', 'config'), '[core]', sessionId)
      ).resolves.toEqual({ success: true })
    } finally {
      await resetSandbox(sessionId)
      rmSync(root, { recursive: true, force: true })
    }
  })

  test('rejects writes after the granted root is replaced with a symlink or junction', async () => {
    setPlatform('win32')
    const root = mkdtempSync(path.join(process.cwd(), '.tmp-windows-retargeted-'))
    const workDir = path.join(root, 'sandbox')
    const grantedDir = path.join(root, 'granted')
    const originalGrantedDir = path.join(root, 'granted-original')
    const outsideDir = path.join(root, 'outside')
    const outsideFile = path.join(outsideDir, 'out.txt')
    const sessionId = 'windows-retargeted-session'
    mkdirSync(workDir)
    mkdirSync(grantedDir)
    mkdirSync(outsideDir)

    try {
      await expect(initSandbox(workDir, sessionId, [grantedDir])).resolves.toEqual({
        success: true,
        acceptedWorkingDirectories: [path.resolve(grantedDir)],
      })
      renameSync(grantedDir, originalGrantedDir)
      symlinkSync(outsideDir, grantedDir, process.platform === 'win32' ? 'junction' : 'dir')

      // Renderer providers can be recreated between messages. Repeating initialization with
      // the same requested paths must retain the original canonical target instead of granting
      // the replacement junction.
      await expect(initSandbox(workDir, sessionId, [grantedDir])).resolves.toEqual({
        success: true,
        acceptedWorkingDirectories: [path.resolve(grantedDir)],
      })

      await expect(writeFile(path.join(grantedDir, 'out.txt'), 'escaped', sessionId)).resolves.toEqual({
        success: false,
        error: 'Invalid path: outside sandbox or granted working directories',
      })
      expect(existsSync(outsideFile)).toBe(false)
    } finally {
      await resetSandbox(sessionId)
      rmSync(root, { recursive: true, force: true })
    }
  })
})
