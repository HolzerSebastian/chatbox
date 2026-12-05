import { AppActionApprovalDetailsSchema } from '@shared/types'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const { issue, fetchUrl, plan, grant, exec } = vi.hoisted(() => ({
  issue: vi.fn(),
  fetchUrl: vi.fn(),
  plan: vi.fn(),
  grant: vi.fn(),
  exec: vi.fn(),
}))
vi.mock('@/platform', () => ({
  default: {
    sandboxApproveUrl: issue,
    sandboxFetchUrl: fetchUrl,
    sandboxPlanFileAccess: plan,
    sandboxApproveFileAccess: grant,
  },
}))

import { buildWorkNetworkTool } from './work-network'

const capability = {
  kind: 'filesystem' as const,
  access: 'write' as const,
  path: 'D:/outside/file.bin',
  canonicalPath: 'D:/outside/file.bin',
  resourceType: 'file' as const,
  platform: 'win32' as const,
  policyKey: 'a'.repeat(64),
  executionMode: 'sandbox' as const,
}
beforeEach(() => {
  vi.clearAllMocks()
  issue.mockResolvedValue('url-token')
  fetchUrl.mockResolvedValue({ status: 200, content: '', base64: '/wCA', contentType: 'application/octet-stream' })
  plan.mockResolvedValue({ authorized: false, capability })
  grant.mockResolvedValue('file-token')
  exec.mockResolvedValue({ exitCode: 0, stdout: '', stderr: '' })
})
describe('controlled network tool', () => {
  test('download approval survives schema/IPC property reordering', async () => {
    const { executionMode, ...rest } = capability
    const wire = { executionMode, ...rest }
    plan.mockResolvedValue({ authorized: false, capability: wire })
    const tool = buildWorkNetworkTool({
      sessionId: 'chat',
      provider: { type: 'local', init: async () => ({ success: true }), exec } as never,
    })!
    const url = 'https://example.test/data.bin'
    await expect(
      tool.execute!({ url, download_to: capability.path }, {
        toolCallId: 'download',
        messages: [],
        approved: true,
        approvalDetails: AppActionApprovalDetailsSchema.parse({ type: 'network_request', url, destination: wire }),
      } as never)
    ).resolves.toMatchObject({ file_path: capability.path })
  })
  test('bundles exact URL and download destination in a manual once-only decision', async () => {
    const tool = buildWorkNetworkTool({
      sessionId: 'chat',
      provider: { type: 'local', init: async () => ({ success: true }), exec } as never,
    })!
    const input = { url: 'https://example.test/data.bin', download_to: capability.path }
    await expect(tool.execute!(input, { toolCallId: 'call', messages: [] } as never)).rejects.toMatchObject({
      approvalPolicy: 'once',
      details: { type: 'network_request', url: input.url, destination: capability },
    })
    expect(fetchUrl).not.toHaveBeenCalled()
    const approval = {
      approved: true,
      approvalDetails: { type: 'network_request', url: input.url, destination: capability },
      toolCallId: 'call',
      messages: [],
    }
    await expect(tool.execute!(input, approval as never)).resolves.toMatchObject({ file_path: capability.path })
    expect(issue).toHaveBeenCalledWith({ url: input.url, sessionId: 'chat', toolCallId: 'call' })
    expect(fetchUrl).toHaveBeenCalledWith({ url: input.url, sessionId: 'chat', toolCallId: 'call', token: 'url-token' })
    expect(exec).toHaveBeenCalledWith(
      expect.objectContaining({ fileAccessToken: 'file-token', code: expect.stringContaining('/wCA') })
    )
    await expect(
      tool.execute!({ ...input, url: 'https://example.test/different' }, approval as never)
    ).rejects.toMatchObject({ approvalPolicy: 'once' })
  })
})
