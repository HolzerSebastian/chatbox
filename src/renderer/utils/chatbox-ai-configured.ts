/** A provider settings record or preset models alone do not activate Chatbox AI. */
export function isChatboxAIConfigured(
  licenseKey: string | null | undefined,
  accessToken: string | null | undefined
): boolean {
  return Boolean(licenseKey?.trim() || accessToken?.trim())
}
