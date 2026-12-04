import type { AnalyticsEventParams } from '@shared/analytics'

/** Compatibility entry point; event collection has been removed. */
export function trackingEvent(_name: string, _params: AnalyticsEventParams = {}): void {}
