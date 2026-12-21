# Docling Serve on desktop

> Last updated: 2026-12

In **Settings → Document Parser**, choose **Local** as the document parser and **Docling (remote)** as the OCR provider. Enter the base address of your own Docling Serve instance. The address starts empty. A reverse proxy can expose the API under a path prefix. If you enter the server's browser UI address ending in `/ui/`, Chatbox uses its parent address. Tesseract is the default OCR provider and runs offline, as does RapidOCR.

Docling receives the contents of PDFs, DOCX, PPTX, XLSX and supported images (PNG, JPEG, BMP, TIFF and WebP). Explicitly selected document parsers and existing local text formats keep their usual routing. Chatbox submits each supported document as a single original file and uses the Markdown Docling produces, including headings, reading order, lists, tables and PDF page breaks. Existing size rules still determine when chat uses inline text or attachment retrieval. For Docling attachments, session retrieval uses a configured default embedding model when available. Knowledge bases use their configured embedding pipeline and keep in-progress text snapshots so indexing can resume with the same chunks.

| Setting | Default | Behavior |
| --- | --- | --- |
| Base URL | Empty | HTTP and HTTPS are supported. Use HTTPS with your organization's trusted certificates to protect traffic in transit. |
| API key | Empty | Set a key if the server requires its `X-Api-Key` header. Chatbox encrypts it with the operating system's credential facilities and binds it to the normalized server address. |
| OCR mode | Automatic | Auto detects raster content. Forced asks Docling to replace the PDF text layer with OCR. Disabled still converts document layout and text layers and skips image OCR. Chat images in automatic mode use OCR when the chat model lacks vision. |
| Server OCR engine | Tesseract for new desktop configurations | The server needs the Tesseract engine and language packs. Choose Server default or another installed engine to match your deployment. Saved engine choices are retained. |
| Recognition languages | German and English with the new Tesseract configuration | Enter engine-specific codes, for example `de` and `en` for EasyOCR or `deu` and `eng` for Tesseract. Leaving the list empty uses the server's language defaults. |
| Table structure | On | Requests structured tables using the server's table model. |
| Timeout | 300 seconds | Accepts 10–1800 seconds. The client deadline includes waiting, upload, polling and download. The request also carries a server-side document timeout. |

**Test Connection** checks OpenAPI compatibility, readiness and the protected conversion endpoint with a deliberately incomplete multipart request. **Test Document Processing** also converts a generated Markdown sample. To exercise actual image recognition, use the test for the OCR slot in **Default Models**. A Chatbox account or subscription is unnecessary for conversion.

## Conversion options and server defaults

Chatbox sends its OCR mode, engine, table-structure setting and timeout with each conversion. It sends any selected recognition languages when OCR is enabled. **Server default** in the engine selector delegates OCR engine selection to Docling. The other Chatbox settings still apply. **Table structure** is on by default and can be changed in Chatbox.

Picture description, picture classification and chart extraction use the API defaults. All three default to off in Docling Serve 1.43.0. The checkboxes in Docling's web UI apply to jobs submitted from that UI, and its saved options live in browser storage. Server administrators configure which models and presets are available. To enable these features for Chatbox uploads, Chatbox would need to request them for each conversion and preserve the resulting descriptions, classifications or chart data in the content it passes to the LLM. [Docling web UI saved options](https://github.com/docling-project/docling-serve/blob/v1.43.0/ui/src/components/SavedOptions.tsx) · [Docling Serve settings](https://github.com/docling-project/docling-serve/blob/v1.43.0/docling_serve/settings.py)

## Administration

Place `managed-settings.json` in the installed application's `resources/assets` directory, or `Contents/Resources/assets` on macOS, and restart Chatbox. The top-level `docling` setting controls the endpoint and processing options while users retain provider and OCR mode selection.

```json
{
  "docling": {
    "baseUrl": "https://docling.example.org/",
    "engine": "tesseract",
    "languages": ["deu", "eng"],
    "tables": true,
    "timeoutSeconds": 300
  }
}
```

Use the existing `builtInOcr` policy to lock the provider and OCR mode. It accepts `"docling"`, `"built-in"` (RapidOCR), `"tesseract"`, or `"configured-model"`. The `docling` options can also be nested in that policy. If both are present, the top-level `docling` options take precedence.

```json
{
  "builtInOcr": {
    "provider": "docling",
    "mode": "automatic",
    "language": "latin",
    "pdfDpi": 180,
    "maxWorkers": 1,
    "docling": {
      "baseUrl": "https://docling.example.org/"
    }
  }
}
```

Enter any API key from each desktop profile through Settings. Managed JSON and normal settings exports carry the endpoint and options only. A managed endpoint with no explicit engine or languages uses the server defaults.

## API and deployment

The integration was originally verified with Docling Serve **1.16.1** and Docling **2.89.0**. Live verification with Docling Serve **1.43.0** and Docling **2.159.1** passed using **Server default** through Electron. The generated fixtures covered asynchronous conversion of digital, scanned and mixed PDFs, synchronous image OCR and Markdown table output. [Docling Serve 1.43.0 release](https://github.com/docling-project/docling-serve/releases/tag/v1.43.0)

The explicit **Tesseract** engine returned a server-side OCR error of `'text'` on the Windows test deployment with 1.43.0. Direct API calls reproduced the failure. If you encounter it, choose **Settings → Document Parser → Server OCR engine → Server default**. The underlying cause on the server remains unverified. The built-in desktop Tesseract provider uses its own runtime.

The client checks compatible 1.x deployments against the published OpenAPI schema at the configured base URL. Expose `/openapi.json`, `/ready`, and `/version` when declared. Configure the Docling server's model assets, OCR engines, language packs, request size limits, page limits and result retention on the server. The desktop application bundles only the client integration.

- Synchronous conversion uses `POST /v1/convert/file`. Asynchronous conversion uses `POST /v1/convert/file/async`, `GET /v1/status/poll/{task_id}`, and `GET /v1/result/{task_id}`. PDFs and other files of at least 1 MiB prefer asynchronous conversion when available.
- Requests use multipart `files`, format, OCR, table, image export and timeout fields. Chatbox reads `document.md_content` and strips image placeholders. For PDFs up to 8 MiB, Chatbox also requests structured layout to restore headers, footers and footnotes omitted from Markdown when page mapping is available. Partial results surface an error so an incomplete document is visible to the user.
- PDF page references follow Docling's Markdown breaks and use the original page numbers when the layout response maps to those breaks. Blank pages omitted by the exporter can affect numbering when only Markdown is available.
- The desktop HTTP session applies application proxy settings and Chromium certificate validation. Chatbox rejects redirects and sends the optional key only to the configured endpoint. The original filename is replaced by a generic name in the upload. HTTP sends content and the optional key in cleartext.
- Conversion requests run one at a time per desktop process and the in-memory result cache is bounded. Cache identity includes the server address, available package/model versions, credential revision, processing settings and input bytes. Updated server model weights with identical reported versions may require a client restart or explicit reimport to refresh saved text.
- Client input limits are 50 MiB for documents and 24 MiB for images. A server or reverse proxy can impose lower limits. The desktop shows upload, queue, processing and retrieval stages for asynchronous jobs. Docling Serve 1.16.1 reports job states for a single uploaded document. Cancelling stops the client upload, wait or download. Server jobs already accepted remain subject to server timeouts and retention settings.
- Extracted Markdown flows through attachment and knowledge-base processing as document content. Chatbox does not follow links from Docling responses. A failed conversion surfaces an error and does not trigger a cloud parser or a different OCR provider.

[Docling Serve project and deployment documentation](https://github.com/docling-project/docling-serve)

To run the live integration tests, install the usual desktop development dependencies, set RUN_DOCLING_SERVE_TESTS to 1 and DOCLING_TEST_URL to a test instance. Set DOCLING_TEST_API_KEY if that server requires it. Then run the Vitest suite at test/integration/docling-serve.test.ts. The suite submits generated PDFs and images.
