import { canResumeImageGeneration } from '@chatbox/core/application/image-generation'
import { useState } from 'react'
import failureIllustration from '@/static/images/errors/img-fail-placeholder.png'
import errorNoticeClasses from '@/components/common/ErrorNotice.module.css'
import { DinoDash } from './DinoDash'
import { Box, Button, Flex, Stack, Text, Transition } from '@mantine/core'
import type { ImageGeneration } from '@shared/types'
import { useTranslation } from 'react-i18next'
import { GeneratedImagesGallery } from './GeneratedImagesGallery'
import { ImageGenerationErrorTips } from './ImageGenerationErrorTips'
import { LoadingShimmer } from './Shimmer'

export interface ConversationTimelineProps {
  records: ImageGeneration[]
  generating: boolean
  generatingRecordId?: string | null
  enableGame?: boolean
  onLeaveGame?: () => void
  onEdit?: (record: ImageGeneration) => void
  onRegenerate?: (record: ImageGeneration) => void
  getModelDisplayName: (record: ImageGeneration) => string
  onUseAsReference: (key: string, recordId: string) => void
  onReport?: (record: ImageGeneration) => void
  onResume: (recordId: string) => void
  onRetry: (recordId: string) => void
}

export function ConversationTimeline({
  records,
  generating,
  generatingRecordId,
  enableGame,
  onLeaveGame,
  onEdit,
  onRegenerate,
  getModelDisplayName,
  onUseAsReference,
  onReport,
  onResume,
  onRetry,
}: ConversationTimelineProps) {
  const { t } = useTranslation()
  const [startedRecordId, setStartedRecordId] = useState<string | null>(null)
  if (generatingRecordId && generatingRecordId !== startedRecordId) setStartedRecordId(generatingRecordId)
  return (
    <Stack gap="xl" role="log" aria-label={t<string>('Image Creator')}>
      {records.map((record) => {
        const waiting = (record.status === 'pending' || record.status === 'generating') && !record.generatedImages.length
        const showGame = Boolean(enableGame && waiting && startedRecordId === record.id)
        return (
        <Stack key={record.id} gap="md" data-record-id={record.id}>
          <Flex justify="flex-end">
            <Box maw="85%" px="md" py="sm" className="rounded-lg bg-[var(--chatbox-background-secondary)]">
              <Text size="xs" c="dimmed" mb={4}>
                {t('You')}
              </Text>
              <Text size="sm" className="whitespace-pre-wrap break-words">
                {record.prompt}
              </Text>
            </Box>
          </Flex>
          <Stack gap="sm">
            <Text size="xs" c="dimmed">
              {getModelDisplayName(record)}
            </Text>
            {waiting && !showGame && <LoadingShimmer />}
            {enableGame && startedRecordId === record.id && (
              <Transition mounted={showGame} transition="fade" duration={300}>
                {(style) => <DinoDash waiting={showGame} style={style} onLeaveWithFocus={onLeaveGame ?? (() => undefined)} />}
              </Transition>
            )}
            {record.status === 'error' && !record.generatedImages.length && (
              <div className={errorNoticeClasses.placeholder}>
                <img src={failureIllustration} alt="" />
              </div>
            )}
            {record.generatedImages.length > 0 && (
              <GeneratedImagesGallery
                images={record.generatedImages}
                thumbnails={record.generatedImageThumbnails}
                onUseAsReference={(key) => onUseAsReference(key, record.id)}
                onReport={onReport ? () => onReport(record) : undefined}
              />
            )}
            {record.status !== 'error' && canResumeImageGeneration(record) && !generating && (
              <Flex>
                <Button variant="light" onClick={() => onResume(record.id)}>
                  {t('Resume Generation')}
                </Button>
              </Flex>
            )}
            {record.status === 'error' && (
              <ImageGenerationErrorTips
                record={record}
                onRetry={() => onRetry(record.id)}
                onEdit={onEdit ? () => onEdit(record) : undefined}
                onResume={canResumeImageGeneration(record) ? () => onResume(record.id) : undefined}
                isRetrying={generating}
              />
            )}
            {record.status === 'done' && onRegenerate && (
              <Button variant="subtle" size="compact-sm" disabled={generating} onClick={() => onRegenerate(record)}>
                {t('Regenerate')}
              </Button>
            )}
          </Stack>
        </Stack>
        )
      })}
    </Stack>
  )
}
