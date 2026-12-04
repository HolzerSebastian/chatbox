/** Absolute and protocol-relative network resources need an explicit load action. */
export function isRemoteResource(value: string | undefined): boolean {
  return !!value && /^(?:https?:)?\/\//i.test(value.trim())
}
