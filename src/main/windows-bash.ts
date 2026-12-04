import { spawnSync } from 'node:child_process'
import path from 'node:path'

/** True if a command can start and complete successfully. Used only on win32. */
function commandSucceeds(cmd: string, args: string[], timeout = 3_000): boolean {
  try {
    return spawnSync(cmd, args, { stdio: 'ignore', windowsHide: true, timeout }).status === 0
  } catch {
    return false
  }
}

export interface WindowsBashResolution {
  kind: 'git-bash' | 'path-bash' | 'wsl'
  cmd: string
  args: string[]
}

function findWindowsExecutables(name: 'git.exe' | 'bash.exe'): string[] {
  try {
    const result = spawnSync('where.exe', [name], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      timeout: 3_000,
    })
    if (result.status !== 0 || !result.stdout) return []

    const cwd = path.win32.resolve(process.cwd()).toLowerCase()
    return result.stdout
      .split(/\r?\n/)
      .map((candidate) => candidate.trim())
      .filter(Boolean)
      .filter((candidate) => {
        const resolved = path.win32.resolve(candidate).toLowerCase()
        const dir = path.win32.dirname(resolved)
        return dir !== cwd && !dir.startsWith(`${cwd}\\`)
      })
  } catch {
    return []
  }
}

function getKnownGitBashCandidates(): string[] {
  const roots = [
    path.win32.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git'),
    path.win32.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Git'),
    ...(process.env.LOCALAPPDATA ? [path.win32.join(process.env.LOCALAPPDATA, 'Programs', 'Git')] : []),
    ...(process.env.USERPROFILE ? [path.win32.join(process.env.USERPROFILE, 'scoop', 'apps', 'git', 'current')] : []),
  ]
  return roots.map((root) => path.win32.join(root, 'bin', 'bash.exe'))
}

function findGitBash(): string | null {
  const override = process.env.CHATBOX_GIT_BASH_PATH
  if (override && commandSucceeds(override, ['--version'])) return override

  for (const candidate of getKnownGitBashCandidates()) {
    if (commandSucceeds(candidate, ['--version'])) return candidate
  }

  for (const gitExe of findWindowsExecutables('git.exe')) {
    const gitDir = path.win32.dirname(gitExe)
    const candidates = [
      path.win32.join(gitDir, 'bash.exe'),
      path.win32.join(gitDir, '..', 'bin', 'bash.exe'),
      path.win32.join(gitDir, '..', 'usr', 'bin', 'bash.exe'),
    ]
    for (const candidate of candidates) {
      if (commandSucceeds(candidate, ['--version'])) return candidate
    }
  }

  return null
}

/** WSL can be installed without a Linux distribution, in which case it cannot run bash. */
function hasInstalledWslDistribution(): boolean {
  try {
    const result = spawnSync('wsl', ['--list', '--quiet'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      timeout: 3_000,
    })
    if (result.status !== 0 || !result.stdout?.length) return false
    // wsl.exe may emit UTF-16LE (including a BOM) when stdout is piped.
    const isUtf16Le =
      (result.stdout[0] === 0xff && result.stdout[1] === 0xfe) || (result.stdout.length > 1 && result.stdout[1] === 0)
    const output = result.stdout.toString(isUtf16Le ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '')
    return output.trim().length > 0
  } catch {
    return false
  }
}

/**
 * Resolve a POSIX shell for the `bash` code-execution language on native Windows.
 * Prefer an explicit Git Bash path so its `/c/...` path model is predictable. Preserve
 * compatibility with other PATH-provided POSIX shells, then fall back to WSL as a distinct
 * shell kind. Scripts are fed via stdin and the working directory is supplied through spawn.
 */
export function resolveWindowsBash(): WindowsBashResolution | null {
  const gitBash = findGitBash()
  if (gitBash) return { kind: 'git-bash', cmd: gitBash, args: [] }

  const bashOnPath = findWindowsExecutables('bash.exe')[0]
  if (bashOnPath && commandSucceeds(bashOnPath, ['--version'])) {
    const normalized = path.win32.normalize(bashOnPath).toLowerCase()
    const kind = /\\windows\\(?:system32|sysnative)\\bash\.exe$/.test(normalized) ? 'wsl' : 'path-bash'
    return { kind, cmd: bashOnPath, args: [] }
  }

  // Keep the old command-name fallback for POSIX shells exposed through a custom process PATH.
  if (commandSucceeds('bash', ['--version'])) return { kind: 'path-bash', cmd: 'bash', args: [] }
  if (hasInstalledWslDistribution()) return { kind: 'wsl', cmd: 'wsl', args: ['bash'] }
  return null
}
