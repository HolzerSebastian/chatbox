import type { PendingPauseInteraction } from '@chatbox/core/message-approval'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApprovalResponseTimers, approvalInteractionKey } from './approval-response-timers'

const request = (id = 'call-a'): PendingPauseInteraction => ({
  kind: 'approval',
  messageId: 'message',
  toolCallId: id,
  pauseReason: { type: 'user_exec_approval', approvalPolicy: 'rememberable', command: id },
})
const policy = { autoResponseTimer: true, timeoutSeconds: 2, approveOnTimeout: false }
let timers: ApprovalResponseTimers
const respond = vi.fn<ConstructorParameters<typeof ApprovalResponseTimers>[0]>(async () => {})
const error = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  timers = new ApprovalResponseTimers(respond, error)
  timers.setPolicy(policy)
})
afterEach(() => {
  timers.dispose()
  vi.useRealTimers()
})

describe('app-owned approval clocks', () => {
  it('never auto-allows host execution, including legacy approvals without a policy field', async () => {
    timers.setPolicy({ ...policy, approveOnTimeout: true })
    const pending = request()
    if (pending.kind !== 'approval') throw new Error('Expected approval')
    pending.pauseReason = { type: 'user_exec_approval', command: 'host command' }
    timers.updateSession('chat', pending)
    await vi.advanceTimersByTimeAsync(2000)
    expect(respond.mock.calls[0][2].approveOnTimeout).toBe(false)
  })
  it('expires independent chats without any mounted subscribers', async () => {
    timers.updateSession('chat-a', request())
    await vi.advanceTimersByTimeAsync(500)
    timers.updateSession('chat-b', request('call-b'))
    await vi.advanceTimersByTimeAsync(1500)
    expect(respond).toHaveBeenCalledOnce()
    expect(respond.mock.calls[0]).toEqual(['chat-a', request(), policy, expect.any(Function)])
    await vi.advanceTimersByTimeAsync(500)
    expect(respond).toHaveBeenCalledTimes(2)
    expect(respond.mock.calls[1][0]).toBe('chat-b')
    await vi.advanceTimersByTimeAsync(5000)
    expect(respond).toHaveBeenCalledTimes(2)
  })

  it('preserves elapsed time when the same chat remounts and continues after releasing a reading hold', async () => {
    const interaction = request()
    const key = approvalInteractionKey(interaction)
    timers.updateSession('chat-a', interaction)
    await vi.advanceTimersByTimeAsync(1000)
    const release = timers.hold('chat-a', key)
    await vi.advanceTimersByTimeAsync(10000)
    expect(timers.remaining('chat-a', key)).toBe(1000)
    release()
    timers.updateSession('chat-a', { ...interaction })
    await vi.advanceTimersByTimeAsync(1000)
    expect(respond).toHaveBeenCalledOnce()
  })

  it.each([
    { ...policy, timeoutSeconds: 3 },
    { ...policy, approveOnTimeout: true },
  ])('resets every pending chat on a policy change: %j', async (changed) => {
    timers.updateSession('chat-a', request())
    timers.updateSession('chat-b', request('call-b'))
    await vi.advanceTimersByTimeAsync(1000)
    timers.setPolicy(changed)
    await vi.advanceTimersByTimeAsync(changed.timeoutSeconds * 1000 - 1)
    expect(respond).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(respond).toHaveBeenCalledTimes(2)
    expect(respond.mock.calls[0][2]).toEqual(changed)
  })

  it('waits indefinitely without a clock when disabled and restarts fully when enabled', async () => {
    timers.updateSession('chat-a', request())
    await vi.advanceTimersByTimeAsync(1000)
    timers.setPolicy({ ...policy, autoResponseTimer: false })
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(7 * 24 * 60 * 60 * 1000)
    expect(respond).not.toHaveBeenCalled()
    timers.setPolicy(policy)
    await vi.advanceTimersByTimeAsync(1999)
    expect(respond).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(respond).toHaveBeenCalledOnce()
  })

  it('does not restart for unrelated settings publication or repeated session updates', async () => {
    timers.updateSession('chat-a', request())
    await vi.advanceTimersByTimeAsync(1000)
    timers.setPolicy({ ...policy })
    timers.updateSession('chat-a', request())
    await vi.advanceTimersByTimeAsync(1000)
    expect(respond).toHaveBeenCalledOnce()
  })

  it('cancels removed requests and never times out a tool-call limit', async () => {
    timers.updateSession('chat-a', request())
    timers.updateSession('chat-a')
    timers.updateSession('chat-b', {
      kind: 'tool_call_limit',
      messageId: 'message',
      toolCallId: 'limit',
      maxToolCalls: 10,
    })
    await vi.advanceTimersByTimeAsync(10000)
    expect(respond).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
