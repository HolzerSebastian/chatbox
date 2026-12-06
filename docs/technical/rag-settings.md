# Documents / RAG settings

Desktop Settings → Capabilities → Documents / RAG appears after Document Parser. It is registered in both the full-page router and the desktop modal router. Missing `settings.rag` entries receive defaults during hydration and at each runtime entry point. No config edit is needed to open the page.

Model selection remains in Default Models. The document page shows the current embedding and rerank model names without provider prefixes and links to `/settings/default-models#model-slot-embedding`; the destination scrolls to the embedding card, followed by the rerank card. Each control description begins with its technical setting name in brackets (for example, `[Top K]`). Knowledge bases retain their own model overrides and existing indexes retain their original embedding model.

| Requested setting | Page control | Default | Runtime behavior |
| --- | --- | --- | --- |
| Embedding batch size | Passages per indexing request | 0 (automatic) | Groups document passages for indexing. User values are capped by provider item and token limits. |
| Async embedding processing | Prepare passages in parallel | On | Off processes one group at a time. SDK parallel-call support is respected. |
| Max concurrent embedding requests | Parallel indexing requests | 2 | Shared limit across indexing jobs. 0 removes the app limit; provider constraints still apply. Durable checkpoints commit in order. |
| Full text threshold | Use full text up to | 262,144 characters | Supported extracted text above this size uses retrieval when available. Smaller/equal files include all extracted text, including when line-based preview limits would otherwise apply. Applies during attachment preparation. |
| Hybrid search | Match meaning and keywords | Off | Combines semantic retrieval and keyword matches with reciprocal rank fusion. Available for attachments and knowledge bases; no rebuild required. |
| Enrich hybrid search | Include document details in keyword search | On | Adds filename, title, section and snippet fields to lexical matching when available. Disabled in the UI when hybrid search is off. |
| Reranking | Choose the best matches with a model | On | Reorders candidates with the configured rerank model. Failure/unavailability falls back to the current search ranking. Independent of hybrid search. |
| Rerank batch size | Passages per ranking request | 0 (all candidates) | Sends candidates in groups, maps batch-local indices, combines scores and keeps the best results. Smaller groups make more requests. |
| Top K | Passages to consider | 20 | Candidate budget per question. Attachment results across indexes are capped before reranking. Retrieves at least the included-passage limit. |
| Top K reranker | Passages to include from attachments / knowledge bases | 8 / 5 | Separate existing limits for the two retrieval paths. Caps context after search and optional reranking, including fallback results. |
| RAG template prompt | Instructions for document answers | Provided Open WebUI template | Uses the instructions from `C:\dev\Clipboard\20261206\rag_template.txt`. The app adds retrieved sources and the query automatically. Existing `{{CONTEXT}}` / `{{QUERY}}` templates also work. Empty instructions use the default. |

Right-click a prepared draft attachment and choose “Use Full Text” to explicitly override retrieval. The card shows a small full-text icon beside its status indicator when full text is enabled, including files within the configured full-text threshold. The choice persists on the message, prevents indexing/tool registration for that file and bypasses line-based previews. In agent mode, workspace paths remain available alongside the complete text. Compacted messages still carry references rather than repeating full documents.

Accepted document attachments enter the composer immediately with “Queued...” feedback. Preparation starts after a paint opportunity, outside the React state updater; mixed uploads queue documents before image conversion or blob storage. Removing a queued attachment cancels its deferred preparation.

The legacy `attachmentThresholdKiB` preference is converted to a character count before settings are merged with defaults; it remains a compatibility field and is not duplicated in the UI. Parsed text above the existing 6 MiB size guard retains the existing inline-warning behavior unless full text is explicitly selected.

All controls save immediately through the normal settings store and settings backups. Preparation controls apply to subsequent indexing jobs; search controls apply to subsequent searches. Restore document defaults resets these controls and the prompt while preserving model selections. Parser configuration remains in Document Parser.
