import fs from 'node:fs'
import type { ModelMessage } from 'ai'
import { isDoclingDocument, isLocalOcrConfig, type OcrOperation } from '../../../shared/built-in-ocr'
import {
  isEpubFilePath,
  isLegacyOfficeFilePath,
  isOfficeFilePath,
  isPdfFilePath,
  isTextFilePath,
} from '../../../shared/file-extensions'
import type { DocumentParserType } from '../../../shared/types/settings'
import { parseFile } from '../../file-parser'
import { runDocling } from '../../ocr/docling-service'
import { getOcrSettings, parseFileWithBuiltInOcr } from '../../ocr/local-parser'
import { runBuiltInOcr } from '../../ocr/process'
import { getVisionProvider } from '../model-providers'
import type { DocumentParser, ParserFileMeta } from './types'

/**
 * Local document parser
 * Uses built-in libraries for document parsing
 * Supports Office files, PDFs, images, EPUB and text files.
 */
export class LocalParser implements DocumentParser {
  readonly type: DocumentParserType = 'local'

  constructor(private kbId?: number) {}

  async parse(filePath: string, meta: ParserFileMeta, options?: OcrOperation): Promise<string> {
    const image = meta.mimeType.startsWith('image/')
    const config = options || image ? getOcrSettings() : undefined
    if (
      options &&
      config?.provider === 'docling' &&
      (isDoclingDocument(filePath) || (image && config.mode !== 'disabled'))
    ) {
      return (await runDocling({ filePath }, config, options)).text
    }
    if (isLegacyOfficeFilePath(filePath)) {
      throw new Error(
        'Legacy Office formats (.doc/.xls/.ppt) are not supported by local parser. Please convert to .docx/.xlsx/.pptx or switch document parser to Chatbox AI.'
      )
    }

    if (isPdfFilePath(filePath) && options) {
      return parseFileWithBuiltInOcr(filePath, options)
    }

    if (isOfficeFilePath(filePath)) {
      return await parseFile(filePath)
    }

    if (image) {
      if (config?.mode === 'disabled') throw new Error('OCR is disabled in Document Parser settings')
      if (config?.provider === 'docling') throw new Error('Docling requires reindexing this image from the beginning')
      if (isLocalOcrConfig(config) && options) {
        return (await runBuiltInOcr({ kind: 'image', filePath }, config, options)).text
      }
      return await this.parseImage(filePath, meta)
    }

    if (isEpubFilePath(filePath)) {
      return await parseFile(filePath)
    }

    if (isTextFilePath(filePath)) {
      return await parseFile(filePath)
    }

    throw new Error(`Unsupported file type: ${meta.mimeType}`)
  }

  /**
   * Parse image file using vision model (OCR)
   */
  private async parseImage(filePath: string, meta: ParserFileMeta): Promise<string> {
    if (!this.kbId) {
      throw new Error('Knowledge base ID required for image parsing')
    }

    const vision = await getVisionProvider(this.kbId)
    if (!vision) {
      throw new Error('Vision model not configured for this knowledge base')
    }

    const { model: visionModel } = vision

    // Read image as base64
    const imageBase64 = fs.readFileSync(filePath, { encoding: 'base64' })
    const dataUrl = `data:${meta.mimeType};base64,${imageBase64}`

    // Assemble chat message with image
    const msg: ModelMessage = {
      role: 'user',
      content: [
        {
          type: 'text',
          text: 'OCR the following image into Markdown. Do not surround your output with triple backticks.',
        },
        { type: 'image', image: dataUrl, mediaType: meta.mimeType },
      ],
    }

    const chatResult = await visionModel.chat([msg], {})
    const text = chatResult.contentParts
      .filter((p) => p.type === 'text')
      .map((p: { type: 'text'; text: string }) => p.text)
      .join('')

    return text
  }
}
