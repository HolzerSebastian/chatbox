# RAG settings

Desktop Settings → Capabilities → RAG configures attachment and knowledge-base retrieval. Values save immediately through the normal settings store and are included in settings backups.

| Control | Default | Effect |
| --- | --- | --- |
| Embedding model | No selection | Shares `defaultEmbeddingModel` with Default Models. New attachment indexes use this selection; existing indexes retain their embedding model. Knowledge bases retain their configured model. |
| Rerank model | No selection | Shares `defaultRerankModel` with Default Models. Knowledge bases may override it. |
| Enable reranking | On | Uses a configured rerank model when available. Disabling skips the rerank request for both retrieval paths. Provider failures fall back to vector similarity. |
| Search candidates | 20 | Retrieves 1–100 passages per index. Runtime retrieves at least the applicable result limit. |
| Attachment result limit | 8 | Returns at most 1–12 passages across the queried attachments. A tool call can request fewer. |
| Knowledge base result limit | 5 | Returns at most 1–20 passages, including vector fallback. Previously vector fallback returned all 20 candidates. |
| Attachment retrieval threshold | 256 KiB | Supported attachments with parsed text above the threshold use retrieval when embedding is available. Range: 16–6,144 KiB. Applies during new attachment preparation. Parsed files above the existing 6 MiB size guard retain their inline warning behavior. |

Retrieval controls persist under `settings.rag`. Missing or invalid fields use bounded defaults. Search changes require no reindexing. The restore action resets retrieval controls while preserving model selections. Parser configuration remains in Document Parser; individual knowledge-base models remain in Knowledge Base.
