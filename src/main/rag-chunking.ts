import { MDocument } from '@mastra/rag'
import { resolveRagSettings } from '../shared/types/settings'

/** Merge adjacent small pieces, retaining overlap once and respecting the hard size cap. */
export function mergeSmallChunks(texts: string[], maxSize: number, minSize: number, overlap: number): string[] {
  if (!minSize) return texts
  const merged: string[] = []
  for (const text of texts) {
    const previous = merged.at(-1)
    if (previous && (previous.length < minSize || text.length < minSize)) {
      let shared = Math.min(overlap, previous.length, text.length)
      while (shared > 0 && previous.slice(-shared) !== text.slice(0, shared)) shared--
      const combined = previous + (shared ? text.slice(shared) : `\n\n${text}`)
      if (combined.length <= maxSize) {
        merged[merged.length - 1] = combined
        continue
      }
    }
    merged.push(text)
  }
  return merged
}

export async function chunkRagDocument(document: MDocument, settings: unknown): Promise<string[]> {
  const rag = resolveRagSettings(settings)
  const chunks = await document.chunk({ strategy: 'recursive', maxSize: rag.chunkSize, overlap: rag.chunkOverlap })
  const texts = chunks.map((chunk) => chunk.text.trim()).filter(Boolean)
  return mergeSmallChunks(texts, rag.chunkSize, rag.chunkMinSizeTarget, rag.chunkOverlap)
}
