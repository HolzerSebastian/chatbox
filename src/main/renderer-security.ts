import type { IpcMainInvokeEvent, WebContents } from 'electron'

/** Only the application document may use the privileged preload bridge. */
export function isApplicationDocument(url: string, expectedUrl: string): boolean {
  try {
    const actual = new URL(url)
    const expected = new URL(expectedUrl)
    actual.hash = expected.hash = ''
    actual.search = expected.search = ''
    return actual.href === expected.href
  } catch {
    return false
  }
}

export function isTrustedIpcSender(event: IpcMainInvokeEvent, owners: Set<number>, expectedUrl: string): boolean {
  return Boolean(
    event.sender &&
      !event.sender.isDestroyed() &&
      owners.has(event.sender.id) &&
      event.senderFrame &&
      event.senderFrame === event.sender.mainFrame &&
      isApplicationDocument(event.senderFrame.url, expectedUrl)
  )
}

export function secureApplicationNavigation(contents: WebContents, expectedUrl: string): void {
  const blockExternal = (event: { preventDefault(): void }, url: string) => {
    if (!isApplicationDocument(url, expectedUrl)) event.preventDefault()
  }
  contents.on('will-navigate', blockExternal)
  contents.on('will-redirect', blockExternal)
}

export function isAllowedExternalLink(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}
