import { createPausedToolCallExecutionContext, getToolCallPause } from '@chatbox/core/generation'
import { FileAccessCapabilitySchema } from '@shared/work-mode-policy'
import { beforeEach, describe, expect, test, vi } from 'vitest'

const { plan, approve } = vi.hoisted(() => ({ plan: vi.fn(), approve: vi.fn() }))
vi.mock('@/platform', () => ({ default: { sandboxPlanFileAccess: plan, sandboxApproveFileAccess: approve } }))

import { ensureFileAccess, ensureFileAccesses, fileAccessResult } from './file-access'
import { contentOrErrorText, toTextModelOutput } from './model-output'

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
  test.each([
    {
      authorized: true,
      autoAuthorized: false,
      approved: false,
      source: undefined,
      expectedSource: 'workspace',
      required: false,
    },
    {
      authorized: false,
      autoAuthorized: true,
      approved: false,
      source: undefined,
      expectedSource: 'trusted_folder',
      required: false,
    },
    {
      authorized: false,
      autoAuthorized: false,
      approved: true,
      source: 'persistent',
      expectedSource: 'persistent',
      required: false,
    },
    {
      authorized: false,
      autoAuthorized: false,
      approved: true,
      source: undefined,
      expectedSource: 'invocation',
      required: true,
    },
  ])('reports the canonical path and $expectedSource authorization, including failures', async (scenario) => {
    plan.mockResolvedValue({ authorized: scenario.authorized, autoAuthorized: scenario.autoAuthorized, capability })
    const grant = await ensureFileAccess(context, 'different-input-alias', 'read', {
      toolCallId: 'receipt',
      approved: scenario.approved,
      approvalCapability: capability,
      approvalSource: scenario.source,
    })
    const result = fileAccessResult(grant, { error: 'ENOENT' })
    expect(result.fileAccess).toEqual({
      path: capability.canonicalPath,
      access: 'read',
      approvalRequired: scenario.required,
      approvalSource: scenario.expectedSource,
    })
    const output = toTextModelOutput(contentOrErrorText)({ output: result })
    expect(output.value).toContain(`Filesystem path: ${capability.canonicalPath}`)
    expect(output.value).toContain(`Approval required for this invocation: ${scenario.required ? 'yes' : 'no'}`)
    expect(output.value).toContain('ENOENT')
    if (scenario.required) expect(output.value).toContain('Approval dialog visibility: not reported')
  })
  test('automatic trusted access uses one scoped token; higher risk still pauses', async () => {
    plan.mockResolvedValue({ authorized: false, autoAuthorized: true, tier: 'trusted', capability })
    await expect(ensureFileAccess(context, capability.path, 'read', { toolCallId: 'trusted' })).resolves.toMatchObject({
      token: 'one-use-token',
    })
    expect(approve).toHaveBeenCalledWith(expect.objectContaining({ automatic: true }))
    await expect(
      ensureFileAccess(context, capability.path, 'read', { toolCallId: 'risky', forceApproval: true })
    ).rejects.toMatchObject({ name: 'FileMutationApprovalPausedError' })
  })
  test('bundles trusted and regular resources without approving the regular resource automatically', async () => {
    plan.mockImplementation(async ({ path }) => ({
      authorized: false,
      autoAuthorized: path === capability.path,
      capability: { ...capability, path, canonicalPath: path },
    }))
    const operations = [
      { operation: 'read' as const, path: capability.path },
      { operation: 'read' as const, path: 'D:/regular.txt' },
    ]
    await expect(ensureFileAccesses(context, operations, { toolCallId: 'mixed' })).rejects.toMatchObject({
      capabilities: [{ path: 'D:/regular.txt' }],
    })
    expect(approve).not.toHaveBeenCalled()
  })
  test('resumes a schema-parsed approval despite IPC property order changes', async () => {
    const wireCapability = { ...capability }
    delete (wireCapability as Partial<typeof capability>).policyKey
    delete (wireCapability as Partial<typeof capability>).executionMode
    Object.assign(wireCapability, { executionMode: 'sandbox', policyKey: capability.policyKey })
    plan.mockResolvedValue({ authorized: false, capability: wireCapability })
    let paused: ReturnType<typeof getToolCallPause> = null
    try {
      await ensureFileAccess(context, capability.path, 'read', { toolCallId: 'call' })
    } catch (error) {
      paused = getToolCallPause(error)
    }
    expect(paused?.pauseReason).toMatchObject({ capability: FileAccessCapabilitySchema.parse(wireCapability) })
    if (!paused) throw new Error('Expected a scoped access pause')
    const options = createPausedToolCallExecutionContext(paused, 'call')
    await expect(ensureFileAccess(context, capability.path, 'read', options)).resolves.toMatchObject({
      token: 'one-use-token',
    })
    await expect(
      ensureFileAccesses(
        context,
        [
          { operation: 'read', path: capability.path },
          { operation: 'read', path: capability.path },
        ],
        {
          toolCallId: 'call',
          approved: true,
          approvalCapabilities: [FileAccessCapabilitySchema.parse(wireCapability)],
        }
      )
    ).resolves.toEqual(['one-use-token'])
  })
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
    ).resolves.toMatchObject({ path: capability.path, token: 'one-use-token' })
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
    await expect(ensureFileAccess(context, capability.path, 'read', { toolCallId: 'call' })).resolves.toMatchObject({
      path: capability.path,
    })
    expect(approve).not.toHaveBeenCalled()
    await expect(
      ensureFileAccess({ ...context, sessionId: undefined }, capability.path, 'read', { toolCallId: 'call' })
    ).rejects.toThrow('unavailable')
  })
})
