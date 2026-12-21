# Built-in desktop OCR

Choose **Settings → Document Parser → OCR provider** to select **RapidOCR (local)** or **Tesseract (local)**. Both read PDFs through the Local parser and supply text for image attachments independently of the selected document parser. Both run offline without an OCR server, account or separately installed software.

Desktop users can also select [Docling (remote)](./docling-serve.md) to convert documents and images with a self-hosted Docling Serve instance.

| Setting | Default | Behavior |
| --- | --- | --- |
| Provider | Tesseract (local) | Existing RapidOCR configurations and explicitly configured vision models keep their selection. |
| Mode | Automatic | Reads PDF pages with missing or unusable text and pages with substantial raster content. For chat images, it supplies text when the chat model lacks vision. |
| Mode | Forced | Reads every PDF page and recognizes chat images even for a vision-capable model. |
| Mode | Disabled | Uses normal PDF text extraction and skips new image recognition. Saved attachment text and existing indexes remain readable. |
| Language | Multilingual | RapidOCR offers English, German, and English, German and other Latin-script languages. German uses the Latin recognition model. Tesseract offers English, German, and English and German using the corresponding language packs. |
| PDF resolution | 180 DPI | Accepts 96–300 DPI, subject to the raster size limit. |
| OCR workers | 1 | Accepts 1–4 concurrent utility processes. Each runs one job at a time with one OCR engine. |

The Configured vision model option uses the explicitly selected model from **Default Models** for chat image OCR. A knowledge base with the Local parser can use its explicitly configured vision model when that provider is selected. A desktop Local PDF request stays local if parsing fails or yields empty text. Choosing Chatbox AI, MinerU or DeepSeek explicitly still selects that parser and its normal behavior.

## Administration

Local preferences live at `settings.builtInOcr` in the desktop configuration store. On Windows, deploy `managed-settings.json` to [`%PROGRAMDATA%\KidChat`](managed-configuration.md). On macOS, use the installed application's `Contents/Resources/assets` directory. On Linux, use `resources/assets`. Apply administrator-only write permissions and restart the app after provisioning. A valid managed object overrides the user's OCR preferences in the main process and locks the controls in Settings.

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

Set `provider` to `"tesseract"` to manage Tesseract deployments. The existing `"built-in"` value continues to select RapidOCR. Use `"en"` for English, `"de"` for German, and `"latin"` for the multilingual option.

## Processing and storage

The Local parser shares the existing PDF.js text extractor and page markers. Automatic mode checks each page's native text and image paint operators. A large raster is a candidate even when there is digital text, as with a scanned receipt below a digital heading. PDF.js renders one candidate page at a time to a Skia canvas. OCR records quadrilaterals and confidence scores in rendered pixel coordinates. Mixed pages use positional overlap to suppress duplicate lines, preserve native text and order new lines. The formatter joins closely aligned prose and leaves paragraph gaps, list items and separate columns readable. Chat attachments and knowledge-base chunks consume the page-marked text. The worker retains page-numbered OCR boxes within its layout budget.

Chat file preprocessing uses the existing size and capability rules for inline context and session attachment retrieval. Knowledge bases continue using the configured chunking, embedding, vector retrieval and reranking pipeline. An in-progress knowledge-base file retains its OCR text until indexing completes so pausing, restarting or changing settings does not shift chunk offsets. Embedding, reranking and chat models retain their own network requirements.

The main process applies a bounded queue and reports page progress. Removing a chat attachment, cancelling generation, or pausing a knowledge-base file cancels its local OCR job where applicable. Cancelling an active job stops its utility process and any Tesseract thread it owns. Idle processes exit after two minutes. Each caches successful results by input bytes, provider, engine and model revision, and relevant recognition settings, up to 64 entries and 8 MiB. New OCR text saved with chat images and PDFs uses versioned keys. Older unversioned image text and existing knowledge-base indexes remain readable. A knowledge-base indexing job that already has a text snapshot continues with that snapshot if the provider is changed midway.

## Implementation and packaging

| Implementation reviewed | Finding |
| --- | --- |
| [RapidOCR Node](https://github.com/OSpoon/RapidOCRNode) | Provides DB detection, perspective crops, line orientation classification, CTC decoding, confidence scores and geometric order. Version 0.1.1 supports the application's Node 22 baseline. It supports explicit model paths and disabling downloads. A one-line patch accepts dynamic height metadata, matching later releases. |
| [client-side-ocr](https://github.com/siva-sub/client-ocr) | Browser-oriented package based on ONNX Runtime Web and web application dependencies. |
| [filens](https://github.com/orca-zhang/filens) | Ships RapidOCR executables built on NCNN. |
| [RapidOCR-json Node API](https://github.com/NekoMio/RapidOCR-json-node-api) | Wraps a separate native executable over JSON. |
| [Tesseract.js](https://github.com/naptha/tesseract.js) | Uses the Tesseract LSTM engine compiled to WebAssembly with one set of Node worker assets across desktop targets. Its Node runtime selects an available SIMD variant. |
| [Native Tesseract](https://github.com/tesseract-ocr/tesseract) | Can run faster and supports the same model families. Shipping the executable or an addon requires target-specific Tesseract, Leptonica and image-library builds, plus platform-specific linking and signing. |

The installer includes RapidOCR v3.10.0 ONNX exports for PP-OCRv4 mobile detection, PP-OCR mobile v2.0 line orientation, PP-OCRv5 Latin recognition and PP-OCRv4 English recognition. Model hashes, dictionaries, licenses and provenance are under `assets/ocr`. ONNX Runtime Node 1.23.2 ships CPU bindings for Windows, macOS and glibc Linux on x64 and arm64. Newer versions reviewed excluded Intel macOS. [Model and dependency notices](../../assets/ocr/NOTICE.md)

The bundled ONNX Runtime binaries for RapidOCR target macOS 13.4 or later on Intel and Apple Silicon. Linux builds target glibc-based distributions. Both local engines use platform-specific Sharp and Canvas bindings for image and PDF processing.

On Linux, Electron can expose system GLib symbols to Sharp. This can produce GLib `g_object_ref` and `g_object_unref` errors during image processing. [Sharp’s Electron guidance](https://sharp.pixelplumbing.com/install/#electron-and-linux)

Tesseract uses Tesseract.js and its matching WebAssembly core at version 7.0.0. It bundles the smaller integer LSTM models from `tessdata_fast` 4.1.0. Each utility process loads the selected engine only on its first recognition request. Tesseract uses a Node worker thread inside the utility process, receives preprocessed pixels as PNG bytes, and reads models from an explicit local directory with its disk cache disabled. Model files are checked against pinned SHA-256 hashes before worker startup. Tesseract's word confidences and boxes are aggregated into ordered lines with confidence in the shared 0–1 scale. Failures surface through the existing OCR errors without switching providers. [Tesseract redistribution notices](../../assets/ocr/tesseract/NOTICE.md)

The npm production lockfile pins runtime dependencies. The before-pack hook installs dependencies for the target architecture, applies the same RapidOCR change as pnpm and keeps the selected ONNX Runtime platform binaries. The after-pack hook checks native binaries, PDF.js resources, model hashes, and the Tesseract Node worker and WASM files in ASAR. Native shared libraries are outside the archive. Tesseract's browser bundles are excluded.

## Limits and verification

- PDF input is limited to 50 MiB. Image input is limited to 24 MiB encoded and 36 million decoded pixels. PDF page rasters are capped at 4096 pixels per side and 12 million pixels. Only the first frame of animated images is recognized.
- Automatic mode uses text quality and raster coverage heuristics. A small embedded scan on a digital page can require forced mode. RapidOCR classifies 180-degree line orientation. Tesseract uses automatic page segmentation and the shared EXIF normalization. Rotated pages, complex columns, tables and handwriting can yield imperfect results.
- Tesseract's cold start loads WASM and one or two trained-data files. High-resolution pages and concurrent workers increase memory usage. Each utility process keeps the active engine warm and releases it when switching engines or going idle.
- Run the OCR, file parser and attachment tests under Vitest. To smoke-test a packaged production build, launch Electron with `scripts/test-desktop-ocr.cjs --ocr-resources=<packaged resources directory>` on the target architecture with outbound connections blocked. The harness creates a clean profile and also blocks Node networking and executable launches in the utility process. It checks both providers, language selection, confidences and positions, native, scanned and mixed PDFs, forced mode, duplicate suppression, separate caches and missing or corrupt models.
