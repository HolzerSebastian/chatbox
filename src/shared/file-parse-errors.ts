/**
 * Stable error codes produced by the desktop local file parser (src/main/file-parser.ts)
 * and surfaced to the user by the renderer's FileParseError modal.
 *
 * These are shared so the main process can tag a parse failure with a specific
 * reason and the renderer can render an accurate, actionable message instead of
 * the generic "unsupported file" fallback.
 */

/** A password-protected PDF that pdfjs cannot read without the password. */
export const LOCAL_PARSER_PDF_PASSWORD_PROTECTED_ERROR = 'pdf_password_protected'

/** A file that exceeds the local parser size guard (see LOCAL_PARSER_MAX_PDF_FILE_SIZE). */
export const LOCAL_PARSER_FILE_TOO_LARGE_ERROR = 'local_parser_file_too_large'

/** File preprocessing completed without producing any readable attachment content. */
export const EMPTY_ATTACHMENT_CONTENT_ERROR = 'empty_attachment_content'
export const BUILT_IN_OCR_FAILED = 'built_in_ocr_failed'
export const PARSING_CANCELLED = 'parsing_cancelled'

export const DOCLING_ERRORS = {
  docling_configuration: 'Set a valid Docling Serve base URL in Document Parser settings.',
  docling_authentication: 'Docling rejected the API key. Check the key in Document Parser settings.',
  docling_incompatible: 'The server does not expose a compatible Docling Serve conversion API.',
  docling_unavailable: 'Docling is unavailable. Check your connection, company VPN, or proxy settings.',
  docling_busy: 'Docling is busy. Try again after other documents have finished.',
  docling_timeout: 'Docling processing timed out. Increase the timeout or try a smaller document.',
  docling_input:
    'Docling rejected the file or processing options. Check the file format, server limits, and OCR settings.',
  docling_invalid_response: 'Docling returned an invalid conversion response.',
  docling_conversion:
    'Docling could not read the entire document. Check the file or explicitly select another OCR provider.',
  docling_settings_changed: 'OCR settings changed during processing. Retry with the selected provider.',
} as const

export type DoclingErrorCode = keyof typeof DOCLING_ERRORS

export function isDoclingErrorCode(value: string): value is DoclingErrorCode {
  return Object.hasOwn(DOCLING_ERRORS, value)
}

/** Chatbox AI cloud parsing was requested, but no license key is configured. */
export const CHATBOX_AI_PARSER_LICENSE_KEY_REQUIRED_ERROR = 'chatbox_ai_parser_license_key_required'

/**
 * Upper bound on PDF size for local parsing. pdfjs reads the whole file into a
 * Buffer and keeps another copy internally, so a very large PDF can hold 2-3x its
 * size in the main process and OOM low-memory machines. Mirrors the remote path's
 * KNOWLEDGE_BASE_MAX_FILE_SIZE (50 MB).
 */
export const LOCAL_PARSER_MAX_PDF_FILE_SIZE = 50 * 1024 * 1024
export const LOCAL_PARSER_MAX_PDF_FILE_SIZE_LABEL = '50 MB'

/**
 * Error codes the local parser raises intentionally. The IPC layer only forwards
 * a failure's message to the renderer as an `errorCode` when it is one of these,
 * so arbitrary internal error text never leaks to the UI.
 */
export const KNOWN_LOCAL_PARSER_ERROR_CODES: ReadonlySet<string> = new Set([
  LOCAL_PARSER_PDF_PASSWORD_PROTECTED_ERROR,
  LOCAL_PARSER_FILE_TOO_LARGE_ERROR,
  ...Object.keys(DOCLING_ERRORS),
])

/** Local parser errors that cloud fallback cannot recover (encrypted / oversized). */
export const NON_RECOVERABLE_LOCAL_PARSER_ERROR_CODES: ReadonlySet<string> = new Set([
  LOCAL_PARSER_PDF_PASSWORD_PROTECTED_ERROR,
  LOCAL_PARSER_FILE_TOO_LARGE_ERROR,
  BUILT_IN_OCR_FAILED,
  PARSING_CANCELLED,
  ...Object.keys(DOCLING_ERRORS),
])
