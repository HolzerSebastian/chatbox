import { realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { automaticTrustedAccess } from '../../shared/folder-trust'
import type { SandboxPreferences } from '../../shared/work-mode-policy'
import { getLogger } from '../util'
import { describeFileAccess } from './file-access'
import { getSandboxPreferences } from './preferences'

const log = getLogger('sandbox:trusted-folders')

export function validateTrustedFolder(folder: string): SandboxPreferences['trustedFolders'][number] {
  if (!path.isAbsolute(folder)) throw new Error(`Trusted folders must be absolute local directory paths: ${folder}`)
  const capability = describeFileAccess(folder, 'read')
  if (capability.resourceType !== 'directory')
    throw new Error(`Choose an existing directory. The selected path is missing or is a file: ${capability.path}`)
  return { path: capability.path, canonicalPath: capability.canonicalPath, allowWrites: false }
}

export function trustedFileAccess(file: string, access: 'read' | 'write'): { trusted: boolean; automatic: boolean } {
  const preferences = getSandboxPreferences()
  for (const folder of [...preferences.trustedFolders].sort(
    (a, b) => b.canonicalPath.length - a.canonicalPath.length
  )) {
    const lexical = path.relative(path.resolve(folder.path), path.resolve(file))
    if (lexical.startsWith('..') || path.isAbsolute(lexical)) continue
    // Revalidate imported settings and replacement/alias changes, before any content access.
    let checked: ReturnType<typeof validateTrustedFolder>
    try {
      checked = validateTrustedFolder(folder.path)
    } catch (error) {
      log.warn('Ignoring unavailable or protected trusted folder', error)
      continue
    }
    if (path.relative(checked.canonicalPath, folder.canonicalPath) !== '') continue
    const capability = describeFileAccess(file, access)
    const relative = path.relative(checked.canonicalPath, capability.canonicalPath)
    if ([relative, lexical].every((part) => !part.startsWith('..') && !path.isAbsolute(part))) {
      if (!statSync(realpathSync.native(folder.path)).isDirectory()) continue
      return { trusted: true, automatic: automaticTrustedAccess(capability.canonicalPath, access, folder.allowWrites) }
    }
  }
  return { trusted: false, automatic: false }
}
