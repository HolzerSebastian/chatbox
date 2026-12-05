// Never render SDK response/request bodies: providers may echo credentials or input text.
export function inferenceErrorMessage(error: unknown): string {
  const e = error as { name?: string; message?: string; statusCode?: number; status?: number; cause?: unknown }
  const status = e?.statusCode ?? e?.status
  if (typeof status === 'number') {
    const action =
      status === 401 || status === 403
        ? 'Check the provider API key and model access.'
        : status === 404
          ? 'Check the provider base URL and inference endpoint.'
          : status === 400 || status === 422
            ? 'Check the exact model ID and provider API contract.'
            : status === 429
              ? 'Check the provider rate limit or quota, then retry.'
              : 'Check provider availability, then retry.'
    return `Inference request failed (HTTP ${status}). ${action}`
  }
  const causes: string[] = []
  let cause: unknown = error
  for (let i = 0; cause && typeof cause === 'object' && i < 6; i++) {
    const item = cause as { code?: unknown; cause?: unknown }
    if (typeof item.code === 'string') causes.push(item.code)
    cause = item.cause
  }
  if (causes.some((code) => /CERT|UNABLE_TO_VERIFY|SELF_SIGNED/.test(code))) {
    return 'TLS certificate verification failed. Check the server certificate chain and the desktop trust store.'
  }
  if (
    causes.some((code) => /SQLITE|LIBSQL/.test(code)) ||
    /local database|vector store not initialized/i.test(e?.message ?? '')
  ) {
    return 'Local vector database failed. Check that the app data directory is available and writable, then retry indexing.'
  }
  if (/Missing token for rerank provider/i.test(e?.message ?? '')) {
    return 'Rerank provider API key is missing. Configure the provider key and model access.'
  }
  if (/fetch failed|network|connection/i.test(e?.message ?? '') || causes.length) {
    return 'Inference connection failed. Check the provider URL, proxy, network and certificate configuration.'
  }
  if (/response|parse|validation/i.test(e?.name ?? ''))
    return 'Invalid inference response. Check the provider API contract.'
  // Locally generated configuration, timeout, database and vector errors contain no inference payload.
  if (
    e instanceof Error &&
    (/Timeout|DimensionMismatch/.test(e.name) ||
      /^(Embedding (batch failed|dimension changed|provider returned|request timed out)|Model .*does not support text embeddings|[Ii]nvalid (embedding|rerank) model format|provider .*not set|[Ss]ession attachment .*not (set|initialized)|Attachment (content not found|did not produce)|Parent order .*not found|Rerank provider returned|DashScope rerank)/.test(
        e.message
      ))
  ) {
    return e.message ?? 'Inference failed'
  }
  return 'Inference failed. Check the model configuration and provider API contract.'
}
