// No production entry imports this fixture. It requires main-verified QA isolation.
import { rendererApplication, sessionRepository } from '../../src/renderer/app/renderer-application'
import { settingsService } from '../../src/renderer/settings-runtime'
import { generate } from '../../src/renderer/stores/session/generation'
import { insertMessageAfter } from '../../src/renderer/stores/session/messages'
import { switchCurrentSession } from '../../src/renderer/stores/session/crud'
import type { Message, SessionSettings } from '../../src/shared/types'
import { router } from '../../src/renderer/router'
import { getSessionHeader } from '../../src/renderer/stores/session/session-settings'

let taskRoot: string
let settings: SessionSettings

export async function initialize(expectedTaskId: string, project: string, endpoint: string) {
  const qa = await window.electronAPI.invoke('sandbox:qa-isolation')
  if (qa.runtime.taskId !== expectedTaskId || !qa.paths || !qa.launchArguments) throw new Error('QA isolation mismatch')
  taskRoot = qa.paths.taskRoot
  settingsService.updateSettings({ language: 'en', stream: false, allowReportingAndTracking: false,
    customProviders: [{ id: 'sandbox-scripted', name: 'Scripted QA transport', type: 'openai', isCustom: true }],
    providers: { 'sandbox-scripted': { apiKey: 'local-fixture', apiHost: endpoint, models: [{ modelId: 'scripted', capabilities: ['tool_use'] }] } },
    defaultChatModel: { provider: 'sandbox-scripted', model: 'scripted' },
    threadNamingModel: { provider: 'sandbox-scripted', model: 'scripted' },
    smartApprovalPolicy: { autoResponseTimer: false, timeoutSeconds: 180, approveOnTimeout: false },
  })
  await settingsService.flushPersistence()
  settings = { provider: 'sandbox-scripted', modelId: 'scripted', commandApprovalMode: 'smart', workingDirectories: [project],
    agentMode: { value: 'on', locked: false, lockReason: null }, stream: false, pauseOnToolCallLimit: false }
  return qa
}

export async function request(command: string | { toolName: string; args: unknown; userRequest?: string }, sessionId?: string, projectId?: string | null) {
  if (!taskRoot) throw new Error('Initialize isolated QA first')
  const id = crypto.randomUUID(), userId = `user-${id}`, messageId = `assistant-${id}`
  const spec = typeof command === 'string' ? { command } : command
  const user = { id: userId, role: 'user', contentParts: [{ type: 'text', text: `${typeof command === 'string' ? 'Execute this disposable fixture once and report its actual result.' : command.userRequest ?? 'Execute this disposable fixture.'}\n_KID_QA_REQUEST_${JSON.stringify({ id, ...spec })}` }] } as Message
  if (!sessionId) {
    const header = await rendererApplication.sessions.createSession({ type: 'chat', name: `KidChatSandbox-ui-${id}`, settings,
      ...(projectId ? { folderId: projectId } : {}), messages: [user] })
    sessionId = header.id
    if (projectId === null) await rendererApplication.sessions.updateSessionHeader(sessionId, current => ({ ...current!, folderId: undefined }))
  } else await rendererApplication.sessions.insertMessage(sessionId, user)
  const assistant = { id: messageId, role: 'assistant', contentParts: [] } as Message
  await insertMessageAfter(sessionId, assistant, userId, { requireAnchor: true })
  switchCurrentSession(sessionId)
  await generate(sessionId, assistant, { operationType: 'send_message', skipAgentModeSuggestion: true })
  const stored = await result(sessionId, messageId)
  const part = stored?.messages.flatMap(m=>m.contentParts).find(p=>p.type==='tool-call')
  if (!part || part.type !== 'tool-call') throw new Error(`Scripted production flow returned no tool call: ${JSON.stringify(stored)}`)
  return { sessionId, messageId, toolCallId: part.toolCallId, state: part.state, pauseReason: part.pauseReason, result: part.result }
}

export async function context(sessionId: string) {
  return { header: await getSessionHeader(sessionId), folders: await rendererApplication.sessions.listSessionFolders() }
}
export async function openSettings() { await router.navigate({ to: '/settings/agent' }) }
export function showSession(sessionId: string) { switchCurrentSession(sessionId) }
export async function setMode(sessionId: string, mode: 'smart' | 'always_ask') {
  await rendererApplication.sessions.updateSessionHeader(sessionId, current=>({ ...current!, settings: { ...current!.settings, commandApprovalMode: mode } }))
}
export async function setTimer(enabled: boolean, seconds = 180, approveOnTimeout = false) {
  settingsService.updateSettings({ smartApprovalPolicy: { autoResponseTimer: enabled, timeoutSeconds: seconds, approveOnTimeout } })
  await settingsService.flushPersistence()
}
export function grants() { return settingsService.getSettings().approvalRules }

export async function result(sessionId: string, messageId: string) {
  // Continuation can commit its final text while the UI test reads the tool
  // receipt. Retry only the revision-bound read, never tool execution.
  for (let attempt = 0; ; attempt++) {
  const control = await sessionRepository.readSessionGenerationControl({ sessionId, activeGenerationMessageIds: [] })
  if (!control) throw new Error('Missing QA session')
  try {
    return await sessionRepository.readSessionMessages({ sessionId, messageIds: [messageId, ...control.pausedMessageIds], expectedRevision: control.revision })
  } catch (error) {
    if (attempt >= 5 || !(error instanceof Error) || !error.message.includes('Session row revision conflict')) throw error
    await new Promise(resolve=>window.setTimeout(resolve,25))
  }
  }
}
