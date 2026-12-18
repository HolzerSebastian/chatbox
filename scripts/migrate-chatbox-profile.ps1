#Requires -Version 5.1
<#
.SYNOPSIS
Copy a Chatbox profile to KidChat once, before installer admin settings import.
.DESCRIPTION
AllUsers discovers the same roaming profiles as import-admin-settings.ps1,
including SYSTEM installations. RoamingDirectory supports an explicit profile.
Existing KidChat directories are always skipped, even if empty.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$DefaultsPath,
    [string]$RoamingDirectory,
    [switch]$AllUsers
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\import-admin-settings.ps1"

function Add-KidMissingSettings {
    param([System.Collections.IDictionary]$Settings, [System.Collections.IDictionary]$Defaults)
    foreach ($key in $Defaults.Keys) {
        if (!$Settings.ContainsKey($key)) { $Settings[$key] = $Defaults[$key] }
        elseif ($Settings[$key] -is [System.Collections.IDictionary] -and $Defaults[$key] -is [System.Collections.IDictionary]) {
            Add-KidMissingSettings $Settings[$key] $Defaults[$key]
        }
    }
}

function Assert-ChatboxClosed {
    # Do not kill the source application: it must have flushed its chats and
    # Chromium databases before copying. No-op installs do not require closure.
    if (Get-Process -Name 'Chatbox', 'Chatbox CE', 'KID-Chat-Desktop' -ErrorAction SilentlyContinue) {
        throw 'Close Chatbox and KID-Chat-Desktop before migrating Chatbox data, then retry installation.'
    }
}

function Copy-KidProfileDirectory {
    param([string]$Source, [string]$Destination)
    [void][IO.Directory]::CreateDirectory($Destination)
    foreach ($item in Get-ChildItem -LiteralPath $Source -Force) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Refusing a symbolic link or junction in the Chatbox profile.' }
        $target = Join-Path $Destination $item.Name
        if ($item.PSIsContainer) { Copy-KidProfileDirectory $item.FullName $target }
        else {
            # Locked files make migration fail, rather than silently losing chats.
            $inputFile = [IO.File]::Open($item.FullName, 'Open', 'Read', 'Read')
            try {
                $outputFile = [IO.File]::Open($target, 'CreateNew', 'Write', 'None')
                try { $inputFile.CopyTo($outputFile) } finally { $outputFile.Dispose() }
            } finally { $inputFile.Dispose() }
        }
    }
}

function Invoke-KidProfileMigration {
    param([string]$Roaming, [System.Collections.IDictionary]$Defaults)
    $roamingRoot = [IO.Path]::GetFullPath($Roaming)
    $destination = Join-Path $roamingRoot 'KidChat'
    Assert-AdminRegularPath $destination
    if (Test-Path -LiteralPath $destination) {
        Write-Output "Existing KidChat profile preserved: $destination"
        return
    }
    # Exact released Chatbox profile names only; no development profiles or
    # wildcard selection. Multiple real profiles require an explicit choice.
    $sources = @(foreach ($name in @('xyz.chatboxapp.app', 'xyz.chatboxapp.ce', 'xyz.chatbox.app', 'xyz.chatbox.ce', 'Chatbox')) {
        $candidate = Join-Path $roamingRoot $name
        Assert-AdminRegularPath $candidate
        if (Test-Path -LiteralPath (Join-Path $candidate 'config.json') -PathType Leaf) { $candidate }
    })
    if ($sources.Count -eq 0) { return }
    if ($sources.Count -gt 1) { throw "Multiple Chatbox profiles found in $roamingRoot; provide a single local Chatbox profile before retrying installation." }
    Assert-ChatboxClosed
    $source = $sources[0]
    $configFile = Join-Path $source 'config.json'
    Assert-AdminRegularPath $configFile
    $utf8 = New-Object Text.UTF8Encoding($false, $true)
    $original = [IO.File]::ReadAllBytes($configFile)
    $config = Read-AdminJson ($utf8.GetString($original).TrimStart([char]0xFEFF))
    if ($config -isnot [System.Collections.IDictionary]) { throw 'Chatbox config.json must be an object.' }
    if (!$config.ContainsKey('settings')) {
        $config['settings'] = New-Object 'System.Collections.Generic.Dictionary[string,object]' ([StringComparer]::Ordinal)
    }
    if ($config['settings'] -isnot [System.Collections.IDictionary]) { throw 'Chatbox settings must be an object.' }
    # Preserve __version and configVersion: normal application upgrades still
    # need to transform the older settings and conversation formats.
    Add-KidMissingSettings $config['settings'] $Defaults
    $serialized = ConvertTo-Json -InputObject $config -Depth 100
    [void](Read-AdminJson $serialized)
    $staging = Join-Path $roamingRoot ('KidChat.migration-' + [Guid]::NewGuid().ToString('N'))
    try {
        Copy-KidProfileDirectory $source $staging
        # Chatbox's attachment directory was renamed in KidChat. Everything else,
        # including IndexedDB, Local Storage and database sidecars, is copied intact.
        $oldBlobs = Join-Path $staging 'chatbox-blobs'
        $newBlobs = Join-Path $staging 'KID-Chat-Desktop-blobs'
        if (Test-Path -LiteralPath $oldBlobs -PathType Container) {
            if (Test-Path -LiteralPath $newBlobs) { throw 'Conflicting Chatbox and KidChat attachment directories.' }
            [IO.Directory]::Move($oldBlobs, $newBlobs)
        }
        [IO.File]::WriteAllText((Join-Path $staging 'config.json'), $serialized + [Environment]::NewLine, $utf8)
        # Keep the user's access after elevation. Copy only the DACL: assigning
        # another user's ownership can require unavailable restore privileges.
        $accessSection = [Security.AccessControl.AccessControlSections]::Access
        $permissions = Get-Acl -LiteralPath $staging
        $permissions.SetSecurityDescriptorSddlForm((Get-Acl -LiteralPath $source).GetSecurityDescriptorSddlForm($accessSection), $accessSection)
        Set-Acl -LiteralPath $staging -AclObject $permissions
        Assert-ChatboxClosed
        if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($configFile)) -cne [Convert]::ToBase64String($original)) {
            throw 'Chatbox config.json changed during migration; retry with Chatbox closed.'
        }
        # Atomic publication fails if KidChat was created concurrently. Never merge.
        [IO.Directory]::Move($staging, $destination)
        Write-Output "Migrated Chatbox profile to $destination; original retained: $source"
    } finally {
        if (Test-Path -LiteralPath $staging) {
            $resolvedStaging = [IO.Path]::GetFullPath($staging)
            if ([IO.Path]::GetDirectoryName($resolvedStaging) -cne $roamingRoot -or
                [IO.Path]::GetFileName($resolvedStaging) -notmatch '^KidChat\.migration-[a-f0-9]{32}$') { throw 'Unsafe migration cleanup path.' }
            Assert-AdminRegularPath $resolvedStaging
            Remove-Item -LiteralPath $resolvedStaging -Recurse -Force
        }
    }
}

function Invoke-ChatboxMigration {
    param([System.Collections.IDictionary]$Arguments)
    if ($Arguments['AllUsers'] -and $Arguments['RoamingDirectory']) { throw 'AllUsers and RoamingDirectory are mutually exclusive.' }
    $defaults = Read-AdminJson ([IO.File]::ReadAllText([IO.Path]::GetFullPath($Arguments['DefaultsPath'])))
    if ($defaults -isnot [System.Collections.IDictionary] -or $defaults.Count -eq 0) { throw 'Installer defaults must be a nonempty settings object.' }
    if ($Arguments['RoamingDirectory']) { $roamingPaths = @($Arguments['RoamingDirectory']) }
    else {
        $options = @{ AllUsers = [bool]$Arguments['AllUsers']; ConfigPath = $null; ProfileDirectory = 'KidChat' }
        $roamingPaths = @(Get-AdminConfigPaths $options | ForEach-Object { Split-Path (Split-Path $_ -Parent) -Parent } | Select-Object -Unique)
    }
    foreach ($roaming in $roamingPaths) { Invoke-KidProfileMigration $roaming $defaults }
    Write-Output 'Chatbox migration complete.'
}

if ($MyInvocation.InvocationName -ne '.') {
    try { Invoke-ChatboxMigration $PSBoundParameters; exit 0 }
    catch { Write-Error ('Chatbox migration failed: ' + $_.Exception.Message) -ErrorAction Continue; exit 1 }
}
