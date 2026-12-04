import {
  listPendingPauseInteractions,
  type PendingPauseInteraction,
  requiresManualApproval,
} from '@chatbox/core/message-approval'
import { currentGenerationService } from '@/adapters/CurrentGenerationService'
import { rendererApplication, sessionRepository } from '@/app/renderer-application'
import i18n from '@/i18n'
import { getLogger } from '@/lib/utils'
import { refreshImageLicense, withImagePointsApproval } from '@/packages/image-points-billing'
import { settingsStore } from '@/stores/settingsStore'
import * as toastActions from '@/stores/toastActions'
import { ApprovalResponseTimers, approvalInteractionKey } from './approval-response-timers'

const log = getLogger('approval-response-timers')
let initialized = false
const scans = new Map<string, number>()
let nextScan = 0

async function readInteraction(sessionId: string): Promise<PendingPauseInteraction | undefined> {
  const control = await sessionRepository.readSessionGenerationControl({ sessionId, activeGenerationMessageIds: [] })
  if (!control?.pausedMessageIds.length) return undefined
  const source = await sessionRepository.readSessionMessages({
    sessionId,
    messageIds: control.pausedMessageIds,
    expectedRevision: control.revision,
  })
  if (!source) throw new Error('Pending approval messages are unavailable')
  return listPendingPauseInteractions(source.messages)[0]
}

export const approvalResponseTimers = new ApprovalResponseTimers(
  async (sessionId, interaction, policy, isCurrent) => {
    const latest = await readInteraction(sessionId)
    if (!isCurrent()) return false
    if (!latest || approvalInteractionKey(latest) !== approvalInteractionKey(interaction)) {
      approvalResponseTimers.updateSession(sessionId, latest)
      return
    }
    if (!policy.approveOnTimeout || requiresManualApproval(interaction.pauseReason)) {
      await currentGenerationService.stopPausedToolCall(sessionId, interaction.messageId, interaction.toolCallId, {
        denyReason: 'timeout',
      })
      return
    }
    const resume = () =>
      currentGenerationService.continuePausedToolCall(sessionId, interaction.messageId, interaction.toolCallId)
    const details = interaction.pauseReason.type === 'app_action_approval' ? interaction.pauseReason.details : undefined
    if (details?.type === 'image_generation' && details.provider === 'chatbox-ai') {
      const licenseKey = settingsStore.getState().licenseKey ?? ''
      if (!licenseKey) throw new Error('Missing image license')
      await refreshImageLicense(licenseKey)
      if (!isCurrent()) return false
      // Recheck the reviewed identity after billing's asynchronous validation.
      const checked = await readInteraction(sessionId)
      if (!isCurrent()) return false
      if (!checked || approvalInteractionKey(checked) !== approvalInteractionKey(interaction)) {
        approvalResponseTimers.updateSession(sessionId, checked)
        return
      }
      await withImagePointsApproval(
        {
          prompt: details.prompt,
          referenceImages: details.referenceImages ?? [],
          model: { provider: details.provider, modelId: details.modelId },
          imageGenerateNum: details.count,
          aspectRatio: details.aspectRatio,
          dalleStyle: details.style,
          source: { type: 'chatbox_cli', sessionId, toolCallId: interaction.toolCallId },
        },
        licenseKey,
        false,
        resume
      )
    } else {
      await resume()
    }
  },
  (error) => {
    log.error('Failed to apply approval auto-response:', error)
    toastActions.add(i18n.t('Failed to apply the action. Please try again.'))
  }
)

function removeSession(sessionId: string) {
  scans.delete(sessionId)
  approvalResponseTimers.updateSession(sessionId)
}

async function scanSession(sessionId: string) {
  if (!initialized) return
  const version = ++nextScan
  scans.set(sessionId, version)
  try {
    const interaction = await readInteraction(sessionId)
    if (scans.get(sessionId) === version) approvalResponseTimers.updateSession(sessionId, interaction)
  } catch (error) {
    // An unavailable or concurrently changed projection must not retain a stale auto-approval.
    if (scans.get(sessionId) === version) approvalResponseTimers.updateSession(sessionId)
    log.error('Failed to read pending approvals:', error)
  } finally {
    if (scans.get(sessionId) === version) scans.delete(sessionId)
  }
}

async function scanPausedSessions() {
  try {
    const records = await sessionRepository.meta.getAllIncludingHidden()
    if (!initialized) return
    await Promise.all(
      records
        .filter((record) => record.hasPausedToolCall && !record.recoveryArchived)
        .map((record) => scanSession(record.id))
    )
  } catch (error) {
    log.error('Failed to load pending approval timers:', error)
  }
}

/** Event-driven discovery keeps inactive chats running without polling their models or histories. */
export function initApprovalResponseTimers() {
  if (initialized) return
  initialized = true
  approvalResponseTimers.setPolicy(settingsStore.getState().smartApprovalPolicy)
  const unsubscribeSettings = settingsStore.subscribe((state) =>
    approvalResponseTimers.setPolicy(state.smartApprovalPolicy)
  )
  const unsubscribeSessions = rendererApplication.sessionEvents.subscribe((event) => {
    if (event.type === 'session-command-committed') {
      if (event.meta?.hasPausedToolCall) void scanSession(event.delta.sessionId)
      else removeSession(event.delta.sessionId)
    } else if (event.type === 'session-meta-projected') {
      if (event.meta.hasPausedToolCall) void scanSession(event.sessionId)
      else removeSession(event.sessionId)
    } else if (event.type === 'session-deleted' || event.type === 'session-will-delete') {
      for (const id of event.ids) removeSession(id)
    } else if (event.type === 'session-list-reset') {
      approvalResponseTimers.clear()
      scans.clear()
      void scanPausedSessions()
    }
  })
  void scanPausedSessions()
  return () => {
    unsubscribeSettings()
    unsubscribeSessions()
    approvalResponseTimers.dispose()
    scans.clear()
    initialized = false
  }
}
