# Document indexing performance — 5 December 2026

The live benchmark on the supplied `large-document.txt` improved from **76.77 seconds to 12.95 seconds**, an **83.1% reduction / 5.93× speedup**. Repeating the same document required **zero HTTP requests** and took **1.10 seconds**. The original 1,818 chunks, embedding model, 1,536 dimensions, chunk text, parent relationships, and cosine retrieval path were preserved.

## Measured comparison

These are live measurements using the existing configured embedding provider. Provider identities, model identifiers, endpoints, credentials and local paths are omitted. Each run used a fresh, isolated persistent libSQL database and the existing model factory, authentication and Electron session network transport. No reranking requests occurred. The benchmark rejects any indexing request whose endpoint contains `rerank`.

| Document | Bytes | Chunks | Baseline | Optimized, cold cache | Optimized, warm cache | Cold improvement |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| large-document.txt | 698,920 | 1,818 | 76.770 s | 12.952 s | 1.097 s | 83.1% / 5.93× |
| small-document.txt | 278,920 | 727 | 29.466 s | 6.024 s | 0.458 s | 79.6% / 4.89× |

| Large document stage | Baseline | Optimized |
| --- | ---: | ---: |
| HTTP requests | 38 | 37 cold; 0 warm |
| HTTP batch sizes | 1, 49, then 50, final 18 | 50, final 18 |
| Maximum concurrent embedding requests | 1 | 2 |
| Summed HTTP time to response headers | 15.075 s | 17.755 s |
| Vector upsert time, including transactions and serialization | 53.913 s | 0.853 s |
| Metadata `execute()` time | 0.140 s | 0.152 s |
| Standalone chunking sample | 7.24 ms | 7.11 ms |
| Local text parsing and encoding detection | 142.08 ms | 24.23 ms |

Worker totals include content loading, chunking, metadata writes, embedding, vector writes, checkpoint updates and final status. Initial parsing is measured separately; module loading, Electron startup, renderer token estimation and the existing worker polling interval are outside these worker totals. HTTP timings are summed across requests, so they can exceed elapsed time when requests overlap. Production embedding-stage diagnostics also include body decoding and cache work. Stage timings nested inside other stages must not be added together.

Parsing variation reflects filesystem/process warmup; the parser algorithm was preserved. Raw measurements: [large baseline](baseline-large.json), [large optimized and cached](optimized-large.json), [small baseline](baseline-small.json), [small optimized and cached](optimized-small.json). Baseline source was commit `573ece1caea7499277c7455f7228c6e2db9e65d9`; optimized measurements used the working-tree changes accompanying this report. These are individual paired runs, not a statistical latency guarantee. An initial smaller-file baseline terminated early; the successful isolated rerun supplies the table above.

## Bottlenecks and changes

**Unused vector acceleration index dominated local cost.** Mastra's libSQL writer created `libsql_vector_idx(embedding)` and maintained it for every inserted vector. Its existing `query()` implementation computes exact cosine scores over the table; it does not use `vector_top_k()` or the acceleration index. The application also has no `vector_top_k()` consumer. The optimized store retains the same tables and inherited query/read/delete APIs while omitting this unused index. Existing acceleration indexes are removed when their table is next indexed; stored rows remain intact. Schema dimensions and finite vector values are explicitly validated, replacing the dimensional validation previously supplied by the acceleration index.

**Vector serialization and transaction overhead were avoidable.** The original upsert serialized each vector and metadata twice, awaited each row insert and opened a new libSQL transaction connection for each batch. The new writer serializes once and uses the client's transactional `batch(..., 'write')` on its shared connection, with bounded SQLite-busy retries. Session vector writes retain their existing serialized write queue. Knowledge-base vectors use deterministic IDs and remove uncheckpointed legacy random-ID rows during resume, preventing retry duplicates.

**Embedding requests were sequential and included a dimension probe.** Both workers now infer dimensions from the first actual batch, reuse its vectors, and remove the fixed 100 ms inter-batch sleep. They schedule at most two requests when the SDK advertises parallel support, with one request for providers that do not. Results commit in document order, so resume checkpoints remain contiguous. A request failure aborts its sibling and cancellation is checked before requests/writes and every 500 ms while waiting.

**Batch limits remain provider-aware.** Custom and unknown gateways retain the proven 50-input limit. Official OpenAI endpoints allow up to 128 inputs; regional/international DashScope endpoints cap at 10. All limits are further capped by the SDK's asynchronous `maxEmbeddingsPerCall`. UTF-8 byte counts provide a conservative token upper bound, including filenames and section prefixes; batches stay under 65,536 estimated upper-bound tokens, or 16,384 for DashScope. Existing chunk sizes, overlap, text and small-document behavior are preserved. No tokenizer vocabulary is loaded solely for batching.

**Persistent caching eliminates repeated API work.** Exact embedding inputs are deduplicated without removing retrieval chunks or their metadata. Previously computed vectors are cached in the existing metadata database as float32 blobs, matching `vector32()` precision. Cache keys hash the exact text and a scope covering the provider, endpoint, model settings and effective model options, including authentication/configuration changes. Cache entries expire after 30 days and are capped at 10,000 entries. Memory deduplication is capped at 1,024 entries plus the current request window. Corrupt or dimension-incompatible entries are recomputed; dimension-recovery rebuilds invalidate that model's cache. Clearing all session attachments also clears its embedding cache. Repeat indexing still reconstructs document-specific rows and vectors, which preserves file/parent identity.

**Connection reuse, parsing, IPC and reranking needed no architectural change.** Embeddings already use the shared Electron `net.fetch` session, which owns connection pooling, proxy handling and TLS verification. This transport was retained. Text parsing samples only 4 KB for encoding detection; chunking was measured in milliseconds. Metadata rows were already inserted inside a transaction and consumed little baseline time. Vectors remain in the main process; renderer status polling sends attachment summaries every 1.5–3 seconds rather than vectors or per-chunk IPC messages. Existing renderer token estimation already uses an off-thread tokenizer for large content. Parsing and renderer token-estimation timings now have separate diagnostics. Reranking remains exclusively in retrieval functions.

## Diagnostics and validation

`[RAG] Indexing performance` reports outcome, total chunks, batch sizes, request/retry counts, concurrency, cache hits, duplicate inputs, embedding batch latency, stage timings and total duration. Stages include provider resolution, content loading/parsing, chunking, chunk storage, cache reads/writes/maintenance, embedding, vector storage and checkpoints. Local parsing and renderer attachment token estimation emit their own duration/size summaries. No diagnostic includes document text or credentials.

Existing session transient-error retries and the 60-second batch deadline are preserved. Retry-After is honored for rate limits, cancellation interrupts backoff, and authentication failures are not retried. Knowledge-base indexing keeps billable network/5xx retries disabled and permits at most two retries for explicit HTTP 429 rejections. SDK internal parallelism/retries are disabled so they cannot multiply the scheduler's limits.

All 49 focused regression tests pass. Coverage verifies asynchronous provider limits, UTF-8 batching, bounded concurrency, out-of-order responses, cancellation of transports that ignore abort, failure checkpoints, persistent cache reopening/configuration invalidation, scoped cache clearing, finite/dimensional validation, acceleration-index migration with identical retrieval results, deterministic-ID retries, legacy duplicate cleanup, pause handling, Retry-After, authentication failures, and retrieval using the original configured model. Existing parser, token-estimation, provider and transport suites also pass. TypeScript and the production build pass; the full production build requires an 8 GB Node heap in this workspace.

## Reproduction and remaining limits

Run from the repository root. Replace the settings path with the existing Chatbox configuration file. Live mode performs normal authenticated embedding API requests; it does not modify that configuration or the user's document databases.

```powershell
node scripts/indexing-benchmark.mjs --live --baseline-ref 573ece1caea7499277c7455f7228c6e2db9e65d9 --document '<DOCUMENT_PATH>' --settings '<CONFIG_PATH>' --output baseline.json
node scripts/indexing-benchmark.mjs --live --repeat --document '<DOCUMENT_PATH>' --settings '<CONFIG_PATH>' --output optimized.json
```

Omit `--live` and `--settings` for a reproducible offline run with deterministic 1,024-dimensional vectors and 250 ms simulated request latency. That mode measures local work and does not make provider calls. Earlier controlled measurements are retained separately and are not substituted for the live comparison.

The configured provider's HTTP latency and backend queuing now dominate cold indexing. Two concurrent requests increased individual/summed HTTP latency in the measured runs, so higher concurrency is unwarranted. Larger gateway batches were not assumed safe based on the generic SDK's default 2,048 limit. Exact cosine retrieval still scales with stored vector count; this change preserves that architecture. Cache reuse requires identical embedding text, including filename/section prefixes, and cannot detect an unannounced provider model revision under the same model identifier. PDF/OCR/remote parsers have different costs and were not benchmarked here. Existing worker/UI polling can add a few seconds to the displayed end-to-end completion time.
