import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const script = path.resolve('scripts/deploy-work-mode-policy.ps1')
// Node does not perform PowerShell 7's native-launch cleanup for Windows PowerShell.
// Let the child discover its own built-in modules instead of importing Core modules.
const windowsPowerShellEnv = { ...process.env }
delete windowsPowerShellEnv.PSModulePath
for (const shell of ['powershell.exe', path.join(process.env.ProgramFiles || 'C:/Program Files', 'PowerShell/7/pwsh.exe')]) {
test(`real policy ACL setup separates ownership and replaces stale grants (${path.basename(shell)})`, { skip: process.platform !== 'win32' || (path.isAbsolute(shell) && !fs.existsSync(shell)) }, (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kid-chat policy ACL-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const runner = path.join(root, 'verify-acl.ps1')
  fs.writeFileSync(runner, String.raw`
param([string]$DeploymentScript, [string]$FixtureDirectory)
$ErrorActionPreference = 'Stop'
$tokens = $null; $parseErrors = $null
$deploymentAst = [Management.Automation.Language.Parser]::ParseFile($DeploymentScript, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw 'Deployment script contains syntax errors.' }
$aclFunction = $deploymentAst.Find({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Set-ManagedPolicyPermissions' }, $true)
if ($null -eq $aclFunction) { throw 'Deployment ACL function is missing.' }
. ([scriptblock]::Create($aclFunction.Extent.Text))
$fixtureUser = [Security.Principal.WindowsIdentity]::GetCurrent()
$fixtureSid = $fixtureUser.User.Value
$fixtureElevated = ([Security.Principal.WindowsPrincipal]::new($fixtureUser)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$expectedOwner = if ($fixtureElevated) { 'S-1-5-32-544' } else { $fixtureSid }
$fixtureFile = Join-Path $FixtureDirectory 'policy.json'
[IO.File]::WriteAllText($fixtureFile, '{"version":1}')
try {
    foreach ($fixturePath in @($fixtureFile, $FixtureDirectory)) {
        $oldAcl = Get-Acl -LiteralPath $fixturePath
        $oldAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($fixtureSid), [Security.AccessControl.FileSystemRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow))
        Set-Acl -LiteralPath $fixturePath -AclObject $oldAcl
    }
    # File first keeps the non-elevated fixture writable until directory protection is applied.
    Set-ManagedPolicyPermissions -LiteralPath $fixtureFile -OwnerSid $expectedOwner
    Set-ManagedPolicyPermissions -LiteralPath $FixtureDirectory -Directory -OwnerSid $expectedOwner
    foreach ($fixturePath in @($fixtureFile, $FixtureDirectory)) {
        $acl = Get-Acl -LiteralPath $fixturePath
        if (-not $acl.AreAccessRulesProtected) { throw 'ACL inheritance was not disabled.' }
        if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $expectedOwner) { throw 'Incorrect policy owner.' }
        $rules = @($acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
        if ($rules.Count -ne 3) { throw 'Stale or unexpected policy access rules survived.' }
        foreach ($principal in @('S-1-5-18', 'S-1-5-32-544', 'S-1-5-32-545')) {
            $rule = @($rules | Where-Object { $_.IdentityReference.Value -eq $principal })
            if ($rule.Count -ne 1 -or $rule[0].AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow) { throw 'Missing policy allow rule.' }
            if ($principal -eq 'S-1-5-32-545') {
                $writes = [Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership
                if (($rule[0].FileSystemRights -band $writes) -ne 0) { throw 'Users retain policy write permission.' }
            } elseif ($rule[0].FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl) { throw 'Administrator/SYSTEM policy access is incomplete.' }
        }
    }
    Write-Output 'Real policy ACL operations verified.'
} finally {
    foreach ($fixturePath in @($fixtureFile, $FixtureDirectory)) {
        $restoreRights = if ($fixturePath -eq $FixtureDirectory) { ':(OI)(CI)F' } else { ':F' }
        & icacls.exe $fixturePath /grant:r ('*' + $fixtureSid + $restoreRights) | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Failed to restore disposable fixture permissions.' }
    }
}
`)
  const result = spawnSync(shell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', runner, '-DeploymentScript', script, '-FixtureDirectory', root], { encoding: 'utf8', windowsHide: true, env: windowsPowerShellEnv })
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
  assert.match(result.stdout, /Real policy ACL operations verified/)
})
}
test('deployment validates policy without elevation or changing machine configuration', { skip: process.platform !== 'win32' }, (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kid-chat-policy-validation-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'policy.json')
  function validate(policy) {
    fs.writeFileSync(file, JSON.stringify(policy))
    return spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-PolicyFile', file, '-ValidateOnly'], { encoding: 'utf8', windowsHide: true, env: windowsPowerShellEnv })
  }
  const valid = validate({ version: 1, networkMode: 'internet_and_localhost', allowSandboxSwitching: true, useLegacyWindowsSandbox: true, allowHostExecution: true, allowUnrestrictedHostExecution: true, essentialServices: [], internalServices: [], runtimeReadPaths: [] })
  assert.equal(valid.status, 0, valid.stderr)
  assert.match(valid.stdout, /policy is valid/)
  for (const invalid of [{ version: 2 }, { version: true }, { version: 1, networkMode: 'bad' }, { version: 1, networkMode: null }, { version: 1, allowSandboxSwitching: 'true' }, { version: 1, useLegacyWindowsSandbox: 'true' }, { version: 1, internalServices: {} }, { version: 1, unknown: true }]) assert.notEqual(validate(invalid).status, 0)
})
