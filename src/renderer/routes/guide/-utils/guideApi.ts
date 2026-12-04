/**
 * Guide API utilities for communicating with the backend guide chat endpoint
 */

import { getAPIOrigin } from '@/packages/remote'
import { apiRequest } from '@/utils/request'
import { authInfoStore } from '@/stores/authInfoStore'
import { USE_LOCAL_API } from '@/variables'

const GUIDE_API_PATH = '/v1/guide/chat'

function getGuideAPIURL() {
  if (USE_LOCAL_API) {
    return `http://localhost:8011${GUIDE_API_PATH}`
  }
  return `${getAPIOrigin()}${GUIDE_API_PATH}`
}

export interface GuideMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface GuideRequest {
  messages: GuideMessage[]
  onboarding_step?: 'greeting' | 'selection' | 'login_flow' | 'completed'
  stream: boolean
}

/**
 * Send a message to the guide chat API
 * Returns a streaming response that can be parsed with AI SDK's readUIMessageStream
 */
export async function sendGuideMessage(
  messages: GuideMessage[],
  options?: {
    onboardingStep?: GuideRequest['onboarding_step']
    isLoggedIn?: boolean
    signal?: AbortSignal
  }
): Promise<Response> {
  const { accessToken, refreshToken } = authInfoStore.getState()
  if (!accessToken || !refreshToken) {
    throw new Error('Log in to Chatbox AI before using online guide chat.')
  }
  const body: GuideRequest = {
    messages,
    onboarding_step: options?.onboardingStep,
    stream: true,
  }

  const response = await apiRequest.post(
    getGuideAPIURL(),
    {
      'Content-Type': 'application/json',
    },
    JSON.stringify(body),
    {
      useProxy: false,
      signal: options?.signal,
      // Guide API POST triggers a billable AI streaming call upstream;
      // a transient network error after the server has already processed
      // the request would double-charge if we retried.
      retry: 0,
    }
  )

  return response
}
