#Requires -Version 7.0
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Runner, [Parameter(Mandatory)][string]$Fixture)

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

$directories = @{}
for ($directory = [IO.DirectoryInfo]::new($project); $directory; $directory = $directory.Parent) {
    $directories[$directory.FullName.Replace('\', '/').ToLowerInvariant()] = Get-Identity $directory.FullName
}
$review = @{ relativePath = 'approved.txt'; fileIdentity = Get-Identity $original; directoryIdentities = $directories }

function Invoke-Edit([string]$Script, [switch]$Cancel, [switch]$Conflict) {
    $start = [Diagnostics.ProcessStartInfo]::new($Runner)
    $start.UseShellExecute = $false
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.StandardInputEncoding = [Text.UTF8Encoding]::new($false)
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
$powershell = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
$childScript = @'
Set-Content -LiteralPath './approved.txt' -Value 'discarded' -NoNewline
$child = Start-Process -FilePath '__POWERSHELL__' -ArgumentList '-NoProfile -NonInteractive -Command Start-Sleep -Seconds 25' -WindowStyle Hidden -PassThru
[Console]::WriteLine('child=' + $child.Id)
Start-Sleep -Seconds 25
'@
Invoke-Edit ($childScript.Replace('__POWERSHELL__', $powershell.Replace("'", "''"))) -Cancel
Invoke-Edit "Set-Content -LiteralPath './approved.txt' -Value 'discarded' -NoNewline; Write-Output 'staged write complete'; Start-Sleep -Seconds 5" -Conflict
