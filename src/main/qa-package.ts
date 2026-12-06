/** QA package metadata is embedded in the packaged app, not a user preference. */
export function packageUpdatesDisabled(isPackaged: boolean, readMetadata: () => unknown): boolean {
  if (!isPackaged) return false
  try {
    const metadata = readMetadata()
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return true
    const marker = (metadata as { kidChatQaOnly?: unknown }).kidChatQaOnly
    return marker !== undefined && marker !== false
  } catch {
    // A damaged package must not retrieve/install an unrelated upstream update.
    return true
  }
}
