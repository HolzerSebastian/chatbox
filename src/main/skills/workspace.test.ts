import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { discoverWorkspaceSkills } from './workspace'

describe('workspace skills', () => {
  let root: string
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'kid-workspace-skills-'))
  })
  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })
  function skill(workspace: string, convention: string, name: string) {
    const directory = path.join(workspace, convention, 'skills', name)
    mkdirSync(directory, { recursive: true })
    writeFileSync(
      path.join(directory, 'SKILL.md'),
      `---\nname: ${name}\ndescription: Workspace skill\n---\nFull instructions only on activation.`
    )
    return directory
  }
  it('discovers native conventions across multiple folders and deduplicates names and roots', () => {
    const one = path.join(root, 'one'),
      two = path.join(root, 'two')
    skill(one, '.claude', 'one-skill')
    skill(one, '.agents', 'one-skill')
    skill(two, '.agents', 'two-skill')
    const found = discoverWorkspaceSkills([one, two, one])
    expect(found.map((entry) => entry.name)).toEqual(['one-skill', 'two-skill'])
    expect(found.every((entry) => entry.workspaceDirectory)).toBe(true)
    expect(JSON.stringify(found)).not.toContain('Full instructions')
    expect(discoverWorkspaceSkills([two]).map((entry) => entry.name)).toEqual(['two-skill'])
    expect(discoverWorkspaceSkills([])).toEqual([])
    expect(discoverWorkspaceSkills([one], new Set(['one-skill']))).toEqual([])
  })
  it('rejects skill directory junctions outside the selected workspace', () => {
    const workspace = path.join(root, 'workspace')
    mkdirSync(path.join(workspace, '.agents', 'skills'), { recursive: true })
    const outside = skill(path.join(root, 'outside'), '.agents', 'outside-skill')
    symlinkSync(
      outside,
      path.join(workspace, '.agents', 'skills', 'outside-skill'),
      process.platform === 'win32' ? 'junction' : 'dir'
    )
    expect(discoverWorkspaceSkills([workspace])).toEqual([])
  })
  it('does not create missing workspace skill directories', () => {
    expect(discoverWorkspaceSkills([root])).toEqual([])
  })
})
