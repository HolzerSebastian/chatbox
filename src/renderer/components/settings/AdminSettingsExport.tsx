import NiceModal, { useModal } from '@ebay/nice-modal-react'
import { Alert, Box, Button, Checkbox, Flex, ScrollArea, Stack, Text, UnstyledButton } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdaptiveModal } from '@/components/common/AdaptiveModal'
import { authInfoStore } from '@/stores/authInfoStore'
import { rendererApplication } from '@/app/renderer-application'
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
  expanded,
  toggleExpanded,
}: {
  node: AdminSettingNode
  selected: ReadonlySet<string>
  toggle: (node: AdminSettingNode, checked: boolean) => void
  expanded: ReadonlySet<string>
  toggleExpanded: (id: string) => void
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
      <Box component="details" open={expanded.has(node.id)} data-node-id={node.id}>
        <Flex
          component="summary"
          gap="sm"
          align="center"
          py={5}
          style={{ cursor: 'pointer' }}
          onClick={(event) => {
            event.preventDefault()
            toggleExpanded(node.id)
          }}
        >
          <span aria-hidden>{expanded.has(node.id) ? '▾' : '▸'}</span>
          <Box onClick={(event) => event.stopPropagation()}>{checkbox}</Box>
        </Flex>
        <Stack gap={2} ml={22} pl={12} style={{ borderLeft: '1px solid var(--chatbox-border-primary)' }}>
          {node.children.map((child) => (
            <ExportNode
              key={child.id}
              node={child}
              selected={selected}
              toggle={toggle}
              expanded={expanded}
              toggleExpanded={toggleExpanded}
            />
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
  const [tree] = useState(() =>
    buildAdminSettingsTree(rendererApplication.settings.getSettings(), authInfoStore.getState().accessToken)
  )
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const branchIds = (nodes: AdminSettingNode[]): string[] =>
    nodes.flatMap((node) => (node.children ? [node.id, ...branchIds(node.children)] : []))
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(branchIds(tree)))
  const toggleExpanded = (id: string) =>
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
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
    <AdaptiveModal
      opened
      fixedBody
      onClose={saving ? () => {} : onClose}
      title={t('Admin Settings Export')}
      size="xl"
      styles={{
        content: {
          height: 'min(900px, calc(100dvh - 48px))',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        },
        header: { flexShrink: 0 },
        body: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' },
      }}
    >
      <Stack gap="md" flex={1} mih={0} style={{ overflow: 'hidden' }}>
        <Text size="sm">
          {t('Select the settings to apply on other devices. Unselected settings will remain unchanged.')}
        </Text>
        <Alert color="chatbox-warning">
          {t(
            'Selected credentials are included in this admin export. Keep the file private. External files and data are listed separately and cannot be exported to config.json.'
          )}
        </Alert>
        <Flex gap="sm" wrap="wrap" style={{ flexShrink: 0 }}>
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
        <Flex gap="md" wrap="wrap" style={{ flexShrink: 0 }}>
          <UnstyledButton
            disabled={saving}
            style={{ textDecoration: 'underline' }}
            c="chatbox-brand"
            onClick={() => setExpanded(new Set())}
          >
            {t('Collapse all')}
          </UnstyledButton>
          <UnstyledButton
            disabled={saving}
            style={{ textDecoration: 'underline' }}
            c="chatbox-brand"
            onClick={() => setExpanded(new Set(branchIds(tree)))}
          >
            {t('Expand all')}
          </UnstyledButton>
          <UnstyledButton
            disabled={saving}
            style={{ textDecoration: 'underline' }}
            c="chatbox-brand"
            onClick={() => setExpanded(new Set(branchIds(tree).filter((id) => !tree.some((root) => root.id === id))))}
          >
            {t('Collapse root nodes')}
          </UnstyledButton>
        </Flex>
        <ScrollArea flex={1} mih={0} type="auto" data-testid="admin-settings-hierarchy">
          <fieldset disabled={saving} style={{ border: 0, margin: 0, padding: 0 }}>
            {tree.map((node) => (
              <ExportNode
                key={node.id}
                node={node}
                selected={selected}
                toggle={toggle}
                expanded={expanded}
                toggleExpanded={toggleExpanded}
              />
            ))}
          </fieldset>
        </ScrollArea>
        <Box style={{ flexShrink: 0 }}>
          <AdaptiveModal.Actions>
            <Button variant="default" onClick={onClose} disabled={saving}>
              {t('Cancel')}
            </Button>
            <Button onClick={() => void save()} loading={saving}>
              {t('Export JSON')}
            </Button>
          </AdaptiveModal.Actions>
        </Box>
      </Stack>
    </AdaptiveModal>
  )
}

const AdminExportDialog = NiceModal.create(() => {
  const modal = useModal()
  return <ExportDialog onClose={() => modal.remove()} />
})

export function AdminSettingsExport() {
  const { t } = useTranslation()
  return <Button onClick={() => void NiceModal.show(AdminExportDialog)}>{t('Admin Settings Export')}</Button>
}
