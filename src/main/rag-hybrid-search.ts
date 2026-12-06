import type { QueryResult } from '@mastra/core/vector'

export function keywordTerms(query: string): string[] {
  return [...new Set(query.toLocaleLowerCase().match(/[\p{L}\p{N}_-]+/gu) ?? [])].slice(0, 24)
}

/** Reciprocal rank fusion avoids comparing lexical counts with cosine scores. */
export function combineSearchResults(semantic: QueryResult[], lexical: QueryResult[], limit: number): QueryResult[] {
  const combined = new Map<string, QueryResult>()
  for (const results of [semantic, lexical]) {
    results.forEach((hit, index) => {
      const previous = combined.get(hit.id)
      combined.set(hit.id, { ...hit, score: (previous?.score ?? 0) + 1 / (60 + index + 1) })
    })
  }
  return [...combined.values()].sort((a, b) => b.score - a.score).slice(0, limit)
}
