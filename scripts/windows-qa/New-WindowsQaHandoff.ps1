#Requires -Version 7.0
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Destination, [string]$Repository = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path)
$ErrorActionPreference = 'Stop'
$Repository = (Resolve-Path -LiteralPath $Repository).Path
$Destination = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $Destination) { throw 'Handoff destination exists; preserve it and choose a fresh folder' }
New-Item -ItemType Directory -Path $Destination | Out-Null
function Invoke-HandoffGit {
    param([string[]]$Arguments)
    $info = [Diagnostics.ProcessStartInfo]::new('git.exe')
    $info.WorkingDirectory = $Repository
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    foreach ($argument in $Arguments) { $info.ArgumentList.Add($argument) }
    $process = [Diagnostics.Process]::Start($info)
    $stdout = $process.StandardOutput.ReadToEnd()
    $stderr = $process.StandardError.ReadToEnd()
    $process.WaitForExit()
    if ($process.ExitCode) { throw "Git handoff command failed: $stderr" }
    $stdout
}
$branch = (Invoke-HandoffGit @('branch', '--show-current')).Trim()
if ($branch -ne 'kid/feature/SmarterApproval') { throw 'Unexpected source branch; review before handoff' }
$head = (Invoke-HandoffGit @('rev-parse', 'HEAD')).Trim()
[IO.File]::WriteAllText((Join-Path $Destination 'working-tree.patch'), (Invoke-HandoffGit @('diff', '--binary', 'HEAD')), [Text.UTF8Encoding]::new($false))
Invoke-HandoffGit @('bundle', 'create', (Join-Path $Destination 'repository.bundle'), 'kid/feature/SmarterApproval', 'kid/main') | Out-Null
$files = (Invoke-HandoffGit @('ls-files', '-c', '-o', '--exclude-standard', '-z')).Split([char]0) | Where-Object { $_ } | Sort-Object -Unique
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::Open((Join-Path $Destination 'working-tree.zip'), 'Create')
$inputs = @()
try {
    foreach ($relative in $files) {
        if ($relative -match '(^|/)(\.git|\.aws|\.codex|\.agents|\.env[^/]*|node_modules|bin|obj|output)(/|$)' -or
            $relative -match '(^|/)(credentials[^/]*|[^/]*\.(pfx|p12|key))$' -or $relative -match '^(out/|release/build/)') { continue }
        $path = Join-Path $Repository $relative
        if (!(Test-Path -LiteralPath $path)) { continue }
        $item = Get-Item -LiteralPath $path -Force
        if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Handoff does not follow source reparse points or submodules' }
        $hash = (Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant()
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $path, $relative, [IO.Compression.CompressionLevel]::Fastest) | Out-Null
        $inputs += [pscustomobject]@{ path = $relative; sha256 = $hash }
    }
} finally { $zip.Dispose() }
foreach ($inputFile in $inputs) {
    if ((Get-FileHash -LiteralPath (Join-Path $Repository $inputFile.path)).Hash.ToLowerInvariant() -ne $inputFile.sha256) { throw 'Source changed during handoff; do not use this snapshot' }
}
$manifest = [ordered]@{ version = 1; hostCommit = $head; branch = $branch; intendedMergeTarget = 'kid/main';
    createdAt = [DateTime]::UtcNow.ToString('o'); status = (Invoke-HandoffGit @('status', '--porcelain=v1')); inputs = $inputs;
    artifacts = @(Get-ChildItem -LiteralPath $Destination -File | ForEach-Object { [pscustomobject]@{ path = $_.Name; sha256 = (Get-FileHash $_.FullName).Hash.ToLowerInvariant(); bytes = $_.Length } }) }
$manifest | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $Destination 'source-manifest.json') -Encoding utf8
Write-Output "Offline Git bundle and exact uncommitted source handoff retained: $Destination"
