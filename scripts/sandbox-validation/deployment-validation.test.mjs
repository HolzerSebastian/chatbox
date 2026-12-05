import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

// Only ValidateOnly is allowed here. The neighboring deployment test also
// changes real fixture ACLs and is intentionally excluded from this pipeline.
test('deployment ValidateOnly rejects invalid policy without elevation, installation or ACL changes', { skip: process.platform !== 'win32' }, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'KidChatSandbox-policy-validation-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'policy.json')
  const shell = path.join(process.env.ProgramFiles || 'C:/Program Files', 'PowerShell/7/pwsh.exe')
  assert.ok(fs.existsSync(shell), 'Installed PowerShell 7 is required for validation-only qualification')
  const deployment = path.resolve('scripts/deploy-work-mode-policy.ps1')
  const validate = policy => {
    fs.writeFileSync(file, JSON.stringify(policy))
    return spawnSync(shell, ['-NoProfile', '-File', deployment, '-PolicyFile', file, '-ValidateOnly'],
      { encoding: 'utf8', windowsHide: true, timeout: 15000 })
  }
  const valid = validate({ version: 1, networkMode: 'internet_and_localhost', allowSandboxSwitching: true,
    useLegacyWindowsSandbox: true, allowHostExecution: true, allowUnrestrictedHostExecution: true })
  assert.equal(valid.status, 0, valid.stderr)
  assert.match(valid.stdout, /policy is valid/)
  for (const policy of [
    { version: 2 }, { version: true }, { version: 1, networkMode: 'unknown' },
    { version: 1, allowHostExecution: 'true' }, { version: 1, allowUnrestrictedHostExecution: 'true' },
    { version: 1, allowSandboxSwitching: 'true' }, { version: 1, useLegacyWindowsSandbox: 'true' },
    { version: 1, arbitraryFlag: true }, { version: 1, runtimeReadPaths: [''] },
    { version: 1, essentialServices: [{ host: 'fixture.invalid', protocol: 'https', port: 0 }] },
  ]) {
    const result = validate(policy)
    assert.notEqual(result.status, 0, `Malformed policy accepted: ${JSON.stringify(policy)}`)
    assert.ok(result.stderr.trim(), 'Invalid policy needs an actionable validation diagnostic')
  }
})
