type TextToolModelOutput = { type: 'text'; value: string }

type ToolModelOutputOptions = {
  output: unknown
}

type TextModelOutputOptions = {
  emptyFallback?: string
}

const EMPTY_TOOL_OUTPUT_TEXT = '[Tool returned no output.]'

export function toTextModelOutput(format: (output: unknown) => string, options: TextModelOutputOptions = {}) {
  return ({ output }: ToolModelOutputOptions): TextToolModelOutput => {
    const value = format(output)
    const access = asRecord(asRecord(output)?.fileAccess)
    const accessSource = stringField(access, 'approvalSource')
    const accessPath = stringField(access, 'path')
    const receipt =
      accessPath && typeof access?.approvalRequired === 'boolean'
        ? `\n\nFilesystem path: ${accessPath}\nApproval required for this invocation: ${access.approvalRequired ? 'yes' : 'no'}\nAuthorization source: ${accessSource ?? 'unknown'}${access.approvalRequired ? '\nApproval dialog visibility: not reported; do not infer whether the user saw it.' : ''}`
        : ''
    return {
      type: 'text',
      value:
        (value.trim() ? value : options.emptyFallback || EMPTY_TOOL_OUTPUT_TEXT) +
        receipt +
        (asRecord(asRecord(output)?.failure)
          ? `\n\nFailure classification: ${JSON.stringify(asRecord(output)?.failure)}${typeof asRecord(output)?.correctiveRetriesRemaining === 'number' ? `\nCorrective retries remaining: ${asRecord(output)?.correctiveRetriesRemaining}` : ''}`
          : ''),
    }
  }
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function stringField(record: Record<string, unknown> | null, key: string): string | undefined {
  const value = record?.[key]
  return typeof value === 'string' ? value : undefined
}

export function numberField(record: Record<string, unknown> | null, key: string): number | undefined {
  const value = record?.[key]
  return typeof value === 'number' ? value : undefined
}

export function contentOrErrorText(output: unknown): string {
  if (typeof output === 'string') return output
  const record = asRecord(output)
  const error = stringField(record, 'error')
  if (error) {
    const errorCode = stringField(record, 'errorCode')
    return errorCode ? `Error code: ${errorCode}\n\nError: ${error}` : `Error: ${error}`
  }
  return stringField(record, 'content') ?? JSON.stringify(output) ?? String(output)
}
