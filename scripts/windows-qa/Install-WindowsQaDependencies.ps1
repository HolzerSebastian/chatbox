#Requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$VMName,
    [string]$CredentialPath = (Join-Path $env:LOCALAPPDATA 'SandboxQa\credentials.xml'),
    [string]$CheckpointName = 'QA-Baseline',
    [string]$GuestRoot = 'C:\SandboxQa',
    [switch]$AuthorizeInstallation,
    [switch]$CreateCheckpoint
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Common.ps1')
if (!$AuthorizeInstallation) { throw 'Separate user authorization for disposable-VM installations is required' }
$session = $null
$credential = $null
$vmLock = $null
try {
    $vmLock = Open-QaVmLock $VMName
    $vm = Get-VM -Name $VMName
    if ($vm.State -ne 'Running') { throw 'Start the disposable guest yourself; no automatic restart/restore' }
    if ($CreateCheckpoint) {
        if (@(Get-VMSnapshot -VMName $VMName | Where-Object Name -eq $CheckpointName).Count) { throw 'Checkpoint name already exists; never overwrite/restore automatically' }
        Checkpoint-VM -VMName $VMName -SnapshotName $CheckpointName | Out-Null
    }
    $credential = Import-Clixml -LiteralPath $CredentialPath
    if ($credential -isnot [Management.Automation.PSCredential]) { throw 'Encrypted PSCredential required' }
    $session = New-PSSession -VMName $VMName -Credential $credential
    $credential = $null
    Invoke-Command -Session $session -FilePath (Join-Path $PSScriptRoot 'Prepare-GuestDependencies.ps1') -ArgumentList @((Join-Path $GuestRoot 'toolchains'), $true)
} finally {
    $credential = $null
    if ($session) { Remove-PSSession $session }
    if ($vmLock) { $vmLock.Dispose() }
}
