// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useProviderPickerGroups } from './ProviderSpotlight'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (text: string) => text }) }))
vi.mock('@/platform', () => ({ default: { type: 'desktop' } }))
vi.mock('@/hooks/useScreenChange', () => ({ useIsSmallScreen: () => false }))

it('places file import last after clipboard import and invokes the file picker', () => {
  const onImportFile = vi.fn()
  const { result } = renderHook(() =>
    useProviderPickerGroups({
      allSystemProviders: [],
      onSelectProvider: vi.fn(),
      onAddCustomProvider: vi.fn(),
      onImportProvider: vi.fn(),
      onImportFile,
      isImporting: false,
    })
  )
  const actions = result.current.flatMap((group) => group.actions)
  expect(actions.slice(-2).map((action) => action.id)).toEqual(['import-clipboard', 'import-file'])
  act(() => {
    actions[actions.length - 1].onSelect()
  })
  expect(onImportFile).toHaveBeenCalledOnce()
})
