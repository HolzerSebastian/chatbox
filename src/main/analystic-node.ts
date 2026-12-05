import type { AnalyticsEventParams } from '../shared/analytics'

/** Legacy callers cannot enable event collection. */
export async function event(_name: string, _params: AnalyticsEventParams = {}): Promise<void> {}
