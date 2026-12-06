#Requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$VMName,
    [string]$CredentialPath = (Join-Path $env:LOCALAPPDATA 'SandboxQa\credentials.xml'),
    [string]$CheckpointName = 'QA-Baseline',
    [string]$GuestRoot = 'C:\SandboxQa',
    [string]$PayloadDirectory,
    [switch]$AuthorizeUpdate,
    [switch]$RestartIfRequired
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Common.ps1')
if (!$AuthorizeUpdate) { throw 'Separate authorization for disposable-VM Windows updating required' }
if (@(Get-VMSnapshot -VMName $VMName | Where-Object Name -eq $CheckpointName).Count -ne 1) { throw 'Baseline checkpoint unavailable; never restore automatically' }
$session = $null
$credential = $null
$vmLock = $null
try {
    $vmLock = Open-QaVmLock $VMName
    $credential = Import-Clixml -LiteralPath $CredentialPath
    if ($credential -isnot [Management.Automation.PSCredential]) { throw 'Encrypted PSCredential required' }
    $session = New-PSSession -VMName $VMName -Credential $credential
    $credential = $null
    $result = Invoke-Command -Session $session -ScriptBlock {
        param($root, $existingPayloads)
        $ErrorActionPreference = 'Stop'
        if ((Get-CimInstance Win32_ComputerSystem).Model -ne 'Virtual Machine' -or $env:PROCESSOR_ARCHITECTURE -ne 'AMD64' -or
            (Get-CimInstance Win32_OperatingSystem).BuildNumber -ne '26300') { throw 'This reviewed Catalog setup requires disposable Windows 26300/x64 guest' }
        if ($root -notmatch '^[A-Za-z]:\\' -or $root.Contains('..')) { throw 'Guest-local evidence directory required' }
        for ($current = $root; $current; $current = Split-Path -Parent $current) {
            if ((Test-Path -LiteralPath $current) -and ((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Update path contains reparse point' }
        }
        if ((New-Object IO.DriveInfo($root.Substring(0, 3))).DriveType -ne 'Fixed') { throw 'Guest-local fixed disk required' }
        $directory = Join-Path $root ('catalog-update-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmss'))
        New-Item -ItemType Directory -Path $directory | Out-Null
        $id = 'dc390c68-90c7-4f1f-b4ac-989d1f7279f8'
        $catalog = Invoke-WebRequest 'https://www.catalog.update.microsoft.com/Search.aspx?q=KB5132061' -UseBasicParsing
        $rows = @([regex]::Matches($catalog.Content, '(?s)<a id=.([a-f0-9-]{36})_link.[^>]*>\s*(.*?)\s*</a>') | ForEach-Object {
            [pscustomobject]@{ id = $_.Groups[1].Value; title = ($_.Groups[2].Value -replace '<[^>]+>', '').Trim() }
        })
        $selected = @($rows | Where-Object id -eq $id)
        if ($selected.Count -ne 1 -or $selected[0].title -notmatch '26H2 for x64-based Systems \(KB5132061\) \(26300\.9974\)') { throw 'Exact reviewed Catalog identity/title unavailable' }
        $selected | ConvertTo-Json | Set-Content (Join-Path $directory 'selection.json') -Encoding UTF8
        $body = @{ updateIDs = ('[{"size":0,"updateID":"' + $id + '","uidInfo":"' + $id + '"}]') }
        $dialog = Invoke-WebRequest 'https://www.catalog.update.microsoft.com/DownloadDialog.aspx' -Method Post -Body $body -UseBasicParsing
        $urls = @([regex]::Matches($dialog.Content, "\.url = '([^']+)'") | ForEach-Object { $_.Groups[1].Value })
        if ($urls.Count -ne 2) { throw 'Unexpected Catalog prerequisites; review before downloading/installing' }
        $payloads = @()
        foreach ($url in $urls) {
            $uri = [Uri]$url
            $name = [IO.Path]::GetFileName($uri.AbsolutePath)
            if ($uri.Scheme -ne 'https' -or $uri.Host -ne 'catalog.sf.dl.delivery.mp.microsoft.com' -or
                $name -notmatch '^windows11\.0-kb(?:5043080|5132061)-x64_[a-f0-9]+\.msu$') { throw 'Unreviewed Catalog payload refused' }
            $headers = Invoke-WebRequest $url -Method Head -UseBasicParsing
            $size = [long]$headers.Headers['Content-Length']
            if ($size -le 0 -or (Get-Volume -DriveLetter $root.Substring(0, 1)).SizeRemaining -lt $size * 3 + 5GB) { throw 'Missing payload size or insufficient guest disk reserve' }
            Write-Output "Downloading reviewed guest update: $name"
            $path = Join-Path $directory $name
            if ($existingPayloads) {
                $existing = [IO.Path]::GetFullPath($existingPayloads)
                if (!$existing.StartsWith($root.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Payload reuse must stay under the owned guest root' }
                for ($current = $existing; $current; $current = Split-Path -Parent $current) {
                    if ((Test-Path $current) -and ((Get-Item $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Reused payload directory contains reparse point' }
                }
                $path = Join-Path $existing $name
                if ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reused payload contains reparse point' }
            } else { Invoke-WebRequest $url -OutFile $path -UseBasicParsing }
            if ((Get-Item $path).Length -ne $size) { throw 'Catalog payload length mismatch' }
            $expectedSha1 = [regex]::Match($name, '_([a-f0-9]{40})\.msu$').Groups[1].Value
            if ((Get-FileHash $path -Algorithm SHA1).Hash.ToLowerInvariant() -ne $expectedSha1) { throw 'Trusted Catalog payload digest mismatch' }
            $payloads += [pscustomobject]@{ path = $path; name = $name; bytes = $size; sha256 = (Get-FileHash $path).Hash }
        }
        $payloads | ConvertTo-Json | Set-Content (Join-Path $directory 'payloads.json') -Encoding UTF8
        $signatures = @()
        foreach ($payload in $payloads) {
            # Modern MSUs can be signed WIM containers, not CABs. Verify their
            # full-payload SIP signature before using the nested-CAB path.
            $fullSignature = Get-AuthenticodeSignature -LiteralPath $payload.path
            if ($fullSignature.Status -eq 'Valid' -and $fullSignature.SignerCertificate -and
                $fullSignature.SignerCertificate.Subject -match 'O=Microsoft Corporation') {
                $signatures += [pscustomobject]@{ payload = $payload.name; layer = 'full-payload'; sha256 = $payload.sha256;
                    subject = $fullSignature.SignerCertificate.Subject; thumbprint = $fullSignature.SignerCertificate.Thumbprint; status = 'Valid' }
                continue
            }
            $unpacked = Join-Path $directory ($payload.name + '-unpacked')
            $catalogs = Join-Path $unpacked 'catalogs'
            New-Item -ItemType Directory -Path $catalogs -Force | Out-Null
            $expand = Start-Process "$env:SystemRoot\System32\expand.exe" -ArgumentList ('-F:* "' + $payload.path + '" "' + $unpacked + '"') -WindowStyle Hidden -Wait -PassThru
            if ($expand.ExitCode -ne 0) { throw 'MSU extraction failed' }
            foreach ($cab in @(Get-ChildItem -LiteralPath $unpacked -File -Filter '*.cab')) {
                $extract = Start-Process "$env:SystemRoot\System32\expand.exe" -ArgumentList ('-F:*.cat "' + $cab.FullName + '" "' + $catalogs + '"') -WindowStyle Hidden -Wait -PassThru
                # Some outer scan/metadata cabinets have no matching catalogs.
            }
            $cats = @(Get-ChildItem -LiteralPath $catalogs -File -Filter '*.cat')
            if (!$cats.Count) { throw 'No signed package catalogs available; installer will not run' }
            foreach ($cat in $cats) {
                $signature = Get-AuthenticodeSignature -LiteralPath $cat.FullName
                if ($signature.Status -ne 'Valid' -or !$signature.SignerCertificate -or $signature.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { throw 'Microsoft package catalog trust verification failed' }
                $signatures += [pscustomobject]@{ payload = $payload.name; catalog = $cat.Name; sha256 = (Get-FileHash $cat.FullName).Hash;
                    subject = $signature.SignerCertificate.Subject; thumbprint = $signature.SignerCertificate.Thumbprint; status = $signature.Status.ToString() }
            }
        }
        $signatures | ConvertTo-Json | Set-Content (Join-Path $directory 'catalog-signatures.json') -Encoding UTF8
        $receipts = @()
        $reboot = $false
        foreach ($payload in ($payloads | Sort-Object name)) {
            if ($payload.name -match '^windows11\.0-kb5043080-') {
                $installedRollups = @(Get-WindowsPackage -Online | Where-Object {
                    $_.PackageState.ToString() -eq 'Installed' -and $_.PackageName -match '^Package_for_RollupFix.*~~26100\.(\d+)\.'
                })
                $newerRollup = @($installedRollups | Where-Object {
                    [int]([regex]::Match($_.PackageName, '~~26100\.(\d+)\.').Groups[1].Value) -ge 1742
                })
                if ($newerRollup.Count) {
                    $receipts += [pscustomobject]@{ name = $payload.name; status = 'checkpoint-satisfied-by-installed-rollup';
                        installedRollups = @($newerRollup.PackageName); finishedAt = [DateTime]::UtcNow.ToString('o') }
                    $receipts | ConvertTo-Json | Set-Content (Join-Path $directory 'installation.json') -Encoding UTF8
                    continue
                }
            }
            # WUSA/CBS independently validates signed package contents and
            # applicability. No signature or trust checks are disabled.
            Write-Output "Installing reviewed guest update: $($payload.name)"
            $process = Start-Process "$env:SystemRoot\System32\wusa.exe" -ArgumentList ('"' + $payload.path + '" /quiet /norestart') -WindowStyle Hidden -Wait -PassThru
            $receipt = [pscustomobject]@{ name = $payload.name; exitCode = $process.ExitCode; finishedAt = [DateTime]::UtcNow.ToString('o') }
            $receipts += $receipt
            $receipts | ConvertTo-Json | Set-Content (Join-Path $directory 'installation.json') -Encoding UTF8
            if ($process.ExitCode -notin @(0, 3010, 2359302)) { throw "Signed guest update installation failed: $($payload.name), exit $($process.ExitCode)" }
            if ($process.ExitCode -eq 3010) { $reboot = $true }
        }
        [pscustomobject]@{ completed = $true; rebootRequired = $reboot; evidence = $directory }
    } -ArgumentList $GuestRoot, $PayloadDirectory
    # Progress records may accompany the final object.
    $receipt = @($result | Where-Object { $_ -isnot [string] -and $_.completed }) | Select-Object -Last 1
    $result | ForEach-Object { $_ | Select-Object * -ExcludeProperty PSComputerName, RunspaceId, PSShowComputerName }
    if ($receipt.rebootRequired -and $RestartIfRequired) {
        Invoke-Command -Session $session -ScriptBlock { Start-Process "$env:SystemRoot\System32\shutdown.exe" -ArgumentList '/r /t 5 /f' -WindowStyle Hidden }
        Write-Output 'Authorized guest-only restart requested. Reinspect after servicing completes.'
    }
} finally {
    $credential = $null
    if ($session) { Remove-PSSession $session }
    if ($vmLock) { $vmLock.Dispose() }
}
