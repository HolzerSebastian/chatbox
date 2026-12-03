import { Button, Group, NumberInput, Text } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getLogger } from '@/lib/utils'
import { revokePersistentApprovals } from '@/packages/remembered-approvals'
import { useSettingsStore } from '@/stores/settingsStore'
import * as toastActions from '@/stores/toastActions'
import { SettingRow, SettingsSection } from './SettingsLayout'

const log = getLogger('approval-policy')
const MAX_APPROVAL_DAYS = Math.floor(Number.MAX_SAFE_INTEGER / 86_400_000)

export function ApprovalPolicySection() {
  const { t } = useTranslation()
  const [days, setDays] = useState<string | number>(30)
  const [pending, setPending] = useState<'all' | 'older' | null>(null)
  const count = useSettingsStore((state) => Object.keys(state.approvalRules?.allow ?? {}).length)
  const validDays = typeof days === 'number' && Number.isSafeInteger(days) && days >= 1 && days <= MAX_APPROVAL_DAYS

  async function revoke(kind: 'all' | 'older') {
    if (pending || (kind === 'older' && !validDays)) return
    setPending(kind)
    try {
      const removed = await revokePersistentApprovals(kind === 'older' ? Number(days) : undefined)
      toastActions.add(t('Revoked {{count}} persistent approvals.', { count: removed }))
    } catch (error) {
      log.error('Failed to revoke persistent approvals:', error)
      toastActions.add(t('Failed to revoke approvals. Please try again.'))
    } finally {
      setPending(null)
    }
  }

  return (
    <SettingsSection
      title={t('Approval Policy')}
      footer={
        <Text size="xs" c="chatbox-tertiary">
          {t('Persistent approvals: {{count}}', { count })}
        </Text>
      }
    >
      {/* biome-ignore lint/nursery/useUniqueElementIds: Setting ids are stable settings-search anchors, not DOM ids. */}
      <SettingRow
        id="revoke-all-approvals"
        label={t('All persistent approvals')}
        description={t('Forget every decision saved with Allow Always, including chat and project approvals.')}
        controlLayout="block"
        control={
          <Button
            variant="default"
            styles={{ root: { maxWidth: '100%', height: 'auto', minHeight: 36 }, label: { whiteSpace: 'normal' } }}
            disabled={pending !== null || count === 0}
            loading={pending === 'all'}
            onClick={() => void revoke('all')}
          >
            {t('Revoke All Persistent Approvals')}
          </Button>
        }
      />
      {/* biome-ignore lint/nursery/useUniqueElementIds: Setting ids are stable settings-search anchors, not DOM ids. */}
      <SettingRow
        id="revoke-older-approvals"
        label={t('Older approvals')}
        description={t(
          'Forget approvals granted at least the specified number of days ago. Approvals without a recorded date are included.'
        )}
        controlLayout="block"
        control={
          <Group gap="sm" wrap="wrap" align="flex-end">
            <NumberInput
              label={t('Days')}
              aria-label={t('Days') || undefined}
              value={days}
              onChange={setDays}
              min={1}
              max={MAX_APPROVAL_DAYS}
              allowDecimal={false}
              allowNegative={false}
              disabled={pending !== null}
              w={110}
            />
            <Button
              variant="default"
              styles={{ root: { maxWidth: '100%', height: 'auto', minHeight: 36 }, label: { whiteSpace: 'normal' } }}
              disabled={pending !== null || !validDays || count === 0}
              loading={pending === 'older'}
              onClick={() => void revoke('older')}
            >
              {t('Revoke Approvals Older Than {{days}} Days', { days: validDays ? days : 'N' })}
            </Button>
          </Group>
        }
      />
    </SettingsSection>
  )
}
