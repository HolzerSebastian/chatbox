export interface ReportNativeContentOptions {
  id: string
  type: string
  details: string
  apiOrigin?: string
  fetchFn?: typeof fetch
  headers?: Record<string, string>
}

/** Reporting uploads are unavailable in this build. */
export async function reportNativeContent(_options: ReportNativeContentOptions): Promise<void> {
  throw new Error('Content reporting is disabled in this build')
}
