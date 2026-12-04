import { DisabledReportingAdapter } from '../../shared/utils/disabled-reporting'

export class MainSentryAdapter extends DisabledReportingAdapter {}
export const sentry = new MainSentryAdapter()
export async function flushSentry(_timeout: number): Promise<boolean> {
  return false
}
