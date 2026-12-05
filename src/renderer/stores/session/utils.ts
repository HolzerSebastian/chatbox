import { isExpectedGenerationError } from '@shared/models/error-classification'
import { ApiError, BaseError, NetworkError, OCRError } from '@shared/models/errors'
import { extractStreamErrorMessage } from '@shared/models/utils/stream-error-message'
import type { AgentModeValue, Message, SessionSettings, SessionType, Settings } from '@shared/types'

import { normalizeErrorForSentry } from '@shared/utils/sentry_policy'
import { identity, pickBy } from 'lodash'

import { getMessageProviderName, getModelDisplayName } from '@/packages/model-setting-utils'

import { uiStore } from '../uiStore'

import type { AgentModeEntrySource } from './types'
import { resolveWebBrowsingMode } from './web-browsing'

/**
 * Get session-level web browsing setting
 * Returns user's explicit setting if set, otherwise returns default based on provider
 */
export function getSessionWebBrowsing(sessionId: string, provider: string | undefined): boolean {
  const { sessionWebBrowsingMap, newSessionWebBrowsingDefault } = uiStore.getState()
  return resolveWebBrowsingMode(sessionId, provider, sessionWebBrowsingMap, newSessionWebBrowsingDefault)
}

/**
 * Track generation event.
 * Runs in the message-send critical path, so it must never throw.
 */
export function trackGenerateEvent(
  sessionId: string,
  settings: SessionSettings,
  globalSettings: Settings,
  sessionType: SessionType | undefined,
  options?: { operationType?: 'send_message' | 'regenerate'; agentModeEntrySource?: AgentModeEntrySource }
) {}

/**
 * Initialize target message with generating state
 */
export async function initializeTargetMessage(
  targetMsg: Message,
  settings: SessionSettings,
  globalSettings: Settings,
  sessionType: SessionType | undefined
): Promise<Message> {
  // Keep thinking signatures on disk across provider/model restamps. The
  // converter decides what goes on the wire (signed Anthropic subset vs omit).
  // Wiping storage here would prevent switching back to the minting realm.
  return {
    ...targetMsg,
    aiProvider: settings.provider,
    aiProviderName: getMessageProviderName(settings, globalSettings),
    model: await getModelDisplayName(settings, globalSettings, sessionType || 'chat'),
    // Raw id alongside the display name: display names are neither stable nor
    // parseable, so this is the message's machine-readable provenance.
    modelId: settings.modelId,
    generating: true,
    errorCode: undefined,
    error: undefined,
    errorExtra: undefined,
    status: [],
    firstTokenLatency: undefined,
    isStreamingMode: settings.stream !== false,
  }
}

/**
 * Handle generation error and return updated message with error info
 */
export function handleGenerationError(
  err: unknown,
  targetMsg: Message,
  settings: SessionSettings,
  sentryContext?: { operationType?: 'send_message' | 'regenerate'; agentMode?: AgentModeValue }
): Message {
  const error = normalizeErrorForSentry(err)
  const userFacingErrorMessage = extractStreamErrorMessage(err)
  if (!isExpectedGenerationError(err)) {
    if (sentryContext?.agentMode === 'on') {
    } else {
    }
  }

  let errorCode: number | undefined
  if (err instanceof BaseError) {
    errorCode = err.code
  }

  const ocrError = error instanceof OCRError ? error : undefined
  const causeError = ocrError?.cause

  return {
    ...targetMsg,
    generating: false,
    errorCode,
    error: userFacingErrorMessage,
    errorExtra: pickBy(
      {
        aiProvider: ocrError ? ocrError.ocrProvider : settings.provider,
        causeErrorCode: causeError instanceof BaseError ? causeError.code : undefined,
        host:
          error instanceof NetworkError ? error.host : causeError instanceof NetworkError ? causeError.host : undefined,
        responseBody:
          error instanceof ApiError
            ? error.responseBody
            : causeError instanceof ApiError
              ? causeError.responseBody
              : undefined,
        httpStatusCode:
          error instanceof ApiError
            ? error.statusCode
            : causeError instanceof ApiError
              ? causeError.statusCode
              : undefined,
        requestId:
          error instanceof BaseError
            ? error.requestId
            : causeError instanceof BaseError
              ? causeError.requestId
              : undefined,
      },
      identity
    ),
    status: [],
  }
}
