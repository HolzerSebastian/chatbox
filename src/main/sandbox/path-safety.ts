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
  return unsafeResolvedPathReason(resolved) !== undefined
}

export function unsafeResolvedPathReason(resolved: string): string | undefined {
  if (!resolved || resolved === path.parse(resolved).root)
    return 'A filesystem or drive root is too broad. Choose a specific subfolder.'
  // Unlike os.homedir(), userInfo is OS-derived and cannot be redirected with HOME/USERPROFILE.
  const home = userInfo().homedir
  if (home && (resolved === home || pathContains(resolved, home)))
    return 'The entire user home directory or its ancestor is too broad. Choose a specific subfolder.'
  if ([...applicationRoots].some((root) => pathContains(root, resolved) || pathContains(resolved, root)))
    return 'This folder contains, or is inside, protected application storage.'
  // Permit disposable children of the OS temporary directory, never the directory
  // itself or an ancestor. Check credentials before applying this narrow exception.
  const temporaryRoots = [path.resolve(tmpdir()), safeRealpathSync(tmpdir())]
  if (temporaryRoots.some((root) => pathContains(resolved, root)))
    return 'The host temporary directory or its ancestor is too broad. Choose a disposable subfolder.'
  const temporaryChild = temporaryRoots.some((root) => resolved !== root && pathContains(root, resolved))
  const protectedProfileRoots = ['.ssh', '.gnupg', '.aws', '.kube', '.docker', '.config', '.codex', '.claude'].map(
    (name) => path.join(home, name)
  )
  if (protectedProfileRoots.some((root) => pathContains(root, resolved)))
    return 'This folder contains protected credentials or agent configuration.'
  if (temporaryChild) return undefined
  if (['AppData', 'Library'].some((name) => pathContains(path.join(home, name), resolved)))
    return 'This folder is inside protected user application data.'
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
      if (resolved === normalizedRoot || pathContains(normalizedRoot, resolved))
        return `This folder is inside the protected Windows system directory ${normalizedRoot}.`
    }
    // POSIX roots resolve against the current drive on Windows: /dev would
    // incorrectly protect ordinary projects under C:\dev.
    return undefined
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
  const systemRoot = systemRoots.find((root) => resolved === root || pathContains(root, resolved))
  return systemRoot ? `This folder is inside the protected system directory ${systemRoot}.` : undefined
}
