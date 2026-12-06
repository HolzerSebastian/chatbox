import platform from '@/platform'

/** Streaming export uses the desktop native save dialog instead of a browser download. */
export async function exportJsonFile(filename: string, value: unknown): Promise<void> {
  const bytes = new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`)
  await platform.exporter.exportStreamingFile(
    filename,
    async function* () {
      yield bytes
    },
    'application/json'
  )
}
