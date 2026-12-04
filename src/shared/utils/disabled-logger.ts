const discard = (..._args: unknown[]): void => {}

/** Logging is permanently disabled; there is no log buffer or transport. */
export const disabledLogger = {
  log: discard,
  info: discard,
  warn: discard,
  error: discard,
  debug: discard,
  verbose: discard,
  silly: discard,
  transports: {
    console: { level: false as const, format: '' },
    file: {
      level: false as const,
      format: '',
      resolvePathFn: () => '',
      getFile: () => undefined as { path: string } | undefined,
    },
  },
}
