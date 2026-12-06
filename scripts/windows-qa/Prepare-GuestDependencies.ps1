# This file is sent to PowerShell Direct; never execute it on the host.
param([string]$ToolchainsDirectory = 'C:\SandboxQa\toolchains', [bool]$DisposableVmConfirmed = $false)
$ErrorActionPreference = 'Stop'
if (!$DisposableVmConfirmed -or (Get-CimInstance Win32_ComputerSystem).Model -ne 'Virtual Machine') { throw 'Installation is restricted to an explicitly authorized disposable Hyper-V guest' }
if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { throw 'This pinned setup is Windows/x64 only; ARM64 needs its own reviewed prerequisites' }
if ($ToolchainsDirectory -notmatch '^[A-Za-z]:\\' -or $ToolchainsDirectory.Contains('..')) { throw 'Toolchains must be on a guest-local disk' }
for ($current = $ToolchainsDirectory; $current; $current = Split-Path -Parent $current) {
    if ((Test-Path -LiteralPath $current) -and ((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Toolchain path contains a reparse point' }
}
$setupDirectory = Join-Path $ToolchainsDirectory ('setup-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $setupDirectory -Force | Out-Null
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
function Get-SignedInstaller {
    param([string]$Url, [string]$Name, [string]$Publisher)
    $path = Join-Path $setupDirectory $Name
    Invoke-WebRequest -Uri $Url -OutFile $path -UseBasicParsing
    $signature = Get-AuthenticodeSignature -LiteralPath $path
    if ($signature.Status -ne 'Valid' -or !$signature.SignerCertificate -or $signature.SignerCertificate.Subject -notmatch $Publisher) { throw "Installer trust failure: $Name" }
    [pscustomobject]@{ file = $Name; sha256 = (Get-FileHash $path).Hash; publisher = $signature.SignerCertificate.Subject; thumbprint = $signature.SignerCertificate.Thumbprint } |
        ConvertTo-Json | Set-Content (Join-Path $setupDirectory "$Name-evidence.json") -Encoding UTF8
    $path
}
function Invoke-Installer {
    param([string]$Path, [string]$Arguments)
    $process = Start-Process -FilePath $Path -ArgumentList $Arguments -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -notin @(0, 3010)) { throw "Guest installation failed: $([IO.Path]::GetFileName($Path)), exit $($process.ExitCode)" }
    if ($process.ExitCode -eq 3010) { throw 'Guest reboot prerequisite: installation requested a reboot; no automatic restart performed' }
}
# Preserve Node 26. Install the repository-compatible Node side by side.
$nodeArchiveName = 'node-v22.14.0-win-x64.zip'
$nodeArchive = Join-Path $setupDirectory $nodeArchiveName
Invoke-WebRequest -Uri "https://nodejs.org/dist/v22.14.0/$nodeArchiveName" -OutFile $nodeArchive -UseBasicParsing
$sums = (Invoke-WebRequest -Uri 'https://nodejs.org/dist/v22.14.0/SHASUMS256.txt' -UseBasicParsing).Content
$expected = (($sums -split '\r?\n' | Where-Object { $_ -match "  $([regex]::Escape($nodeArchiveName))$" }) -split '\s+')[0]
if (!$expected -or (Get-FileHash $nodeArchive).Hash.ToLowerInvariant() -ne $expected) { throw 'Node archive hash mismatch' }
$nodeDirectory = Join-Path $ToolchainsDirectory 'node-v22.14.0-win-x64'
if (Test-Path -LiteralPath $nodeDirectory) { throw 'Pinned Node directory already exists; inspect it before installing again' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($nodeArchive, $ToolchainsDirectory)
$nodeSignature = Get-AuthenticodeSignature (Join-Path $nodeDirectory 'node.exe')
if ($nodeSignature.Status -ne 'Valid' -or $nodeSignature.SignerCertificate.Subject -notmatch 'OpenJS Foundation') { throw 'Node publisher verification failed; do not use extracted tools' }
$nodeSignature | Select-Object Status, @{Name='publisher';Expression={$_.SignerCertificate.Subject}}, @{Name='thumbprint';Expression={$_.SignerCertificate.Thumbprint}} | ConvertTo-Json | Set-Content (Join-Path $setupDirectory 'node-signature.json') -Encoding UTF8
$sdk = Get-SignedInstaller 'https://builds.dotnet.microsoft.com/dotnet/Sdk/10.0.101/dotnet-sdk-10.0.101-win-x64.exe' 'dotnet-sdk.exe' 'O=Microsoft Corporation'
Invoke-Installer $sdk '/install /quiet /norestart'
$powerShell = Get-SignedInstaller 'https://github.com/PowerShell/PowerShell/releases/download/v7.6.10/PowerShell-7.6.10-win-x64.msi' 'powershell.msi' 'O=Microsoft Corporation'
Invoke-Installer "$env:SystemRoot\System32\msiexec.exe" ('/i "' + $powerShell + '" /qn /norestart ADD_PATH=0 ENABLE_PSREMOTING=0 REGISTER_MANIFEST=0 ENABLE_MU=0 USE_MU=0 SET_EXECUTIONPOLICY=0 /L*v "' + (Join-Path $setupDirectory 'powershell-msi.log') + '"')
$python = Get-SignedInstaller 'https://www.python.org/ftp/python/3.12.1/python-3.12.1-amd64.exe' 'python.exe' 'Python Software Foundation'
Invoke-Installer $python '/quiet InstallAllUsers=1 PrependPath=0 Include_launcher=0 Include_test=0 TargetDir="C:\Program Files\Python312"'
$env:PATH = $nodeDirectory + ';' + $env:PATH
try {
    $ErrorActionPreference = 'Continue'
    & (Join-Path $nodeDirectory 'npm.cmd') install --global --prefix (Join-Path $ToolchainsDirectory 'pnpm') 'pnpm@10.33.0' *> (Join-Path $setupDirectory 'pnpm-install.log')
    $pnpmExit = $LASTEXITCODE
} finally { $ErrorActionPreference = 'Stop' }
if ($pnpmExit) { throw 'Pinned pnpm installation failed' }
Write-Output "Guest dependency preparation complete. Evidence: $setupDirectory. Reinspect before builds; Windows was not updated."
