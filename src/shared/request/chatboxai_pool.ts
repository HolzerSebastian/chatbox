import { getChatboxAPIOrigin } from './chatbox-api-origin'
export { getChatboxAPIOrigin } from './chatbox-api-origin'

export interface ApiOriginsStorage {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
}
export type ApiOriginProbeFetch = (input: string, init?: RequestInit) => Promise<Response>

/** Recognize only the configured service. No discovery or fallback hosts are contacted. */
export function isChatboxAPI(input: RequestInfo | URL): boolean {
  const url = typeof input === 'string' ? input : ((input as Request).url ?? input.toString())
  try {
    return new URL(url).origin === getChatboxAPIOrigin()
  } catch {
    return false
  }
}
export function startChatboxAPIOriginProbing(
  _options: { storage?: ApiOriginsStorage; fetch?: ApiOriginProbeFetch } = {}
): () => void {
  return () => {}
}
export async function testApiOrigins(): Promise<null> {
  return null
}
export function reportChatboxAPINetworkError(): void {}
export function resetChatboxAPIOriginProbingForTest(): void {}
