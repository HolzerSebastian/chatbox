import { realpathSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import path from 'node:path'

/** Resolve symlinks with the same native semantics as fs.promises.realpath(). */
export function safeRealpathSync(p: string): string {
  try {
    return realpathSync.native(p)
  } catch {
    return path.normalize(p)
  }
}

function pathContains(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

const applicationRoots = new Set<string>()
export function protectApplicationPath(root: string): void {
  applicationRoots.add(path.resolve(root))
  applicationRoots.add(safeRealpathSync(root))
}
export function protectedApplicationPaths(): string[] {
  return [...applicationRoots]
}

// True when a resolved absolute path is the filesystem root, the user's home, an ancestor
// of home, or a system dir. These roots are too broad or sensitive for approval-free agent access.
export function isUnsafeResolvedPath(resolved: string): boolean {
  if (!resolved || resolved === path.parse(resolved).root) return true
  // Unlike os.homedir(), userInfo is OS-derived and cannot be redirected with HOME/USERPROFILE.
  const home = userInfo().homedir
  if (home && (resolved === home || pathContains(resolved, home))) return true
  if ([...applicationRoots].some((root) => pathContains(root, resolved) || pathContains(resolved, root))) return true
  // Permit disposable children of the OS temporary directory, never the directory
  // itself or an ancestor. Check credentials before applying this narrow exception.
  const temporaryRoots = [path.resolve(tmpdir()), safeRealpathSync(tmpdir())]
  if (temporaryRoots.some((root) => pathContains(resolved, root))) return true
  const temporaryChild = temporaryRoots.some((root) => resolved !== root && pathContains(root, resolved))
  const protectedProfileRoots = ['.ssh', '.gnupg', '.aws', '.kube', '.docker', '.config', '.codex', '.claude'].map(
    (name) => path.join(home, name)
  )
  if (protectedProfileRoots.some((root) => pathContains(root, resolved))) return true
  if (temporaryChild) return false
  if (['AppData', 'Library'].some((name) => pathContains(path.join(home, name), resolved))) return true
  if (process.platform === 'win32') {
    const windowsSystemRoots = [
      process.env.SystemRoot,
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      process.env.ProgramData,
    ]
    for (const systemRoot of windowsSystemRoots) {
      if (!systemRoot) continue
      const normalizedRoot = path.resolve(systemRoot)
      if (resolved === normalizedRoot || pathContains(normalizedRoot, resolved)) return true
    }
  }
  const systemRoots = [
    '/etc',
    '/usr',
    '/bin',
    '/sbin',
    '/var',
    '/System',
    '/Applications',
    '/Library',
    '/private',
    '/boot',
    '/dev',
    '/proc',
    '/opt',
    '/root',
  ]
  return systemRoots.some((systemRoot) => resolved === systemRoot || pathContains(systemRoot, resolved))
}
