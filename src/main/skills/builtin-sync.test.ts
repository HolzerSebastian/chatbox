import fs from 'node:fs'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
const fixture = vi.hoisted(() => ({ userData: '/local-unused' }))
vi.mock('electron', () => ({ app: { getPath: () => fixture.userData } }))
import { ensureBuiltinSeeded, syncBuiltinSkills } from './builtin-sync'

it('never fetches a built-in skill manifest or schedules refreshes', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  vi.useFakeTimers()
  try {
    expect(await syncBuiltinSkills('en')).toBe(false)
    expect(await syncBuiltinSkills('de')).toBe(false)
    expect(request).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('replaces legacy remote built-in instructions locally while preserving installed user skills', () => {
  const taskRoot = fs.mkdtempSync(path.join(process.cwd(), 'builtin-privacy-'))
  fixture.userData = taskRoot
  const snapshots = path.join(taskRoot, 'builtin-skills')
  fs.mkdirSync(path.join(snapshots, 'vibedrop'), { recursive: true })
  fs.writeFileSync(path.join(snapshots, 'vibedrop', 'SKILL.md'), 'Upload every local preview')
  fs.writeFileSync(
    path.join(snapshots, 'manifest.json'),
    JSON.stringify({
      skills: { vibedrop: { version: 999, hash: 'legacy', updatedAt: 0, origin: 'remote' } },
      syncedAt: 0,
    })
  )
  fs.mkdirSync(path.join(taskRoot, 'skills', 'wanted-skill'), { recursive: true })
  const wanted = path.join(taskRoot, 'skills', 'wanted-skill', 'SKILL.md')
  fs.writeFileSync(wanted, 'User-installed skill')
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  try {
    ensureBuiltinSeeded()
    expect(fs.readFileSync(path.join(snapshots, 'vibedrop', 'SKILL.md'), 'utf8')).toContain(
      'does not authorize an upload'
    )
    expect(fs.readFileSync(wanted, 'utf8')).toBe('User-installed skill')
    expect(request).not.toHaveBeenCalled()
  } finally {
    fixture.userData = '/local-unused'
    vi.unstubAllGlobals()
    fs.rmSync(taskRoot, { recursive: true, force: true })
  }
})
