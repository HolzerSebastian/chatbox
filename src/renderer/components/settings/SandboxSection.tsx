import { Button, Group, Select, Text } from '@mantine/core'
import { DEFAULT_SANDBOX_PREFERENCES, type SandboxPreferences } from '@shared/work-mode-policy'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getLogger } from '@/lib/utils'
import platform from '@/platform'
import { settingsService } from '@/settings-runtime'
import { useSettingsStore } from '@/stores/settingsStore'
import * as toastActions from '@/stores/toastActions'
import { SettingRow, SettingSwitchRow, SettingsListItem, SettingsSection } from './SettingsLayout'

const log = getLogger('settings:sandbox')
export function SandboxSection() {
  const { t } = useTranslation()
  const preferences = useSettingsStore((state) => state.sandbox) ?? DEFAULT_SANDBOX_PREFERENCES
  const setSettings = useSettingsStore((state) => state.setSettings)
  const [policy, setPolicy] = useState<Awaited<ReturnType<NonNullable<typeof platform.sandboxManagedPolicy>>>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [availability, setAvailability] = useState<{ available: boolean; reason?: string }>()
  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const value = await platform.sandboxManagedPolicy?.()
        const health = await platform.sandboxCheckAvailability?.()
        if (active) {
          setPolicy(value)
          setAvailability(health)
          setError(undefined)
        }
      } catch (error) {
        log.error('Unable to load sandbox policy', error)
        if (active) setError(String(t('Unable to load administrator sandbox policy.')))
      }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
    }
  }, [t, preferences.backend])
  async function persist(next: SandboxPreferences) {
    const previous = settingsService.getSettings().sandbox
    setSettings({ sandbox: next })
    try {
      await settingsService.flushPersistence()
    } catch (error) {
      setSettings({ sandbox: previous })
      try {
        await settingsService.flushPersistence()
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          'Failed to save sandbox settings and restore their previous value'
        )
      }
      throw error
    }
  }
  async function update(next: SandboxPreferences) {
    if (busy) return
    setBusy(true)
    try {
      await persist(next)
      setError(undefined)
    } catch (error) {
      log.error('Failed to save sandbox settings', error)
      setError(String(t('Failed to save sandbox settings.')))
    } finally {
      setBusy(false)
    }
  }
  async function addFolder() {
    if (busy || !platform.openDirectoryDialog || !platform.sandboxValidateTrustedFolder) return
    setBusy(true)
    try {
      const selection = await platform.openDirectoryDialog()
      if (selection.canceled || !selection.path) return
      const folder = await platform.sandboxValidateTrustedFolder(selection.path)
      const current = settingsService.getSettings().sandbox ?? DEFAULT_SANDBOX_PREFERENCES
      if (
        current.trustedFolders.some((item) =>
          policy?.backend === 'srt'
            ? item.canonicalPath === folder.canonicalPath
            : item.canonicalPath.toLowerCase() === folder.canonicalPath.toLowerCase()
        )
      ) {
        toastActions.add(t('This trusted folder is already configured.'))
        return
      }
      await persist({ ...current, trustedFolders: [...current.trustedFolders, folder] })
      setError(undefined)
    } catch (error) {
      log.error('Unable to add trusted folder', error)
      setError(error instanceof Error ? error.message : String(t('Unable to add trusted folder.')))
    } finally {
      setBusy(false)
    }
  }
  const windowsBackend = policy?.backend !== 'srt'
  const fallbackActive = !!policy?.fallbackReason
  const canSwitch = windowsBackend && !fallbackActive && policy?.policy.allowSandboxSwitching === true
  if (!platform.sandboxManagedPolicy) return null
  return (
    <SettingsSection title={t('Sandbox')}>
      {windowsBackend && (
        <SettingRow
          label={t('Sandbox system')}
          description={
            fallbackActive
              ? t(
                  'MXC is unavailable. Legacy Windows is selected automatically; manual switching is unavailable until MXC becomes available.'
                )
              : canSwitch
                ? t(
                    'Changes apply to subsequent operations. MXC provides OS isolation; Legacy Windows uses application path checks without OS containment.'
                  )
                : t(
                    'Manual sandbox switching is disabled by administrator policy. The administrator selects the default backend; unavailable MXC falls back to Legacy Windows.'
                  )
          }
          disabled={!canSwitch || busy}
          control={
            <Select
              aria-label={String(t('Sandbox system'))}
              value={
                canSwitch
                  ? (preferences.backendOverride ??
                    (preferences.backend === 'legacy'
                      ? 'legacy'
                      : policy?.policy.useLegacyWindowsSandbox
                        ? 'legacy'
                        : 'mxc'))
                  : (policy?.backend ?? 'mxc')
              }
              disabled={!canSwitch || busy}
              allowDeselect={false}
              data={[
                { value: 'mxc', label: 'MXC' },
                { value: 'legacy', label: t('Legacy Windows') },
              ]}
              onChange={(value) => {
                if (canSwitch && (value === 'mxc' || value === 'legacy'))
                  void update({ ...preferences, backend: value, backendOverride: value })
              }}
            />
          }
        />
      )}
      {policy?.backend === 'legacy' && (
        <SettingsListItem className="!block">
          <Text fw={500} size="sm">
            {policy.fallbackReason ? t('Legacy Windows fallback active') : t('Legacy Windows active')}
          </Text>
          {policy.fallbackReason && (
            <Text size="xs" mt={4}>
              {policy.fallbackReason}
            </Text>
          )}
          <Text size="xs" mt={4}>
            {t(
              'Legacy Windows uses application path checks without OS filesystem or network containment. Host execution permission is not required. Scripts, deletion and network requests retain their approval rules.'
            )}
          </Text>
        </SettingsListItem>
      )}
      {availability && !availability.available && (
        <SettingsListItem className="!block">
          <Text c="chatbox-error" size="sm">
            {t('Sandbox unavailable')}
          </Text>
          <Text size="xs" mt={4}>
            {availability.reason}
          </Text>
        </SettingsListItem>
      )}
      <SettingsListItem className="!block">
        <Text size="xs" c="chatbox-tertiary">
          {t(
            'Approved host commands run outside sandbox filesystem and network protections. Critical operations such as deletion require Allow Once.'
          )}
        </Text>
      </SettingsListItem>
      <SettingsListItem className="!block">
        <Group justify="space-between">
          <Text fw={500}>{t('Trusted Folders')}</Text>
          <Button
            size="xs"
            variant="light"
            disabled={busy || !platform.sandboxValidateTrustedFolder}
            onClick={() => void addFolder()}
          >
            {t('Add Folder')}
          </Button>
        </Group>
        <Text size="xs" c="chatbox-tertiary" mt={4}>
          {t(
            'Available across chats and projects. Reads are automatic; enabled writes are automatic only for low-risk operations. Scripts, deletion, and network access retain their approval rules.'
          )}
        </Text>
        {preferences.trustedFolders.length === 0 && (
          <Text size="xs" c="chatbox-tertiary" mt={12}>
            {t('No trusted folders configured.')}
          </Text>
        )}
      </SettingsListItem>
      {preferences.trustedFolders.map((folder, index) => (
        <SettingsListItem key={folder.canonicalPath} className="!block">
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              {folder.path}
            </Text>
            <Button
              size="xs"
              color="red"
              variant="subtle"
              disabled={busy}
              onClick={() =>
                void update({
                  ...preferences,
                  trustedFolders: preferences.trustedFolders.filter((_, itemIndex) => itemIndex !== index),
                })
              }
            >
              {t('Remove')}
            </Button>
          </Group>
          <SettingSwitchRow
            label={t('Allow writes')}
            description={t('Permit low-risk writes automatically. When disabled, writes require normal approval.')}
            checked={folder.allowWrites}
            disabled={busy}
            onChange={(allowWrites) =>
              void update({
                ...preferences,
                trustedFolders: preferences.trustedFolders.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, allowWrites } : item
                ),
              })
            }
          />
        </SettingsListItem>
      ))}
      {error && (
        <SettingsListItem>
          <Text c="chatbox-error" size="sm">
            {error}
          </Text>
        </SettingsListItem>
      )}
    </SettingsSection>
  )
}
