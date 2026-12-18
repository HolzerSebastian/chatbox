import type { IpcMainInvokeEvent, WebContents } from 'electron'
import { beforeEach, expect, test, vi } from 'vitest'
import { createAppSenderGuard } from '../app-ipc-sender'
import { registerSandboxIPCHandlers } from './ipc-handlers'

const mocks = vi.hoisted(() => ({
  handle: vi.fn(),
  getStatus: vi.fn(),
  resetSandbox: vi.fn(),
  runSandboxCommand: vi.fn(),
  consumeMany: vi.fn(),
  revokeChatApprovals: vi.fn(),
  revokeFileApprovals: vi.fn(),
  revokeUrlApprovals: vi.fn(),
  revokePreviews: vi.fn(),
  persistArtifact: vi.fn(),
  removeArtifacts: vi.fn(),
}))

vi.mock('electron', () => ({ ipcMain: { handle: mocks.handle } }))
vi.mock('../store-node', () => ({ getSettings: vi.fn() }))
vi.mock('../qa-runtime', () => ({}))
vi.mock('../util', () => ({ getLogger: () => ({ info: vi.fn(), debug: vi.fn(), error: vi.fn() }) }))
vi.mock('../work-network', () => ({ workUrlApprovals: { revokeSession: mocks.revokeUrlApprovals } }))
vi.mock('./command-identity', () => ({}))
vi.mock('./file-access', () => ({
  fileAccessApprovals: { consumeMany: mocks.consumeMany, revokeSession: mocks.revokeFileApprovals },
}))
vi.mock('./manager', () => ({
  getStatus: mocks.getStatus,
  resetSandbox: mocks.resetSandbox,
  runSandboxCommand: mocks.runSandboxCommand,
}))
vi.mock('./mxc', () => ({}))
vi.mock('./persist-artifact', () => ({
  persistSandboxArtifact: mocks.persistArtifact,
  removeSessionArtifacts: mocks.removeArtifacts,
}))
vi.mock('./preferences', () => ({ configureSandboxPreferences: vi.fn() }))
vi.mock('./preview-server', () => ({ revokeSandboxHtmlPreviews: mocks.revokePreviews }))
vi.mock('./read-file-base64', () => ({}))
vi.mock('./trusted-folders', () => ({}))

const entry = 'file:///app/renderer/index.html'
const mainFrame = { url: `${entry}#/chat/example` }
const owner = { id: 1, mainFrame } as unknown as WebContents
const event = { sender: owner, senderFrame: mainFrame } as unknown as IpcMainInvokeEvent
const command = { command: 'Write-Output 1', shell: 'powershell', sessionId: 'chat', toolCallId: 'call' }

function call(channel: string, request?: unknown, sender = event) {
  const registered = mocks.handle.mock.calls.find(([name]) => name === channel)
  if (!registered) throw new Error(`Channel ${channel} is not registered`)
  return registered[1](sender, request)
}

beforeEach(() => {
  vi.clearAllMocks()
  mainFrame.url = `${entry}#/chat/example`
  registerSandboxIPCHandlers(createAppSenderGuard(() => owner, entry), mocks.revokeChatApprovals)
})

test('only the app window’s main frame can use session endpoints', () => {
  const anotherWindow = { id: 2, mainFrame } as unknown as WebContents
  expect(() => call('sandbox:status', {}, { ...event, sender: anotherWindow })).toThrow('main frame')
  expect(() => call('sandbox:reset', {}, { ...event, senderFrame: { ...mainFrame } as typeof event.senderFrame })).toThrow('main frame')
  mainFrame.url = 'file:///app/renderer/other.html'
  expect(() => call('sandbox:reset', { sessionId: 'chat' })).toThrow('application document')
  expect(mocks.resetSandbox).not.toHaveBeenCalled()
  expect(mocks.getStatus).not.toHaveBeenCalled()

  mainFrame.url = `${entry}#/chat/other`
  call('sandbox:status', { sessionId: 'chat' })
  expect(mocks.getStatus).toHaveBeenCalledWith('chat')
})

test.each([
  null,
  { ...command, shell: 'node' },
  { ...command, timeout: '1000' },
  { ...command, sessionId: '../other' },
  { ...command, fileAccessTokens: ['invalid'] },
  { ...command, fileAccesses: [] },
])('rejects malformed execution requests before consuming a token or invoking the manager', (request) => {
  expect(() => call('sandbox:run-command', request)).toThrow('Invalid request')
  expect(mocks.consumeMany).not.toHaveBeenCalled()
  expect(mocks.runSandboxCommand).not.toHaveBeenCalled()
})

test('forwards a validated command and main-owned capabilities', async () => {
  const token = '00000000-0000-4000-8000-000000000001'
  const grants = [{ kind: 'filesystem' }]
  mocks.consumeMany.mockReturnValue(grants)
  mocks.runSandboxCommand.mockResolvedValue({ exitCode: 0 })

  await expect(call('sandbox:run-command', { ...command, fileAccessTokens: [token] })).resolves.toEqual({ exitCode: 0 })
  expect(mocks.consumeMany).toHaveBeenCalledWith(1, 'chat', 'call', [token])
  expect(mocks.runSandboxCommand).toHaveBeenCalledWith({ ...command, fileAccesses: grants })
})

test('revokes only the reset chat’s pending approvals and previews', async () => {
  await call('sandbox:reset', { sessionId: 'chat' })
  expect(mocks.revokeChatApprovals).toHaveBeenCalledExactlyOnceWith(1, 'chat')
  expect(mocks.revokeFileApprovals).toHaveBeenCalledExactlyOnceWith(1, 'chat')
  expect(mocks.revokeUrlApprovals).toHaveBeenCalledExactlyOnceWith(1, 'chat')
  expect(mocks.revokePreviews).toHaveBeenCalledExactlyOnceWith('chat')
  expect(mocks.resetSandbox).toHaveBeenCalledExactlyOnceWith('chat')
})

test('artifact removal waits for earlier publication in the same chat', async () => {
  let finishPublication!: (result: { success: boolean }) => void
  const publication = new Promise<{ success: boolean }>((resolve) => { finishPublication = resolve })
  mocks.persistArtifact.mockReturnValueOnce(publication)
  const writing = call('sandbox:persist-artifact', { sessionId: 'chat', sandboxPath: 'file.txt' })
  const removing = call('sandbox:remove-artifacts', { sessionId: 'chat' })
  await call('sandbox:remove-artifacts', { sessionId: 'other' })
  expect(mocks.removeArtifacts).toHaveBeenCalledExactlyOnceWith('other')

  finishPublication({ success: true })
  await Promise.all([writing, removing])
  expect(mocks.removeArtifacts).toHaveBeenLastCalledWith('chat')
})
