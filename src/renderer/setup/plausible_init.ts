export type PlausibleNavigationSubscriber = (onResolved: (hrefChanged: boolean) => void) => void

/** Does not register observers, queues or collectors. */
export async function initPlausibleTracking(_subscribe?: PlausibleNavigationSubscriber): Promise<void> {}
