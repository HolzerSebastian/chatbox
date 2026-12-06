#Requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$VMName,
    [Parameter(Mandatory)][string]$Destination,
    [string]$CheckpointName = 'QA-Baseline'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Common.ps1')
$vmLock = $null
try {
    $vmLock = Open-QaVmLock $VMName
    $Destination = [IO.Path]::GetFullPath($Destination)
    if ($Destination -notmatch '^[A-Za-z]:\\' -or (New-Object IO.DriveInfo($Destination.Substring(0, 3))).DriveType -notin @('Fixed', 'Removable')) { throw 'Export requires an absolute local-disk destination' }
    $vm = Get-VM -Name $VMName
    if (Test-Path -LiteralPath (Join-Path $Destination $VMName)) { throw 'Export target already contains this VM; preserve it and choose a new folder' }
    $chain = @()
    foreach ($drive in @(Get-VMHardDiskDrive -VMName $VMName)) {
        $path = $drive.Path
        while ($path) {
            $disk = Get-VHD -Path $path
            $chain += [pscustomobject]@{ path = $disk.Path; fileBytes = $disk.FileSize; parent = $disk.ParentPath }
            $path = $disk.ParentPath
        }
    }
    $required = ($chain | Sort-Object path -Unique | Measure-Object fileBytes -Sum).Sum + 5GB
    if ((Get-Volume -DriveLetter $Destination.Substring(0, 1)).SizeRemaining -lt $required) { throw 'Insufficient export destination space for the disk chain plus 5 GiB headroom' }
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    $report = [ordered]@{ vm = $VMName; vmId = $vm.Id.ToString(); generation = $vm.Generation; version = $vm.Version;
        sourceState = $vm.State.ToString(); destination = $Destination; startedAt = [DateTime]::UtcNow.ToString('o');
        capture = 'CaptureDataConsistentState'; memoryCapture = $false; diskChain = $chain;
        checkpointName = $CheckpointName; checkpoints = @(Get-VMSnapshot -VMName $VMName | Select-Object Name,SnapshotType);
        dvdPaths = @(Get-VMDvdDrive -VMName $VMName | Select-Object -ExpandProperty Path); status = 'running' }
    $report | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $Destination 'export-report.json') -Encoding utf8
    # No imported credential is needed or copied. Data-consistent live export
    # does not capture the running guest's memory or restore any checkpoint.
    Export-VM -Name $VMName -Path $Destination -CaptureLiveState CaptureDataConsistentState
    $configuration = @(Get-ChildItem -LiteralPath (Join-Path $Destination $VMName) -Recurse -File -Filter '*.vmcx')
    $disks = @(Get-ChildItem -LiteralPath (Join-Path $Destination $VMName) -Recurse -File | Where-Object Extension -in @('.vhdx','.avhdx'))
    if (!$configuration.Count -or !$disks.Count) { throw 'Export returned without VM configuration/disks; retain evidence and do not import yet' }
    $report.status = 'complete'
    $report.finishedAt = [DateTime]::UtcNow.ToString('o')
    $report.exportedFiles = @(Get-ChildItem -LiteralPath (Join-Path $Destination $VMName) -Recurse -File | ForEach-Object {
        [pscustomobject]@{ path = $_.FullName.Substring($Destination.Length + 1); bytes = $_.Length }
    })
    $report | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $Destination 'export-report.json') -Encoding utf8
    Write-Output "Data-consistent VM export complete: $Destination. OneDrive synchronization is a separate operation."
} catch {
    if ($report) {
        $report.status = 'failed'; $report.reason = $_.Exception.Message
        $report | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $Destination 'export-report.json') -Encoding utf8
    }
    throw
} finally { if ($vmLock) { $vmLock.Dispose() } }
