import { beforeEach, expect, it, vi } from 'vitest'

const fixture = vi.hoisted(() => ({
  auth: { accessToken: '', refreshToken: '' },
  post: vi.fn().mockResolvedValue({ body: null }),
}))
vi.mock('@/stores/authInfoStore', () => ({ authInfoStore: { getState: () => fixture.auth } }))
vi.mock('@/packages/remote', () => ({ getAPIOrigin: () => 'https://api.chatboxai.app' }))
vi.mock('@/utils/request', () => ({ apiRequest: { post: fixture.post } }))
vi.mock('@/variables', () => ({ USE_LOCAL_API: false }))
import { sendGuideMessage } from './guideApi'

beforeEach(() => {
  fixture.auth.accessToken = ''
  fixture.auth.refreshToken = ''
  fixture.post.mockClear()
})

it('rejects unsigned guide messages locally even when a caller claims it is logged in', async () => {
  await expect(sendGuideMessage([{ role: 'user', content: 'Private input' }], { isLoggedIn: true })).rejects.toThrow(
    'Log in'
  )
  expect(fixture.post).not.toHaveBeenCalled()
})

it('allows a requested guide message after login and blocks the next request after logout', async () => {
  fixture.auth.accessToken = 'access'
  fixture.auth.refreshToken = 'refresh'
  await sendGuideMessage([{ role: 'user', content: 'Requested input' }])
  expect(fixture.post).toHaveBeenCalledOnce()
  fixture.auth.accessToken = ''
  await expect(sendGuideMessage([{ role: 'user', content: 'Private input' }])).rejects.toThrow('Log in')
  expect(fixture.post).toHaveBeenCalledOnce()
})
