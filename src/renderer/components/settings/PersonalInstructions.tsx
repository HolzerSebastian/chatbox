import { Alert, Anchor, Button, Group, Text, Textarea } from '@mantine/core'
import { DEFAULT_PERSONAL_AGENT_INSTRUCTIONS } from '@shared/kid-defaults'
import type { PersonalInstructionsFile, PersonalInstructionsSaveResult } from '@shared/types/kid-instructions'
import { useCallback, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import platform from '@/platform'
import { SettingRow } from './SettingsLayout'

export function usePersonalInstructions() {
  const [file, setFile] = useState<PersonalInstructionsFile>()
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<'load' | 'save' | 'conflict' | 'open' | null>(null)
  const supported = platform.type === 'desktop'
  const reload = useCallback(async () => {
    setBusy(true)
    try {
      const value: PersonalInstructionsFile = await window.electronAPI.invoke('kid-instructions:personal')
      setFile(value)
      setContent(value.content)
      setError(null)
    } catch {
      setError('load')
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => {
    if (supported) void reload()
  }, [supported, reload])
  const save = async () => {
    if (!file) return
    setBusy(true)
    try {
      const result: PersonalInstructionsSaveResult = await window.electronAPI.invoke(
        'kid-instructions:save-personal',
        content,
        file.revision
      )
      if (!result.success) {
        setError('conflict')
        return
      }
      setFile(result.file)
      setError(null)
    } catch {
      setError('save')
    } finally {
      setBusy(false)
    }
  }
  const open = async () => {
    try {
      await window.electronAPI.invoke('kid-instructions:open-directory')
    } catch {
      setError('open')
    }
  }
  return { supported, file, content, setContent, busy, error, reload, save, open }
}

export type PersonalInstructionsState = ReturnType<typeof usePersonalInstructions>

export function UserConfigurationFolder({ state }: { state: PersonalInstructionsState }) {
  const { t } = useTranslation()
  const id = useId()
  if (!state.supported) return null
  return (
    <SettingRow
      settingId={id}
      label={t('User configuration folder')}
      controlLayout="block"
      control={() => (
        <div>
          <Anchor component="button" onClick={() => void state.open()}>
            {t('Open user configuration folder')}
          </Anchor>
          <Text size="xs" c="chatbox-tertiary">
            {state.file?.directory}
          </Text>
        </div>
      )}
    />
  )
}

export function PersonalInstructionsEditor({ state }: { state: PersonalInstructionsState }) {
  const { t } = useTranslation()
  const id = useId()
  if (!state.supported) return null
  const errors = {
    load: t('Could not load personal instructions.'),
    save: t('Could not save personal instructions. Your unsaved changes are preserved.'),
    conflict: t(
      'The file was changed externally. Copy your unsaved changes before reloading, then merge them with the current file.'
    ),
    open: t('Could not open the user configuration folder.'),
  }
  return (
    <SettingRow
      settingId={id}
      label={t('Agents.md')}
      description={t(
        'Your personal contract with the agent: persistent communication preferences and working rules used across chats and workspaces.'
      )}
      controlLayout="block"
      control={(id) => (
        <div className="flex flex-col gap-2">
          {state.error && <Alert color="red">{errors[state.error]}</Alert>}
          <Textarea
            id={id}
            aria-label={t('Agents.md') ?? undefined}
            value={state.content}
            onChange={(event) => state.setContent(event.currentTarget.value)}
            autosize
            minRows={6}
            maxRows={24}
            disabled={state.busy || !state.file}
          />
          <Group>
            <Button
              loading={state.busy}
              disabled={!state.file || state.content === state.file.content || state.error === 'conflict'}
              onClick={() => void state.save()}
            >
              {t('Save')}
            </Button>
            <Button variant="subtle" disabled={state.busy} onClick={() => void state.reload()}>
              {t('Reload from file')}
            </Button>
            <Button
              variant="subtle"
              disabled={state.busy || !state.file || state.content === DEFAULT_PERSONAL_AGENT_INSTRUCTIONS}
              onClick={() => state.setContent(DEFAULT_PERSONAL_AGENT_INSTRUCTIONS)}
            >
              {t('Reset to Default')}
            </Button>
          </Group>
        </div>
      )}
    />
  )
}
