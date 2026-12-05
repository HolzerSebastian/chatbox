/** Packaged applications must not expose Chromium or Node debugging transports. */
export function disablePackagedDebugging(
  isPackaged: boolean,
  commandLine: { removeSwitch(name: string): void },
  closeInspector: () => void
): void {
  if (!isPackaged) return
  for (const name of [
    'remote-debugging-port',
    'remote-debugging-pipe',
    'remote-debugging-address',
    'inspect',
    'inspect-brk',
    'inspect-wait',
    'inspect-port',
  ]) {
    commandLine.removeSwitch(name)
  }
  closeInspector()
}
