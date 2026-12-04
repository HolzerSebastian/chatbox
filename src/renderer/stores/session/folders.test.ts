// @vitest-environment jsdom

import type { SessionFolder } from '@shared/types'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const { state, listAllSessionsMeta, getSessionHeader, openFolder } = vi.hoisted(() => ({
  state: { folders: [] as SessionFolder[] },
  listAllSessionsMeta: vi.fn(),
  getSessionHeader: vi.fn(),
  openFolder: vi.fn(),
}))

vi.mock('@/platform', () => ({ default: { type: 'desktop', openFolder } }))

vi.mock('@/app/renderer-application', () => ({
  rendererApplication: {
    sessions: {
      listAllSessionsMeta,
      getSessionHeader,
      updateSessionFolders: vi.fn((update: (folders: SessionFolder[]) => SessionFolder[] | null) => {
        state.folders = update(state.folders) ?? state.folders
        return Promise.resolve(state.folders)
      }),
    },
  },
}))

import { uiStore } from '../uiStore'
import { createSessionFolder, openSessionFolderDirectories } from './folders'

describe('openSessionFolderDirectories', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    openFolder.mockResolvedValue(undefined)
    listAllSessionsMeta.mockResolvedValue([
      { id: 'filed', folderId: 'work' },
      { id: 'unloaded', folderId: 'work' },
      { id: 'other', folderId: 'other' },
    ])
    getSessionHeader.mockImplementation(async (id: string) => ({
      header: { settings: { workingDirectories: id === 'filed' ? ['/project/', '/shared'] : ['/extra', '/shared'] } },
    }))
  })

  test('opens each distinct directory from the project and all of its chats', async () => {
    await openSessionFolderDirectories({ id: 'work', name: 'Work', workingDirectory: '/project' })
    expect(openFolder.mock.calls.map(([directory]) => directory)).toEqual(['/project', '/shared', '/extra'])
    expect(getSessionHeader.mock.calls.map(([id]) => id)).toEqual(['filed', 'unloaded'])
  })

  test('attempts all directories and reports failures', async () => {
    openFolder.mockImplementation((directory: string) =>
      directory === '/project' ? Promise.reject(new Error('Missing directory')) : Promise.resolve()
    )
    await expect(openSessionFolderDirectories({ id: 'work', name: 'Work' })).rejects.toThrow(
      'Failed to open project folders'
    )
    expect(openFolder).toHaveBeenCalledTimes(3)
  })

  test('reports projects without linked working directories', async () => {
    listAllSessionsMeta.mockResolvedValue([])
    await expect(openSessionFolderDirectories({ id: 'work', name: 'Work' })).rejects.toThrow('No working directories')
    expect(openFolder).not.toHaveBeenCalled()
  })
})

describe('createSessionFolder', () => {
  beforeEach(() => {
    state.folders = []
    uiStore.setState({ collapsedSessionFolderIds: [] })
  })

  test('creates a named project without a directory', async () => {
    const folder = await createSessionFolder('Notes')

    expect(folder).toMatchObject({ name: 'Notes' })
    expect(folder?.workingDirectory).toBeUndefined()
    expect(state.folders).toEqual([folder])
  })

  test('names a directory project after the directory when the name is empty', async () => {
    const folder = await createSessionFolder('', '/Users/me/code/chatbox/')

    expect(folder).toMatchObject({ name: 'chatbox', workingDirectory: '/Users/me/code/chatbox' })
  })

  test('returns and expands the project that already collects the directory', async () => {
    state.folders = [{ id: 'existing', name: 'Chatbox', workingDirectory: '/Users/me/code/chatbox' }]
    uiStore.setState({ collapsedSessionFolderIds: ['existing'] })

    const folder = await createSessionFolder('Other', '/Users/me/code/chatbox/')

    expect(folder?.id).toBe('existing')
    expect(state.folders).toHaveLength(1)
    expect(uiStore.getState().collapsedSessionFolderIds).toEqual([])
  })
})
