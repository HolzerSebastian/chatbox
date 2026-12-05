import type { SentryAdapter } from './sentry_adapter'

/** Inert compatibility adapter. No SDK, scope execution, buffering, persistence or transport. */
export class DisabledReportingAdapter implements SentryAdapter {
  captureException(_error: unknown): void {}
  withScope(_callback: Parameters<SentryAdapter['withScope']>[0]): void {}
}
