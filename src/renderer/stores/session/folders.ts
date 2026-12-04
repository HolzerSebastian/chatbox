import { directoryFolderName, findDirectoryFolder, normalizeWorkingDirectory } from '@chatbox/core/application/session'
import type { SessionFolder } from '@shared/types'
import { v4 as uuidv4 } from 'uuid'
import { rendererApplication } from '@/app/renderer-application'
import platform from '@/platform'
import { uiStore } from '../uiStore'

/** Includes directories of all filed chats, even those outside the sidebar's loaded page. */
export async function openSessionFolderDirectories(folder: SessionFolder): Promise<void> {
  const openFolder = platform.openFolder?.bind(platform)
  if (!openFolder) throw new Error('Opening project folders is not supported on this platform')
  const sessions = await rendererApplication.sessions.listAllSessionsMeta()
  const headers = await Promise.all(
    sessions
      .filter((session) => session.folderId === folder.id)
      .map((session) => rendererApplication.sessions.getSessionHeader(session.id))
  )
  const directories = new Set(
    [
      ...(folder.workingDirectory ? [folder.workingDirectory] : []),
      ...headers.flatMap((read) => read?.header.settings?.workingDirectories ?? []),
    ]
      .map(normalizeWorkingDirectory)
      .filter(Boolean)
  )
  if (directories.size === 0) throw new Error('No working directories are linked to this project')
  const results = await Promise.allSettled([...directories].map((directory) => openFolder(directory)))
  const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
  if (failures.length > 0)
    throw new AggregateError(
      failures.map((failure) => failure.reason),
      'Failed to open project folders'
    )
}

/**
 * Creates a project. With `workingDirectory`, Work Mode chats in that directory
 * are filed into it, an empty `name` falls back to the directory's name, and a
 * project that already collects the directory is returned instead of a new one.
 */
export async function createSessionFolder(name: string, workingDirectory?: string): Promise<SessionFolder | null> {
  const directory = workingDirectory ? normalizeWorkingDirectory(workingDirectory) : undefined
  const id = uuidv4()
  const folders = await rendererApplication.sessions.updateSessionFolders((current) => {
    if (findDirectoryFolder(current, directory)) return null
    const folderName = name || (directory ? directoryFolderName(directory, current) : '')
    if (!folderName) return null
    return [...current, { id, name: folderName, ...(directory ? { workingDirectory: directory } : {}) }]
  })
  const folder = findDirectoryFolder(folders, directory) ?? folders.find((item) => item.id === id) ?? null
  if (folder) uiStore.getState().setSessionFolderCollapsed(folder.id, false)
  return folder
}

export async function renameSessionFolder(folderId: string, name: string): Promise<void> {
  await rendererApplication.sessions.updateSessionFolders((folders) =>
    folders.map((folder) => (folder.id === folderId ? { ...folder, name } : folder))
  )
}

/** Removes the folder; its sessions are listed as unfiled again. */
export async function deleteSessionFolder(folderId: string): Promise<void> {
  await rendererApplication.sessions.updateSessionFolders((folders) =>
    folders.filter((folder) => folder.id !== folderId)
  )
  uiStore.getState().setSessionFolderCollapsed(folderId, false)
}

/**
 * Files a session into `folderId` (or unfiles it with `undefined`) and expands
 * the target folder so the moved session stays visible.
 */
export async function moveSessionToFolder(sessionId: string, folderId: string | undefined): Promise<void> {
  await rendererApplication.sessions.moveSessionToFolder(sessionId, folderId)
  if (folderId) uiStore.getState().setSessionFolderCollapsed(folderId, false)
}
