# Built-in desktop OCR

Choose **Settings → Document Parser → OCR provider → Built-in OCR**. Built-in OCR reads PDFs through the Local parser and supplies text for image attachments independently of the selected document parser. It runs offline without Python, an OCR server or a Chatbox AI subscription.

| Setting | Default | Behavior |
| --- | --- | --- |
| Provider | Built-in OCR | Installations with an explicitly configured OCR model continue to select that model until the provider is changed. |
| Mode | Automatic | Reads PDF pages with missing or unusable text and pages with substantial raster content. For chat images, it supplies text when the chat model lacks vision. |
| Mode | Forced | Reads every PDF page and recognizes chat images even for a vision-capable model. |
| Mode | Disabled | Uses normal PDF text extraction and skips new image recognition. Saved attachment text and existing indexes remain readable. |
| Language | Latin | Recognizes German, English and other Latin-script languages. The English-only option selects a separate model. |
| PDF resolution | 180 DPI | Accepts 96–300 DPI, subject to the raster size limit. |
| OCR workers | 1 | Accepts 1–4 concurrent utility processes. Each runs one job at a time with one ONNX inference thread. |

The Configured vision model option uses the explicitly selected model from **Default Models** for chat image OCR. A knowledge base with the Local parser can use its explicitly configured vision model when that provider is selected. A desktop Local PDF request stays local if parsing fails or yields empty text. Choosing Chatbox AI, MinerU or DeepSeek explicitly still selects that parser and its normal behavior.

## Administration

Local preferences live at `settings.builtInOcr` in the desktop configuration store. Deployments can put `managed-settings.json` in the installed application's `resources/assets` directory, or `Contents/Resources/assets` on macOS. Apply installation-directory permissions and restart the app after provisioning. A valid managed object overrides the user's OCR preferences in the main process and locks the controls in Settings.

```json
{
  "builtInOcr": {
    "provider": "built-in",
    "mode": "automatic",
    "language": "latin",
    "pdfDpi": 180,
    "maxWorkers": 1
  }
}
```

## Processing and storage

The Local parser shares the existing PDF.js text extractor and page markers. Automatic mode checks each page's native text and image paint operators. A large raster is a candidate even when there is digital text, as with a scanned receipt below a digital heading. PDF.js renders one candidate page at a time to a Skia canvas. OCR records quadrilaterals and confidence scores in rendered pixel coordinates. Mixed pages use positional overlap to suppress duplicate lines, preserve native text and order new lines. The worker includes page-numbered OCR boxes within its layout budget. Chat attachments and knowledge-base chunks consume the established page-marked plain text format.

Chat file preprocessing uses the existing size and capability rules for inline context and session attachment retrieval. Knowledge bases continue using the configured chunking, embedding, vector retrieval and reranking pipeline. An in-progress knowledge-base file retains its OCR text until indexing completes so pausing, restarting or changing settings does not shift chunk offsets. Embedding, reranking and chat models retain their own network requirements.

The main process applies a bounded queue and reports page progress. Removing a chat attachment, cancelling generation, or pausing a knowledge-base file cancels its local OCR job where applicable. Cancelling an active job stops its utility process, so the next job initializes a fresh session. Idle processes exit after two minutes. Each caches successful results by input bytes and recognition settings, up to 64 entries and 8 MiB. Chat attachments also use the persistent attachment text cache with an OCR-specific key.

## Implementation and packaging

| Implementation reviewed | Finding |
| --- | --- |
| [RapidOCR Node](https://github.com/OSpoon/RapidOCRNode) | Provides DB detection, perspective crops, line orientation classification, CTC decoding, confidence scores and geometric order. Version 0.1.1 supports the application's Node 22 baseline. It supports explicit model paths and disabling downloads. A one-line patch accepts dynamic height metadata, matching later releases. |
| [client-side-ocr](https://github.com/siva-sub/client-ocr) | Browser-oriented package based on ONNX Runtime Web and web application dependencies. |
| [filens](https://github.com/orca-zhang/filens) | Ships RapidOCR executables built on NCNN. |
| [RapidOCR-json Node API](https://github.com/NekoMio/RapidOCR-json-node-api) | Wraps a separate native executable over JSON. |

The installer includes RapidOCR v3.10.0 ONNX exports for PP-OCRv4 mobile detection, PP-OCR mobile v2.0 line orientation, PP-OCRv5 Latin recognition and PP-OCRv4 English recognition. Model hashes, dictionaries, licenses and provenance are under `assets/ocr`. ONNX Runtime Node 1.23.2 ships CPU bindings for Windows, macOS and glibc Linux on x64 and arm64. Newer versions reviewed excluded Intel macOS. [Model and dependency notices](../../assets/ocr/NOTICE.md)

The npm production lockfile pins runtime dependencies. The before-pack hook installs dependencies for the target architecture, applies the same RapidOCR change as pnpm and keeps the selected ONNX Runtime platform binaries. The after-pack hook checks native binaries, PDF.js resources and model hashes. Shared libraries are outside Electron's ASAR archive.

## Limits and verification

- PDF input is limited to 50 MiB. Image input is limited to 24 MiB encoded and 36 million decoded pixels. PDF page rasters are capped at 4096 pixels per side and 12 million pixels. Only the first frame of animated images is recognized.
- Automatic mode uses text quality and raster coverage heuristics. A small embedded scan on a digital page can require forced mode. The classifier handles 180-degree line orientation. Complex columns, tables and handwriting can yield imperfect results.
- Run the OCR, file parser and attachment tests under Vitest. To smoke-test a packaged production build, launch Electron with `scripts/test-desktop-ocr.cjs --ocr-resources=<packaged resources directory>` on the target architecture with outbound connections blocked. It loads the packaged worker from ASAR and checks language selection, confidences and positions, scanned and mixed PDFs, forced mode, duplicate suppression and repeat-input caching.
