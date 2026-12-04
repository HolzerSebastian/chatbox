import {
  MAX_APPROVAL_TIMEOUT_SECONDS,
  resolveSmartApprovalPolicy,
  type SmartApprovalPolicy,
} from '@chatbox/core/domain/settings'
import { Button, Group, NumberInput, Text } from '@mantine/core'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getLogger } from '@/lib/utils'
import { revokePersistentApproval, revokePersistentApprovals } from '@/packages/remembered-approvals'
import { useSettingsStore } from '@/stores/settingsStore'
import * as toastActions from '@/stores/toastActions'
import { SettingRow, SettingSwitchRow, SettingsSection } from './SettingsLayout'

const log = getLogger('approval-policy')
const MAX_APPROVAL_DAYS = Math.floor(Number.MAX_SAFE_INTEGER / 86_400_000)
function describeGrant(task: string): string {
  try {
    const capability = JSON.parse(task)[1]
    if (capability?.kind === 'filesystem') return `${capability.access}: ${capability.canonicalPath}`
  } catch (error) {
    log.warn('Unable to display approval metadata', error)
  }
  return 'Exact task approval'
}

export function ApprovalPolicySection() {
  const { t } = useTranslation()
  const [days, setDays] = useState<string | number>(30)
  const [pending, setPending] = useState<'all' | 'older' | null>(null)
  const count = useSettingsStore((state) => Object.keys(state.approvalRules?.allow ?? {}).length)
  const grants = useSettingsStore((state) => state.approvalRules)
  const rawPolicy = useSettingsStore((state) => state.smartApprovalPolicy)
  const setSettings = useSettingsStore((state) => state.setSettings)
  const policy = resolveSmartApprovalPolicy(rawPolicy)
  const [seconds, setSeconds] = useState<string | number>(policy.timeoutSeconds)
  useEffect(() => setSeconds(policy.timeoutSeconds), [policy.timeoutSeconds])
  function updatePolicy(update: Partial<SmartApprovalPolicy>) {
    setSettings({ smartApprovalPolicy: { ...policy, ...update } })
  }
  function commitSeconds() {
    if (
      typeof seconds === 'number' &&
      Number.isSafeInteger(seconds) &&
      seconds >= 1 &&
      seconds <= MAX_APPROVAL_TIMEOUT_SECONDS
    ) {
      updatePolicy({ timeoutSeconds: seconds })
    } else {
      setSeconds(policy.timeoutSeconds)
    }
  }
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
    <SettingsSection bare title={t('Approval Policy')}>
      <div className="flex flex-col gap-3">
        <SettingsSection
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
          {Object.entries(grants?.details ?? {}).map(([key, detail]) => (
            <Group key={key} justify="space-between" px="md" py="xs" wrap="nowrap">
              <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
                {t(
                  detail.scope.type === 'global'
                    ? 'All chats'
                    : detail.scope.type === 'project'
                      ? 'This project'
                      : 'This chat'
                )}{' '}
                · {describeGrant(detail.task)}
              </Text>
              <Button
                variant="default"
                size="xs"
                onClick={() => {
                  void revokePersistentApproval(key).catch((error) => {
                    log.error('Failed to revoke approval', error)
                    toastActions.add(t('Failed to revoke approvals. Please try again.'))
                  })
                }}
              >
                {t('Revoke')}
              </Button>
            </Group>
          ))}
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
                  styles={{
                    root: { maxWidth: '100%', height: 'auto', minHeight: 36 },
                    label: { whiteSpace: 'normal' },
                  }}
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
        <SettingsSection>
          <Text size="sm" fw={500} px="md" pt="md">
            {t('Smart Approval Policy')}
          </Text>
          {/* biome-ignore lint/nursery/useUniqueElementIds: Setting ids are stable settings-search anchors, not DOM ids. */}
          <SettingSwitchRow
            id="approval-auto-response-timer"
            label={t('Approval Auto-Response Timer')}
            description={t('When disabled, requests wait for your answer indefinitely.')}
            checked={policy.autoResponseTimer}
            onChange={(autoResponseTimer) => updatePolicy({ autoResponseTimer })}
          />
          {/* biome-ignore lint/nursery/useUniqueElementIds: Setting ids are stable settings-search anchors, not DOM ids. */}
          <SettingRow
            id="approval-response-timeout"
            disabled={!policy.autoResponseTimer}
            label={t('Timeout for Auto-Response')}
            description={t(
              'Seconds before an unanswered approval receives the automatic response. Applies to all approval requests, including deletion.'
            )}
            control={
              <NumberInput
                aria-label={t('Timeout for Auto-Response') || undefined}
                value={seconds}
                onChange={setSeconds}
                onBlur={commitSeconds}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                }}
                min={1}
                max={MAX_APPROVAL_TIMEOUT_SECONDS}
                allowDecimal={false}
                allowNegative={false}
                disabled={!policy.autoResponseTimer}
                suffix={` ${t('seconds')}`}
                w={150}
              />
            }
          />
          {/* biome-ignore lint/nursery/useUniqueElementIds: Setting ids are stable settings-search anchors, not DOM ids. */}
          <SettingSwitchRow
            id="approve-on-timeout"
            label={t('Approve on Timeout')}
            description={t(
              'Automatically choose Allow Once when the timer expires, including for deletion. Host execution and external transfers always require manual approval. No persistent approval is saved.'
            )}
            checked={policy.approveOnTimeout}
            disabled={!policy.autoResponseTimer}
            onChange={(approveOnTimeout) => updatePolicy({ approveOnTimeout })}
          />
        </SettingsSection>
      </div>
    </SettingsSection>
  )
}
