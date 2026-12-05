import { type SentryErrorPriority } from '@shared/utils/sentry_policy'

export interface ReportErrorContext {
  domain: string
  extras?: Record<string, unknown>
  handled?: boolean
  operation: string
  priority?: SentryErrorPriority
  tags?: Record<string, string | number | boolean>
}

/** Compatibility entry point; failures remain available to the calling UI. */
export function reportError(error: unknown, context: ReportErrorContext): void {}
