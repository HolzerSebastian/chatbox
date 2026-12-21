#Requires -Version 7.0
[CmdletBinding()]
param(
    [ValidateSet('Inspect', 'Stage', 'Dependencies', 'Build', 'NativeBuild', 'Contracts', 'Test', 'TestUi', 'TestMxcProjectEdit', 'TestLegacyManual', 'TestLegacyAdmin', 'TestLegacyFallback', 'Package', 'Collect')][string]$Action = 'Inspect',
    [Parameter(Mandatory)][string]$VMName,
    [string]$CredentialPath = (Join-Path $env:LOCALAPPDATA 'SandboxQa\credentials.xml'),
    [string]$CheckpointName = 'QA-Baseline',
    [string]$Repository = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path,
    [string]$GuestRoot = 'C:\SandboxQa',
    [string]$RunId,
    [ValidateSet('x64', 'arm64')][string]$Architecture = 'x64',
    [switch]$AllowDependencyInstall,
    [switch]$AllowPackageDependencyInstall,
    [string]$UpdateChannel,
    [string]$PythonRuntime,
    [string]$InteractiveUser,
    [switch]$UnsignedQa
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'Common.ps1')
$vmLock = $null
function Copy-QaSessionItem {
    param([hashtable]$Parameters)
    # PowerShell Direct's Copy-Item implementation assumes non-strict property
    # access for remoting metadata. Restrict that compatibility scope to copy.
    Set-StrictMode -Off
    if ($Parameters.ContainsKey('FromSession')) {
        Invoke-Command -Session $Parameters.FromSession -ScriptBlock { Set-StrictMode -Off }
    }
    if ($Parameters.ContainsKey('ToSession')) {
        Invoke-Command -Session $Parameters.ToSession -ScriptBlock { Set-StrictMode -Off }
    }
    Copy-Item @Parameters
}
$Repository = (Resolve-Path -LiteralPath $Repository).Path
if ($RunId -and $RunId -notmatch '^KidChatSandbox-[a-zA-Z0-9-]+$') { throw 'RunId must be KidChatSandbox- followed by letters, digits or hyphens' }
if (!$RunId) {
    if ($Action -notin @('Inspect', 'Stage')) { throw 'Use the RunId returned by Stage' }
    $RunId = 'KidChatSandbox-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
}
$outputRoot = Join-Path $Repository 'test/output/windows-qa'
$output = Join-Path $outputRoot $RunId
New-Item -ItemType Directory -Path $output -Force | Out-Null
$package = Get-Content -LiteralPath (Join-Path $Repository 'package.json') -Raw | ConvertFrom-Json
$requirements = @{ node = $package.engines.node; pnpm = ($package.packageManager -split '@|\+')[1]; toolchains = (Join-Path $GuestRoot 'toolchains') }
$guestRun = Join-Path $GuestRoot $RunId
$session = $null
$credential = $null
try {
    if ($Action -ne 'Inspect') { $vmLock = Open-QaVmLock $VMName }
    $vm = Get-VM -Name $VMName -ErrorAction Stop
    if ($vm.State -ne 'Running') { throw 'VM is not running; this script never starts or restores it automatically' }
    $checkpoints = @(Get-VMSnapshot -VMName $VMName | Select-Object Name, CreationTime)
    $hostReport = [ordered]@{ vm = $VMName; vmState = $vm.State.ToString(); checkpointName = $CheckpointName
        baselinePresent = @($checkpoints | Where-Object Name -eq $CheckpointName).Count -eq 1
        checkpoints = $checkpoints; runId = $RunId; action = $Action; hostRepository = $Repository; guestRun = $guestRun }
    $credential = Import-Clixml -LiteralPath $CredentialPath
    if ($credential -isnot [Management.Automation.PSCredential]) { throw 'Credential file must contain an encrypted PSCredential' }
    $session = New-PSSession -VMName $VMName -Credential $credential -ErrorAction Stop
    $credential = $null
    $guestScript = Join-Path $PSScriptRoot 'Guest.ps1'
    $inventory = Invoke-Command -Session $session -FilePath $guestScript -ArgumentList @('Inspect', '', '', '', ($requirements | ConvertTo-Json -Compress))
    $inventory | Select-Object * -ExcludeProperty PSComputerName, RunspaceId, PSShowComputerName | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $output 'inventory.json') -Encoding utf8
    $hostReport | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $output 'host.json') -Encoding utf8
    if ($Action -eq 'Inspect') { $inventory | Select-Object computer, user, architecture, build, revision, buildPrerequisites, mxcOsEligible, interactiveSessions; return }
    if ($Action -ne 'Stage') {
        Invoke-Command -Session $session -ScriptBlock {
            param($name)
            $tasks = @(Get-ScheduledTask -TaskName 'KidChatSandbox-*' -ErrorAction SilentlyContinue | Where-Object { $_.Description -eq ('KID owned QA run ' + $_.TaskName) })
            if (@($tasks | Where-Object State -eq 'Running').Count) { throw 'Owned interactive QA is running; wait before another action or collection' }
        } -ArgumentList $RunId
    }
    if ($Action -eq 'Stage') {
        $branch = (& git -C $Repository branch --show-current).Trim()
        if ($branch -ne 'kid/feature/SmarterApproval') { throw 'Unexpected source branch; review before staging' }
        $head = (& git -C $Repository rev-parse HEAD).Trim()
        $files = (& git -C $Repository -c core.quotepath=false ls-files -c -o --exclude-standard) | Sort-Object -Unique
        if ($LASTEXITCODE) { throw 'Cannot enumerate source inputs' }
        $archive = Join-Path $output 'source.zip'
        if (Test-Path -LiteralPath $archive) { throw 'Stage requires a new RunId' }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $manifestFiles = @()
        $excluded = @()
        $zip = [IO.Compression.ZipFile]::Open($archive, 'Create')
        try {
            foreach ($file in $files) {
                if ($file -match '(^|/)(\.git|\.aws|\.codex|\.agents|\.env[^/]*|node_modules|bin|obj|output)(/|$)' -or
                    $file -match '(^|/)(credentials[^/]*|[^/]*\.(pfx|p12|key))$' -or $file -match '^(out/|release/build/)') { $excluded += $file; continue }
                $path = Join-Path $Repository $file
                if (!(Test-Path -LiteralPath $path)) { continue } # Working-tree deletions are preserved.
                $item = Get-Item -LiteralPath $path -Force
                if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Source reparse point refused: $file" }
                if ($item.PSIsContainer) { throw "Submodule or directory requires explicit source transport: $file" }
                $sha = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
                [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $path, $file) | Out-Null
                $manifestFiles += @{ path = $file; sha256 = $sha }
            }
        } finally { $zip.Dispose() }
        foreach ($file in $manifestFiles) {
            if ((Get-FileHash -LiteralPath (Join-Path $Repository $file.path) -Algorithm SHA256).Hash.ToLowerInvariant() -ne $file.sha256) { throw 'Host source changed during snapshot; create a new run' }
        }
        $manifest = @{ version = 1; hostCommit = $head; branch = $branch; intendedMergeTarget = 'kid/main'; files = $manifestFiles; excluded = $excluded
            status = @(& git -C $Repository status --porcelain=v1); transportCommitIsSynthetic = $true }
        $manifest | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $output 'source-manifest.json') -Encoding utf8
        $requirements | ConvertTo-Json | Set-Content (Join-Path $output 'requirements.json') -Encoding utf8
        Invoke-Command -Session $session -ScriptBlock {
            param($root, $run)
            if ($root -notmatch '^[A-Za-z]:\\' -or $root.Contains('..') -or $root.TrimEnd('\').Length -le 3) { throw 'Guest root must be a local owned directory' }
            for ($current = $root; $current; $current = Split-Path -Parent $current) {
                if ((Test-Path -LiteralPath $current) -and ((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Guest root contains reparse point' }
            }
            if (Test-Path -LiteralPath $run) { throw 'Guest run exists; no overwrite permitted' }
            New-Item -ItemType Directory -Path $run | Out-Null
        } -ArgumentList $GuestRoot, $guestRun
        foreach ($file in @('source.zip', 'source-manifest.json', 'requirements.json')) { Copy-QaSessionItem @{ LiteralPath = (Join-Path $output $file); Destination = $guestRun; ToSession = $session } }
        Copy-QaSessionItem @{ LiteralPath = $guestScript; Destination = (Join-Path $guestRun 'Guest.ps1'); ToSession = $session }
        $hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash
        Invoke-Command -Session $session -FilePath $guestScript -ArgumentList @('Stage', $guestRun, (Join-Path $guestRun 'source.zip'), $hash)
        Write-Output "Staged and verified $RunId ($head plus current working tree)"
        return
    }
    if ($Action -in @('TestUi', 'TestMxcProjectEdit', 'TestLegacyManual', 'TestLegacyAdmin', 'TestLegacyFallback')) {
        if ($InteractiveUser -notmatch '^[a-zA-Z0-9_.-]+$') { throw 'Use a local interactive QA username' }
        Invoke-Command -Session $session -ScriptBlock {
            param($run, $user, $arch, $python, $action)
            $sessions = & quser.exe $user 2>&1 | Out-String
            if ($LASTEXITCODE -ne 0 -or $sessions -notmatch '\sActive\s') { throw "UI prerequisite: $user has no active logged-in guest session" }
            $pwsh = (Get-Command pwsh.exe -ErrorAction Stop).Source
            $taskName = Split-Path $run -Leaf
            if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) { throw 'Owned task already exists; inspect before reuse' }
            # Paths are locally validated, quotes refused before creating command text.
            if (($run + $python).Contains('"')) { throw 'Invalid task path' }
            $script = Join-Path $run 'source\scripts\windows-qa\Guest.ps1'
            $manifest = Get-Content (Join-Path $run 'source-manifest.json') -Raw | ConvertFrom-Json
            $scriptInput = $manifest.files | Where-Object path -eq 'scripts/windows-qa/Guest.ps1'
            if (!$scriptInput -or (Get-FileHash -LiteralPath $script).Hash.ToLowerInvariant() -ne $scriptInput.sha256) { throw 'Interactive worker identity mismatch' }
            $arguments = '-NoProfile -File "' + $script + '" -Action ' + $action + ' -RunDirectory "' + $run + '" -Architecture ' + $arch
            if ($python) { $arguments += ' -PythonRuntime "' + $python + '"' }
            $taskAction = New-ScheduledTaskAction -Execute $pwsh -Argument $arguments
            $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
            $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 1)
            Register-ScheduledTask -TaskName $taskName -Action $taskAction -Principal $principal -Settings $settings -Description ('KID owned QA run ' + $taskName) | Out-Null
            Start-ScheduledTask -TaskName $taskName
            # Task is intentionally retained until Collect confirms completion.
            [pscustomobject]@{ task = $taskName; status = 'running'; user = $user; results = (Join-Path $run 'results') }
        } -ArgumentList $guestRun, $InteractiveUser, $Architecture, $PythonRuntime, $Action
        return
    }
    if ($Action -ne 'Collect') {
        Invoke-Command -Session $session -FilePath $guestScript -ArgumentList @($Action, $guestRun, '', '', '', $Architecture, [bool]$AllowDependencyInstall, [bool]$AllowPackageDependencyInstall, $UpdateChannel, $PythonRuntime, [bool]$UnsignedQa)
    }
    if ($Action -eq 'Collect') {
        if (Test-Path -LiteralPath (Join-Path $output 'guest-results')) { throw 'Host collection exists; preserve it and choose another output RunId only after review' }
        $collector = Join-Path $guestRun 'Collect-GuestEvidence.ps1'
        Copy-QaSessionItem @{ LiteralPath = (Join-Path $PSScriptRoot 'Collect-GuestEvidence.ps1'); Destination = $collector; ToSession = $session }
        Invoke-Command -Session $session -ScriptBlock {
            param($script, $run, $arch)
            & 'C:\Program Files\PowerShell\7\pwsh.exe' -NoProfile -File $script -RunDirectory $run -Architecture $arch
            if ($LASTEXITCODE) { throw 'Guest evidence archive failed; preserve failure evidence' }
        } -ArgumentList $collector, $guestRun, $Architecture
        foreach ($name in @('evidence.zip','evidence.sha256','artifact-hashes.json')) {
            Copy-QaSessionItem @{ LiteralPath = (Join-Path $guestRun $name); Destination = $output; FromSession = $session }
        }
        if ((Get-FileHash -LiteralPath (Join-Path $output 'evidence.zip')).Hash.ToLowerInvariant() -ne (Get-Content (Join-Path $output 'evidence.sha256')).Trim()) { throw 'Evidence archive transfer hash mismatch' }
        [IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $output 'evidence.zip'), (Join-Path $output 'guest-results'))
        $hashes = @(Get-Content (Join-Path $output 'artifact-hashes.json') -Raw | ConvertFrom-Json)
        foreach ($file in $hashes) {
            $path = [IO.Path]::GetFullPath((Join-Path (Join-Path $output 'guest-results') $file.path))
            if (!$path.StartsWith((Join-Path $output 'guest-results') + '\', [StringComparison]::OrdinalIgnoreCase) -or
                (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $file.sha256) { throw 'Collected artifact hash mismatch' }
        }
        Invoke-Command -Session $session -ScriptBlock {
            param($name)
            $task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
            if ($task) {
                if ($task.State -eq 'Running') { throw 'Owned QA task still running; do not remove or interrupt it' }
                if ($task.Description -ne ('KID owned QA run ' + $name)) { throw 'Task ownership mismatch; refusing cleanup' }
                Unregister-ScheduledTask -TaskName $name -Confirm:$false
            }
        } -ArgumentList $RunId
        Write-Output "Evidence copied and hash-verified: $output"
    }
} finally {
    $credential = $null
    if ($session) { Remove-PSSession -Session $session }
    if ($vmLock) { $vmLock.Dispose() }
}
