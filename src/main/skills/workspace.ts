import fs from 'node:fs'
import path from 'node:path'
import type { SkillInfo } from '../../shared/types/skills'
import { WORKSPACE_INSTRUCTIONS_MAX_DIRECTORIES } from '../../shared/types/workspace-instructions'
import { isUnsafeResolvedPath } from '../sandbox/path-safety'
import { discoverExternalAgentSkills } from './discovery'

/** Same .claude/skills and .agents/skills conventions as native user discovery. No directory creation. */
export function discoverWorkspaceSkills(directories: string[], claimedNames = new Set<string>()): SkillInfo[] {
  if (!Array.isArray(directories) || directories.some((directory) => typeof directory !== 'string'))
    throw new Error('Invalid workspace directories')
  const skills: SkillInfo[] = []
  const roots = new Set<string>()
  for (const directory of directories.slice(0, WORKSPACE_INSTRUCTIONS_MAX_DIRECTORIES)) {
    try {
      if (!path.isAbsolute(directory)) continue
      const root = fs.realpathSync(directory)
      if (isUnsafeResolvedPath(directory) || isUnsafeResolvedPath(root) || !fs.statSync(root).isDirectory()) continue
      const key = process.platform === 'win32' ? root.toLowerCase() : root
      if (roots.has(key)) continue
      roots.add(key)
      for (const convention of ['.claude', '.agents']) {
        const found = discoverExternalAgentSkills(
          path.join(root, convention, 'skills'),
          claimedNames,
          convention === '.claude' ? 'claude-code' : 'agents',
          root
        )
        for (const skill of found) {
          if (claimedNames.has(skill.name)) continue
          claimedNames.add(skill.name)
          skills.push({ ...skill, workspaceDirectory: root })
        }
      }
    } catch {
      /* Invalid/inaccessible workspace sources are best-effort, like native discovery. */
    }
  }
  return skills
}
