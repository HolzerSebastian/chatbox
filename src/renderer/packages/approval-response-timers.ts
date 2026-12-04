import { resolveSmartApprovalPolicy, type SmartApprovalPolicy } from '@chatbox/core/domain/settings'
import { type PendingPauseInteraction, requiresManualApproval } from '@chatbox/core/message-approval'

export function approvalInteractionKey(interaction: PendingPauseInteraction): string {
  return JSON.stringify([
    interaction.messageId,
    interaction.toolCallId,
    interaction.kind === 'approval' ? interaction.pauseReason.type : interaction.kind,
    ...(interaction.kind === 'approval' ? [interaction.pauseReason] : []),
  ])
}

type Approval = Extract<PendingPauseInteraction, { kind: 'approval' }>
interface TimerEntry {
  interaction: Approval
  key: string
  remainingMs: number
  lastTick: number
  holds: Set<symbol>
  fired: boolean
  responding: boolean
}

/** App-owned clocks. Unmounting a chat releases its reading hold without removing its timer. */
export class ApprovalResponseTimers {
  private policy = resolveSmartApprovalPolicy(undefined)
  private epoch = 0
  private entries = new Map<string, TimerEntry>()
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setInterval> | undefined

  constructor(
    private readonly respond: (
      sessionId: string,
      interaction: Approval,
      policy: SmartApprovalPolicy,
      isCurrent: () => boolean
    ) => Promise<void | false>,
    private readonly onError: (error: unknown) => void
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  setPolicy(value: unknown) {
    const policy = resolveSmartApprovalPolicy(value)
    if (JSON.stringify(policy) === JSON.stringify(this.policy)) return
    this.policy = policy
    this.epoch++
    for (const entry of this.entries.values()) {
      entry.remainingMs = policy.timeoutSeconds * 1000
      entry.lastTick = Date.now()
      if (!entry.responding) entry.fired = false
    }
    this.refresh()
  }

  updateSession(sessionId: string, interaction?: PendingPauseInteraction) {
    const previous = this.entries.get(sessionId)
    if (!interaction || interaction.kind !== 'approval') {
      if (this.entries.delete(sessionId)) this.refresh()
      return
    }
    const key = approvalInteractionKey(interaction)
    if (previous?.key === key) return
    this.entries.set(sessionId, {
      interaction,
      key,
      remainingMs: this.policy.timeoutSeconds * 1000,
      lastTick: Date.now(),
      holds: new Set(),
      fired: false,
      responding: false,
    })
    this.refresh()
  }

  remaining(sessionId: string, key: string): number {
    const entry = this.entries.get(sessionId)
    return entry?.key === key ? entry.remainingMs : this.policy.timeoutSeconds * 1000
  }

  isResponding(sessionId: string, key: string): boolean {
    const entry = this.entries.get(sessionId)
    return entry?.key === key && entry.responding
  }

  hold(sessionId: string, key: string): () => void {
    const entry = this.entries.get(sessionId)
    if (!entry || entry.key !== key) return () => {}
    this.advance(entry)
    const token = Symbol()
    entry.holds.add(token)
    this.refresh()
    return () => {
      entry.holds.delete(token)
      entry.lastTick = Date.now()
      this.refresh()
    }
  }

  private advance(entry: TimerEntry) {
    const now = Date.now()
    if (this.policy.autoResponseTimer && !entry.holds.size && !entry.fired) {
      entry.remainingMs = Math.max(0, entry.remainingMs - Math.max(0, now - entry.lastTick))
    }
    entry.lastTick = now
  }

  private tick = () => {
    for (const [sessionId, entry] of this.entries) {
      this.advance(entry)
      if (!this.policy.autoResponseTimer || entry.holds.size || entry.fired || entry.remainingMs > 0) continue
      entry.fired = true
      entry.responding = true
      const epoch = this.epoch
      const isCurrent = () =>
        this.entries.get(sessionId) === entry &&
        this.epoch === epoch &&
        this.policy.autoResponseTimer &&
        !entry.holds.size
      const responsePolicy = requiresManualApproval(entry.interaction.pauseReason)
        ? { ...this.policy, approveOnTimeout: false }
        : this.policy
      void this.respond(sessionId, entry.interaction, responsePolicy, isCurrent)
        .then((result) => {
          if (result === false) entry.fired = false
        })
        .catch(this.onError)
        .finally(() => {
          entry.responding = false
          // A policy change while validation was pending starts a new decision timer.
          if (epoch !== this.epoch) entry.fired = false
          this.refresh()
        })
    }
    this.refresh()
  }

  private refresh() {
    const running =
      this.policy.autoResponseTimer && [...this.entries.values()].some((entry) => !entry.fired && !entry.holds.size)
    if (running && !this.timer) this.timer = setInterval(this.tick, 250)
    if (!running && this.timer) {
      clearInterval(this.timer)
      this.timer = undefined
    }
    for (const listener of this.listeners) listener()
  }

  clear() {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
    this.entries.clear()
    this.epoch++
    this.refresh()
  }

  dispose() {
    this.clear()
    this.listeners.clear()
  }
}
