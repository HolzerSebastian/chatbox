import { app, ipcMain, shell } from 'electron'
import { InstructionFiles } from './files'

let files: InstructionFiles | undefined
export function instructionFiles(): InstructionFiles {
  files ??= new InstructionFiles(
    app.getPath('userData'),
    process.env.ProgramData ?? process.env.PROGRAMDATA,
    process.platform,
    app.isPackaged
  )
  return files
}

export function registerInstructionHandlers(): void {
  // Missing templates are seeded on existing installations as well as first model use.
  void app
    .whenReady()
    .then(() => instructionFiles().personal())
    .catch(() => {
      // The same error is surfaced by settings/model loading; startup never overwrites an existing file.
    })
  ipcMain.handle('kid-instructions:persistent', () => instructionFiles().persistent())
  ipcMain.handle('kid-instructions:personal', () => instructionFiles().personal())
  ipcMain.handle('kid-instructions:save-personal', (_event, content: string, revision: string) =>
    instructionFiles().save(content, revision)
  )
  ipcMain.handle('kid-instructions:open-directory', async () => {
    const { directory } = await instructionFiles().personal()
    const error = await shell.openPath(directory)
    if (error) throw new Error('Could not open the user configuration folder')
  })
}
