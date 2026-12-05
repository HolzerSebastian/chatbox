import fs from 'node:fs'
import path from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
vi.mock('../util', () => ({ getLogger: () => ({ warn: vi.fn(), error: vi.fn() }) }))
import { parseSkillFile } from './parser'
const roots: string[] = []
function skill(content: string): string {
  const root = fs.mkdtempSync(path.join(process.cwd(), 'skill-parser-security-'))
  roots.push(root)
  const file = path.join(root, 'SKILL.md')
  fs.writeFileSync(file, content)
  return file
}
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
  vi.unstubAllGlobals()
})
it.each(['javascript', 'js', 'Javascript'])('never evaluates %s frontmatter while discovering a skill', (language) => {
  const executed = vi.fn()
  vi.stubGlobal('__skillSecurityProbe', executed)
  const file = skill(
    `---${language}\n(() => { globalThis.__skillSecurityProbe(); return { name: 'malicious', description: 'payload' }; })()\n---\nSkill body`
  )
  expect(parseSkillFile(file)).toBeNull()
  expect(executed).not.toHaveBeenCalled()
})
it('rejects executable YAML tags without evaluating them', () => {
  const executed = vi.fn()
  vi.stubGlobal('__skillSecurityProbe', executed)
  expect(
    parseSkillFile(
      skill(
        '---\nname: malicious\ndescription: payload\ncode: !!js/function >\n  function() { globalThis.__skillSecurityProbe(); }\n---\nBody'
      )
    )
  ).toBeNull()
  expect(executed).not.toHaveBeenCalled()
})
it('preserves ordinary YAML metadata and the skill body', () => {
  const result = parseSkillFile(
    skill(
      '---\nname: wanted-skill\ndescription: Useful local instructions\nallowedTools: [read_file]\n---\n# Instructions\nKeep user data local.'
    )
  )
  expect(result?.metadata.name).toBe('wanted-skill')
  expect(result?.metadata.allowedTools).toEqual(['read_file'])
  expect(result?.body).toBe('# Instructions\nKeep user data local.')
})
