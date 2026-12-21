import type { OcrProgress } from '@shared/built-in-ocr'
import type { TFunction } from 'i18next'

export function getOcrProgressLabel(progress: OcrProgress, t: TFunction) {
  if ('completed' in progress) return t('Reading page {{completed}} of {{total}}', progress)
  switch (progress.stage) {
    case 'uploading':
      return t('Uploading to Docling')
    case 'queued':
      return t('Queued on Docling')
    case 'processing':
      return t('Processing with Docling')
    case 'downloading':
      return t('Retrieving Docling result')
    case 'complete':
      return t('Docling conversion complete')
  }
}
