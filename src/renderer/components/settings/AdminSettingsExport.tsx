import { Alert, Box, Button, Checkbox, Flex, ScrollArea, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdaptiveModal } from '@/components/common/AdaptiveModal'
import { settingsService } from '@/stores/settingsStore'
import { add as addToast } from '@/stores/toastActions'
import {
  type AdminSettingNode,
  buildAdminSettingsTree,
  createAdminSettingsPatch,
  selectableLeaves,
} from '@/utils/admin-settings-export'
import { exportJsonFile } from '@/utils/export-json'

function valuePreview(node: AdminSettingNode) {
  if (!node.operation) return ''
  if (node.operation.unset) return 'Default (unset)'
  if (/key|token|secret|oauth|password|headers|env|authorization/i.test(JSON.stringify(node.operation.path)))
    return '••••••••'
  const text = JSON.stringify(node.operation.value)
  return text && text.length > 100 ? `${text.slice(0, 100)}…` : text
}

function ExportNode({
  node,
  selected,
  toggle,
}: {
  node: AdminSettingNode
  selected: ReadonlySet<string>
  toggle: (node: AdminSettingNode, checked: boolean) => void
}) {
  const { t } = useTranslation()
  const leaves = selectableLeaves(node)
  const checkedCount = leaves.filter((leaf) => selected.has(leaf.id)).length
  const checkbox = (
    <Checkbox
      label={t(node.label)}
      checked={leaves.length > 0 && checkedCount === leaves.length}
      indeterminate={checkedCount > 0 && checkedCount < leaves.length}
      disabled={leaves.length === 0}
      onChange={(event) => toggle(node, event.currentTarget.checked)}
    />
  )
  if (node.children) {
    return (
      <Box component="details" open>
        <Flex component="summary" gap="sm" align="center" py={5} style={{ cursor: 'pointer' }}>
          <span aria-hidden>▸</span>
          <Box onClick={(event) => event.stopPropagation()}>{checkbox}</Box>
        </Flex>
        <Stack gap={2} ml={22} pl={12} style={{ borderLeft: '1px solid var(--chatbox-border-primary)' }}>
          {node.children.map((child) => (
            <ExportNode key={child.id} node={child} selected={selected} toggle={toggle} />
          ))}
          {!node.children.length && (
            <Text size="xs" c="chatbox-tertiary">
              {t('No configured settings')}
            </Text>
          )}
        </Stack>
      </Box>
    )
  }
  return (
    <Flex py={4} gap="md" justify="space-between" align="flex-start">
      {checkbox}
      <Text size="xs" c="chatbox-tertiary" maw="50%" style={{ overflowWrap: 'anywhere' }}>
        {node.unavailable
          ? t('Stored outside config.json')
          : node.operation?.unset
            ? t('Default (unset)')
            : valuePreview(node)}
      </Text>
    </Flex>
  )
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [tree] = useState(() => buildAdminSettingsTree(settingsService.getSettings()))
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [saving, setSaving] = useState(false)
  const toggle = (node: AdminSettingNode, checked: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous)
      for (const leaf of selectableLeaves(node)) {
        if (checked) next.add(leaf.id)
        else next.delete(leaf.id)
      }
      return next
    })
  const save = async () => {
    setSaving(true)
    try {
      await exportJsonFile('admin-settings.json', createAdminSettingsPatch(tree, selected))
      onClose()
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) addToast(t('Export failed'))
    } finally {
      setSaving(false)
    }
  }
  return (
    <AdaptiveModal opened onClose={saving ? () => {} : onClose} title={t('Admin Settings Export')} size="xl">
      <Stack gap="md">
        <Text size="sm">
          {t('Select the settings to apply on other devices. Unselected settings will remain unchanged.')}
        </Text>
        <Alert color="chatbox-warning">
          {t(
            'Selected credentials are included in this admin export. Keep the file private. External files and data are listed separately and cannot be exported to config.json.'
          )}
        </Alert>
        <Flex gap="sm">
          <Button
            variant="default"
            disabled={saving}
            onClick={() => setSelected(new Set(tree.flatMap(selectableLeaves).map((node) => node.id)))}
          >
            {t('Select all')}
          </Button>
          <Button variant="default" disabled={saving} onClick={() => setSelected(new Set())}>
            {t('Unselect all')}
          </Button>
          <Text size="sm" ml="auto">
            {t('{{count}} selected', { count: selected.size })}
          </Text>
        </Flex>
        <ScrollArea h="55vh" type="auto">
          <fieldset disabled={saving} style={{ border: 0, margin: 0, padding: 0 }}>
            {tree.map((node) => (
              <ExportNode key={node.id} node={node} selected={selected} toggle={toggle} />
            ))}
          </fieldset>
        </ScrollArea>
        <AdaptiveModal.Actions>
          <AdaptiveModal.CloseButton onClick={onClose} disabled={saving} />
          <Button onClick={() => void save()} loading={saving}>
            {t('Export JSON')}
          </Button>
        </AdaptiveModal.Actions>
      </Stack>
    </AdaptiveModal>
  )
}

export function AdminSettingsExport() {
  const { t } = useTranslation()
  const [opened, setOpened] = useState(false)
  return (
    <>
      <Button onClick={() => setOpened(true)}>{t('Admin Settings Export')}</Button>
      {opened && <ExportDialog onClose={() => setOpened(false)} />}
    </>
  )
}
