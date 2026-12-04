import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const script = path.resolve('scripts/deploy-work-mode-policy.ps1')
test('deployment validates policy without elevation or changing machine configuration', { skip: process.platform !== 'win32' }, (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kid-chat-policy-validation-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'policy.json')
  function validate(policy) {
    fs.writeFileSync(file, JSON.stringify(policy))
    return spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-PolicyFile', file, '-ValidateOnly'], { encoding: 'utf8', windowsHide: true })
  }
  const valid = validate({ version: 1, networkMode: 'internet_and_localhost', allowSandboxSwitching: true, allowHostExecution: true, allowUnrestrictedHostExecution: true, essentialServices: [], internalServices: [], runtimeReadPaths: [] })
  assert.equal(valid.status, 0, valid.stderr)
  assert.match(valid.stdout, /policy is valid/)
  for (const invalid of [{ version: 2 }, { version: true }, { version: 1, networkMode: 'bad' }, { version: 1, networkMode: null }, { version: 1, allowSandboxSwitching: 'true' }, { version: 1, internalServices: {} }, { version: 1, unknown: true }]) assert.notEqual(validate(invalid).status, 0)
})
