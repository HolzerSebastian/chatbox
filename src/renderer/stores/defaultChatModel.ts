import type { SessionHeader, Settings } from '@shared/types'

export type DefaultChatModelSelection = { provider: string; modelId: string }

export function resolveDefaultChatModel(
  selection: Settings['defaultChatModel'],
  lastUsed?: DefaultChatModelSelection
): DefaultChatModelSelection | undefined {
  return selection ? { provider: selection.provider, modelId: selection.model } : lastUsed
}

export function applyDefaultChatModelToSession<T extends Pick<SessionHeader, 'type' | 'settings'>>(
  session: T,
  selection: Settings['defaultChatModel']
): T {
  if (session.type !== 'chat' || (session.settings?.provider && session.settings?.modelId)) return session
  const model = resolveDefaultChatModel(selection)
  return model ? { ...session, settings: { ...session.settings, ...model } } : session
}
