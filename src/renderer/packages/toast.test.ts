import { expect, it, vi } from 'vitest'
import { toastError } from './toast'

const mocks = vi.hoisted(() => ({ error: vi.fn(), translate: vi.fn() }))
vi.mock('sonner', () => ({ toast: { error: mocks.error } }))
vi.mock('@/packages/translation', () => ({ translateTexts: mocks.translate }))
it('does not upload error text for translation while displaying an error', () => {
  toastError('Private error /local/user/file.txt')
  expect(mocks.error).toHaveBeenCalledWith('Private error /local/user/file.txt', undefined)
  expect(mocks.translate).not.toHaveBeenCalled()
})
