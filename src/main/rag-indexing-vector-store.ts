import { LibSQLVector } from '@mastra/libsql'
import type { Client } from '@libsql/client'
import type { QueryResult } from '@mastra/core/vector'
import { combineSearchResults, keywordTerms } from './rag-hybrid-search'
import { validateEmbeddingBatch } from '../shared/models/rag-inference'

/** Same tables and exact-cosine retrieval as LibSQLVector. Its ANN index is unused
 * by query() and expensive to maintain, so indexing does not create it. */
export class IndexingVectorStore extends LibSQLVector {
  async hybridQuery(
    params: Parameters<LibSQLVector['query']>[0] & { queryText: string },
    enrich: boolean
  ): Promise<QueryResult[]> {
    this.checkName(params.indexName)
    const terms = keywordTerms(params.queryText)
    const semantic = await this.query(params)
    if (terms.length === 0) return combineSearchResults(semantic, [], params.topK ?? 20)
    const client = (this as unknown as { turso: Client }).turso
    const fields = ["coalesce(json_extract(metadata, '$.rawText'), json_extract(metadata, '$.text'), '')"]
    if (enrich)
      fields.push(
        ...['filename', 'title', 'sectionPath', 'snippet'].map(
          (field) => `coalesce(json_extract(metadata, '$.${field}'), '')`
        )
      )
    const text = `lower(${fields.join(" || ' ' || ")})`
    const score = terms.map(() => `CASE WHEN instr(${text}, ?) > 0 THEN 1 ELSE 0 END`).join(' + ')
    const matches = await client.execute({
      sql: `SELECT vector_id, metadata, (${score}) AS lexical_score FROM ${params.indexName}
        WHERE lexical_score > 0 ORDER BY lexical_score DESC, vector_id LIMIT ?`,
      args: [...terms, Math.max(1, Math.min(params.topK ?? 20, 100))],
    })
    const lexical = matches.rows.map((row) => ({
      id: String(row.vector_id),
      score: Number(row.lexical_score),
      metadata: JSON.parse(String(row.metadata)),
    }))
    return combineSearchResults(semantic, lexical, params.topK ?? 20)
  }
  async createIndex({ indexName, dimension }: { indexName: string; dimension: number }) {
    this.checkName(indexName)
    if (!Number.isInteger(dimension) || dimension <= 0) throw new Error('Invalid embedding dimension')
    const client = (this as unknown as { turso: Client }).turso
    await this.retryWrite(() =>
      client.execute(`CREATE TABLE IF NOT EXISTS ${indexName} (
      id SERIAL PRIMARY KEY, vector_id TEXT UNIQUE NOT NULL,
      embedding F32_BLOB(${dimension}), metadata TEXT DEFAULT '{}')`)
    )
    const actual = await this.dimension(client, indexName)
    if (actual !== dimension)
      throw new Error(
        `Vector dimension mismatch: Index "${indexName}" expects ${actual} dimensions but got ${dimension}`
      )
    // Existing indexes keep their vectors; remove only the unused acceleration index.
    await this.retryWrite(() => client.execute(`DROP INDEX IF EXISTS ${indexName}_vector_idx`))
  }

  async upsert(params: Parameters<LibSQLVector['upsert']>[0]) {
    this.checkName(params.indexName)
    const ids = params.ids ?? params.vectors.map(() => crypto.randomUUID())
    const client = (this as unknown as { turso: Client }).turso
    if (params.vectors.length === 0) return ids
    validateEmbeddingBatch(params.vectors, params.vectors.length, await this.dimension(client, params.indexName))
    if (ids.length !== params.vectors.length) throw new Error('Vector ID count mismatch')
    const statements = params.vectors.map((vector, index) => ({
      sql: `INSERT INTO ${params.indexName} (vector_id, embedding, metadata)
        VALUES (?, vector32(?), ?) ON CONFLICT(vector_id) DO UPDATE SET
        embedding = excluded.embedding, metadata = excluded.metadata`,
      args: [ids[index], JSON.stringify(vector), JSON.stringify(params.metadata?.[index] ?? {})],
    }))
    await this.retryWrite(() => client.batch(statements, 'write'))
    return ids
  }

  private checkName(name: string) {
    if (!/^(sa|kb)_\d+$/.test(name)) throw new Error('Invalid RAG index name')
  }

  private async dimension(client: Client, indexName: string) {
    const schema = await client.execute({
      sql: 'SELECT sql FROM sqlite_master WHERE type = ? AND name = ?',
      args: ['table', indexName],
    })
    const dimension = Number(String(schema.rows[0]?.sql).match(/F32_BLOB\s*\(\s*(\d+)\s*\)/i)?.[1])
    if (!dimension) throw new Error(`Vector index ${indexName} is missing or has an invalid dimension`)
    return dimension
  }

  private async retryWrite<T>(operation: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await operation()
      } catch (error) {
        const busy = error && typeof error === 'object' && 'code' in error && error.code === 'SQLITE_BUSY'
        if (!busy || attempt >= 4) throw error
        await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt))
      }
    }
  }
}
