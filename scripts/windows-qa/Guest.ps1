param(
    [ValidateSet('Inspect', 'Stage', 'Dependencies', 'Build', 'NativeBuild', 'Contracts', 'Test', 'TestUi', 'TestMxcProjectEdit', 'TestLegacyManual', 'TestLegacyAdmin', 'TestLegacyFallback', 'Package', 'Collect')][string]$Action = 'Inspect',
    [string]$RunDirectory,
    [string]$Archive,
    [string]$ArchiveHash,
    [string]$RequirementsJson,
    [ValidateSet('x64', 'arm64')][string]$Architecture = 'x64',
    [bool]$AllowDependencyInstall = $false,
    [bool]$AllowPackageDependencyInstall = $false,
    [string]$UpdateChannel,
    [string]$PythonRuntime,
    [bool]$UnsignedQa = $false
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$env:DOTNET_GENERATE_ASPNET_CERTIFICATE = 'false'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:SENTRY_AUTH_TOKEN = ''
# Use the separately installed toolchain without changing user/machine PATH.
$toolchains = $null
if ($RequirementsJson) { $toolchains = (ConvertFrom-Json $RequirementsJson).toolchains }
elseif ($RunDirectory) { $toolchains = Join-Path (Split-Path -Parent $RunDirectory) 'toolchains' }
if ($toolchains -and (Test-Path -LiteralPath (Join-Path $toolchains 'node-v22.14.0-win-x64\node.exe'))) {
    $env:PATH = (Join-Path $toolchains 'node-v22.14.0-win-x64') + ';' + (Join-Path $toolchains 'pnpm') + ';C:\Program Files\dotnet;C:\Program Files\PowerShell\7;C:\Program Files\Python312;' + $env:PATH
    $env:SANDBOX_VALIDATION_PYTHON = 'C:\Program Files\Python312\python.exe'
}

function Get-QaInventory {
    param($Requirements)
    $tools = [ordered]@{}
    foreach ($name in @('node', 'npm', 'pnpm', 'git', 'python', 'dotnet', 'pwsh')) {
        $commandName = $name
        if ($name -in @('npm', 'pnpm')) { $commandName += '.cmd' }
        $command = Get-Command $commandName -ErrorAction SilentlyContinue | Select-Object -First 1
        $entry = [ordered]@{ path = $null; version = $null; status = 'missing' }
        if ($command) {
            $entry.path = $command.Source
            if ($command.Source -match '\\WindowsApps\\') { $entry.status = 'alias-refused' }
            else {
                $argument = '--version'
                if ($name -eq 'dotnet') { $argument = '--list-sdks' }
                $entry.version = (& $command.Source $argument 2>&1 | Out-String).Trim()
                $entry.status = 'available'
                if ($LASTEXITCODE -ne 0) { $entry.status = 'launch-failed' }
            }
        }
        $tools[$name] = $entry
    }
    $os = Get-CimInstance Win32_OperatingSystem
    $revision = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').UBR
    $build = [int]$os.BuildNumber
    $mxcMinimums = @{ 26100 = 9278; 26200 = 9278; 26300 = 9550; 28000 = 2804 }
    $mxcEligible = $mxcMinimums.ContainsKey($build) -and $revision -ge $mxcMinimums[$build]
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    $cpp = @()
    if (Test-Path -LiteralPath $vswhere) {
        $cpp = @((& $vswhere -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath) | Where-Object { $_ })
    }
    $blockers = @()
    if ($tools.node.status -ne 'available' -or $tools.node.version -notmatch '^v22\.' -or
        [version]($tools.node.version -replace '^v', '') -lt [version]'22.13.0') { $blockers += "Node must satisfy $($Requirements.node)" }
    if ($tools.pnpm.status -ne 'available' -or $tools.pnpm.version -ne $Requirements.pnpm) { $blockers += "pnpm $($Requirements.pnpm) required" }
    if ($tools.dotnet.status -ne 'available' -or $tools.dotnet.version -notmatch '(?m)^10\.0\.') { $blockers += '.NET 10 SDK required' }
    if ($tools.pwsh.status -ne 'available' -or $tools.pwsh.version -notmatch '^PowerShell 7\.') { $blockers += 'PowerShell 7 required' }
    if ($tools.python.status -ne 'available' -or $tools.python.version -notmatch '^Python 3\.12\.') { $blockers += 'Python 3.12 qualification baseline required; other versions need separate qualification' }
    if ($tools.git.status -ne 'available') { $blockers += 'Git required' }
    if ($cpp.Count -eq 0) { $blockers += 'Visual Studio C++ x64/x86 tools required' }
    $previousPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $sessionText = (& quser.exe 2>&1 | Out-String).Trim()
        $sessionExit = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previousPreference }
    [pscustomobject]@{
        computer = $env:COMPUTERNAME; user = $env:USERNAME; platform = 'win32'
        architecture = $env:PROCESSOR_ARCHITECTURE; os = $os.Caption; build = $build; revision = $revision
        powerShellDirectVersion = $PSVersionTable.PSVersion.ToString(); tools = $tools
        cppToolchains = $cpp; buildPrerequisites = $blockers; mxcOsEligible = $mxcEligible
        mxcPrerequisite = $(if (!$mxcEligible) { "Windows build $build.$revision is not a documented supported MXC build; native probe remains authoritative" })
        interactiveSessions = $sessionText; interactiveSessionAvailable = $sessionExit -eq 0
        volumes = @(Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter, FileSystem, SizeRemaining)
    }
}

function Assert-QaLocalPath {
    param([string]$Path)
    if ($Path -notmatch '^[A-Za-z]:\\' -or $Path.Contains('..')) { throw 'QA path must be absolute on a guest-local disk' }
    $full = [IO.Path]::GetFullPath($Path).TrimEnd('\')
    if ($full -eq [IO.Path]::GetPathRoot($full).TrimEnd('\')) { throw 'QA path cannot be a disk root' }
    $volume = Get-Volume -DriveLetter $full.Substring(0, 1)
    if ($volume.FileSystem -ne 'NTFS' -or (New-Object IO.DriveInfo($full.Substring(0, 3))).DriveType -ne 'Fixed') { throw 'QA requires a guest-local fixed NTFS disk' }
    for ($current = $full; $current; $current = Split-Path -Parent $current) {
        if ((Test-Path -LiteralPath $current) -and ((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'QA path contains a reparse point' }
    }
    $full
}

function Assert-QaSource {
    $manifest = Get-Content -LiteralPath (Join-Path $RunDirectory 'source-manifest.json') -Raw | ConvertFrom-Json
    foreach ($inputFile in $manifest.files) {
        $target = [IO.Path]::GetFullPath((Join-Path $source $inputFile.path))
        if (!$target.StartsWith($source + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Source manifest escapes owned directory' }
        if (!(Test-Path -LiteralPath $target -PathType Leaf) -or (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant() -ne $inputFile.sha256) { throw "Source identity mismatch: $($inputFile.path)" }
    }
}

function Invoke-QaCommand {
    param([string]$Binary, [string[]]$Arguments, [string]$LogName)
    $command = Get-Command $Binary -ErrorAction Stop
    # Windows PowerShell represents native stderr (including Git warnings) as
    # error records. The native exit status, not the output channel, determines
    # command success. Retain both streams without terminating on a warning.
    $previousPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        & $command.Source @Arguments *> (Join-Path $results $LogName)
        $commandExit = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previousPreference }
    if ($commandExit -ne 0) { throw "Guest command failed, exit $commandExit; see $LogName" }
}

if ($Action -eq 'Inspect') {
    Get-QaInventory (ConvertFrom-Json $RequirementsJson)
    return
}
$RunDirectory = Assert-QaLocalPath $RunDirectory
$source = Join-Path $RunDirectory 'source'
$results = Join-Path $RunDirectory 'results'
if ($Action -eq 'Stage') {
    if (Test-Path -LiteralPath $source) { throw 'Source already exists; stage a fresh run to preserve previous work' }
    if ((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash -ne $ArchiveHash) { throw 'Transferred archive hash mismatch' }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($Archive, $source)
    New-Item -ItemType Directory -Path $results | Out-Null
    Assert-QaSource
    # A transport commit enables existing git-based candidate checks. It is NOT
    # the original host commit. The manifest maps these bytes to host HEAD/diff.
    Push-Location $source
    try {
        $manifest = Get-Content (Join-Path $RunDirectory 'source-manifest.json') -Raw | ConvertFrom-Json
        Invoke-QaCommand 'git.exe' @('init', '--initial-branch', $manifest.branch) 'git-init.log'
        Invoke-QaCommand 'git.exe' @('-c', 'core.autocrlf=false', 'add', '--all', '--force', '.') 'git-add.log'
        Invoke-QaCommand 'git.exe' @('-c', 'user.name=KID disposable QA', '-c', 'user.email=qa@invalid', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Transport snapshot; host manifest is source of truth') 'git-commit.log'
        Invoke-QaCommand 'git.exe' @('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/kid/main') 'git-target.log'
    } finally { Pop-Location }
    Assert-QaSource
    return
}
if (!(Test-Path -LiteralPath $results)) { throw 'Missing owned staged run' }
if ($Action -eq 'Collect') {
    foreach ($relative in @('test\output\sandbox-validation', 'release\build', "native\mxc-runner\bin\Release\net10.0-windows\win-$Architecture\publish")) {
        $path = Join-Path $source $relative
        if (Test-Path -LiteralPath $path) {
            $reparse = @(Get-ChildItem -LiteralPath $path -Recurse -Force | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint })
            if ($reparse.Count) { throw 'Refusing artifact collection through reparse points' }
            $destination = Join-Path $results ($relative -replace '\\', '_')
            if (Test-Path -LiteralPath $destination) { throw 'Evidence already collected; use a fresh run' }
            Copy-Item -LiteralPath $path -Destination $destination -Recurse
        }
    }
    $artifactHashes = @(Get-ChildItem -LiteralPath $results -File -Recurse | ForEach-Object {
        [pscustomobject]@{ path = $_.FullName.Substring($results.Length + 1); sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
    })
    $artifactHashes | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $RunDirectory 'artifact-hashes.json') -Encoding UTF8
    return
}
Assert-QaSource
$requirements = Get-Content (Join-Path $RunDirectory 'requirements.json') -Raw | ConvertFrom-Json
$inventory = Get-QaInventory $requirements
$inventory | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $results 'inventory.json') -Encoding UTF8
if ($inventory.buildPrerequisites.Count) { throw "Prerequisite block: $($inventory.buildPrerequisites -join '; ')" }
if (($Architecture -eq 'x64' -and $env:PROCESSOR_ARCHITECTURE -ne 'AMD64') -or ($Architecture -eq 'arm64' -and $env:PROCESSOR_ARCHITECTURE -ne 'ARM64')) { throw 'Requested CPU does not match guest CPU; cross-build cannot qualify another architecture' }
if ($Action -in @('TestUi', 'TestMxcProjectEdit', 'Package') -and !$inventory.mxcOsEligible) { throw "Prerequisite block: $($inventory.mxcPrerequisite)" }
Push-Location $source
$status = 'failed'
try {
    switch ($Action) {
        { $_ -in @('TestMxcProjectEdit', 'TestLegacyManual', 'TestLegacyAdmin', 'TestLegacyFallback') } {
            if ([Diagnostics.Process]::GetCurrentProcess().SessionId -eq 0) { throw 'UI prerequisite: a logged-in interactive guest task is required' }
            $env:SANDBOX_VALIDATION_UI_ROOT = Join-Path $RunDirectory 'ui'
            $env:SANDBOX_VALIDATION_UI_REPORT = Join-Path $results "$Action-ui.json"
            if ($PythonRuntime) { $env:SANDBOX_VALIDATION_PYTHON = $PythonRuntime }
            Invoke-QaCommand 'node.exe' @('scripts/ensure-mxc-runner.cjs') "$Action-native-build.log"
            $mode = @{
                TestMxcProjectEdit = '--mxc-project-edit'
                TestLegacyManual = '--legacy-manual'
                TestLegacyAdmin = '--legacy-admin'
                TestLegacyFallback = '--legacy-fallback'
            }[$Action]
            Invoke-QaCommand 'node.exe' @('scripts/sandbox-validation/ui.mjs', $mode) "$Action-ui.log"
        }
        'Dependencies' {
            if (!$AllowDependencyInstall) { throw 'Separate disposable-VM dependency installation authorization required' }
            Invoke-QaCommand 'pnpm.cmd' @('install', '--frozen-lockfile') 'dependencies.log'
        }
        'Build' {
            if (!$AllowDependencyInstall) { throw 'Native locked NuGet restore requires separate dependency authorization' }
            Invoke-QaCommand 'pnpm.cmd' @('run', 'check') 'typecheck.log'
            Invoke-QaCommand 'pnpm.cmd' @('run', 'build') 'build.log'
        }
        'NativeBuild' {
            if (!$AllowDependencyInstall) { throw 'Native locked NuGet restore requires separate dependency authorization' }
            Invoke-QaCommand 'node.exe' @('scripts/ensure-mxc-runner.cjs') 'native-build.log'
            Invoke-QaCommand 'dotnet.exe' @('run', '--project', 'test/native/confinement/KidChat.Confinement.Tests.csproj') 'confinement-identity.log'
        }
        'Contracts' {
            Invoke-QaCommand 'node.exe' @('--test', 'scripts/windows-qa/package-config.test.mjs', 'scripts/ensure-app-deps.test.mjs', 'scripts/sandbox-validation/candidate.test.mjs', 'scripts/sandbox-validation/run.test.mjs') 'contracts.log'
        }
        'Test' {
            # Headless evidence is partial; never claim Python/UI release acceptance.
            Invoke-QaCommand 'node.exe' @('scripts/sandbox-validation/candidate.mjs', 'snapshot', 'test/output/sandbox-validation/vm-candidate.json') 'candidate-snapshot.log'
            Invoke-QaCommand 'node.exe' @('scripts/sandbox-validation/run.mjs', '--suite', 'all', '--build-native', '--require-native') 'pipeline-headless.log'
        }
        'TestUi' {
            # Must be invoked by an interactive task, not PowerShell Direct's session 0.
            if ([Diagnostics.Process]::GetCurrentProcess().SessionId -eq 0) { throw 'UI prerequisite: a logged-in interactive guest task is required' }
            # Chromium LevelDB still rejects long paths even when PowerShell supports them.
            # Keep the owned profile on the guest-local run disk; collect it with the report.
            $env:SANDBOX_VALIDATION_UI_ROOT = Join-Path $RunDirectory 'ui'
            Invoke-QaCommand 'node.exe' @('scripts/sandbox-validation/candidate.mjs', 'snapshot', 'test/output/sandbox-validation/vm-candidate.json') 'candidate-snapshot.log'
            $arguments = @('scripts/sandbox-validation/run.mjs', '--suite', 'all', '--build-native', '--ui', '--require-native', '--require-python')
            if ($PythonRuntime) { $arguments += @('--python-runtime', $PythonRuntime) }
            try {
                Invoke-QaCommand 'node.exe' $arguments 'pipeline-ui.log'
            } finally {
                if (Test-Path -LiteralPath 'test/output/sandbox-validation/latest.json') {
                    $latest = Get-Content 'test/output/sandbox-validation/latest.json' -Raw | ConvertFrom-Json
                    Invoke-QaCommand 'node.exe' @('scripts/sandbox-validation/candidate.mjs', 'source-gate', 'test/output/sandbox-validation/vm-candidate.json', (Join-Path $latest.directory 'report.json')) 'candidate-gate.log'
                }
            }
        }
        'Package' {
            if (!$AllowPackageDependencyInstall) { throw 'beforePack always installs dependencies; separate package dependency authorization required' }
            if (!$UpdateChannel -or $UpdateChannel -notmatch '^[a-z0-9-]+$') { throw 'Reviewed update channel required' }
            if (!$UnsignedQa -and !(Test-Path 'custom_win_sign.js')) { throw 'Signing prerequisite: legitimate Windows signing hook missing' }
            $latest = Get-Content 'test/output/sandbox-validation/latest.json' -Raw | ConvertFrom-Json
            $report = Get-Content (Join-Path $latest.directory 'report.json') -Raw | ConvertFrom-Json
            if (!$UnsignedQa) {
                if ($report.nativeQualification -ne 'passed' -or $report.pythonQualification -ne 'passed') { throw 'Package prerequisite: strict native/Python/UI source qualification must pass first' }
                Invoke-QaCommand 'node.exe' @('scripts/sandbox-validation/candidate.mjs', 'source-gate', 'test/output/sandbox-validation/vm-candidate.json', (Join-Path $latest.directory 'report.json')) 'candidate-package.log'
            } else {
                if ($report.suite -ne 'all' -or !$report.finishedAt -or !@($report.stages | Where-Object name -eq 'regression').Count) { throw 'Negative-test QA requires a completed full applicable pipeline with retained failure evidence' }
                $build = Get-Content (Join-Path $results 'Build-status.json') -Raw | ConvertFrom-Json
                if ($build.status -ne 'passed') { throw 'Unsigned QA requires a successful typecheck/production build' }
                Invoke-QaCommand 'node.exe' @('scripts/sandbox-validation/candidate.mjs', 'verify', 'test/output/sandbox-validation/vm-candidate.json') 'candidate-package.log'
                $env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'
                [pscustomobject]@{ qaOnly = $true; purpose = 'unqualified-negative-testing'; signing = 'unsigned'; updatesDisabled = $true; releaseQualified = $false;
                    sourceSha256 = $report.candidate.sourceSha256; reportDirectory = $latest.directory;
                    failedStages = @($report.stages | Where-Object status -eq 'failed' | Select-Object name,failed,reason);
                    nativeQualification = $report.nativeQualification; pythonQualification = $report.pythonQualification } |
                    ConvertTo-Json -Depth 5 | Set-Content (Join-Path $results 'qa-package-qualification.json') -Encoding UTF8
            }
            $packageMode = if ($UnsignedQa) { 'qa' } else { 'release' }
            $packageConfiguration = Join-Path $results 'package-config.json'
            Invoke-QaCommand 'node.exe' @('scripts/windows-qa/package-config.cjs', $source, $Architecture, $packageConfiguration, $packageMode) 'package-config.log'
            $env:UPDATE_CHANNEL = $UpdateChannel
            $arguments = @('exec', 'electron-builder', 'build', '--win', "--$Architecture", '--publish', 'never', '--config', $packageConfiguration)
            Invoke-QaCommand 'pnpm.cmd' $arguments 'package.log'
            $otherOutput = if ($Architecture -eq 'x64') { 'release/build/win-arm64-unpacked' } else { 'release/build/win-unpacked' }
            if (Test-Path -LiteralPath $otherOutput) { throw 'Package architecture gate: unexpected CPU output; retain it as failure evidence' }
        }
    }
    Assert-QaSource
    $status = 'passed'
} finally {
    [pscustomobject]@{ action = $Action; status = $status; finishedAt = [DateTime]::UtcNow.ToString('o'); architecture = $Architecture } |
        ConvertTo-Json | Set-Content (Join-Path $results "$Action-status.json") -Encoding UTF8
    Pop-Location
}
