import type { SessionFolder } from '@shared/types'
import { rendererApplication } from '@/app/renderer-application'

/** Projects are durable chat folders, including projects without a source directory. */
export function getApprovalProjectId(
  session: { folderId?: string } | null | undefined,
  folders: readonly Pick<SessionFolder, 'id'>[]
): string | undefined {
  return session?.folderId && folders.some((folder) => folder.id === session.folderId) ? session.folderId : undefined
}

export async function resolveApprovalProjectId(sessionId: string): Promise<string | undefined> {
  const [read, folders] = await Promise.all([
    rendererApplication.sessions.getSessionHeader(sessionId),
    rendererApplication.sessions.listSessionFolders(),
  ])
  return getApprovalProjectId(read?.header, folders)
}
