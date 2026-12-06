import { createHash } from 'node:crypto'
import { statSync } from 'node:fs'

// Regression mocks model stable object identity. Native volume/handle behavior
// is tested independently in test/native/confinement on the disposable guest.
export function mockResourceIdentity(file: string): string {
  const metadata = statSync(file, { bigint: true })
  return createHash('sha256').update(`${metadata.dev}:${metadata.ino}:${metadata.birthtimeNs}`).digest('hex')
}
