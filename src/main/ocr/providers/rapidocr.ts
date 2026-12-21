import path from 'node:path'
import type { LocalOcrConfig } from '../../../shared/built-in-ocr'
import type { OcrEngine } from './types'

export async function createRapidOcr(modelDir: string, language: LocalOcrConfig['language']): Promise<OcrEngine> {
  const { RapidOCR } = await import('rapidocr-node')
  // The Latin recognition model includes German. RapidOCR ships no dedicated German model.
  const english = language === 'en'
  const engine = await RapidOCR.create({
    autoDownloadModels: false,
    modelDirectory: modelDir,
    detectionModelPath: path.join(modelDir, 'ch_PP-OCRv4_det_mobile.onnx'),
    classifierModelPath: path.join(modelDir, 'ch_ppocr_mobile_v2.0_cls_mobile.onnx'),
    recognitionModelPath: path.join(
      modelDir,
      english ? 'en_PP-OCRv4_rec_mobile.onnx' : 'latin_PP-OCRv5_rec_mobile.onnx'
    ),
    dictionaryPath: path.join(modelDir, english ? 'en_dict.txt' : 'ppocrv5_latin_dict.txt'),
    useClassifier: true,
    intraOpNumThreads: 1,
    batchSize: 4,
  })

  return {
    async recognize(image) {
      const { lines } = await engine.recognize(image)
      return { text: lines.map((line) => line.text).join('\n'), lines }
    },
    close: () => engine.close(),
  }
}
