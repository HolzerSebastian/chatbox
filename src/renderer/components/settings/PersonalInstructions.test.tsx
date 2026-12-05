// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { DEFAULT_PERSONAL_AGENT_INSTRUCTIONS } from '@shared/kid-defaults'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonalInstructionsEditor, UserConfigurationFolder, usePersonalInstructions } from './PersonalInstructions'

vi.mock('@/platform', () => ({ default: { type: 'desktop' } }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
const invoke = vi.fn()
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn(() => ({
    matches: false,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
})
Object.defineProperty(window, 'electronAPI', { value: { invoke } })
function Settings() {
  const state = usePersonalInstructions()
  return (
    <MantineProvider>
      <UserConfigurationFolder state={state} />
      <PersonalInstructionsEditor state={state} />
    </MantineProvider>
  )
}
const initial = {
  directory: 'D:\\Users\\Example\\AppData\\Roaming\\xyz.chatboxapp.ce',
  content: '# Personal\nDeutsch 中文',
  revision: 'one',
}
describe('personal instruction settings', () => {
  beforeEach(() => {
    invoke.mockReset()
    invoke.mockImplementation(async (channel: string) =>
      channel === 'kid-instructions:personal' ? initial : undefined
    )
  })
  afterEach(cleanup)
  it('resets only the draft and writes the default only after Save', async () => {
    render(<Settings />)
    const editor = await screen.findByLabelText('Agents.md')
    await waitFor(() => expect((editor as HTMLTextAreaElement).value).toBe(initial.content))
    fireEvent.click(screen.getByText('Reset to Default'))
    expect((editor as HTMLTextAreaElement).value).toBe(DEFAULT_PERSONAL_AGENT_INSTRUCTIONS)
    expect((screen.getByText('Save').closest('button') as HTMLButtonElement).disabled).toBe(false)
    expect(invoke.mock.calls.every(([channel]) => channel !== 'kid-instructions:save-personal')).toBe(true)
    invoke.mockResolvedValue({
      success: true,
      file: { ...initial, content: DEFAULT_PERSONAL_AGENT_INSTRUCTIONS, revision: 'default' },
    })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith(
        'kid-instructions:save-personal',
        DEFAULT_PERSONAL_AGENT_INSTRUCTIONS,
        initial.revision
      )
    )
  })
  it('leaves Save disabled when resetting a draft back to its already-saved default', async () => {
    invoke.mockResolvedValue({ ...initial, content: DEFAULT_PERSONAL_AGENT_INSTRUCTIONS })
    render(<Settings />)
    const editor = await screen.findByLabelText('Agents.md')
    await waitFor(() => expect((editor as HTMLTextAreaElement).value).toBe(DEFAULT_PERSONAL_AGENT_INSTRUCTIONS))
    fireEvent.change(editor, { target: { value: 'Unsaved change' } })
    fireEvent.click(screen.getByText('Reset to Default'))
    expect((screen.getByText('Save').closest('button') as HTMLButtonElement).disabled).toBe(true)
    expect(invoke.mock.calls.every(([channel]) => channel !== 'kid-instructions:save-personal')).toBe(true)
  })
  it('loads actual file, opens the fixed directory through IPC, and saves Markdown', async () => {
    render(<Settings />)
    const editor = await screen.findByLabelText('Agents.md')
    await waitFor(() => expect((editor as HTMLTextAreaElement).value).toBe(initial.content))
    expect(screen.getByText(initial.directory)).toBeTruthy()
    fireEvent.click(screen.getByText('Open user configuration folder'))
    expect(invoke).toHaveBeenCalledWith('kid-instructions:open-directory')
    invoke.mockImplementation(async (channel: string) =>
      channel === 'kid-instructions:save-personal'
        ? { success: true, file: { ...initial, content: '# New 🙂', revision: 'two' } }
        : initial
    )
    fireEvent.change(editor, { target: { value: '# New 🙂' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('kid-instructions:save-personal', '# New 🙂', 'one'))
  })
  it.each(['failure', 'conflict'])('preserves unsaved changes after %s', async (kind) => {
    render(<Settings />)
    const editor = await screen.findByLabelText('Agents.md')
    await waitFor(() => expect((editor as HTMLTextAreaElement).value).toBe(initial.content))
    invoke.mockImplementation(async () => {
      if (kind === 'failure') throw new Error('write failed')
      return { success: false, conflict: true }
    })
    fireEvent.change(editor, { target: { value: 'Unsaved draft' } })
    fireEvent.click(screen.getByText('Save'))
    await screen.findByText(
      kind === 'failure'
        ? 'Could not save personal instructions. Your unsaved changes are preserved.'
        : 'The file was changed externally. Copy your unsaved changes before reloading, then merge them with the current file.'
    )
    expect((editor as HTMLTextAreaElement).value).toBe('Unsaved draft')
  })
  it('reloads current external file contents when settings reopen', async () => {
    const first = render(<Settings />)
    await waitFor(() => expect((screen.getByLabelText('Agents.md') as HTMLTextAreaElement).value).toBe(initial.content))
    first.unmount()
    invoke.mockResolvedValue({ ...initial, content: 'Externally updated', revision: 'new' })
    render(<Settings />)
    await waitFor(() =>
      expect((screen.getByLabelText('Agents.md') as HTMLTextAreaElement).value).toBe('Externally updated')
    )
  })
})
