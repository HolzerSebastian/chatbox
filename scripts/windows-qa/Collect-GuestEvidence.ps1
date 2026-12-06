#Requires -Version 7.0
param([Parameter(Mandatory)][string]$RunDirectory, [ValidateSet('x64','arm64')][string]$Architecture = 'x64')
$ErrorActionPreference = 'Stop'
$RunDirectory = (Resolve-Path -LiteralPath $RunDirectory).Path
$archive = Join-Path $RunDirectory 'evidence.zip'
if (Test-Path -LiteralPath $archive) { throw 'Evidence archive exists; preserve it' }
$source = Join-Path $RunDirectory 'source'
$roots = @(
    @{ path = (Join-Path $RunDirectory 'ui'); prefix = 'owned-ui/'; results = $false },
    @{ path = (Join-Path $RunDirectory 'results'); prefix = ''; results = $true },
    @{ path = (Join-Path $source 'test/output/sandbox-validation'); prefix = 'test_output_sandbox-validation/'; results = $false },
    @{ path = (Join-Path $source 'release/build'); prefix = 'release_build/'; results = $false },
    @{ path = (Join-Path $source "native/mxc-runner/bin/Release/net10.0-windows/win-$Architecture/publish"); prefix = "native_mxc-runner_publish/"; results = $false }
)
$hashes = @()
$zip = [IO.Compression.ZipFile]::Open($archive, 'Create')
try {
    foreach ($root in $roots) {
        if (!(Test-Path -LiteralPath $root.path)) { continue }
        foreach ($item in Get-ChildItem -LiteralPath $root.path -Recurse -Force) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Refusing artifact collection through reparse points' }
            if ($item.PSIsContainer) { continue }
            $relative = $item.FullName.Substring($root.path.Length + 1).Replace('\','/')
            # Retain earlier failed copy attempts in the guest; archive the original evidence instead.
            if ($root.results -and $relative -match '^(test_output_sandbox-validation|release_build|native_mxc-runner_)[^/]*/') { continue }
            $name = $root.prefix + $relative
            $before = (Get-FileHash -LiteralPath $item.FullName).Hash.ToLowerInvariant()
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $item.FullName, $name, [IO.Compression.CompressionLevel]::Fastest) | Out-Null
            if ((Get-FileHash -LiteralPath $item.FullName).Hash.ToLowerInvariant() -ne $before) { throw 'Evidence changed during collection' }
            $hashes += [pscustomobject]@{ path = $name; sha256 = $before }
        }
    }
} finally { $zip.Dispose() }
$hashes | ConvertTo-Json -Depth 3 | Set-Content (Join-Path $RunDirectory 'artifact-hashes.json') -Encoding utf8
(Get-FileHash -LiteralPath $archive).Hash.ToLowerInvariant() | Set-Content (Join-Path $RunDirectory 'evidence.sha256') -Encoding ascii
