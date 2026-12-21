import { setTimeout } from 'node:timers/promises'
import type { Client } from '@libsql/client'
import { MDocument } from '@mastra/rag'
import { embedMany } from 'ai'
import { isDesktopOcrConfig, isDoclingDocument, type OcrOperation, type OcrProgress } from '../../shared/built-in-ocr'
import { isPdfFilePath } from '../../shared/file-extensions'
import {
  KNOWLEDGE_BASE_MAX_PARSED_CONTENT_SIZE,
  KNOWLEDGE_BASE_PARSED_CONTENT_TOO_LARGE_ERROR,
} from '../../shared/knowledge-base'
import { inferenceErrorMessage } from '../../shared/models/inference-diagnostics'
import { validateEmbeddingBatch } from '../../shared/models/rag-inference'
import { rerank } from '../../shared/models/rerank'
import { EMBEDDING_QUERY_PROVIDER_OPTIONS } from '../../shared/on-device-embedding'
import { type DocumentParserConfig, resolveRagSettings } from '../../shared/types/settings'
import { getOcrSettings } from '../ocr/local-parser'
import { chunkRagDocument } from '../rag-chunking'
import { embedIndexingValues, indexEmbeddingBatches, IndexingMetrics } from '../rag-indexing'
import { getSettings } from '../store-node'
import { getLogger } from '../util'
import { checkProcessingTimeouts, getDatabase, getVectorStore } from './db'
import { isExpectedKnowledgeBaseRerankError } from './error-reporting'
import { normalizeKnowledgeBaseFileError } from './file-error'
import { getEmbeddingProvider, getRerankProvider } from './model-providers'
import { getEffectiveParserConfig, type ParserFileMeta, parseFileWithRouter } from './parsers'

const log = getLogger('knowledge-base:file-loaders')
class IndexingPausedError extends Error {}
const activeOcr = new Map<number, { controller: AbortController; progress?: OcrProgress }>()

export function cancelKnowledgeBaseOcr(fileId: number) {
  activeOcr.get(fileId)?.controller.abort()
}

export function getKnowledgeBaseOcrProgress(fileId: number) {
  return activeOcr.get(fileId)?.progress
}

async function parseIndexingFile(
  filePath: string,
  fileMeta: ParserFileMeta,
  kbId: number,
  parserConfig: DocumentParserConfig,
  ocr?: OcrOperation
) {
  log.info(`[FILE] Parsing ${fileMeta.filename} with ${parserConfig.type} parser`)

  const result = await parseFileWithRouter(filePath, fileMeta, parserConfig, kbId, ocr)

  log.info(`[FILE] Parse completed for ${fileMeta.filename}, parser used: ${result.parserUsed}`)

  const parsedContentByteLength = Buffer.byteLength(result.content, 'utf8')
  if (parsedContentByteLength > KNOWLEDGE_BASE_MAX_PARSED_CONTENT_SIZE) {
    log.info(
      `[FILE] Parsed content too large: filename=${fileMeta.filename}, bytes=${parsedContentByteLength}, limit=${KNOWLEDGE_BASE_MAX_PARSED_CONTENT_SIZE}`
    )
    throw new Error(KNOWLEDGE_BASE_PARSED_CONTENT_TOO_LARGE_ERROR)
  }

  return result
}

// Use mastra to parse, chunk, embed, and store files
export async function processFileWithMastra(
  filePath: string,
  fileMeta: { fileId: number; filename: string; mimeType: string },
  kbId: number,
  parserConfig: DocumentParserConfig
) {
  const startTime = Date.now()
  const metrics = new IndexingMetrics()
  let outcome = 'failed'
  let inferenceStarted = false
  log.debug(
    `[FILE] Starting file processing: ${fileMeta.filename} (id=${fileMeta.fileId}, parser=${parserConfig.type})`
  )

  try {
    const db = getDatabase()

    // Check current processing status and get processed chunk count
    const fileRecord = await db.execute(
      'SELECT chunk_count, total_chunks, status, chunking_config, ocr_text FROM kb_file WHERE id = ?',
      [fileMeta.fileId]
    )
    const currentChunkCount = (fileRecord.rows[0]?.chunk_count as number) || 0
    const currentTotalChunks = (fileRecord.rows[0]?.total_chunks as number) || 0
    // Checkpoints must keep the chunk layout they started with. Legacy KB chunks used 1200/150.
    const savedChunking = fileRecord.rows[0]?.chunking_config
    const chunking = resolveRagSettings(
      currentChunkCount > 0
        ? savedChunking
          ? JSON.parse(String(savedChunking))
          : { chunkSize: 1200, chunkOverlap: 150, chunkMinSizeTarget: 0 }
        : getSettings().rag
    )
    await db.execute({
      sql: 'UPDATE kb_file SET chunking_config = ? WHERE id = ?',
      args: [
        JSON.stringify({
          chunkSize: chunking.chunkSize,
          chunkOverlap: chunking.chunkOverlap,
          chunkMinSizeTarget: chunking.chunkMinSizeTarget,
        }),
        fileMeta.fileId,
      ],
    })

    // 1. Parse file using the parser router
    const savedText = fileRecord.rows[0]?.ocr_text
    const config = parserConfig.type === 'local' ? getOcrSettings() : undefined
    const image = fileMeta.mimeType.startsWith('image/')
    const useOcr =
      currentChunkCount === 0 &&
      isDesktopOcrConfig(config) &&
      ((config.provider === 'docling' && isDoclingDocument(filePath)) ||
        (config.mode !== 'disabled' && (image || isPdfFilePath(filePath))))
    let parseResult: Awaited<ReturnType<typeof parseIndexingFile>>
    if (parserConfig.type === 'local' && typeof savedText === 'string') {
      parseResult = { content: savedText, parserUsed: 'local' }
    } else if (useOcr) {
      const job: NonNullable<ReturnType<typeof activeOcr.get>> = { controller: new AbortController() }
      activeOcr.set(fileMeta.fileId, job)
      try {
        parseResult = await metrics.measure('parsing', () =>
          parseIndexingFile(filePath, fileMeta, kbId, parserConfig, {
            signal: job.controller.signal,
            onProgress: (progress) => {
              job.progress = progress
            },
          })
        )
        job.controller.signal.throwIfAborted()
        const saved = await db.execute({
          sql: 'UPDATE kb_file SET ocr_text = ? WHERE id = ? AND status = ?',
          args: [parseResult.content, fileMeta.fileId, 'processing'],
        })
        if (!saved.rowsAffected) throw new IndexingPausedError()
      } finally {
        activeOcr.delete(fileMeta.fileId)
      }
    } else {
      parseResult = await metrics.measure('parsing', () =>
        parseIndexingFile(filePath, fileMeta, kbId, parserConfig)
      )
    }
    const doc = MDocument.fromText(parseResult.content)
    const parserUsed = parseResult.parserUsed

    // Update parser_type in database
    await db.execute({
      sql: 'UPDATE kb_file SET parser_type = ? WHERE id = ?',
      args: [parserUsed, fileMeta.fileId],
    })

    // 2. Chunking
    const allChunks = await metrics.measure('chunking', () =>
      chunkRagDocument(doc, chunking).then((texts) => texts.map((text) => ({ text })))
    )
    metrics.totalChunks = allChunks.length

    if (!allChunks || allChunks.length === 0) {
      // Cloud parsing (chatbox-ai, mineru) resulted in 0 chunks - mark as done (truly empty file)
      // Local parsing resulted in 0 chunks - mark as failed so user can retry with server parsing
      if (parserConfig.type === 'chatbox-ai' || parserConfig.type === 'mineru') {
        await db.execute({
          sql: 'UPDATE kb_file SET chunk_count = 0, status = ? WHERE id = ?',
          args: ['done', fileMeta.fileId],
        })
      } else {
        throw new Error('No content extracted from file')
      }
      outcome = 'empty'
      return
    }

    // Record total chunks if not already recorded
    if (currentTotalChunks === 0 || currentTotalChunks !== allChunks.length) {
      await db.execute({
        sql: 'UPDATE kb_file SET total_chunks = ? WHERE id = ?',
        args: [allChunks.length, fileMeta.fileId],
      })
      log.debug(`[FILE] Recorded total chunks: ${allChunks.length} for file ${fileMeta.fileId}`)
    }

    log.debug(`[FILE] Processing progress: ${currentChunkCount}/${allChunks.length} chunks already processed`)

    // 3. Check if processing is already complete
    if (currentChunkCount >= allChunks.length) {
      log.info(`[FILE] File already fully processed: ${fileMeta.filename} (id=${fileMeta.fileId})`)
      outcome = 'cached'
      await db.execute({
        sql: 'UPDATE kb_file SET status = ?, processing_started_at = NULL, ocr_text = NULL WHERE id = ? AND status = ?',
        args: ['done', fileMeta.fileId, 'processing'],
      })
      return
    }

    // 4. Get remaining chunks to process
    const remainingChunks = allChunks.slice(currentChunkCount)
    log.debug(`[FILE] Processing remaining ${remainingChunks.length} chunks from index ${currentChunkCount}`)

    // 5. If no remaining chunks, processing is complete
    if (remainingChunks.length === 0) {
      log.info(`[FILE] File processing already complete: ${fileMeta.filename} (id=${fileMeta.fileId})`)
      return
    }

    // 6. Process remaining chunks in batches
    inferenceStarted = true
    const embeddingInstance = await metrics.measure('providerResolution', () => getEmbeddingProvider(kbId))
    const vectorStore = getVectorStore()
    const indexName = `kb_${kbId}`
    await indexEmbeddingBatches({
      model: embeddingInstance,
      values: remainingChunks.map((chunk) => `filename: ${fileMeta.filename}\nchunk:\n${chunk.text}`),
      db,
      metrics,
      embed: (values, abortSignal) => embedIndexingValues(embeddingInstance, values, abortSignal, metrics),
      checkActive: async () => {
        const status = await db.execute('SELECT status FROM kb_file WHERE id = ?', [fileMeta.fileId])
        if (!status.rows[0] || status.rows[0].status === 'paused') throw new IndexingPausedError()
      },
      initialize: async (dimension) => {
        await vectorStore.createIndex({ indexName, dimension })
        // Remove uncheckpointed legacy rows (the previous writer used random IDs).
        await db.execute({
          sql: `DELETE FROM ${indexName} WHERE json_extract(metadata, '$.fileId') = ? AND json_extract(metadata, '$.chunkIndex') >= ?`,
          args: [fileMeta.fileId, currentChunkCount],
        })
      },
      store: async (relativeStart, vectors) => {
        const batchChunks = remainingChunks.slice(relativeStart, relativeStart + vectors.length)
        await vectorStore.upsert({
          indexName,
          vectors,
          ids: batchChunks.map(
            (_, index) => `${indexName}_${fileMeta.fileId}_${currentChunkCount + relativeStart + index}`
          ),
          metadata: batchChunks.map((chunk, index) => ({
            text: chunk.text,
            fileId: fileMeta.fileId,
            filename: fileMeta.filename,
            mimeType: fileMeta.mimeType,
            chunkIndex: currentChunkCount + relativeStart + index,
          })),
        })
        await metrics.measure('checkpoint', () =>
          db.execute({
            sql: 'UPDATE kb_file SET chunk_count = ? WHERE id = ?',
            args: [currentChunkCount + relativeStart + vectors.length, fileMeta.fileId],
          })
        )
      },
    })

    const duration = Date.now() - startTime
    log.info(
      `[FILE] File processed successfully: ${fileMeta.filename} (id=${fileMeta.fileId}), total chunks: ${allChunks.length}, duration: ${duration}ms`
    )
    // Mark as done and clear processing timestamp
    await db.execute({
      sql: 'UPDATE kb_file SET status = ?, processing_started_at = NULL, ocr_text = NULL WHERE id = ? AND status = ?',
      args: ['done', fileMeta.fileId, 'processing'],
    })
    outcome = 'done'
  } catch (error: unknown) {
    if (error instanceof IndexingPausedError || (error instanceof Error && error.name === 'AbortError')) {
      outcome = 'paused'
      return
    }
    const errMsg =
      error instanceof Error
        ? error.message
        : typeof error === 'object' &&
            error !== null &&
            'message' in error &&
            typeof (error as Record<string, unknown>).message === 'string'
          ? ((error as Record<string, unknown>).message as string)
          : String(error)
    const duration = Date.now() - startTime
    log.error(`[FILE] File processing failed after ${duration}ms: ${fileMeta.filename} (id=${fileMeta.fileId})`, error)

    // Determine the operation type based on error message for better debugging
    let operation = 'file_processing'
    if (errMsg.includes('parse')) {
      operation = 'file_parsing'
    } else if (errMsg.includes('chunk')) {
      operation = 'document_chunking'
    } else if (errMsg.includes('embedding')) {
      operation = 'generate_embeddings'
    } else if (errMsg.includes('store') || errMsg.includes('vector')) {
      operation = 'vector_storage'
    } else if (errMsg.includes('vision') || errMsg.includes('OCR') || errMsg.includes('image')) {
      operation = 'image_ocr_processing'
    }

    // Report processing failures to Sentry with unified context

    if (inferenceStarted) {
      const message = inferenceErrorMessage(error)
      console.error('[RAG] Knowledge base indexing failed', { kbId, fileId: fileMeta.fileId, error: message })
      throw new Error(message)
    }
    throw error
  } finally {
    metrics.report({ kbId, fileId: fileMeta.fileId }, outcome)
  }
}

async function processPendingFiles() {
  try {
    // First check for timed out processing files
    await checkProcessingTimeouts()

    const db = getDatabase()
    // Query pending files with their KB's parser config
    const rs = await db.execute(
      `
      SELECT f.*, kb.document_parser as kb_document_parser
      FROM kb_file f
      JOIN knowledge_base kb ON f.kb_id = kb.id
      WHERE f.status = ?
    `,
      ['pending']
    )

    if (rs.rows.length === 0) {
      return
    }

    log.debug(`[FILE] Processing ${rs.rows.length} pending files`)

    for (const file of rs.rows) {
      const useRemoteParsing = Boolean(file.use_remote_parsing)

      // Parse KB parser config
      let kbParserConfig: DocumentParserConfig | undefined
      if (file.kb_document_parser) {
        try {
          kbParserConfig = JSON.parse(file.kb_document_parser as string)
        } catch {
          log.warn(`[FILE] Failed to parse KB document_parser config for file ${file.id}`)
        }
      }

      // Get effective parser config
      // When useRemoteParsing is true (user clicked "Retry with server parsing"), force use Chatbox AI parser
      // This overrides the KB's configured parser to ensure server parsing is used
      const effectiveParserConfig: DocumentParserConfig = useRemoteParsing
        ? { type: 'chatbox-ai' }
        : getEffectiveParserConfig(kbParserConfig)

      try {
        log.debug(
          `[FILE] Processing file: ${file.filename} (id=${file.id}, parser=${effectiveParserConfig.type}, useRemoteParsing=${useRemoteParsing})`
        )

        // Mark as processing, record the processing start time, save parsing method and parser_type, and clear the use_remote_parsing flag
        // We set parser_type here at the start so that if parsing fails, the error message will correctly show which parser was used
        await db.execute({
          sql: 'UPDATE kb_file SET status = ?, processing_started_at = CURRENT_TIMESTAMP, use_remote_parsing = 0, parsed_remotely = ?, parser_type = ? WHERE id = ?',
          args: ['processing', useRemoteParsing ? 1 : 0, effectiveParserConfig.type, file.id],
        })

        // Use mastra to parse, chunk, embed, and store (supports resuming from chunk_count)
        await processFileWithMastra(
          file.filepath as string,
          { fileId: file.id as number, filename: file.filename as string, mimeType: file.mime_type as string },
          file.kb_id as number,
          effectiveParserConfig
        )
      } catch (err: unknown) {
        log.error(`[FILE] File processing failed: ${file.filename} (id=${file.id})`, err)
        // Mark as failed - parse error message to extract user-friendly message
        const rawErrorMessage = err instanceof Error ? err.message : String(err)
        const errorMessage = normalizeKnowledgeBaseFileError(rawErrorMessage)
        await db.execute({
          sql: 'UPDATE kb_file SET status = ?, error = ?, processing_started_at = NULL WHERE id = ? AND status = ?',
          args: ['failed', errorMessage, file.id, 'processing'],
        })

        // Report individual file processing failures
      }
    }
  } catch (error: unknown) {
    log.error('[FILE] Failed to process pending files:', error)
  }
}

// Periodic polling
export async function startWorkerLoop() {
  log.info('[FILE] Starting worker loop')

  while (true) {
    try {
      await processPendingFiles()
    } catch (e: unknown) {
      log.error('[FILE] Worker loop error:', e)

      // Wait before retrying to prevent rapid error loops
      await setTimeout(10000) // 10 seconds
    }
    await setTimeout(3000) // Poll every 3 seconds
  }
}

// Search interface, embeddingProvider parameter is required
export async function searchKnowledgeBase(kbId: number, query: string) {
  const rag = resolveRagSettings(getSettings().rag)
  try {
    log.debug(`[FILE] Searching knowledge base: kbId=${kbId}, query=${query}`)
    const embeddingInstance = await getEmbeddingProvider(kbId)
    const embedding = await embedMany({
      model: embeddingInstance,
      values: [query],
      providerOptions: EMBEDDING_QUERY_PROVIDER_OPTIONS,
      // Embeddings are billable; network-error retries could double-charge.
      maxRetries: 0,
    })
    validateEmbeddingBatch(embedding.embeddings, 1)
    const vectorStore = getVectorStore()
    const indexName = `kb_${kbId}`
    const searchParams = {
      indexName,
      queryVector: embedding.embeddings[0],
      topK: Math.max(rag.recallTopK, rag.knowledgeBaseTopK),
    }
    const results = rag.hybridSearch
      ? await vectorStore.hybridQuery({ ...searchParams, queryText: query }, rag.enrichHybridSearch)
      : await vectorStore.query(searchParams)
    try {
      const rerankInstance = rag.rerankEnabled ? await getRerankProvider(kbId) : undefined
      if (rerankInstance) {
        const rerankedResults = await rerank(results, query, rerankInstance, {
          topK: rag.knowledgeBaseTopK,
          batchSize: rag.rerankBatchSize,
        })
        return rerankedResults.map((r) => ({
          id: r.result.id,
          score: r.score,
          ...r.result.metadata,
        }))
      }
      return results.slice(0, rag.knowledgeBaseTopK).map((r) => ({
        id: r.id,
        score: r.score,
        ...r.metadata,
      }))
    } catch (e) {
      console.warn('[RAG] Knowledge base reranking failed; using vector results', {
        kbId,
        error: inferenceErrorMessage(e),
      })
      const expectedRerankError = isExpectedKnowledgeBaseRerankError(e)
      const logMessage = `[FILE] Failed to rerank: kbId=${kbId}, queryLength=${query.length}`

      if (expectedRerankError) {
        log.warn(logMessage, e)
      } else {
        log.error(logMessage, e)
      }
      return results.slice(0, rag.knowledgeBaseTopK).map((r) => ({
        id: r.id,
        score: r.score,
        ...r.metadata,
      }))
    }
  } catch (e) {
    log.error(`[FILE] Failed to search: kbId=${kbId}, queryLength=${query.length}`, e)

    throw new Error(`Failed to search knowledge base (id: ${kbId}). Please try again later.`)
  }
}

// Read chunks from vector store
export async function readChunks(kbId: number, chunks: { fileId: number; chunkIndex: number }[]) {
  try {
    log.debug(`[FILE] Reading chunks: kbId=${kbId}, chunks=${chunks.length}`)

    if (!chunks || chunks.length === 0) {
      return []
    }

    const indexName = `kb_${kbId}`
    const results: { fileId: number; filename: string; chunkIndex: number; text: string }[] = []

    // Use single SQL query to get all chunks at once
    log.debug(`[FILE] Using single SQL query via vectorStore.turso for ${chunks.length} chunks`)

    const vectorStore = getVectorStore()
    // Build composite IN condition to avoid SQLite's 999 variable limit
    const valuePlaceholders = chunks.map(() => '(?,?)').join(',')
    const condition = `(json_extract(metadata, '$.fileId'), json_extract(metadata, '$.chunkIndex')) IN (${valuePlaceholders})`

    // Flatten chunk parameters for the query
    const args = chunks.flatMap((c) => [c.fileId, c.chunkIndex])

    const sql = `SELECT metadata FROM ${indexName} WHERE ${condition}`
    log.debug(`[FILE] Executing SQL: ${sql}`)
    log.debug(`[FILE] With args:`, args)

    const queryResult = await (vectorStore as unknown as { turso: Client }).turso.execute({
      sql,
      args,
    })

    log.debug(`[FILE] Single SQL query returned ${queryResult.rows.length} results`)

    // Parse results and maintain the order requested by chunks array
    const foundChunks = queryResult.rows.map((row) => {
      const metadata = JSON.parse(row.metadata as string)
      return {
        fileId: metadata.fileId,
        filename: metadata.filename,
        chunkIndex: metadata.chunkIndex,
        text: metadata.text,
      }
    })

    // Maintain the order of the requested chunks
    for (const chunk of chunks) {
      const found = foundChunks.find(
        (fc) => Number(fc.fileId) === Number(chunk.fileId) && Number(fc.chunkIndex) === Number(chunk.chunkIndex)
      )
      if (found) {
        results.push(found)
      }
    }

    return results
  } catch (sqlErr: unknown) {
    log.error(`[FILE] Single SQL query failed:`, sqlErr)

    throw sqlErr
  }
}
