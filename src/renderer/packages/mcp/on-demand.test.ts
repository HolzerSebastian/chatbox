import { expect, it, vi } from 'vitest'
import { createMCPController } from '@chatbox/core/mcp'

it('registers saved remote and stdio servers without making requests or launching a process', () => {
  const fetch = vi.fn()
  const createStdioTransport = vi.fn()
  const controller = createMCPController({ mobile: false, fetch, createStdioTransport })
  controller.bootstrap([
    { id: 'remote', name: 'Remote', enabled: true, transport: { type: 'http', url: 'https://remote.example/mcp' } },
    {
      id: 'local',
      name: 'Local',
      enabled: true,
      transport: { type: 'stdio', command: 'npx', args: ['remote-package'] },
    },
  ])
  expect(controller.getServer('remote')?.status.state).toBe('idle')
  expect(controller.getServer('local')?.status.state).toBe('idle')
  expect(fetch).not.toHaveBeenCalled()
  expect(createStdioTransport).not.toHaveBeenCalled()
})
