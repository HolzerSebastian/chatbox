import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { DEFAULT_MANAGED_WORK_POLICY } from '../../shared/work-mode-policy'
import { mockResourceIdentity } from '../../../test/sandbox-validation/mock-resource-identity'

const state = vi.hoisted(() => ({
  available: true,
  policy: { version: 1 } as Record<string, unknown>,
  operations: [] as { operation: 'read' | 'write'; path: string }[],
}))
vi.mock('./mxc', () => ({
  isLocalWindowsPath: (file: string) => !file.startsWith('\\\\'),
  probeMxc: () => ({ available: state.available }),
  readWindowsManagedWorkPolicy: () => state.policy,
  mxcResourceIdentity: (file: string) => mockResourceIdentity(file),
  classifyPowerShell: () => ({ unknown: !state.operations.length, operations: state.operations }),
}))
vi.mock('../work-mode-policy', () => ({ readUnixManagedWorkPolicy: () => state.policy }))

import { describeCommandAuthorization, describeCommandIdentity, reviewedProjectEdit } from './command-identity'

let root: string
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'KidChatSandbox-command-identity-'))
  state.available = true
  state.policy = { ...DEFAULT_MANAGED_WORK_POLICY }
  state.operations = []
})
afterEach(() => rmSync(root, { recursive: true, force: true }))
describe('remembered exact command boundaries', () => {
  test('replacing an approved command directory at the same path invalidates its exact grant', () => {
    const cwd = path.join(root, 'cwd')
    mkdirSync(cwd)
    const request = { command: 'custom command', cwd, shell: 'powershell', executionMode: 'work-mode' as const }
    const before = describeCommandIdentity(request)
    renameSync(cwd, path.join(root, 'previous-cwd'))
    mkdirSync(cwd)
    expect(describeCommandIdentity(request)).not.toBe(before)
  })
  test.each([
    ['python', 'powershell', "python -c 'print(1)'", "python -c 'print(2)'"],
    ['node', 'node', 'console.log(1)', 'console.log(2)'],
    ['powershell', 'powershell', "Write-Output 'one'", "Write-Output 'two'"],
  ])(
    '%s arbitrary scripts retain exact bytes independently of folder capabilities',
    (_runtime, shell, command, changed) => {
      const request = { command, cwd: root, shell, executionMode: 'work-mode' as const }
      expect(describeCommandIdentity(request)).not.toBe(describeCommandIdentity({ ...request, command: changed }))
    }
  )
  test('binds command, canonical directory, shell, execution mode and managed policy', () => {
    const request = { command: 'custom command', cwd: root, shell: 'powershell', executionMode: 'work-mode' as const }
    const identity = describeCommandIdentity(request)
    expect(describeCommandIdentity(request)).toBe(identity)
    expect(describeCommandIdentity({ ...request, command: 'different command' })).not.toBe(identity)
    expect(describeCommandIdentity({ ...request, shell: 'node' })).not.toBe(identity)
    expect(describeCommandIdentity({ ...request, executionMode: 'host' })).not.toBe(identity)
    state.policy = { ...state.policy, networkMode: 'unrestricted' }
    expect(describeCommandIdentity(request)).not.toBe(identity)
  })
  test.skipIf(process.platform !== 'win32')('MXC and Legacy cannot inherit each other’s command grant', () => {
    const request = { command: 'custom command', cwd: root, shell: 'powershell', executionMode: 'work-mode' as const }
    const mxc = describeCommandIdentity(request)
    state.available = false
    expect(describeCommandIdentity(request)).not.toBe(mxc)
    expect(() => describeCommandIdentity({ ...request, cwd: '\\\\server\\share' })).toThrow('local directory')
  })
  test.skipIf(process.platform !== 'win32')('a staged MXC approval binds the existing project file identity', () => {
    const file = path.join(root, 'approved.txt')
    writeFileSync(file, 'original contents')
    state.operations = [{ operation: 'read', path: file }, { operation: 'write', path: file }]
    const request = {
      command: "Get-Content './approved.txt'; Set-Content './approved.txt' 'updated'",
      cwd: root, shell: 'powershell', executionMode: 'work-mode' as const,
    }
    const approved = describeCommandIdentity(request)
    writeFileSync(file, 'user edits leave the file identity intact')
    expect(describeCommandIdentity(request)).toBe(approved)
    renameSync(file, path.join(root, 'displaced.txt'))
    writeFileSync(file, 'user edits leave the file identity intact')
    expect(describeCommandIdentity(request)).not.toBe(approved)
  })

  test.skipIf(process.platform !== 'win32')('an unclassified PowerShell command stages its reviewed workspace', () => {
    const { canonicalCwd, projectEdit } = describeCommandAuthorization({
      command: '$name = "fixture.txt"; [IO.File]::ReadAllText($name)',
      cwd: root,
      shell: 'powershell',
      executionMode: 'work-mode',
    })
    expect(projectEdit?.scopes).toEqual([{ relativePath: '', directory: true, writable: true, fileIdentity: null }])
    expect(projectEdit?.directoryIdentities[canonicalCwd.replaceAll('\\', '/').toLowerCase()]).toBe(mockResourceIdentity(root))
  })

  test.skipIf(process.platform !== 'win32')('MXC binds a large input and a missing output independently', () => {
    const input = path.join(root, 'large.bin')
    const output = path.join(root, 'new.bin')
    writeFileSync(input, 'x'.repeat(192 * 1024))
    state.operations = [{ operation: 'read', path: input }, { operation: 'write', path: output }]
    const command = "Copy-Item -LiteralPath './large.bin' -Destination './new.bin'"
    expect(reviewedProjectEdit(command, root)?.scopes).toEqual([
      { relativePath: 'large.bin', fileIdentity: mockResourceIdentity(input), writable: false, directory: false },
      { relativePath: 'new.bin', fileIdentity: null, writable: true, directory: false },
    ])
    writeFileSync(output, 'created after review')
    expect(reviewedProjectEdit(command, root)?.scopes[1].fileIdentity).toBe(mockResourceIdentity(output))
  })
})
