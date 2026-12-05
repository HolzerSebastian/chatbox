import { expect, it, vi } from 'vitest'
import { reportNativeContent } from './native-report'

it('rejects content reports without calling even an explicitly provided transport', async () => {
  const fetchFn = vi.fn<typeof fetch>()
  await expect(
    reportNativeContent({ id: 'private message', type: 'Other concerns', details: 'private details', fetchFn })
  ).rejects.toThrow('Content reporting is disabled')
  expect(fetchFn).not.toHaveBeenCalled()
})
