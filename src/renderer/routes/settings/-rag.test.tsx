// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { DEFAULT_RAG_SETTINGS } from '@shared/types/settings'

const { state, setSettings } = vi.hoisted(() => {
  const setSettings = vi.fn()
  return {
    setSettings,
    state: {
      rag: {
        rerankEnabled: false,
        recallTopK: 40,
        attachmentTopK: 4,
        knowledgeBaseTopK: 3,
        attachmentThresholdKiB: 512,
      },
      defaultEmbeddingModel: { provider: 'custom', model: 'embedding' },
      defaultRerankModel: undefined,
      setSettings,
    },
  }
})
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => () => ({}) }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (s: typeof state) => unknown) => selector(state),
}))
vi.mock('@/components/ModelSelectorV2', () => ({
  ModelSelectorV2: ({
    children,
    onSelect,
    modelFilter,
  }: {
    children: React.ReactNode
    onSelect: (provider: string, model: string) => void
    modelFilter: (model: { type: string }) => boolean
  }) => (
    <div>
      {children}
      <button
        type="button"
        onClick={() => onSelect('test', modelFilter({ type: 'embedding' }) ? 'embedding-test' : 'rerank-test')}
      >
        Choose {modelFilter({ type: 'embedding' }) ? 'embedding' : 'rerank'}
      </button>
    </div>
  ),
}))
import { RagSettingsPage } from './rag'

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  })),
})
beforeEach(() => setSettings.mockClear())
afterEach(cleanup)
const renderPage = () =>
  render(
    <MantineProvider>
      <RagSettingsPage />
    </MantineProvider>
  )

test('edits retrieval controls while preserving the other settings', () => {
  renderPage()
  fireEvent.click(screen.getByLabelText('Enable reranking'))
  expect(setSettings).toHaveBeenLastCalledWith({ rag: { ...state.rag, rerankEnabled: true } })
  fireEvent.change(screen.getByLabelText('Search candidates'), { target: { value: '60' } })
  expect(setSettings).toHaveBeenLastCalledWith({ rag: { ...state.rag, recallTopK: 60 } })
  fireEvent.click(screen.getByText('Restore retrieval defaults'))
  expect(setSettings).toHaveBeenLastCalledWith({ rag: DEFAULT_RAG_SETTINGS })
})

test('writes model choices to the shared default model selections', () => {
  renderPage()
  fireEvent.click(screen.getByText('Choose embedding'))
  expect(setSettings).toHaveBeenLastCalledWith({ defaultEmbeddingModel: { provider: 'test', model: 'embedding-test' } })
  fireEvent.click(screen.getByText('Choose rerank'))
  expect(setSettings).toHaveBeenLastCalledWith({ defaultRerankModel: { provider: 'test', model: 'rerank-test' } })
})
