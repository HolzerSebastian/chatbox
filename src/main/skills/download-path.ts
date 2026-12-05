import path from 'node:path'

export class UnsafeSkillDownloadPathError extends Error {}

/** Remote Git paths are POSIX paths; Windows separators, drives and devices are not filenames. */
export function resolveSkillDownloadPath(root: string, relativePath: string): string {
  const parts = relativePath.split('/')
  if (
    !relativePath ||
    /[\\:<>"|?*]/.test(relativePath) ||
    relativePath.includes('\0') ||
    parts.some(
      (part) =>
        !part ||
        part === '.' ||
        part === '..' ||
        /[. ]$/.test(part) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)
    )
  ) {
    throw new UnsafeSkillDownloadPathError('Unsafe path in downloaded skill')
  }
  const target = path.resolve(root, ...parts)
  const relative = path.relative(path.resolve(root), target)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
    throw new UnsafeSkillDownloadPathError('Downloaded skill escapes its directory')
  return target
}
