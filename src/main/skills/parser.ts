import path from 'node:path'
import type { SkillMetadata } from '@shared/types/skills'
import fs from 'fs'
import { parseDocument } from 'yaml'
import { getLogger } from '../util'
import { isSameFileIdentity } from '../workspace-instructions'
import { isValidSkillName } from './validation'

const log = getLogger('skills:parser')

interface ParsedSkillFile {
  metadata: SkillMetadata
  body: string
}

/**
 * Parse a SKILL.md file, extracting frontmatter metadata and body content.
 * Returns null for malformed files (missing name or description).
 */
export function parseSkillFile(
  skillMdPath: string,
  directoryName?: string,
  workspaceRoot?: string
): ParsedSkillFile | null {
  try {
    let content: string
    if (!workspaceRoot) content = fs.readFileSync(skillMdPath, 'utf-8')
    else {
      const withinRoot = () => {
        const relative = path.relative(workspaceRoot, fs.realpathSync(skillMdPath))
        return !relative.startsWith('..') && !path.isAbsolute(relative)
      }
      const info = fs.lstatSync(skillMdPath)
      if (!info.isFile() || info.isSymbolicLink() || !withinRoot() || info.size > 256 * 1024) return null
      const handle = fs.openSync(
        skillMdPath,
        fs.constants.O_RDONLY | (process.platform === 'win32' ? 0 : fs.constants.O_NOFOLLOW)
      )
      try {
        const opened = fs.fstatSync(handle)
        if (
          !opened.isFile() ||
          !withinRoot() ||
          !isSameFileIdentity(fs.statSync(skillMdPath), opened) ||
          opened.size > 256 * 1024
        )
          return null
        const bytes = new Uint8Array(256 * 1024 + 1)
        let length = 0
        while (length < bytes.length) {
          const read = fs.readSync(handle, bytes, length, bytes.length - length, length)
          if (!read) break
          length += read
        }
        if (length > 256 * 1024 || !withinRoot() || !isSameFileIdentity(fs.statSync(skillMdPath), opened)) return null
        content = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length))
      } finally {
        fs.closeSync(handle)
      }
    }
    // Skill metadata is data. Never let a frontmatter language choose an executable parser.
    const normalized = content.replace(/^\uFEFF/, '')
    const match = normalized.match(/^---[ \t]*(?:yaml|yml)?[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)
    if (!match) return null
    const document = parseDocument(match[1], { schema: 'core', strict: true, uniqueKeys: true })
    if (document.errors.length || document.warnings.length) return null
    const parsedData: unknown = document.toJS({ maxAliasCount: 100 })
    if (!parsedData || typeof parsedData !== 'object' || Array.isArray(parsedData)) return null
    const data = parsedData as Record<string, unknown>
    const body = normalized.slice(match[0].length)

    if (!data.name || typeof data.name !== 'string') {
      log.warn(`Skill file missing or invalid 'name' field: ${skillMdPath}`)
      return null
    }
    if (!data.description || typeof data.description !== 'string') {
      log.warn(`Skill file missing or invalid 'description' field: ${skillMdPath}`)
      return null
    }

    let skillName = data.name as string
    const skillDescription = data.description as string

    if (directoryName && skillName !== directoryName) {
      if (!isValidSkillName(directoryName)) {
        log.warn(
          `Skill directory name has invalid format (must be lowercase alphanumeric + hyphens, 1-64 chars): ` +
            `${skillMdPath}`
        )
        return null
      }
      log.warn(
        `Skill name "${skillName}" doesn't match directory name "${directoryName}" in ${skillMdPath}. ` +
          'Using directory name.'
      )
      skillName = directoryName
    }

    if (!isValidSkillName(skillName)) {
      log.warn(
        `Skill file has invalid name format (must be lowercase alphanumeric + hyphens, 1-64 chars): ${skillMdPath}`
      )
      return null
    }

    if (skillDescription.length > 1024) {
      log.warn(`Skill file description exceeds 1024 characters: ${skillMdPath}`)
      return null
    }

    const metadata: SkillMetadata = {
      name: skillName,
      description: skillDescription,
    }

    if (data.license && typeof data.license === 'string') {
      metadata.license = data.license as string
    }
    const isValidCompatibility = typeof data.compatibility === 'string' && data.compatibility.length <= 500
    if (isValidCompatibility) {
      metadata.compatibility = data.compatibility as string
    }
    if (data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata)) {
      const filtered: Record<string, string> = {}
      for (const [key, value] of Object.entries(data.metadata as Record<string, unknown>)) {
        if (typeof value === 'string') {
          filtered[key] = value
        } else if (typeof value === 'number' || typeof value === 'boolean') {
          filtered[key] = String(value)
        }
      }
      if (Object.keys(filtered).length > 0) {
        metadata.metadata = filtered
      }
    }
    if (Array.isArray(data.allowedTools)) {
      metadata.allowedTools = data.allowedTools.filter((t: unknown) => typeof t === 'string')
    }

    return { metadata, body: body.trim() }
  } catch (error) {
    log.error(`Failed to parse skill file: ${skillMdPath}`, error)
    return null
  }
}
