param([Parameter(Mandatory)][string]$PolicyFile, [switch]$NoElevation, [switch]$ValidateOnly)
$ErrorActionPreference = 'Stop'

function Set-ManagedPolicyPermissions {
    param(
        [Parameter(Mandatory)][string]$LiteralPath,
        [switch]$Directory,
        [string]$OwnerSid = 'S-1-5-32-544'
    )
    # /setowner is an exclusive icacls operation; it cannot be combined with /grant.
    & icacls.exe $LiteralPath /setowner ('*' + $OwnerSid) | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Failed to set managed policy ownership: $LiteralPath" }

    $policyAcl = if ($Directory) { [Security.AccessControl.DirectorySecurity]::new() } else { [Security.AccessControl.FileSecurity]::new() }
    $policyAcl.SetAccessRuleProtection($true, $false)
    $inheritance = if ($Directory) { [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit } else { [Security.AccessControl.InheritanceFlags]::None }
    foreach ($principalSid in @('S-1-5-18', 'S-1-5-32-544', 'S-1-5-32-545')) {
        $rights = if ($principalSid -ne 'S-1-5-32-545') { [Security.AccessControl.FileSystemRights]::FullControl } elseif ($Directory) { [Security.AccessControl.FileSystemRights]::ReadAndExecute } else { [Security.AccessControl.FileSystemRights]::Read }
        $policyAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
            [Security.Principal.SecurityIdentifier]::new($principalSid), $rights, $inheritance,
            [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow
        ))
    }
    # Replace the complete DACL, including old explicit grants, rather than merging them.
    Set-Acl -LiteralPath $LiteralPath -AclObject $policyAcl -ErrorAction Stop
}

$policyContent = Get-Content -Raw -LiteralPath $PolicyFile
$policyObject = $policyContent | ConvertFrom-Json
if ($policyObject.version -isnot [ValueType] -or $policyObject.version -is [bool] -or $policyObject.version -ne 1) { throw 'Unsupported managed Work Mode policy version.' }
$allowedKeys = @('version', 'networkMode', 'essentialServices', 'internalServices', 'runtimeReadPaths', 'allowHostExecution', 'allowUnrestrictedHostExecution', 'allowLocalMcp', 'allowSandboxSwitching', 'useLegacyWindowsSandbox')
foreach ($property in $policyObject.PSObject.Properties) {
    if ($property.Name -notin $allowedKeys) { throw "Unknown policy option: $($property.Name)" }
    if ($property.Name -in @('allowHostExecution', 'allowUnrestrictedHostExecution', 'allowLocalMcp', 'allowSandboxSwitching', 'useLegacyWindowsSandbox') -and $property.Value -isnot [bool]) { throw "$($property.Name) must be Boolean." }
}
if ($policyObject.PSObject.Properties.Name -contains 'networkMode' -and ($policyObject.networkMode -isnot [string] -or $policyObject.networkMode -notin @('internet_only', 'internet_and_localhost', 'whitelisted_internal', 'unrestricted'))) { throw 'Unsupported networkMode.' }
foreach ($listName in @('essentialServices', 'internalServices')) {
    if ($policyObject.PSObject.Properties.Name -contains $listName -and $policyObject.$listName -isnot [Array]) { throw "$listName must be an array." }
    if (@($policyObject.$listName).Count -gt 128) { throw "$listName exceeds the 128 endpoint limit." }
    foreach ($endpoint in $policyObject.$listName) {
        if ($endpoint.host -isnot [string] -or $endpoint.host.Length -lt 1 -or $endpoint.host.Length -gt 253 -or $endpoint.host -notmatch '^[a-zA-Z0-9.:-]+$') { throw 'Invalid endpoint host.' }
        if ($endpoint.protocol -notin @('http', 'https') -or $endpoint.port -isnot [ValueType] -or $endpoint.port -is [bool] -or $endpoint.port -lt 1 -or $endpoint.port -gt 65535 -or [math]::Truncate($endpoint.port) -ne $endpoint.port) { throw 'Invalid endpoint protocol or port.' }
        foreach ($property in $endpoint.PSObject.Properties) { if ($property.Name -notin @('host', 'port', 'protocol', 'addresses')) { throw "Unknown endpoint option: $($property.Name)" } }
        if ($endpoint.PSObject.Properties.Name -contains 'addresses' -and ($endpoint.addresses -isnot [Array] -or $endpoint.addresses.Count -gt 32)) { throw 'Endpoint addresses must be an array of at most 32 IP addresses.' }
        foreach ($address in $endpoint.addresses) {
            $parsedAddress = $null
            if (-not [Net.IPAddress]::TryParse($address, [ref]$parsedAddress)) { throw 'Invalid endpoint IP address.' }
        }
    }
}
if ($policyObject.PSObject.Properties.Name -contains 'runtimeReadPaths') {
    if ($policyObject.runtimeReadPaths -isnot [Array] -or $policyObject.runtimeReadPaths.Count -gt 128) { throw 'runtimeReadPaths must be an array of at most 128 paths.' }
    foreach ($runtimePath in $policyObject.runtimeReadPaths) { if ($runtimePath -isnot [string] -or $runtimePath.Length -eq 0) { throw 'Invalid runtimeReadPaths entry.' } }
}
if ($ValidateOnly) { Write-Output 'Managed Work Mode policy is valid.'; return }
# Intended for NinjaOne running as SYSTEM/administrator. Never invoked by the agent or application.
$mxcIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$mxcPrincipal = [Security.Principal.WindowsPrincipal]::new($mxcIdentity)
if (-not $mxcPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    if ($NoElevation -or -not [Environment]::UserInteractive) { throw 'Run policy deployment as an administrator or SYSTEM. Interactive runs request UAC elevation automatically.' }
    $resolvedPolicyFile = (Resolve-Path -LiteralPath $PolicyFile -ErrorAction Stop).ProviderPath
    if ($resolvedPolicyFile.Contains('"') -or $PSCommandPath.Contains('"')) { throw 'Invalid deployment path.' }
    $deploymentShell = (Get-Process -Id $PID).Path
    try {
        $deploymentProcess = Start-Process -FilePath $deploymentShell -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $PSCommandPath + '"'), '-PolicyFile', ('"' + $resolvedPolicyFile + '"'), '-NoElevation')
    } catch { throw "Policy deployment requires UAC approval: $($_.Exception.Message)" }
    if ($deploymentProcess.ExitCode -ne 0) { throw "Elevated policy deployment failed (exit code $($deploymentProcess.ExitCode))." }
    return
}
$policyDirectory = Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'KID-Chat-Desktop'
if ((Test-Path -LiteralPath $policyDirectory) -and ((Get-Item -LiteralPath $policyDirectory).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Policy directory must not be a reparse point.' }
New-Item -ItemType Directory -Path $policyDirectory -Force | Out-Null
Set-ManagedPolicyPermissions -LiteralPath $policyDirectory -Directory
$policyTarget = Join-Path $policyDirectory 'policy.json'
if ((Test-Path -LiteralPath $policyTarget) -and ((Get-Item -LiteralPath $policyTarget).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Policy file must not be a reparse point.' }
[IO.File]::WriteAllText($policyTarget, $policyContent, [Text.UTF8Encoding]::new($false))
Set-ManagedPolicyPermissions -LiteralPath $policyTarget
