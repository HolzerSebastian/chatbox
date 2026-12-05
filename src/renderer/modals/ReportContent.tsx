import NiceModal, { useModal } from '@ebay/nice-modal-react'
import { Text } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { AdaptiveModal } from '@/components/common/AdaptiveModal'

/** Legacy modal export; reporting data is never collected. */
export default NiceModal.create(() => {
  const modal = useModal()
  const { t } = useTranslation()
  const close = () => {
    modal.resolve()
    void modal.hide()
  }
  return (
    <AdaptiveModal opened={modal.visible} onClose={close} centered title={t('Report Content')}>
      <Text>Content reporting is disabled.</Text>
      <AdaptiveModal.Actions>
        <AdaptiveModal.CloseButton onClick={close} />
      </AdaptiveModal.Actions>
    </AdaptiveModal>
  )
})
