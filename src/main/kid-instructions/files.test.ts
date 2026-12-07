import * as fileApi from 'node:fs/promises'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INSTRUCTION_MAX_BYTES, InstructionFiles } from './files'
import { USER_AGENTS_TEMPLATE } from './template'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return { ...actual, lstat: vi.fn(actual.lstat) }
})

describe('fixed-path instruction files', () => {
  let root: string
  let files: InstructionFiles
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'kid-instructions-'))
    files = new InstructionFiles(path.join(root, 'xyz.chatboxapp.ce'), path.join(root, 'programData'))
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await rm(root, { recursive: true, force: true })
  })
  const globalFile = async (content: string) => {
    await mkdir(path.dirname(files.administratorPath!), { recursive: true })
    await writeFile(files.administratorPath!, content, 'utf8')
  }

  it('initialises a missing personal file with the supplied personal contract', async () => {
    const personal = await files.personal()
    expect(personal.content).toBe(USER_AGENTS_TEMPLATE)
    expect(personal.content).toContain('## Working Style')
    expect(personal.directory).toBe(path.join(root, 'xyz.chatboxapp.ce'))
    expect(files.administratorPath).toBe(path.join(root, 'programData', 'KidChat', 'AGENTS.md'))
  })
  it.each(['', '# Existing instructions\nAntworten auf Deutsch. 中文 🙂'])(
    'preserves an existing personal file including an empty file: %s',
    async (content) => {
      await mkdir(files.personalDirectory)
      await writeFile(files.personalPath, content)
      expect((await files.personal()).content).toBe(content)
      expect((await files.personal()).content).toBe(content)
    }
  )
  it('handles missing administrator policy without creating it', async () => {
    expect((await files.persistent()).administrator).toBeNull()
    await expect(readFile(files.administratorPath!)).rejects.toMatchObject({ code: 'ENOENT' })
  })
  it('loads policy and live external changes on successive requests', async () => {
    await globalFile('Never disclose confidential data.')
    expect((await files.persistent()).administrator).toBe('Never disclose confidential data.')
    await globalFile('Updated centrally.')
    await writeFile(files.personalPath, 'Updated personally.')
    expect(await files.persistent()).toEqual({ administrator: 'Updated centrally.', personal: 'Updated personally.' })
  })
  it('blocks an unreadable existing administrator file and records no contents', async () => {
    await globalFile('CORPORATE SECRET CONTENT')
    const original = (await vi.importActual<typeof fileApi>('node:fs/promises')).lstat
    vi.spyOn(fileApi, 'lstat').mockImplementation(async (...args: Parameters<typeof fileApi.lstat>) => {
      if (args[0] === files.administratorPath) throw Object.assign(new Error('access denied'), { code: 'EACCES' })
      return original(...args)
    })
    await expect(files.persistent()).rejects.toThrow('Mandatory administrator AGENTS.md could not be read')
    const log = await readFile(path.join(files.personalDirectory, 'instruction-errors.log'), 'utf8')
    expect(log).toContain('administrator-instructions-read-failed')
    expect(log).not.toContain('CORPORATE SECRET')
  })
  it('never truncates an oversized administrator file', async () => {
    await globalFile('x'.repeat(INSTRUCTION_MAX_BYTES + 1))
    await expect(files.persistent()).rejects.toThrow('Mandatory administrator')
  })
  it('saves complete UTF-8 Markdown and rejects stale edits without data loss', async () => {
    const first = await files.personal()
    const saved = await files.save('# Persönlich\n中文 🙂\n', first.revision)
    expect(saved.success).toBe(true)
    const next = await files.personal()
    expect(next.content).toBe('# Persönlich\n中文 🙂\n')
    await writeFile(files.personalPath, 'External editor change')
    expect(await files.save('Unsaved UI draft', next.revision)).toEqual({ success: false, conflict: true })
    expect(await readFile(files.personalPath, 'utf8')).toBe('External editor change')
  })
  it('serialises simultaneous UI saves with revision checks', async () => {
    const first = await files.personal()
    const results = await Promise.all([files.save('One', first.revision), files.save('Two', first.revision)])
    expect(results.map((result) => result.success)).toEqual([true, false])
  })
  it('rejects redirected personal configuration directories', async () => {
    const outside = path.join(root, 'outside')
    await mkdir(outside)
    await symlink(outside, files.personalDirectory, process.platform === 'win32' ? 'junction' : 'dir')
    await expect(files.personal()).rejects.toThrow('Unsafe instruction directory')
  })
  it('rejects nonabsolute directory configuration', () => {
    expect(() => new InstructionFiles('../appData', root)).toThrow('Invalid userData')
    expect(() => new InstructionFiles(root, undefined, 'win32')).toThrow('ProgramData')
  })
})
