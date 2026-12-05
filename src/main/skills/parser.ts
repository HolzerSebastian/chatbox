import type { SkillMetadata } from '@shared/types/skills'
import fs from 'fs'
import { parseDocument } from 'yaml'
import { getLogger } from '../util'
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
export function parseSkillFile(skillMdPath: string, directoryName?: string): ParsedSkillFile | null {
  try {
    const content = fs.readFileSync(skillMdPath, 'utf-8')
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
