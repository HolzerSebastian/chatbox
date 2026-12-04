/** Legacy name retained for local error normalization. No reporting policy or SDK remains. */
export type SentryErrorPriority = 'critical' | 'high' | 'normal'

const SAFE_ERROR_DESCRIPTOR_PATTERN = /^[a-z0-9][a-z0-9._:/-]{0,63}$/i

function valueKind(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function safeErrorDescriptor(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'string' && SAFE_ERROR_DESCRIPTOR_PATTERN.test(value)) return value
  return undefined
}

export function normalizeErrorForSentry(error: unknown): Error {
  if (error instanceof Error) return error

  const descriptors: string[] = [valueKind(error)]
  if (typeof error === 'number') {
    const value = safeErrorDescriptor(error)
    if (value) {
      descriptors.push(`value=${value}`)
    }
  }
  if (error && typeof error === 'object' && !Array.isArray(error)) {
    try {
      const record = error as Record<string, unknown>
      const nested = record.error && typeof record.error === 'object' ? (record.error as Record<string, unknown>) : null
      const sources = nested ? [record, nested] : [record]
      const fields = [
        ['name', 'name'],
        ['type', 'type'],
        ['code', 'code'],
        ['status', 'status'],
        ['statusCode', 'status_code'],
      ] as const

      for (const source of sources) {
        for (const [field, label] of fields) {
          const value = safeErrorDescriptor(source[field])
          if (value && !descriptors.includes(`${label}=${value}`)) {
            descriptors.push(`${label}=${value}`)
          }
        }
      }
    } catch {
      // Proxies and throwing getters are intentionally reduced to their type.
    }
  }

  const normalized = new Error(`Non-Error exception (${descriptors.join('; ')})`)
  normalized.name = 'NonErrorException'
  return normalized
}
