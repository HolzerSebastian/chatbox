import type { IpcMainInvokeEvent, WebContents } from 'electron'

export type RequireAppSender = (event: IpcMainInvokeEvent) => void

export function createAppSenderGuard(
  getRenderer: () => WebContents | undefined,
  rendererEntryUrl: string
): RequireAppSender {
  const entry = new URL(rendererEntryUrl)
  entry.hash = ''
  return (event) => {
    const frame = event.senderFrame
    if (event.sender !== getRenderer() || !frame || frame !== event.sender.mainFrame || !frame.url) {
      throw new Error('Work Mode requests require the Chatbox main frame')
    }
    const document = new URL(frame.url)
    document.hash = ''
    if (document.href !== entry.href) throw new Error('Work Mode requests require the Chatbox application document')
  }
}
