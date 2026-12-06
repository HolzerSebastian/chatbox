function Open-QaVmLock {
    param([string]$VMName)
    $directory = Join-Path $PSScriptRoot '../../test/output/windows-qa'
    New-Item -ItemType Directory -Path $directory -Force | Out-Null
    $hasher = [Security.Cryptography.SHA256]::Create()
    try { $digest = [BitConverter]::ToString($hasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($VMName))).Replace('-', '').Substring(0, 16) }
    finally { $hasher.Dispose() }
    try {
        [IO.File]::Open((Join-Path $directory "vm-$digest.lock"), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    } catch { throw 'Another owned VM operation is running. Wait; never overlap servicing, builds or tests.' }
}
