/** Legacy log API. No messages are collected or persisted. */
export class WebLogger {
  private static instance = new WebLogger()
  static getInstance(): WebLogger {
    return WebLogger.instance
  }
  async init(): Promise<void> {}
  log(_level: string, _message: string): void {}
  async flushNow(): Promise<void> {}
  async exportLogs(): Promise<string> {
    return ''
  }
  async clearLogs(): Promise<void> {}
}
export default WebLogger.getInstance()
