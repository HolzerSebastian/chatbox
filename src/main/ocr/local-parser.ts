import { DEFAULT_BUILT_IN_OCR, isLocalOcrConfig, resolveBuiltInOcr, type OcrOperation } from '../../shared/built-in-ocr'
import { isPdfFilePath } from '../../shared/file-extensions'
import { BuiltInOcrConfigSchema } from '../../shared/types/settings'
import { parseFile } from '../file-parser'
import { getSettings } from '../store-node'
import { DoclingError } from './providers/docling'
import { runBuiltInOcr } from './process'

export function getOcrSettings() {
  const { builtInOcr, ocrModel } = getSettings()
  const parsed = BuiltInOcrConfigSchema.safeParse(builtInOcr)
  if (!parsed.success && builtInOcr?.provider === 'docling') {
    return { ...DEFAULT_BUILT_IN_OCR, provider: 'docling' as const }
  }
  return resolveBuiltInOcr({ builtInOcr: parsed.data, ocrModel })
}

export async function parseFileWithBuiltInOcr(filePath: string, options?: OcrOperation) {
  const config = getOcrSettings()
  // Renderer requests for Docling use the selected File's bytes over the dedicated IPC.
  if (config.provider === 'docling') throw new DoclingError('docling_settings_changed')
  if (isPdfFilePath(filePath) && isLocalOcrConfig(config) && config.mode !== 'disabled') {
    return (await runBuiltInOcr({ kind: 'pdf', filePath }, config, options)).text
  }
  return parseFile(filePath)
}
