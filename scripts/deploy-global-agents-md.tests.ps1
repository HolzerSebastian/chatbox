#Requires -Version 5.1
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'deploy-global-agents-md.ps1')

function Assert-True {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw $Message }
}
function Assert-Throws {
    param([scriptblock]$Action, [string]$Message)
    $thrown = $false
    try { & $Action | Out-Null } catch { $thrown = $true }
    Assert-True -Condition $thrown -Message $Message
}

$names = @('SourcePath', 'ContentBase64', 'ExpectedSha256', 'WhatIf')
$originalEnvironment = @{}
foreach ($name in $names) {
    $originalEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
    [Environment]::SetEnvironmentVariable($name, $null, 'Process')
}
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('kid-agent-deployment-' + [Guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory -Path $testRoot)
try {
    $defaultOptions = Resolve-KidDeploymentOptions -Arguments @{}
    [byte[]]$bundled = Get-KidDeploymentBytes -Options $defaultOptions
    $sourceAsset = Join-Path (Split-Path $PSScriptRoot -Parent) 'src\shared\kid-defaults\System-Agents.md'
    Assert-True ([Convert]::ToBase64String($bundled) -eq [Convert]::ToBase64String([IO.File]::ReadAllBytes($sourceAsset))) 'Standalone payload differs from the bundled corporate default.'

    $unicodeText = "# Policy`r`n" + [char]0x00DC + [char]0x4E2D + [char]0x6587
    [byte[]]$unicodeBytes = [Text.UTF8Encoding]::new($false).GetBytes($unicodeText)
    $base64 = [Convert]::ToBase64String($unicodeBytes)
    [Environment]::SetEnvironmentVariable('ContentBase64', $base64, 'Process')
    [Environment]::SetEnvironmentVariable('WhatIf', 'true', 'Process')
    $environmentOptions = Resolve-KidDeploymentOptions -Arguments @{}
    Assert-True ($environmentOptions.WhatIf -eq $true) 'WhatIf environment fallback failed.'
    Assert-True ([Convert]::ToBase64String((Get-KidDeploymentBytes -Options $environmentOptions)) -eq $base64) 'Base64 environment payload was not preserved.'
    $explicitOptions = Resolve-KidDeploymentOptions -Arguments @{ ContentBase64 = [Convert]::ToBase64String($bundled); WhatIf = $false }
    Assert-True ($explicitOptions.WhatIf -eq $false) 'Explicit false must override the WhatIf environment variable.'
    Assert-True ($explicitOptions.ContentBase64 -ne $base64) 'Explicit content did not override the environment.'
    [Environment]::SetEnvironmentVariable('ContentBase64', $null, 'Process')

    $sourcePath = Join-Path $testRoot 'source.md'
    [IO.File]::WriteAllBytes($sourcePath, $unicodeBytes)
    [Environment]::SetEnvironmentVariable('SourcePath', $sourcePath, 'Process')
    $pathOptions = Resolve-KidDeploymentOptions -Arguments @{}
    Assert-True ([Convert]::ToBase64String((Get-KidDeploymentBytes -Options $pathOptions)) -eq $base64) 'SourcePath environment fallback failed.'
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $hash = [BitConverter]::ToString($sha.ComputeHash($unicodeBytes)).Replace('-', '') } finally { $sha.Dispose() }
    [Environment]::SetEnvironmentVariable('ExpectedSha256', $hash, 'Process')
    [void](Get-KidDeploymentBytes -Options (Resolve-KidDeploymentOptions -Arguments @{}))
    Assert-Throws { Get-KidDeploymentBytes -Options (Resolve-KidDeploymentOptions -Arguments @{ ExpectedSha256 = ('0' * 64) }) } 'SHA-256 mismatches must block deployment.'
    [Environment]::SetEnvironmentVariable('SourcePath', $null, 'Process')
    [Environment]::SetEnvironmentVariable('ExpectedSha256', $null, 'Process')
    Assert-Throws { Resolve-KidDeploymentOptions -Arguments @{ SourcePath = $sourcePath; ContentBase64 = $base64 } } 'Ambiguous sources must be rejected.'
    Assert-Throws { Resolve-KidDeploymentOptions -Arguments @{ WhatIf = 'not-a-boolean' } } 'Invalid environment switch values must fail.'
    Assert-Throws { Get-KidDeploymentBytes -Options (Resolve-KidDeploymentOptions -Arguments @{ ContentBase64 = 'bad-base64!' }) } 'Malformed base64 must fail.'
    Assert-Throws { Get-KidDeploymentBytes -Options (Resolve-KidDeploymentOptions -Arguments @{ ContentBase64 = '/w==' }) } 'Invalid UTF-8 must fail.'
    Assert-Throws { Get-KidDeploymentBytes -Options (Resolve-KidDeploymentOptions -Arguments @{ ContentBase64 = ('A' * 349532) }) } 'Oversized payloads must fail.'

    $dryRunDirectory = Join-Path $testRoot 'dry-run'
    Invoke-KidGlobalAgentsDeployment -Bytes $unicodeBytes -Directory $dryRunDirectory -DryRun $true | Out-Null
    Assert-True (-not (Test-Path -LiteralPath $dryRunDirectory)) 'WhatIf created a directory.'

    foreach ($directory in @($true, $false)) {
        $acl = New-KidManagedAcl -Directory $directory
        $sidType = [Security.Principal.SecurityIdentifier]
        Assert-True ($acl.GetOwner($sidType).Value -eq 'S-1-5-32-544') 'Owner must be the built-in Administrators SID, independent of language.'
        Assert-True $acl.AreAccessRulesProtected 'ACL inheritance must be protected.'
        $rules = @($acl.GetAccessRules($true, $true, $sidType))
        Assert-True ($rules.Count -eq 3) 'Managed ACL must contain exactly Administrators, SYSTEM, and Users.'
        foreach ($sid in @('S-1-5-32-544', 'S-1-5-18')) {
            $rule = @($rules | Where-Object { $_.IdentityReference.Value -eq $sid })
            Assert-True ($rule.Count -eq 1 -and $rule[0].FileSystemRights -eq [Security.AccessControl.FileSystemRights]::FullControl) 'Administrators and SYSTEM must have full control.'
        }
        $userRule = @($rules | Where-Object { $_.IdentityReference.Value -eq 'S-1-5-32-545' })[0]
        $writeRights = [Security.AccessControl.FileSystemRights]'Write, Delete, ChangePermissions, TakeOwnership'
        Assert-True (($userRule.FileSystemRights -band $writeRights) -eq 0) 'Users must not have write, delete, owner, or ACL-modification permission.'
    }

    # A junction escape is rejected even in WhatIf mode; no target is mutated.
    $junctionTarget = Join-Path $testRoot 'junction-target'
    [void](New-Item -ItemType Directory -Path $junctionTarget)
    $junction = Join-Path $testRoot 'junction'
    [void](New-Item -ItemType Junction -Path $junction -Target $junctionTarget)
    Assert-Throws { Invoke-KidGlobalAgentsDeployment -Bytes $unicodeBytes -Directory $junction -DryRun $true } 'Junction escape was not rejected.'
    [IO.Directory]::Delete($junction)

    if (Test-KidDeploymentPrivileges) {
        $deploymentDirectory = Join-Path $testRoot 'deployment'
        Invoke-KidGlobalAgentsDeployment -Bytes $unicodeBytes -Directory $deploymentDirectory -DryRun $false | Out-Null
        Invoke-KidGlobalAgentsDeployment -Bytes $bundled -Directory $deploymentDirectory -DryRun $false | Out-Null
        $deployed = Join-Path $deploymentDirectory 'AGENTS.md'
        Assert-True ([Convert]::ToBase64String([IO.File]::ReadAllBytes($deployed)) -eq [Convert]::ToBase64String($bundled)) 'Atomic update did not preserve bytes.'
        Set-KidManagedAcl -Path $deploymentDirectory -Directory $true
        Set-KidManagedAcl -Path $deployed -Directory $false
        Write-Output 'Live ACL application and atomic deployment/update tests passed in an isolated temporary directory.'
    } else {
        $unprivilegedDirectory = Join-Path $testRoot 'must-not-create'
        Assert-Throws { Invoke-KidGlobalAgentsDeployment -Bytes $bundled -Directory $unprivilegedDirectory -DryRun $false } 'Unprivileged deployment must fail.'
        Assert-True (-not (Test-Path -LiteralPath $unprivilegedDirectory)) 'Unprivileged deployment created a directory.'
        Write-Output 'Live ACL application tests skipped: this process is not elevated Administrator/SYSTEM.'
    }
    Write-Output 'Deployment payload, parameter/environment precedence, UTF-8/hash/size validation, WhatIf, junction rejection, and locale-independent SID ACL tests passed.'
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $originalEnvironment[$name], 'Process') }
    # Only delete the exact generated temporary root, verified within the OS temp directory.
    $resolvedRoot = [IO.Path]::GetFullPath($testRoot)
    $tempBase = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
    if (-not $resolvedRoot.StartsWith($tempBase, [StringComparison]::OrdinalIgnoreCase) -or
        [IO.Path]::GetFileName($resolvedRoot) -notlike 'kid-agent-deployment-*') { throw 'Unsafe test cleanup path.' }
    Assert-KidNoReparsePath -Path $resolvedRoot
    Remove-Item -LiteralPath $resolvedRoot -Recurse -Force
}
