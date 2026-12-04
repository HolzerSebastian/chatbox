// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useSkillTranslation } from './useSkillTranslation'

const mocks = vi.hoisted(() => ({
  translate: vi.fn(async (texts: string[]) => texts),
  saved: { skills: { translationEnabled: true } },
}))
vi.mock('@/packages/translation', () => ({ translateTexts: mocks.translate }))
vi.mock('@/stores/settingsStore', () => ({
  useLanguage: () => 'de',
  useSettingsStore: (select: (state: typeof mocks.saved) => unknown) => select(mocks.saved),
  settingsStore: { setState: vi.fn() },
}))
afterEach(cleanup)

it('ignores a saved translation opt-in until the user requests online translation in this view', async () => {
  const skills = [{ name: 'Private skill', path: '/local/skill', description: 'Private description', isBuiltin: false }]
  const { result } = renderHook(() => useSkillTranslation(skills))
  expect(result.current.translationEnabled).toBe(false)
  expect(mocks.translate).not.toHaveBeenCalled()
  act(() => result.current.toggleTranslation())
  await waitFor(() => expect(mocks.translate).toHaveBeenCalledTimes(2))
})
