/** Compatibility entry point. This build never collects or sends events. */
export function trackEvent(_event: string, _props: Record<string, unknown> = {}): void {}
