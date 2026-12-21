export function resolveWebBrowsing(explicit: boolean | undefined, _provider: string | undefined): boolean {
  return explicit ?? false
}
