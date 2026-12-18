import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const { readPolicy } = vi.hoisted(() => ({ readPolicy: vi.fn() }))
vi.mock('./sandbox/mxc', () => ({
  readWindowsManagedWorkPolicy: readPolicy,
  isLocalWindowsPath: () => true,
  mxcResourceIdentity: (file: string) => createHash('sha256').update(file).digest('hex'),
  probeMxc: () => ({ available: true }),
}))
vi.mock('./work-mode-policy', () => ({ readUnixManagedWorkPolicy: readPolicy }))

import { DEFAULT_MANAGED_WORK_POLICY } from '../shared/work-mode-policy'
import { FileDeletionService } from './file-deletion'
import { HostExecutionApprovals } from './host-execution-approval'
import { describeCommandIdentity } from './sandbox/command-identity'
import { describeFileAccess, FileAccessApprovals } from './sandbox/file-access'
import { WorkUrlApprovals } from './work-network'

let cwd: string
beforeEach(() => {
  cwd = mkdtempSync(path.join(process.cwd(), '.work-mode-host-test-'))
  readPolicy.mockReturnValue({
    ...DEFAULT_MANAGED_WORK_POLICY,
    networkMode: 'unrestricted',
    allowHostExecution: true,
    allowUnrestrictedHostExecution: true,
  })
})
afterEach(() => {
  rmSync(cwd, { recursive: true, force: true })
})
describe('main-process host authorization', () => {
  test.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])(
    'both host flags are required: eligibility=%s unrestricted=%s',
    (allowHostExecution, allowUnrestrictedHostExecution) => {
      readPolicy.mockReturnValue({ ...DEFAULT_MANAGED_WORK_POLICY, allowHostExecution, allowUnrestrictedHostExecution })
      const approvals = new HostExecutionApprovals()
      const params = { command: 'echo disposable', cwd, sessionId: 'chat', toolCallId: 'flags' }
      if (allowHostExecution && allowUnrestrictedHostExecution) {
        const token = approvals.issue(1, params)
        approvals.consume(1, { ...params, hostApprovalToken: token })
      } else {
        expect(() => approvals.issue(1, params)).toThrow(
          'Both allowHostExecution and allowUnrestrictedHostExecution must be true'
        )
      }
    }
  )
  test.each(['allowHostExecution', 'allowUnrestrictedHostExecution'] as const)(
    'revoking %s blocks a pending token and remembered command',
    (flag) => {
      const params = { command: 'echo disposable', cwd, sessionId: 'chat', toolCallId: 'pending' }
      const commandIdentity = describeCommandIdentity({
        ...params,
        shell: process.platform === 'win32' ? 'powershell' : 'bash',
        executionMode: 'host',
      })
      const approvals = new HostExecutionApprovals()
      const token = approvals.issue(1, { ...params, commandIdentity })
      readPolicy.mockReturnValue({ ...readPolicy(), [flag]: false })
      expect(() => approvals.consume(1, { ...params, commandIdentity, hostApprovalToken: token })).toThrow(
        'disabled by managed policy'
      )
      expect(() => approvals.issue(1, { ...params, commandIdentity })).toThrow('disabled by managed policy')
    }
  )
  test('revalidates a remembered command boundary before issuing and consuming host tokens', () => {
    const shell = process.platform === 'win32' ? ('powershell' as const) : ('bash' as const)
    const params = { command: 'echo allowed', cwd, sessionId: 'chat', toolCallId: 'call', shell }
    const commandIdentity = describeCommandIdentity({ ...params, executionMode: 'host' })
    const approvals = new HostExecutionApprovals()
    const token = approvals.issue(1, { ...params, commandIdentity })
    readPolicy.mockReturnValue({ ...readPolicy(), networkMode: 'internet_only' })
    expect(() => approvals.consume(1, { ...params, commandIdentity, hostApprovalToken: token })).toThrow(
      'authorization context changed'
    )
    expect(() => approvals.issue(1, { ...params, commandIdentity })).toThrow('authorization context changed')
  })
  test.each(['internet_only', 'internet_and_localhost', 'whitelisted_internal'] as const)(
    'permits a manual host token without broadening %s broker policy',
    (networkMode) => {
      readPolicy.mockReturnValue({
        ...DEFAULT_MANAGED_WORK_POLICY,
        networkMode,
        allowHostExecution: true,
        allowUnrestrictedHostExecution: true,
      })
      const approvals = new HostExecutionApprovals()
      const params = { command: 'echo fixture', cwd, sessionId: 'chat', toolCallId: 'call' }
      const token = approvals.issue(1, params)
      approvals.consume(1, { ...params, hostApprovalToken: token })
      expect(() => approvals.consume(1, { ...params, hostApprovalToken: token })).toThrow('fresh Allow Once')
    }
  )
  test('rejects interpreter mismatches and invalid timeouts before issuing a host token', () => {
    const approvals = new HostExecutionApprovals()
    const params = { command: 'echo ok', cwd, sessionId: 'chat', toolCallId: 'call' }
    const shell = 'unsupported' as never
    expect(() => approvals.issue(1, { ...params, shell })).toThrow('shell')
    for (const timeout of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => approvals.issue(1, { ...params, timeout })).toThrow('timeout')
  })
  test('Bash host approval remains shell-bound and single use on Windows', () => {
    if (process.platform !== 'win32') return
    const approvals = new HostExecutionApprovals()
    const params = { command: 'printf ok', cwd, sessionId: 'chat', toolCallId: 'bash-call', shell: 'bash' as const }
    const token = approvals.issue(1, params)
    expect(() => approvals.consume(1, { ...params, shell: 'powershell', hostApprovalToken: token })).toThrow(
      'fresh Allow Once'
    )
    const next = approvals.issue(1, params)
    approvals.consume(1, { ...params, hostApprovalToken: next })
    expect(() => approvals.consume(1, { ...params, hostApprovalToken: next })).toThrow('fresh Allow Once')
  })
  test('binds the owner, invocation, command, cwd and context and consumes only once', () => {
    const approvals = new HostExecutionApprovals()
    const params = { command: 'echo ok', cwd, sessionId: 'chat', toolCallId: 'call' }
    const token = approvals.issue(1, params)
    approvals.consume(1, { ...params, hostApprovalToken: token })
    expect(() => approvals.consume(1, { ...params, hostApprovalToken: token })).toThrow('fresh Allow Once')
    const changed = approvals.issue(1, params)
    expect(() => approvals.consume(2, { ...params, hostApprovalToken: changed })).toThrow('fresh Allow Once')
    approvals.consume(1, { ...params, hostApprovalToken: changed })
    const another = approvals.issue(1, params)
    expect(() => approvals.consume(1, { ...params, command: 'echo changed', hostApprovalToken: another })).toThrow(
      'fresh Allow Once'
    )
  })
  test('administrative changes invalidate a pending approval and audit strings cannot authorize execution', () => {
    const approvals = new HostExecutionApprovals()
    const params = { command: 'echo ok', cwd, sessionId: 'chat', toolCallId: 'call' }
    expect(() => approvals.consume(1, { ...params, approvalSource: 'user' })).toThrow('fresh Allow Once')
    const token = approvals.issue(1, params)
    readPolicy.mockReturnValue(DEFAULT_MANAGED_WORK_POLICY)
    expect(() => approvals.consume(1, { ...params, hostApprovalToken: token })).toThrow('managed policy')
  })
  test('policy changes invalidate tokens even when the caller omitted its optional command identity', () => {
    const approvals = new HostExecutionApprovals(),
      params = { command: 'echo fixture', cwd, sessionId: 'chat', toolCallId: 'call' }
    const token = approvals.issue(1, params)
    readPolicy.mockReturnValue({
      ...DEFAULT_MANAGED_WORK_POLICY,
      allowHostExecution: true,
      allowUnrestrictedHostExecution: true,
      networkMode: 'internet_only',
    })
    expect(() => approvals.consume(1, { ...params, hostApprovalToken: token })).toThrow('fresh Allow Once')
  })

  test('binds a relative working directory to the exact location the runner will use', () => {
    const approvals = new HostExecutionApprovals()
    const params = { command: 'echo fixture', cwd, sessionId: 'chat', toolCallId: 'call' }
    const token = approvals.issue(1, params)
    expect(() => approvals.consume(1, { ...params, cwd: '.', baseCwd: path.dirname(cwd), hostApprovalToken: token }))
      .toThrow('fresh Allow Once')
    approvals.consume(1, { ...params, cwd: '.', baseCwd: cwd, hostApprovalToken: token })
  })

  test('rejects each capability on other channels without consuming it on its own channel', async () => {
    const fixture = path.join(cwd, 'reviewed.txt')
    writeFileSync(fixture, 'disposable fixture')
    const host = new HostExecutionApprovals()
    const files = new FileAccessApprovals()
    const urls = new WorkUrlApprovals()
    const deletion = new FileDeletionService({ remove: async () => {} })
    const scope = { sessionId: 'chat', toolCallId: 'call' }
    const hostRequest = { ...scope, command: 'echo fixture', cwd }
    const urlRequest = { ...scope, url: 'https://example.invalid/' }
    const deleteRequest = { ...scope, paths: [fixture] }
    const preview = await deletion.prepare(1, deleteRequest)
    if (!preview.success) throw new Error(preview.error)
    const capability = describeFileAccess(fixture, 'read')
    const tokens = {
      host: host.issue(1, hostRequest),
      file: files.issue(1, scope.sessionId, scope.toolCallId, capability),
      url: urls.issue(1, urlRequest),
      deletion: preview.approvalToken,
    }

    for (const [channel, token] of Object.entries(tokens)) {
      if (channel !== 'host')
        expect(() => host.consume(1, { ...hostRequest, hostApprovalToken: token })).toThrow('fresh Allow Once')
      if (channel !== 'file')
        expect(() => files.consume(1, scope.sessionId, scope.toolCallId, token)).toThrow('fresh scoped resource')
      if (channel !== 'url')
        expect(() => urls.consume(1, { ...urlRequest, token })).toThrow('fresh full-URL')
      if (channel !== 'deletion')
        await expect(deletion.delete(1, { ...deleteRequest, approvalToken: token }))
          .resolves.toMatchObject({ success: false, errorCode: 'STALE_APPROVAL' })
    }

    host.consume(1, { ...hostRequest, hostApprovalToken: tokens.host })
    expect(files.consume(1, scope.sessionId, scope.toolCallId, tokens.file)).toEqual(capability)
    expect(urls.consume(1, { ...urlRequest, token: tokens.url })).toBe(urlRequest.url)
    await expect(deletion.delete(1, { ...deleteRequest, approvalToken: tokens.deletion }))
      .resolves.toMatchObject({ success: true })
  })
})
