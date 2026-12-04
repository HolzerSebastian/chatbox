/** Application processes do not collect diagnostic output, including library console writes. */
const discard = (..._args: unknown[]): void => {}

for (const method of [
  'log',
  'info',
  'warn',
  'error',
  'debug',
  'trace',
  'table',
  'time',
  'timeLog',
  'timeEnd',
  'assert',
  'dir',
  'dirxml',
  'count',
  'countReset',
  'group',
  'groupCollapsed',
  'groupEnd',
] as const) {
  console[method] = discard
}
