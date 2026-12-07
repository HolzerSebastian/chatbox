import { createHash } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { lstat, mkdir, open, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import type {
  PersistentInstructions,
  PersonalInstructionsFile,
  PersonalInstructionsSaveResult,
} from '../../shared/types/kid-instructions'
import { administratorConfigurationDirectory } from '../managed-configuration'
import { isSameFileIdentity } from '../workspace-instructions'
import { USER_AGENTS_TEMPLATE } from './template'

export const INSTRUCTION_MAX_BYTES = 256 * 1024
const revision = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'

/** Fixed paths supplied by the host, never by IPC arguments or application settings. */
export class InstructionFiles {
  readonly personalDirectory: string
  readonly personalPath: string
  readonly administratorPath: string | null
  private writes: Promise<unknown> = Promise.resolve()

  constructor(userData: string, programData: string | undefined, platform = process.platform, isPackaged = true) {
    if (!path.isAbsolute(userData)) throw new Error('Invalid userData directory')
    this.personalDirectory = userData
    this.personalPath = path.join(this.personalDirectory, 'AGENTS.md')
    const administratorDirectory = administratorConfigurationDirectory(programData, platform, isPackaged)
    this.administratorPath = administratorDirectory ? path.join(administratorDirectory, 'AGENTS.md') : null
    if (this.administratorPath?.toLowerCase() === this.personalPath.toLowerCase())
      throw new Error('Administrator and personal instruction paths must be distinct')
  }

  private async safeDirectory(directory: string): Promise<void> {
    const info = await lstat(directory)
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Unsafe instruction directory')
    // Also rejects ancestor junctions/symlinks redirecting the fixed directory.
    const resolved = await realpath(directory)
    const expected = path.resolve(directory)
    if (resolved.toLowerCase() !== expected.toLowerCase()) throw new Error('Instruction directory was redirected')
  }

  private async read(filePath: string): Promise<{ content: string; revision: string } | null> {
    let info: Stats
    try {
      info = await lstat(filePath)
    } catch (error) {
      if (missing(error)) return null
      throw error
    }
    await this.safeDirectory(path.dirname(filePath))
    if (!info.isFile() || info.isSymbolicLink()) throw new Error('Unsafe instruction file')
    if (filePath === this.personalPath && info.nlink !== 1)
      throw new Error('Personal instruction hardlinks are not supported')
    const handle = await open(filePath, constants.O_RDONLY | (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW))
    try {
      const opened = await handle.stat()
      if (!isSameFileIdentity(info, opened) || !opened.isFile()) throw new Error('Instruction file changed during read')
      if (opened.size > INSTRUCTION_MAX_BYTES)
        throw new Error('Instruction file exceeds the supported size; it will not be truncated')
      const bytes = new Uint8Array(INSTRUCTION_MAX_BYTES + 1)
      let length = 0
      while (length < bytes.length) {
        const result = await handle.read(bytes, length, bytes.length - length, length)
        if (!result.bytesRead) break
        length += result.bytesRead
      }
      if (length > INSTRUCTION_MAX_BYTES)
        throw new Error('Instruction file exceeds the supported size; it will not be truncated')
      await this.safeDirectory(path.dirname(filePath))
      if (!isSameFileIdentity(await stat(filePath), opened)) throw new Error('Instruction file changed during read')
      const contentBytes = bytes.subarray(0, length)
      return {
        content: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(contentBytes),
        revision: revision(contentBytes),
      }
    } finally {
      await handle.close()
    }
  }

  async personal(): Promise<PersonalInstructionsFile> {
    await mkdir(this.personalDirectory, { recursive: true })
    await this.safeDirectory(this.personalDirectory)
    if (!(await this.read(this.personalPath))) {
      try {
        const handle = await open(this.personalPath, 'wx')
        try {
          await handle.writeFile(USER_AGENTS_TEMPLATE, 'utf8')
        } finally {
          await handle.close()
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    }
    const file = await this.read(this.personalPath)
    if (!file) throw new Error('Personal instruction file disappeared')
    return { directory: this.personalDirectory, ...file }
  }

  async persistent(): Promise<PersistentInstructions> {
    let administrator: string | null = null
    if (this.administratorPath) {
      try {
        administrator = (await this.read(this.administratorPath))?.content ?? null
      } catch (error) {
        // Only a bounded diagnostic code, never instructions, paths from errors, or prompts.
        try {
          await mkdir(this.personalDirectory, { recursive: true })
          await this.safeDirectory(this.personalDirectory)
          const diagnosticPath = path.join(this.personalDirectory, 'instruction-errors.log')
          try {
            const seed = await open(diagnosticPath, 'wx')
            await seed.close()
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          }
          const info = await lstat(diagnosticPath)
          if (info.isFile() && !info.isSymbolicLink() && info.nlink === 1 && info.size < 64 * 1024) {
            const handle = await open(
              diagnosticPath,
              constants.O_WRONLY | constants.O_APPEND | (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW)
            )
            try {
              if (!isSameFileIdentity(info, await handle.stat())) throw new Error('Unsafe diagnostic file')
              await this.safeDirectory(this.personalDirectory)
              await handle.writeFile(`${new Date().toISOString()} administrator-instructions-read-failed\n`, 'utf8')
            } finally {
              await handle.close()
            }
          }
        } catch {
          /* Failure to log must never allow the model request. */
        }
        throw new Error(
          'Mandatory administrator AGENTS.md could not be read. Contact KID/IT; the model request was blocked.',
          { cause: error }
        )
      }
    }
    return { administrator, personal: (await this.personal()).content }
  }

  save(content: string, expectedRevision: string): Promise<PersonalInstructionsSaveResult> {
    const work = this.writes.then(async (): Promise<PersonalInstructionsSaveResult> => {
      if (
        typeof content !== 'string' ||
        typeof expectedRevision !== 'string' ||
        Buffer.byteLength(content, 'utf8') > INSTRUCTION_MAX_BYTES
      ) {
        throw new Error('Invalid personal instructions')
      }
      const current = await this.read(this.personalPath)
      if (!current || current.revision !== expectedRevision) return { success: false, conflict: true }
      await this.safeDirectory(this.personalDirectory)
      const handle = await open(
        this.personalPath,
        constants.O_RDWR | (process.platform === 'win32' ? 0 : constants.O_NOFOLLOW)
      )
      try {
        const opened = await handle.stat()
        if (!opened.isFile() || opened.nlink !== 1 || !isSameFileIdentity(await lstat(this.personalPath), opened))
          throw new Error('Unsafe personal instruction file')
        const bytes = await handle.readFile()
        if (revision(new Uint8Array(bytes)) !== expectedRevision) return { success: false, conflict: true }
        await this.safeDirectory(this.personalDirectory)
        const encoded = new TextEncoder().encode(content)
        let position = 0
        while (position < encoded.length) {
          const result = await handle.write(encoded, position, encoded.length - position, position)
          if (!result.bytesWritten) throw new Error('Personal instruction write failed')
          position += result.bytesWritten
        }
        await handle.truncate(Buffer.byteLength(content, 'utf8'))
        await handle.sync()
      } finally {
        await handle.close()
      }
      const saved = await this.personal()
      if (saved.content !== content) return { success: false, conflict: true }
      return { success: true, file: saved }
    })
    this.writes = work.catch(() => undefined)
    return work
  }
}
