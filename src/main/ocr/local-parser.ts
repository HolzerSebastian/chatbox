import { isLocalOcrConfig, resolveBuiltInOcr, type OcrOperation } from '../../shared/built-in-ocr'
import { isPdfFilePath } from '../../shared/file-extensions'
import { BuiltInOcrConfigSchema } from '../../shared/types/settings'
import { parseFile } from '../file-parser'
import { getSettings } from '../store-node'
import { runBuiltInOcr } from './process'

export function getOcrSettings() {
  const { builtInOcr, ocrModel } = getSettings()
  return resolveBuiltInOcr({ builtInOcr: BuiltInOcrConfigSchema.safeParse(builtInOcr).data, ocrModel })
}

export async function parseFileWithBuiltInOcr(filePath: string, options?: OcrOperation) {
  const config = getOcrSettings()
  if (isPdfFilePath(filePath) && isLocalOcrConfig(config) && config.mode !== 'disabled') {
    return (await runBuiltInOcr({ kind: 'pdf', filePath }, config, options)).text
  }
  return parseFile(filePath)
}
