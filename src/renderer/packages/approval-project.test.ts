import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  session: undefined as { folderId?: string } | undefined,
  folders: [] as { id: string }[],
}))
vi.mock('@/app/renderer-application', () => ({
  rendererApplication: {
    sessions: {
      listSessionFolders: async () => state.folders,
      getSessionHeader: async () => (state.session ? { header: state.session } : null),
    },
  },
}))

import { getApprovalProjectId, resolveApprovalProjectId } from './approval-project'

beforeEach(() => {
  state.session = undefined
  state.folders = []
})
describe('approval project identity', () => {
  it('uses the durable folder ID, including projects without a source directory', () => {
    expect(getApprovalProjectId({ folderId: 'project-a' }, [{ id: 'project-a' }])).toBe('project-a')
    expect(getApprovalProjectId({ folderId: 'deleted-project' }, [{ id: 'project-a' }])).toBeUndefined()
    expect(getApprovalProjectId({}, [{ id: 'project-a' }])).toBeUndefined()
  })
  it('refreshes membership when a chat is moved or its project is deleted', async () => {
    state.folders = [{ id: 'project-a' }, { id: 'project-b' }]
    state.session = { folderId: 'project-a' }
    expect(await resolveApprovalProjectId('chat')).toBe('project-a')
    state.session = { folderId: 'project-b' }
    expect(await resolveApprovalProjectId('chat')).toBe('project-b')
    state.folders = []
    expect(await resolveApprovalProjectId('chat')).toBeUndefined()
  })
})
