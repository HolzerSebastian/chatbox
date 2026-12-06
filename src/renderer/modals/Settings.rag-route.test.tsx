// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'

vi.mock('@/routes/settings/route', () => ({ SettingsRoot: () => null }))
vi.mock('@/router', () => ({
  router: { state: { location: { pathname: '/' } } },
  getSettingsSearchParam: () => undefined,
  navigateToDynamicPath: vi.fn(),
}))

test('the desktop modal router resolves the document settings page', async () => {
  const { modalRouter } = await import('./Settings')
  const { RagSettingsPage } = await import('@/routes/settings/rag')
  await modalRouter.navigate({ to: '/settings/rag' })
  const leaf = modalRouter.state.matches.at(-1)
  expect(leaf?.routeId).toBe('/settings/rag')
  expect(leaf?.status).toBe('success')
  expect(modalRouter.routesById['/settings/rag'].options.component).toBe(RagSettingsPage)
})
