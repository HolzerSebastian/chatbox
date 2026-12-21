#Requires -Version 7.0
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Runner, [Parameter(Mandatory)][string]$Fixture, [switch]$Large, [switch]$Capacity)

$ErrorActionPreference = 'Stop'
if ((Get-CimInstance Win32_ComputerSystem).Model -ne 'Virtual Machine') { throw 'Use the disposable QA guest.' }
if ([Diagnostics.Process]::GetCurrentProcess().SessionId -eq 0) { throw 'Use the interactive QA user.' }
foreach ($location in $Runner, $Fixture) {
    $fullPath = [IO.Path]::GetFullPath($location)
    if ($fullPath -notmatch '^[A-HX-Z]:\\' -or [IO.DriveInfo]::new([IO.Path]::GetPathRoot($fullPath)).DriveType -ne 'Fixed') {
        throw 'Native workspace QA needs local paths.'
    }
    while ($fullPath) {
        if ((Test-Path -LiteralPath $fullPath) -and ((Get-Item -LiteralPath $fullPath -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Native workspace QA refuses reparse points.'
        }
        $fullPath = Split-Path -Parent $fullPath
    }
}
if (Test-Path -LiteralPath $Fixture) { throw 'Use a fresh owned fixture.' }
$project = (New-Item -ItemType Directory -Path $Fixture).FullName
$original = Join-Path $project 'approved.txt'
$sibling = Join-Path $project 'sibling.txt'
[IO.File]::WriteAllText($original, 'original')
[IO.File]::WriteAllText($sibling, 'untouched')

function Get-Identity([string]$Target) {
    $response = & $Runner --resource-identity $Target
    if ($LASTEXITCODE -ne 0) { throw 'Could not review the native QA fixture.' }
    ($response | ConvertFrom-Json).identity
}

function Get-WorkspaceDrives {
    [IO.DriveInfo]::GetDrives() | Where-Object {
        $_.Name -match '^[EFGHXYZ]:\\$' -and $_.DriveType -eq 'Fixed' -and $_.IsReady -and $_.VolumeLabel -eq 'KidChat Workspace'
    } | ForEach-Object Name
}

$directories = @{}
for ($directory = [IO.DirectoryInfo]::new($project); $directory; $directory = $directory.Parent) {
    $directories[$directory.FullName.Replace('\', '/').ToLowerInvariant()] = Get-Identity $directory.FullName
}
$review = @{ relativePath = 'approved.txt'; fileIdentity = Get-Identity $original; directoryIdentities = $directories
    recoveryDirectory = (Join-Path $project '.recovery') }

function Invoke-Edit([string]$Script, [switch]$Cancel, [switch]$Conflict, [switch]$ExpectCapacityFailure) {
    $start = [Diagnostics.ProcessStartInfo]::new($Runner)
    $start.UseShellExecute = $false
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.StandardInputEncoding = [Text.UTF8Encoding]::new($false)
    $review.fileIdentity = Get-Identity $original
    $request = @{
        command = ''; script = $Script; workingDirectory = $project
        readonlyPaths = @(); readwritePaths = @(); deniedPaths = @(); environment = @{}
        timeoutMs = 30000; projectEdit = $review
    }
    $process = [Diagnostics.Process]::Start($start)
    $descendant = $null
    try {
        $process.StandardInput.WriteLine(($request | ConvertTo-Json -Depth 8 -Compress))
        $process.StandardInput.Flush()
        $frames = @()
        $stdout = [Text.StringBuilder]::new()
        $conflictingEditMade = $false
        while ($null -ne ($line = $process.StandardOutput.ReadLineAsync().WaitAsync([TimeSpan]::FromSeconds(100)).GetAwaiter().GetResult())) {
            $frame = $line | ConvertFrom-Json
            $frames += $frame
            if ($frame.type -ne 'stdout') { continue }
            $out = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($frame.data))
            $null = $stdout.Append($out)
            if ($Conflict -and !$conflictingEditMade -and $stdout.ToString().Contains('staged write complete')) {
                [IO.File]::WriteAllText($original, 'concurrent')
                $conflictingEditMade = $true
            }
            if ($Cancel -and !$descendant -and $stdout.ToString() -match 'child=(\d+)') {
                $descendant = [Diagnostics.Process]::GetProcessById([int]$Matches[1])
                $null = $descendant.Handle
                $process.StandardInput.WriteLine('cancel')
                $process.StandardInput.Flush()
            }
        }
        if (!$process.WaitForExit(5000)) { throw 'Runner failed to terminate.' }
        $receipt = @{ frames = $frames; stdout = $stdout.ToString(); exit = $process.ExitCode }
        $receipt | ConvertTo-Json -Depth 10
        $terminal = $frames[-1]
        if ($Cancel) {
            if (!$descendant -or !$descendant.HasExited -or !$terminal.cancelled -or [IO.File]::ReadAllText($original) -ne 'edited') {
                throw 'Cancellation did not terminate the descendant and discard the staged write.'
            }
        } elseif ($Conflict) {
            if (!$conflictingEditMade -or !$terminal.writeBackRefused -or [IO.File]::ReadAllText($original) -ne 'concurrent') {
                throw 'Write-back did not refuse a changed destination.'
            }
        } elseif ($ExpectCapacityFailure) {
            if ($terminal.code -ne 'WorkspaceCapacityExceeded' -or !$terminal.launched -or [IO.File]::ReadAllText($original) -ne 'edited') {
                throw 'Capacity exhaustion did not report a refusal and preserve the original.'
            }
        } elseif ($terminal.exitCode -ne 0 -or $terminal.backend -ne 'mxc' -or
            $stdout.ToString().Trim() -ne 'original' -or [IO.File]::ReadAllText($original) -ne 'edited') {
            throw 'The staged project edit did not publish the approved bytes.'
        }
        if ([IO.File]::ReadAllText($sibling) -ne 'untouched') { throw 'The sibling changed.' }
    } finally {
        if ($descendant) { $descendant.Dispose() }
        if (!$process.HasExited) { $process.Kill($true) }
        $process.Dispose()
    }
}

Invoke-Edit "Get-Content -LiteralPath './approved.txt'; Set-Content -LiteralPath './approved.txt' -Value 'edited' -NoNewline"
if ($Capacity) {
    $bounded = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($project))
    if ($bounded.TotalSize -gt 512MB -or $bounded.VolumeLabel -ne 'KidChat Capacity QA') { throw 'Use the owned bounded capacity fixture.' }
    [long]$requested = $bounded.AvailableFreeSpace + 1MB
    $workspaceOutput = @'
$name = Join-Path (Get-Location).Path 'approved.txt'
$file = [IO.File]::OpenWrite($name)
try { $file.SetLength(__SIZE__); $file.Flush($true) } finally { $file.Dispose() }
'@
    @{ scenario = 'bounded-destination-exhaustion'; filesystem = $bounded.DriveFormat
        availableBytes = $bounded.AvailableFreeSpace; outputBytes = $requested } | ConvertTo-Json
    Invoke-Edit ($workspaceOutput.Replace('__SIZE__', $requested.ToString([Globalization.CultureInfo]::InvariantCulture))) -ExpectCapacityFailure
}
$powershell = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
$childScript = @'
Set-Content -LiteralPath './approved.txt' -Value 'discarded' -NoNewline
$child = Start-Process -FilePath '__POWERSHELL__' -ArgumentList '-NoProfile -NonInteractive -Command Start-Sleep -Seconds 25' -WindowStyle Hidden -PassThru
[Console]::WriteLine('child=' + $child.Id)
Start-Sleep -Seconds 25
'@
Invoke-Edit ($childScript.Replace('__POWERSHELL__', $powershell.Replace("'", "''"))) -Cancel
Invoke-Edit "Set-Content -LiteralPath './approved.txt' -Value 'discarded' -NoNewline; Write-Output 'staged write complete'; Start-Sleep -Seconds 5" -Conflict

if ($Large) {
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class WorkspaceFixtureIo {
    [StructLayout(LayoutKind.Sequential)]
    private struct Counters {
        internal ulong ReadOperations, WriteOperations, OtherOperations;
        internal ulong BytesRead, BytesWritten, OtherBytes;
    }
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetProcessIoCounters(IntPtr process, out Counters counters);
    public static ulong BytesWritten(IntPtr process) {
        if (!GetProcessIoCounters(process, out var counters)) throw new Win32Exception();
        return counters.BytesWritten;
    }
}
'@
    [long]$bytes = 4GB + 64MB
    $drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($project))
    if ($drive.AvailableFreeSpace -lt (4 * $bytes)) {
        @{ scenario = 'full-64-bit-roundtrip'; status = 'skipped'; requiredBytes = 4 * $bytes
            availableBytes = $drive.AvailableFreeSpace } | ConvertTo-Json
        throw 'The guest lacks local space for the materialized fixture and its temporary copies.'
    }
    $largeFile = Join-Path $project 'large.bin'
    $block = [byte[]]::new(1MB)
    [Random]::new(123).NextBytes($block)
    $digest = [Security.Cryptography.IncrementalHash]::CreateHash([Security.Cryptography.HashAlgorithmName]::SHA256)
    $file = [IO.File]::Open($largeFile, 'CreateNew', 'Write', 'None')
    try {
        for ([long]$offset = 0; $offset -lt $bytes; $offset += $block.Length) {
            $file.Write($block)
            $digest.AppendData($block)
        }
        $file.Flush($true)
    } finally { $file.Dispose() }
    $appended = [byte[]]@(0xa5, 0x81, 0x3e)
    $digest.AppendData($appended)
    $expected = [Convert]::ToHexString($digest.GetHashAndReset())
    $digest.Dispose()

    $largeScript = @'
$path = Join-Path (Get-Location).Path 'large.bin'
$stream = [IO.File]::Open($path, 'Open', 'ReadWrite', 'None')
try {
    $offset = $stream.Seek(0, [IO.SeekOrigin]::End)
    if ($offset -le 4GB) { throw '64-bit fixture did not reach the requested offset' }
    $stream.Write([byte[]]@(0xa5, 0x81, 0x3e), 0, 3)
    $stream.Flush()
    [Console]::WriteLine("offset=$offset")
} finally { $stream.Dispose() }
'@
    $positions = @('interrupted-copy', 'full-64-bit-roundtrip')
    $originalHash = (Get-FileHash -LiteralPath $largeFile).Hash
    foreach ($scenario in $positions) {
        $sessionDrives = @(Get-WorkspaceDrives)
        $start = [Diagnostics.ProcessStartInfo]::new($Runner)
        $start.UseShellExecute = $false
        $start.RedirectStandardInput = $true
        $start.RedirectStandardOutput = $true
        $start.StandardInputEncoding = [Text.UTF8Encoding]::new($false)
        $process = [Diagnostics.Process]::Start($start)
        try {
            $largeReview = @{
                relativePath = 'large.bin'; fileIdentity = Get-Identity $largeFile
                directoryIdentities = $directories; recoveryDirectory = $review.recoveryDirectory
            }
            $request = @{
                command = ''; script = $largeScript; workingDirectory = $project
                readonlyPaths = @(); readwritePaths = @(); deniedPaths = @(); environment = @{}
                timeoutMs = 120000; projectEdit = $largeReview
            }
            $process.StandardInput.WriteLine(($request | ConvertTo-Json -Depth 8 -Compress))
            $process.StandardInput.Flush()
            [long]$peak = 0
            $interrupted = $false
            [ulong]$interruptionCounter = 0
            $frames = @()
            $next = $process.StandardOutput.ReadLineAsync()
            $deadline = [DateTime]::UtcNow.AddMinutes(15)
            while (!$process.HasExited -or $null -ne $next) {
                if ([DateTime]::UtcNow -gt $deadline) { throw 'The large fixture did not complete in time' }
                if (!$process.HasExited) {
                    $process.Refresh()
                    $peak = [Math]::Max($peak, $process.PeakWorkingSet64)
                }
                if ($scenario -eq 'interrupted-copy' -and !$process.HasExited) {
                    $pending = Get-ChildItem -LiteralPath $project -Filter '.kidchat-*.pending' | Select-Object -First 1
                    if ($pending) {
                        # A directory listing can lag writes through an exclusive file handle.
                        # The runner's counters include the completed staging copy plus write-back.
                        $written = [WorkspaceFixtureIo]::BytesWritten($process.Handle)
                        if ($written -gt ($bytes + 1MB) -and $written -lt (2 * $bytes)) {
                            $process.Kill()
                            $interrupted = $true
                            $interruptionCounter = $written
                        }
                    }
                }
                if ($next.Wait(50)) {
                    if ($null -eq $next.Result) { break }
                    $frames += $next.Result | ConvertFrom-Json
                    $next = $process.StandardOutput.ReadLineAsync()
                }
            }
            $process.WaitForExit()
            @{ scenario = $scenario; inputBytes = $bytes; outputBytes = $bytes + $appended.Length
                runnerPeakWorkingSetBytes = $peak; interruptionAtRunnerBytesWritten = $interruptionCounter
                exit = $process.ExitCode; frames = $frames } | ConvertTo-Json -Depth 10
            if ($scenario -eq 'interrupted-copy') {
                if (!$interrupted -or (Get-FileHash -LiteralPath $largeFile).Hash -ne $originalHash) {
                    throw 'The interruption checkpoint was missed or changed the original.'
                }
                $releaseDeadline = [DateTime]::UtcNow.AddSeconds(70)
                while (Get-WorkspaceDrives | Where-Object { $_ -notin $sessionDrives }) {
                    if ([DateTime]::UtcNow -gt $releaseDeadline) { throw 'The stopped workload volume was not released' }
                    Start-Sleep -Milliseconds 250
                }
            } elseif ($frames[-1].exitCode -ne 0 -or $frames[-1].backend -ne 'mxc' -or
                (Get-Item -LiteralPath $largeFile).Length -ne ($bytes + $appended.Length) -or
                (Get-FileHash -LiteralPath $largeFile).Hash -ne $expected -or
                (Get-ChildItem -LiteralPath $project -Filter '.kidchat-*')) {
                throw 'The streaming round trip or interrupted-copy recovery failed.'
            }
        } finally {
            if (!$process.HasExited) { $process.Kill($true) }
            $process.Dispose()
        }
    }
}
