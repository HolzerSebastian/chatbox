// @vitest-environment jsdom

import { ModelProviderType } from '@shared/types'
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { exportProviderConfig } from '@/utils/provider-export'
import { useProviderImport } from './useProviderImport'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (text: string) => text }) }))

it('loads an exported provider from a file through the same preview as clipboard import', async () => {
  const existing = { id: 'mine', name: 'Mine', isCustom: true as const, type: ModelProviderType.OpenAI }
  const json = JSON.stringify(
    exportProviderConfig({ ...existing, apiHost: 'https://example.com', apiKey: 'omit', models: [{ modelId: 'a' }] })
  )
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => json } })
  const clipboard = renderHook(() => useProviderImport([existing]))
  const file = renderHook(() => useProviderImport([existing]))
  await act(async () => {
    await clipboard.result.current.handleClipboardImport()
    await file.result.current.handleFileImport({ text: async () => `\uFEFF${json}` } as File)
  })
  expect(file.result.current.importedConfig).toEqual(clipboard.result.current.importedConfig)
  expect(file.result.current.importModalOpened).toBe(true)
  expect(file.result.current.existingProvider).toEqual(existing)
  expect(file.result.current.importedConfig?.apiKey).toBeUndefined()
  await act(async () => {
    await file.result.current.handleFileImport(null)
  })
  expect(file.result.current.importError).toBeNull()
})

it('reports malformed JSON and file-read failures without opening the import dialog', async () => {
  const { result } = renderHook(() => useProviderImport([]))
  await act(async () => {
    await result.current.handleFileImport({ text: async () => '{broken' } as File)
  })
  expect(result.current.importError).toBe('Invalid provider configuration format')
  expect(result.current.importModalOpened).toBe(false)
  await act(async () => {
    await result.current.handleFileImport(
      Object.assign(new File([], 'provider.json'), {
        text: async () => {
          throw new Error('unreadable')
        },
      })
    )
  })
  expect(result.current.importError).toBe('Failed to read provider configuration file')
  expect(result.current.isImporting).toBe(false)
})
