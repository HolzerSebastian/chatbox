import { beforeEach, describe, expect, test, vi } from 'vitest'

const { plan, approve } = vi.hoisted(() => ({ plan: vi.fn(), approve: vi.fn() }))
vi.mock('@/platform', () => ({ default: { sandboxPlanFileAccess: plan, sandboxApproveFileAccess: approve } }))

import { ensureFileAccess, ensureFileAccesses } from './file-access'

const capability = {
  kind: 'filesystem' as const,
  access: 'read' as const,
  path: 'D:/source/file.txt',
  canonicalPath: 'D:/source/file.txt',
  resourceType: 'file' as const,
  platform: 'win32' as const,
  policyKey: 'a'.repeat(64),
  executionMode: 'sandbox' as const,
}
const context = {
  sessionId: 'chat',
  provider: { type: 'local', init: vi.fn().mockResolvedValue({ success: true }) } as never,
}
beforeEach(() => {
  plan.mockResolvedValue({ authorized: false, capability })
  approve.mockResolvedValue('one-use-token')
  vi.clearAllMocks()
})
describe('scoped file approval gate', () => {
  test('bundles known missing permissions and never partially authorizes them', async () => {
    const second = {
      ...capability,
      access: 'write' as const,
      path: 'D:/output/file.txt',
      canonicalPath: 'D:/output/file.txt',
    }
    plan.mockImplementation(async ({ access }) => ({
      authorized: false,
      capability: access === 'write' ? second : capability,
    }))
    const operations = [
      { operation: 'read' as const, path: capability.path },
      { operation: 'write' as const, path: second.path },
    ]
    await expect(ensureFileAccesses(context, operations, { toolCallId: 'call' })).rejects.toMatchObject({
      capabilities: [capability, second],
    })
    expect(approve).not.toHaveBeenCalled()
    await expect(
      ensureFileAccesses(context, operations, {
        toolCallId: 'call',
        approved: true,
        approvalCapabilities: [capability],
      })
    ).rejects.toMatchObject({ name: 'FileMutationApprovalPausedError' })
    expect(approve).not.toHaveBeenCalled()
    await expect(
      ensureFileAccesses(context, operations, {
        toolCallId: 'call',
        approved: true,
        approvalCapabilities: [capability, second],
      })
    ).resolves.toHaveLength(2)
  })
  test('prompts before reading and binds the reviewed canonical resource and current policy', async () => {
    await expect(ensureFileAccess(context, capability.path, 'read', { toolCallId: 'call' })).rejects.toMatchObject({
      name: 'FileMutationApprovalPausedError',
      capability,
    })
    expect(approve).not.toHaveBeenCalled()
    await expect(
      ensureFileAccess(context, capability.path, 'read', {
        toolCallId: 'call',
        approved: true,
        approvalCapability: capability,
      })
    ).resolves.toEqual({ path: capability.path, token: 'one-use-token' })
    plan.mockResolvedValue({ authorized: false, capability: { ...capability, canonicalPath: 'D:/different/file.txt' } })
    await expect(
      ensureFileAccess(context, capability.path, 'read', {
        toolCallId: 'call',
        approved: true,
        approvalCapability: capability,
      })
    ).rejects.toMatchObject({ name: 'FileMutationApprovalPausedError' })
  })
  test('authorized workspace operations require no approval, and missing enforcement is closed', async () => {
    plan.mockResolvedValue({ authorized: true, capability })
    await expect(ensureFileAccess(context, capability.path, 'read', { toolCallId: 'call' })).resolves.toEqual({
      path: capability.path,
    })
    expect(approve).not.toHaveBeenCalled()
    await expect(
      ensureFileAccess({ ...context, sessionId: undefined }, capability.path, 'read', { toolCallId: 'call' })
    ).rejects.toThrow('unavailable')
  })
})
