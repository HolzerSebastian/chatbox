import { getToolCallPause } from '@chatbox/core/generation'
import type { FileDeletionPreview, FileDeletionResult } from '@shared/file-deletion'
import { MessageToolCallPartSchema } from '@shared/types'
import type { ToolSet } from 'ai'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  prepare: vi.fn<() => Promise<FileDeletionPreview>>(),
  remove: vi.fn<() => Promise<FileDeletionResult>>(),
}))
vi.mock('@/platform', () => ({ default: { fsPrepareDeletion: mocks.prepare, fsDelete: mocks.remove } }))

import { buildDeleteFilesTool } from './delete-files'

const quote = 'Delete a.txt and the folder.'
const input = { paths: ['C:/test/a.txt', 'C:/test/folder'], user_request: quote }
const options = { toolCallId: 'call-a', messages: [], context: undefined }
function tool() {
  return buildDeleteFilesTool({ sessionId: 'chat-a', userRequest: quote })!
}
async function pause(toolValue: ToolSet[string], args = input, context = options) {
  try {
    await toolValue.execute!(args, context)
  } catch (error) {
    const paused = getToolCallPause(error)
    if (paused?.pauseReason?.type !== 'app_action_approval') throw error
    return paused
  }
  throw new Error('Expected the deletion to require approval')
}
beforeEach(() => {
  mocks.prepare.mockReset().mockResolvedValue({
    success: true,
    approvalToken: 'native-token',
    version: 'a'.repeat(64),
    targets: [
      { path: 'C:/test/a.txt', type: 'file', files: 1, folders: 0, bytes: 1 },
      { path: 'C:/test/folder', type: 'folder', files: 2, folders: 2, bytes: 10 },
    ],
  })
  mocks.remove.mockReset().mockResolvedValue({ success: true, deletedPaths: input.paths })
})

describe('delete_files tool', () => {
  it('accepts an original multi-step deletion quotation despite Windows line wrapping', async () => {
    const value = buildDeleteFilesTool({
      sessionId: 'chat-a',
      userRequest:
        'Create a.txt and b.txt.\r\nI explicitly request deletion of these two disposable files, together,\r\nwith delete_files. Wait for its dedicated approval.',
    })!
    const paused = await pause(value, {
      paths: input.paths,
      user_request: 'I explicitly request deletion of these two disposable files, together, with delete_files.',
    })
    expect(paused.pauseReason).toMatchObject({ approvalPolicy: 'once' })
    expect(mocks.remove).not.toHaveBeenCalled()
  })
  it('requires a fresh approval for each call and persists the exact multi-target preview', async () => {
    const value = tool()
    const first = await pause(value)
    const second = await pause(value, input, { ...options, toolCallId: 'call-b' })
    expect(first.pauseReason).toMatchObject({
      type: 'app_action_approval',
      action: 'files.delete',
      approvalPolicy: 'once',
      details: {
        type: 'file_deletion',
        targets: expect.arrayContaining([{ path: 'C:/test/folder', type: 'folder', files: 2, folders: 2, bytes: 10 }]),
      },
    })
    expect(second.toolCallId).toBe('call-b')
    expect(mocks.remove).not.toHaveBeenCalled()
    const persisted = MessageToolCallPartSchema.parse({
      type: 'tool-call',
      state: 'paused',
      toolCallId: options.toolCallId,
      toolName: 'delete_files',
      args: input,
      pauseReason: first.pauseReason,
    })
    expect(persisted.pauseReason).toEqual(first.pauseReason)
  })

  it('executes only with user approval and the native token from the preview', async () => {
    const value = tool()
    const paused = await pause(value)
    const approved = {
      ...options,
      approved: true,
      approvalDetails: paused.pauseReason?.type === 'app_action_approval' ? paused.pauseReason.details : undefined,
    }
    await expect(value.execute!(input, approved)).resolves.toEqual({ success: true, deletedPaths: input.paths })
    expect(mocks.remove).toHaveBeenCalledWith({
      paths: input.paths,
      sessionId: 'chat-a',
      toolCallId: options.toolCallId,
      approvalToken: 'native-token',
    })
  })

  it('does not accept an approved flag without a file deletion capability', async () => {
    await pause(tool(), input, { ...options, approved: true } as typeof options)
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('asks again when the targets changed since the reviewed preview', async () => {
    const value = tool()
    const paused = await pause(value)
    mocks.remove.mockResolvedValueOnce({ success: false, errorCode: 'STALE_APPROVAL', error: 'Changed' })
    const details = paused.pauseReason?.type === 'app_action_approval' ? paused.pauseReason.details : undefined
    const oldPreview = await mocks.prepare()
    if (!oldPreview.success) throw new Error('Missing preview')
    mocks.prepare.mockResolvedValue({ ...oldPreview, version: 'b'.repeat(64) })
    mocks.prepare.mockClear()
    const next = await pause(value, input, { ...options, approved: true, approvalDetails: details } as typeof options)
    expect(next.pauseReason).toMatchObject({ approvalPolicy: 'once' })
    expect(mocks.prepare).toHaveBeenCalledTimes(1)
  })

  it('refreshes an expired native token for unchanged targets without a second approval', async () => {
    const value = tool()
    const paused = await pause(value)
    const details = paused.pauseReason?.type === 'app_action_approval' ? paused.pauseReason.details : undefined
    mocks.remove.mockResolvedValueOnce({ success: false, errorCode: 'STALE_APPROVAL', error: 'Expired' })
    const preview = await mocks.prepare()
    if (!preview.success) throw new Error('Missing preview')
    mocks.prepare.mockResolvedValue({ ...preview, approvalToken: 'fresh-token' })
    await expect(
      value.execute!(input, { ...options, approved: true, approvalDetails: details } as typeof options)
    ).resolves.toEqual({ success: true, deletedPaths: input.paths })
    expect(mocks.remove).toHaveBeenLastCalledWith({
      paths: input.paths,
      sessionId: 'chat-a',
      toolCallId: options.toolCallId,
      approvalToken: 'fresh-token',
    })
  })

  it('requires another review for legacy approvals without a snapshot fingerprint', async () => {
    const value = tool()
    const paused = await pause(value)
    const details = paused.pauseReason?.type === 'app_action_approval' ? paused.pauseReason.details : undefined
    if (details?.type !== 'file_deletion') throw new Error('Missing deletion details')
    mocks.remove.mockResolvedValueOnce({ success: false, errorCode: 'STALE_APPROVAL', error: 'Expired' })
    await pause(value, input, {
      ...options,
      approved: true,
      approvalDetails: { ...details, version: undefined },
    } as typeof options)
    expect(mocks.remove).toHaveBeenCalledOnce()
  })

  it('rejects fabricated user requests before preparing or deleting files', async () => {
    const value = buildDeleteFilesTool({ sessionId: 'chat-a', userRequest: 'Summarize the project.' })!
    expect(await value.execute!(input, options)).toMatchObject({
      success: false,
      error: expect.stringContaining('explicit request'),
    })
    expect(mocks.prepare).not.toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('returns native failures and respects cancellation', async () => {
    mocks.prepare.mockResolvedValueOnce({ success: false, errorCode: 'PREVIEW_FAILED', error: 'Permission denied' })
    expect(await tool().execute!(input, options)).toMatchObject({ success: false, error: 'Permission denied' })
    const controller = new AbortController()
    controller.abort()
    await expect(tool().execute!(input, { ...options, abortSignal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(mocks.prepare).toHaveBeenCalledOnce()
  })
})
