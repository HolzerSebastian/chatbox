#Requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$VMName,
    [string]$CredentialPath = (Join-Path $env:LOCALAPPDATA 'SandboxQa\credentials.xml'),
    [string]$CheckpointName = 'QA-Baseline',
    [string]$GuestRoot = 'C:\SandboxQa',
    [string]$UpdateId = '6a784757-f861-4592-8657-627f630f6d2f',
    [int]$Revision = 1,
    [switch]$AuthorizeUpdate,
    [switch]$RestartIfRequired
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Common.ps1')
if (!$AuthorizeUpdate) { throw 'Separate user authorization for this disposable-VM update is required' }
if ($UpdateId -notmatch '^[a-fA-F0-9-]{36}$') { throw 'Use an exact Windows Update identity' }
if (@(Get-VMSnapshot -VMName $VMName | Where-Object Name -eq $CheckpointName).Count -ne 1) { throw 'Reviewed baseline checkpoint unavailable; no automatic checkpoint creation or restoration' }
$credential = $null
$session = $null
$vmLock = $null
try {
    $vmLock = Open-QaVmLock $VMName
    $credential = Import-Clixml -LiteralPath $CredentialPath
    if ($credential -isnot [Management.Automation.PSCredential]) { throw 'Encrypted PSCredential required' }
    $session = New-PSSession -VMName $VMName -Credential $credential
    $result = Invoke-Command -Session $session -ScriptBlock {
        param($id, $revision, $root)
        $ErrorActionPreference = 'Stop'
        if ((Get-CimInstance Win32_ComputerSystem).Model -ne 'Virtual Machine') { throw 'Update requires disposable Hyper-V guest' }
        if ($root -notmatch '^[A-Za-z]:\\' -or $root.Contains('..')) { throw 'Evidence requires local guest directory' }
        for ($current = $root; $current; $current = Split-Path -Parent $current) {
            if ((Test-Path -LiteralPath $current) -and ((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Update evidence directory contains reparse point' }
        }
        $directory = Join-Path $root ('windows-update-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmss'))
        New-Item -ItemType Directory -Path $directory | Out-Null
        $updateSession = New-Object -ComObject Microsoft.Update.Session
        $updateSession.ClientApplicationID = 'KID disposable Windows QA preparation'
        $search = $updateSession.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0 and Type='Software' and UpdateID='$id'")
        $selected = @($search.Updates | Where-Object { $_.Identity.RevisionNumber -eq $revision })
        if ($selected.Count -ne 1) { throw 'Exact uninstalled update/revision not available; inspect before changing the update identity' }
        $update = $selected[0]
        if ($update.Type -ne 1 -or $update.Title -notmatch 'Security Update.*\(26300\.') { throw 'Selected update is not the reviewed Windows security update' }
        $disk = Get-Volume -DriveLetter $env:SystemDrive.Substring(0, 1)
        if ($disk.SizeRemaining -lt $update.MaxDownloadSize + 5GB) { throw 'Insufficient guest disk for advertised update maximum plus reserve' }
        [pscustomobject]@{ id = $id; revision = $revision; title = $update.Title; maxDownloadBytes = $update.MaxDownloadSize } |
            ConvertTo-Json | Set-Content (Join-Path $directory 'selection.json') -Encoding UTF8
        if (!$update.EulaAccepted) { $update.AcceptEula() }
        $collection = New-Object -ComObject Microsoft.Update.UpdateColl
        $collection.Add($update) | Out-Null
        $downloader = $updateSession.CreateUpdateDownloader()
        $downloader.Updates = $collection
        $download = $downloader.Download()
        $updateDownload = $download.GetUpdateResult(0)
        [pscustomobject]@{ resultCode = [int]$download.ResultCode; hresult = $download.HResult;
            updateResultCode = [int]$updateDownload.ResultCode; updateHresult = $updateDownload.HResult } | ConvertTo-Json | Set-Content (Join-Path $directory 'download.json') -Encoding UTF8
        if ($download.ResultCode -ne 2) { throw 'Windows update download did not succeed; retained failure evidence' }
        $installer = $updateSession.CreateUpdateInstaller()
        $installer.Updates = $collection
        $installer.AllowSourcePrompts = $false
        $installed = $installer.Install()
        $receipt = [pscustomobject]@{ id = $id; title = $update.Title; resultCode = [int]$installed.ResultCode; hresult = $installed.HResult; rebootRequired = $installed.RebootRequired; evidence = $directory }
        $receipt | ConvertTo-Json | Set-Content (Join-Path $directory 'installation.json') -Encoding UTF8
        if ($installed.ResultCode -ne 2) { throw 'Windows update installation did not succeed; retained failure evidence' }
        $receipt
    } -ArgumentList $UpdateId, $Revision, $GuestRoot
    $result | Select-Object * -ExcludeProperty PSComputerName, RunspaceId, PSShowComputerName | ConvertTo-Json
    if ($result.rebootRequired -and $RestartIfRequired) {
        # Restart authorization is separate because an interactive session may
        # hold unsaved work. Never restart the host or restore a checkpoint.
        Invoke-Command -Session $session -ScriptBlock { Start-Process "$env:SystemRoot\System32\shutdown.exe" -ArgumentList '/r /t 5 /f' -WindowStyle Hidden }
        Remove-PSSession $session
        $session = $null
        Write-Output 'Authorized guest restart requested; recheck PowerShell Direct after Windows completes servicing.'
    } elseif ($result.rebootRequired) { Write-Output 'Guest reboot prerequisite retained; restart not authorized by this invocation.' }
} finally {
    $credential = $null
    if ($session) { Remove-PSSession $session }
    if ($vmLock) { $vmLock.Dispose() }
}
