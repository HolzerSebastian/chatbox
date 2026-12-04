import type { SessionApplicationEvent } from '@chatbox/core/application/session'
import type { Message } from '@shared/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  smartApprovalPolicy: { autoResponseTimer: true, timeoutSeconds: 2, approveOnTimeout: true },
  licenseKey: 'license',
}))
const mocks = vi.hoisted(() => ({
  messages: new Map<string, Message[]>(),
  listeners: new Set<(event: SessionApplicationEvent) => void>(),
  settingsListeners: new Set<(settings: typeof state) => void>(),
  resume: vi.fn(),
  deny: vi.fn(),
  error: vi.fn(),
  toast: vi.fn(),
  read: vi.fn(),
  billing: vi.fn(),
}))
vi.mock('@/adapters/CurrentGenerationService', () => ({
  currentGenerationService: {
    continuePausedToolCall: mocks.resume,
    stopPausedToolCall: mocks.deny,
  },
}))
vi.mock('@/app/renderer-application', () => ({
  rendererApplication: {
    sessionEvents: {
      subscribe: (listener: (event: SessionApplicationEvent) => void) => {
        mocks.listeners.add(listener)
        return () => {
          mocks.listeners.delete(listener)
        }
      },
    },
  },
  sessionRepository: {
    readSessionGenerationControl: async ({ sessionId }: { sessionId: string }) => ({
      revision: 1,
      pausedMessageIds: (mocks.messages.get(sessionId) ?? []).map((message) => message.id),
    }),
    readSessionMessages: mocks.read,
    meta: {
      getAllIncludingHidden: async () => [...mocks.messages.keys()].map((id) => ({ id, hasPausedToolCall: true })),
    },
  },
}))
vi.mock('@/stores/settingsStore', () => ({
  settingsStore: {
    getState: () => state,
    subscribe: (listener: (settings: typeof state) => void) => {
      mocks.settingsListeners.add(listener)
      return () => {
        mocks.settingsListeners.delete(listener)
      }
    },
  },
}))
vi.mock('@/packages/image-points-billing', () => ({
  refreshImageLicense: mocks.billing,
  withImagePointsApproval: async (
    _params: unknown,
    _license: string,
    _remember: boolean,
    resume: () => Promise<void>
  ) => resume(),
}))
vi.mock('@/lib/utils', () => ({ getLogger: () => ({ error: mocks.error }) }))
vi.mock('@/stores/toastActions', () => ({ add: mocks.toast }))
vi.mock('@/i18n', () => ({ default: { t: (key: string) => key } }))

import { approvalResponseTimers, initApprovalResponseTimers } from './approval-response-runtime'
import { approvalInteractionKey } from './approval-response-timers'

const message = (id = 'call-a'): Message =>
  ({
    id: 'message',
    role: 'assistant',
    contentParts: [
      {
        type: 'tool-call',
        state: 'paused',
        toolCallId: id,
        toolName: 'user_exec',
        args: {},
        pauseReason: { type: 'user_exec_approval', approvalPolicy: 'rememberable', command: id },
      },
    ],
  }) as Message
const settle = () => vi.advanceTimersByTimeAsync(0)
let stop: (() => void) | undefined
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  mocks.messages.clear()
  state.smartApprovalPolicy = { autoResponseTimer: true, timeoutSeconds: 2, approveOnTimeout: true }
  mocks.read.mockImplementation(async ({ sessionId }: { sessionId: string }) => ({
    messages: mocks.messages.get(sessionId) ?? [],
  }))
  mocks.resume.mockResolvedValue(undefined)
  mocks.deny.mockResolvedValue(undefined)
})
afterEach(() => {
  stop?.()
  stop = undefined
  vi.useRealTimers()
})
function notify(sessionId: string) {
  for (const listener of mocks.listeners)
    listener({
      type: 'session-meta-projected',
      sessionId,
      meta: { hasPausedToolCall: true },
      revision: 1,
    } as SessionApplicationEvent)
}
function changePolicy(update: Partial<typeof state.smartApprovalPolicy>) {
  state.smartApprovalPolicy = { ...state.smartApprovalPolicy, ...update }
  for (const listener of mocks.settingsListeners) listener(state)
}

describe('approval timer application integration', () => {
  it('discovers saved paused chats and later background requests without mounting their UI', async () => {
    mocks.messages.set('chat-a', [message()])
    stop = initApprovalResponseTimers()
    await settle()
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.resume).toHaveBeenCalledWith('chat-a', 'message', 'call-a')
    mocks.messages.set('chat-a', [message('call-b')])
    notify('chat-a')
    await settle()
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.resume).toHaveBeenLastCalledWith('chat-a', 'message', 'call-b')
    expect(mocks.resume).toHaveBeenCalledTimes(2)
  })

  it('resets inactive chat timers immediately on settings updates', async () => {
    mocks.messages.set('chat-a', [message()])
    stop = initApprovalResponseTimers()
    await settle()
    await vi.advanceTimersByTimeAsync(1000)
    changePolicy({ approveOnTimeout: false })
    await vi.advanceTimersByTimeAsync(1999)
    expect(mocks.deny).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(mocks.deny).toHaveBeenCalledWith('chat-a', 'message', 'call-a', { denyReason: 'timeout' })
    expect(mocks.resume).not.toHaveBeenCalled()
  })

  it('revalidates the pending request before automatically executing it', async () => {
    mocks.messages.set('chat-a', [message()])
    stop = initApprovalResponseTimers()
    await settle()
    // Simulate a changed/deleted request whose notification has not arrived yet.
    mocks.messages.set('chat-a', [])
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.resume).not.toHaveBeenCalled()
    expect(mocks.deny).not.toHaveBeenCalled()
  })

  it('starts a fresh review timer if the command changes under the same call identity', async () => {
    mocks.messages.set('chat-a', [message()])
    stop = initApprovalResponseTimers()
    await settle()
    const changed = message()
    const part = changed.contentParts[0]
    if (part.type !== 'tool-call') throw new Error('Missing tool call')
    part.pauseReason = { type: 'user_exec_approval', approvalPolicy: 'rememberable', command: 'a different command' }
    mocks.messages.set('chat-a', [changed])
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.resume).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.resume).toHaveBeenCalledOnce()
  })

  it('cancels automatic responses if settings change during asynchronous validation', async () => {
    mocks.messages.set('chat-a', [message()])
    stop = initApprovalResponseTimers()
    await settle()
    let finish: ((source: { messages: Message[] }) => void) | undefined
    mocks.read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    await vi.advanceTimersByTimeAsync(2000)
    changePolicy({ autoResponseTimer: false })
    finish?.({ messages: [message()] })
    await settle()
    expect(mocks.resume).not.toHaveBeenCalled()
    expect(mocks.deny).not.toHaveBeenCalled()
    expect(
      approvalResponseTimers.remaining(
        'chat-a',
        approvalInteractionKey({
          kind: 'approval',
          messageId: 'message',
          toolCallId: 'call-a',
          pauseReason: { type: 'user_exec_approval', approvalPolicy: 'rememberable', command: 'call-a' },
        })
      )
    ).toBe(2000)
  })

  it('reports read failures and leaves approval awaiting explicit input', async () => {
    mocks.messages.set('chat-a', [message()])
    stop = initApprovalResponseTimers()
    await settle()
    mocks.read.mockRejectedValueOnce(new Error('Unavailable'))
    await vi.advanceTimersByTimeAsync(2000)
    expect(mocks.resume).not.toHaveBeenCalled()
    expect(mocks.error).toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalled()
  })
})
