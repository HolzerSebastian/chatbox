/** Absolute and protocol-relative network resources need an explicit load action. */
export function isRemoteResource(value: string | undefined): boolean {
  const normalized = value?.trim().replace(/[\r\n\t]/g, '')
  return !!normalized && /^(?:(?:https?|wss?|ftps?):|[\\/]{2}|file:\/\/[^/])/i.test(normalized)
}

export function localResource(value: string | undefined): string | undefined {
  return isRemoteResource(value) ? undefined : value
}
