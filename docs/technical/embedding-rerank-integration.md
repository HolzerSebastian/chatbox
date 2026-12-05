# Embedding and rerank integration investigation

Verified on 2026-12-05. This describes the existing Chatbox implementations and the targeted fixes.

## Findings

The configured custom OpenAI provider, key and exact embedding model ID resolved correctly. The first embedding call failed before HTTP: Node fetch returned `UNABLE_TO_VERIFY_LEAF_SIGNATURE` / `unable to verify the first certificate`. This explains the absence of NGINX HTTP access-log entries and progress remaining at zero after chunking.

Custom OpenAI and custom Responses embedding adapters previously omitted Chatbox's fetch adapter. Main-process model dependencies also used Node fetch, whereas desktop inference uses Electron's default network session. The fix uses the existing desktop network transport, including its certificate trust and proxy configuration. TLS verification remains enabled. No URL, model ID or credential is hardcoded.

The configured server was checked independently through Electron: both one-input and two-input embedding requests returned HTTP 200 and 1536-dimensional vectors. Its native rerank endpoint returned HTTP 200 with a top-level `error` field, without `results`. That response requires backend adaptation.

Other defects fixed:

- Model testing always invoked chat, vision and tool calls regardless of the configured type. Embedding tests now exercise single and batch inference; rerank tests exercise the existing native client. Unsaved model types in the edit dialog are respected.
- Retrieval used the current default embedding model even for indexes built with a different model. It now queries each index using its recorded indexing model, validates dimensions, and reports vector-query failures.
- Cached embedding/rerank clients could retain old URLs or keys for one minute. These lightweight clients are now resolved from current settings for each operation; unrelated vision caching is unchanged.
- Reranking filtered empty texts but mapped response indexes into the unfiltered result list. Mapping now uses the filtered candidates. Missing results, invalid/duplicate indexes and non-finite scores are rejected; failed optional reranking retains vector results.
- Embedding batches now validate counts, dimensions and finite values before storage. Unsupported embedding adapters produce a configuration error instead of passing null into the SDK.
- Errors now distinguish HTTP/model-access, TLS/network, response-contract and local-database failures. SDK request and response bodies are excluded from diagnostics.

## Attachment and RAG workflow

1. `sessionHelpers.ts` and the existing attachment service parse the picked file and store parsed text in blob storage. Text files use the local parser. Parsing cost and embedding inference cost are separate.
2. Desktop-supported parsed text over 256 KiB uses session retrieval when the user explicitly configured a default embedding model. Smaller files stay inline. Removing the default embedding model returns these files to inline handling, explaining why attachment then appears to work. Text over the existing 6 MiB parsed-content limit stays inline with a warning; these rules were preserved.
3. IPC creates a pending attachment in the metadata SQLite database. The main worker resolves `providerId:modelId`, splitting only the first colon so model IDs containing colons remain intact. Existing provider registry factories resolve the current host, authentication and model metadata.
4. Plain text uses the existing parent/child chunker: parent target 1600 characters, hard cap 2400; child size 448 characters, overlap 64. Structured file types keep their existing section-aware pipeline. Chunk metadata and parent text are persisted before inference.
5. One chunk is embedded to discover vector dimensions. The worker initializes `sa_<attachmentId>` in the separate LibSQL vector database with that dimension, then embeds batches of at most 50. The first probe vector is reused. Vectors are checked before upsert; completed progress is checkpointed only after successful storage.
6. An explicit retry can resume a valid checkpoint. A changed embedding model, dimension or missing vector index causes a rebuild. The worker keeps its existing cancellation and transient-error retry behavior, with a bounded 60-second batch deadline.
7. The chat model receives attachment descriptors and calls `query_session_attachment`. IPC embeds the query in each attachment's recorded model space, queries the local vector indexes, optionally reranks candidates, deduplicates parents and returns the final hits. Parent-reading is scoped to allowed attachment IDs; parent text then supplies the model's RAG context.

Knowledge Base continues using the same model registry, Mastra chunker and LibSQL vector store. Its existing 1200-character chunks, 150-character overlap and 50-item batches remain unchanged. It now uses the shared vector validation and native rerank client factory as well.

## Embedding wire contract

For OpenAI-compatible providers:

```http
POST <normalized-provider-base>/embeddings
Authorization: Bearer <effective-provider-key>
Content-Type: application/json
```

```json
{"model":"<exact-model-id>","input":["<text-1>","<text-2>"],"encoding_format":"float"}
```

Both SDK `embed(value)` and `embedMany(values)` serialize inputs as arrays. The expected standard response is:

```json
{"data":[{"index":0,"embedding":[0.1,0.2]},{"index":1,"embedding":[0.3,0.4]}],"usage":{"prompt_tokens":10,"total_tokens":10}}
```

The example vectors are abbreviated. Every vector must be nonempty, finite and consistently dimensioned; dimensions are discovered rather than hardcoded. The current compatible SDK maps response data in array order, so the backend should return vectors in input order. Standard optional usage/model/object fields are accepted. Other existing providers retain their SDK-native embedding contracts.

The existing host normalizer supplies `/v1` when appropriate; an explicit custom API path can preserve an unversioned base. A chat API path is never substituted for `/embeddings`. Thus bases ending in `/openai` or `/desktop` can resolve to `/openai/embeddings`, `/desktop/embeddings`, or their `/v1` variants according to the existing settings. No Open WebUI translation is added.

## Native rerank wire contracts

For ordinary providers, Chatbox uses the existing `cohere-ai` `CohereClient.rerank` method, **not** chat completions or the Cohere v2 method:

```http
POST <configured-base-with-trailing-/v1-removed>/v1/rerank
Authorization: Bearer <effective-provider-key>
Content-Type: application/json
```

```json
{"model":"<exact-rerank-model-id>","query":"<query>","documents":["<text-1>","<text-2>"],"top_n":2}
```

```json
{"results":[{"index":1,"relevance_score":0.9},{"index":0,"relevance_score":0.2}]}
```

Indexes are zero-based positions in the submitted documents. Scores must be finite; results must not repeat indexes. The SDK translates `topN` to `top_n` and `relevance_score` to internal `relevanceScore`. Its optional response ID, document and metadata fields are accepted. The SDK removes a final `/v1` from the configured base to avoid a duplicated version prefix while preserving earlier path segments. For example, a base of `https://example.test/desktop/v1` yields `https://example.test/desktop/v1/rerank`. Requests have a 30-second timeout and no automatic transport retries. API-key authentication is Bearer; Chatbox AI retains its license-token authentication.

Existing DashScope handling is preserved:

- `qwen3-rerank`: `POST <DashScope-origin>/compatible-api/v1/reranks`, body `{model,query,documents,top_n}`, response `{results:[{index,relevance_score}]}`.
- Other DashScope rerank models: `POST <DashScope-origin>/api/v1/services/rerank/text-rerank/text-rerank`, body `{model,input:{query,documents},parameters:{top_n,return_documents:false}}`, response `{output:{results:[{index,relevance_score}]}}`.

Both use Bearer authentication. The same existing client is shared between model testing and RAG; the former main-process import remains a compatibility re-export.

## Diagnostics and validation

Controlled `[RAG]` console events report provider/model IDs, sanitized embedding endpoint, attachment/file IDs, batch offsets/counts, dimensions and sanitized failures. API keys, full request/response objects, document chunks and query previews are excluded. Existing general-purpose logging remains disabled. Attachment errors persist in metadata and are exposed in the tooltip/error dialog; the debug snapshot retains indexing stage, progress, model and dimensions.

Regression coverage includes model-type dispatch, single/batched serialization, four provider-base variants, exact model IDs with colons, authentication, current settings resolution, malformed responses/vectors, native rerank contracts, indexing/checkpoint recovery, retrieval using the recorded model, parent scoping, and existing inline/local attachment handling.

The three supplied text files (218, 278920 and 698920 bytes) passed the real worker/SDK/LibSQL indexing-and-retrieval tests with controlled 1536-dimensional embedding responses. Document contents were not sent to the live backend during this regression run. Separate live Electron checks used short synthetic inputs and verified real single/batched embeddings. Retrieval relevance and a complete live chat-answer evaluation were not measured by the controlled-vector tests.

On Windows, native LibSQL handles can remain locked until the test worker exits. Tests close metadata clients and tolerate only that specific `EBUSY` cleanup condition; inference assertions remain mandatory.

Validation results: 135 tests passed in the combined 13-suite run; the final transport run added one HarmonyOS regression, bringing unique regression coverage to 136 passing tests. TypeScript passed. The full production build (main, preload and renderer) passed with an 8 GiB Node heap after the default heap was exhausted. Existing dependency-eval and bundle-size warnings remain.

Legacy attachments without a recorded embedding model retain the existing current-default fallback, with dimension validation. If the historical embedding model for such an index changed, reindex the attachment.

## Remaining backend requirements

The native rerank endpoint must return the Cohere v1 success format above. HTTP 200 with `{error:...}` is rejected by model testing and triggers vector-only fallback during optional RAG reranking. Backend failures should use appropriate non-2xx statuses. Server-side translation is sufficient; Chatbox does not implement Open WebUI Pipe Function handling.

The server's certificate chain should also validate in Node if Node-based clients are expected to access it. This is independent of embedding payload compatibility. Chatbox now uses the already-working Electron desktop network session without weakening TLS verification.
