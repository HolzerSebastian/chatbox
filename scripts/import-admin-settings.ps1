#Requires -Version 5.1
<#
.SYNOPSIS
Apply a KidChat admin settings export without replacing unselected settings.
.DESCRIPTION
Run with Chatbox closed. Explicit parameters take precedence over same-name
process environment variables. Supply JsonPath or ContentBase64 (one required).
ConfigPath targets an exact profile. Otherwise target the current user's profile,
or use AllUsers as SYSTEM/elevated to discover existing Windows user profiles.
No missing config.json is created. The installer uses this same script.
#>
[CmdletBinding()]
param(
    [string]$JsonPath,
    [string]$ContentBase64,
    [string]$ConfigPath,
    [string]$ProfileDirectory,
    [string]$ProcessName,
    [switch]$AllUsers,
    [switch]$WhatIf
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Resolve-AdminSettingsOptions {
    param([System.Collections.IDictionary]$Arguments)
    $options = @{}
    foreach ($name in @('JsonPath', 'ContentBase64', 'ConfigPath', 'ProfileDirectory', 'ProcessName', 'AllUsers', 'WhatIf')) {
        if ($Arguments.Keys -contains $name) { $options[$name] = $Arguments[$name] }
        else { $options[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
    }
    foreach ($name in @('AllUsers', 'WhatIf')) {
        if ($options[$name] -is [string]) {
            switch ($options[$name].Trim().ToLowerInvariant()) {
                { $_ -in @('', 'false', '0') } { $options[$name] = $false }
                { $_ -in @('true', '1') } { $options[$name] = $true }
                default { throw "Invalid boolean parameter: $name" }
            }
        } else { $options[$name] = [bool]$options[$name] }
    }
    if (!$options.ProfileDirectory) { $options.ProfileDirectory = 'xyz.chatboxapp.ce' }
    if (!$options.ProcessName) { $options.ProcessName = 'Chatbox' }
    $options.ProcessName = $options.ProcessName -replace '\.exe$', ''
    if (!$options.JsonPath -and !$options.ContentBase64) { throw 'JsonPath or ContentBase64 is required.' }
    if ($options.JsonPath -and $options.ContentBase64) { throw 'JsonPath and ContentBase64 are mutually exclusive.' }
    if ($options.ConfigPath -and $options.AllUsers) { throw 'ConfigPath and AllUsers are mutually exclusive.' }
    if ($options.ProfileDirectory -notmatch '^[a-zA-Z0-9_.-]+$' -or $options.ProfileDirectory -in @('.', '..')) {
        throw 'ProfileDirectory must be a single directory name.'
    }
    return $options
}

function ConvertTo-AdminJsonValue {
    param($Value)
    if ($Value -is [System.Management.Automation.PSCustomObject]) {
        $map = New-Object 'System.Collections.Generic.Dictionary[string,object]' ([StringComparer]::Ordinal)
        foreach ($property in $Value.PSObject.Properties) {
            $map.Add($property.Name, (ConvertTo-AdminJsonValue $property.Value))
        }
        return ,$map
    }
    if ($Value -is [System.Collections.IDictionary]) { return ,$Value }
    if ($Value -is [Array]) {
        $items = New-Object System.Collections.ArrayList
        foreach ($item in $Value) { [void]$items.Add((ConvertTo-AdminJsonValue $item)) }
        return ,$items
    }
    return ,$Value
}

function Read-AdminJson {
    param([string]$Text)
    try {
        if ((Get-Command ConvertFrom-Json).Parameters.ContainsKey('DateKind')) {
            return ConvertTo-AdminJsonValue (ConvertFrom-Json -InputObject $Text -DateKind String)
        }
        if ($PSVersionTable.PSVersion.Major -ge 6) {
            # PowerShell 6 through 7.4 parse ISO strings as DateTime by default.
            # Use its bundled JSON reader with date conversion disabled instead.
            $stringReader = New-Object IO.StringReader($Text)
            $jsonReader = New-Object Newtonsoft.Json.JsonTextReader($stringReader)
            try {
                $jsonReader.DateParseHandling = 'None'
                return ConvertFrom-AdminJsonToken ([Newtonsoft.Json.Linq.JToken]::ReadFrom($jsonReader))
            } finally { $jsonReader.Close(); $stringReader.Dispose() }
        }
        # Windows PowerShell 5.1 keeps JSON dates as strings already.
        return ConvertTo-AdminJsonValue (ConvertFrom-Json -InputObject $Text)
    }
    catch { throw 'Invalid JSON document.' }
}

function ConvertFrom-AdminJsonToken {
    param($Token)
    switch ($Token.Type.ToString()) {
        'Object' {
            $map = New-Object 'System.Collections.Generic.Dictionary[string,object]' ([StringComparer]::Ordinal)
            foreach ($property in $Token.Properties()) { $map.Add($property.Name, (ConvertFrom-AdminJsonToken $property.Value)) }
            return ,$map
        }
        'Array' {
            $items = New-Object System.Collections.ArrayList
            foreach ($item in $Token.Children()) { [void]$items.Add((ConvertFrom-AdminJsonToken $item)) }
            return ,$items
        }
        'Null' { return $null }
        default { return ,$Token.Value }
    }
}

function Assert-AdminPatch {
    param($Patch)
    if ($Patch -isnot [System.Collections.IDictionary]) { throw 'Admin export must be a JSON object.' }
    if ($Patch.Count -eq 0) { return }
    if (!$Patch.ContainsKey('format') -or $Patch['format'] -cne 'kidchat-admin-settings' -or
        !$Patch.ContainsKey('version') -or $Patch['version'] -ne 1 -or
        !$Patch.ContainsKey('operations') -or $Patch['operations'] -isnot [System.Collections.IList]) {
        throw 'Unsupported admin settings export format/version.'
    }
    foreach ($operation in $Patch['operations']) {
        if ($operation -isnot [System.Collections.IDictionary] -or !$operation.ContainsKey('path')) { throw 'Invalid operation.' }
        $path = $operation['path']
        if ($path -isnot [System.Collections.IList] -or $path.Count -lt 2 -or $path.Count -gt 32 -or $path[0] -cne 'settings') {
            throw 'Operations must address individual settings in config.json.'
        }
        $hasValue = $operation.ContainsKey('value')
        $hasUnset = $operation.ContainsKey('unset') -and $operation['unset'] -is [bool] -and $operation['unset'] -eq $true
        if ($hasValue -eq $hasUnset) { throw 'Each operation requires either value or unset:true.' }
        foreach ($segment in $path) {
            if ($segment -is [string]) {
                if (!$segment -or $segment -in @('__proto__', 'constructor', 'prototype', '__version')) { throw 'Invalid setting path.' }
            } elseif ($segment -is [System.Collections.IDictionary]) {
                if ($segment.Count -ne 2 -or !$segment.ContainsKey('key') -or !$segment.ContainsKey('value') -or
                    $segment['key'] -cnotin @('id', 'modelId') -or $segment['value'] -isnot [string]) { throw 'Invalid array selector.' }
            } else { throw 'Invalid setting path segment.' }
        }
        if ($path[$path.Count - 1] -isnot [string]) { throw 'Operations must address a property.' }
        if ($path.Count -ge 3 -and $path[$path.Count - 2] -is [System.Collections.IDictionary]) {
            $selector = $path[$path.Count - 2]
            if ($path[$path.Count - 1] -ceq $selector['key'] -and
                ($hasUnset -or $operation['value'] -cne $selector['value'])) { throw 'Cannot change an array selector identity.' }
        }
    }
}

function Set-AdminSettingPath {
    param([System.Collections.IDictionary]$Config, $Operation)
    $path = @($Operation['path'])
    # Export-facing name; the application's existing storage key stays compatible.
    if ($path[1] -ceq 'fastModel') { $path[1] = 'threadNamingModel' }
    $unset = $Operation.ContainsKey('unset') -and $Operation['unset'] -eq $true
    $current = $Config
    for ($index = 0; $index -lt $path.Count - 1; $index++) {
        $segment = $path[$index]
        $nextSegment = $path[$index + 1]
        if ($segment -is [string]) {
            if ($current -isnot [System.Collections.IDictionary]) { throw 'Setting path conflicts with an existing non-object value.' }
            if (!$current.ContainsKey($segment) -or $null -eq $current[$segment]) {
                if ($unset) { return }
                if ($nextSegment -is [string]) {
                    $current[$segment] = New-Object 'System.Collections.Generic.Dictionary[string,object]' ([StringComparer]::Ordinal)
                } else { $current[$segment] = New-Object System.Collections.ArrayList }
            }
            $current = $current[$segment]
        } else {
            if ($current -isnot [System.Collections.IList]) { throw 'Array selector conflicts with an existing non-array value.' }
            $matches = @($current | Where-Object {
                $_ -is [System.Collections.IDictionary] -and $_.ContainsKey($segment['key']) -and $_[$segment['key']] -ceq $segment['value']
            })
            if ($matches.Count -gt 1) { throw 'Array selector matches multiple entries.' }
            if ($matches.Count -eq 0) {
                if ($unset) { return }
                $entry = New-Object 'System.Collections.Generic.Dictionary[string,object]' ([StringComparer]::Ordinal)
                $entry[$segment['key']] = $segment['value']
                [void]$current.Add($entry)
                $current = $entry
            } else { $current = $matches[0] }
        }
    }
    if ($current -isnot [System.Collections.IDictionary]) { throw 'Setting property conflicts with an existing non-object value.' }
    $property = $path[$path.Count - 1]
    if ($unset) { [void]$current.Remove($property) }
    else { $current[$property] = $Operation['value'] }
}

function Assert-AdminRegularPath {
    param([string]$Path)
    $candidate = [IO.Path]::GetFullPath($Path)
    while ($candidate) {
        if (Test-Path -LiteralPath $candidate) {
            $item = Get-Item -LiteralPath $candidate -Force
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Refusing a symbolic link or junction path.' }
        }
        $parent = [IO.Path]::GetDirectoryName($candidate)
        if ($parent -eq $candidate) { break }
        $candidate = $parent
    }
}

function Get-AdminConfigPaths {
    param($Options)
    if ($Options.ConfigPath) { return [IO.Path]::GetFullPath($Options.ConfigPath) }
    if (!$Options.AllUsers) {
        return Join-Path ([Environment]::GetFolderPath('ApplicationData')) ($Options.ProfileDirectory + '\config.json')
    }
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal $identity
    if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'AllUsers requires elevation or SYSTEM.' }
    foreach ($profile in Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList') {
        if ($profile.PSChildName -notmatch '^S-1-5-21-') { continue }
        $directory = [Environment]::ExpandEnvironmentVariables((Get-ItemProperty $profile.PSPath).ProfileImagePath)
        $roaming = Join-Path $directory 'AppData\Roaming'
        # Honour redirected roaming AppData for loaded user hives.
        $shellFolders = 'Registry::HKEY_USERS\' + $profile.PSChildName + '\Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders'
        if (Test-Path $shellFolders) {
            $folders = Get-ItemProperty $shellFolders
            if ($folders.PSObject.Properties['AppData'] -and $folders.AppData) { $roaming = $folders.AppData }
        }
        Join-Path $roaming ($Options.ProfileDirectory + '\config.json')
    }
}

function Invoke-AdminSettingsImport {
    param([System.Collections.IDictionary]$Arguments)
    $options = Resolve-AdminSettingsOptions $Arguments
    $utf8 = New-Object System.Text.UTF8Encoding($false, $true)
    if ($options.ContentBase64) { $bytes = [Convert]::FromBase64String($options.ContentBase64) }
    else { $bytes = [IO.File]::ReadAllBytes([IO.Path]::GetFullPath($options.JsonPath)) }
    $text = $utf8.GetString($bytes).TrimStart([char]0xFEFF)
    if ([string]::IsNullOrWhiteSpace($text)) { Write-Output 'Empty admin export; settings unchanged.'; return }
    $patch = Read-AdminJson $text
    Assert-AdminPatch $patch
    if ($patch.Count -eq 0 -or $patch['operations'].Count -eq 0) { Write-Output 'Empty admin export; settings unchanged.'; return }
    if (Get-Process -Name $options.ProcessName -ErrorAction SilentlyContinue) { throw 'Close Chatbox before applying admin settings.' }
    $paths = @(Get-AdminConfigPaths $options | Select-Object -Unique)
    $updated = 0
    foreach ($configFile in $paths) {
        Assert-AdminRegularPath $configFile
        if (!(Test-Path -LiteralPath $configFile -PathType Leaf)) {
            if ($options.ConfigPath) { throw 'ConfigPath does not point to an existing config.json.' }
            continue
        }
        # Hold an exclusive handle through validation and staging. Recheck original bytes
        # before atomic replacement; a live app must never silently overwrite the patch.
        $handle = [IO.File]::Open($configFile, 'Open', 'Read', 'None')
        $temporary = $configFile + '.admin-' + [Guid]::NewGuid().ToString('N') + '.tmp'
        $backup = $configFile + '.admin-backup-' + [Guid]::NewGuid().ToString('N') + '.json'
        try {
            $memory = New-Object IO.MemoryStream
            try { $handle.CopyTo($memory); $original = $memory.ToArray() } finally { $memory.Dispose() }
            $config = Read-AdminJson ($utf8.GetString($original).TrimStart([char]0xFEFF))
            if ($config -isnot [System.Collections.IDictionary]) { throw 'config.json must be an object.' }
            foreach ($operation in $patch['operations']) { Set-AdminSettingPath $config $operation }
            $output = ConvertTo-Json -InputObject $config -Depth 100
            # Verify serialization before any change to the user's file.
            [void](Read-AdminJson $output)
            if ($options.WhatIf) { Write-Output "Would apply $($patch['operations'].Count) selected settings to $configFile"; continue }
            [IO.File]::WriteAllText($temporary, $output + [Environment]::NewLine, $utf8)
            $handle.Dispose(); $handle = $null
            if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($configFile)) -cne [Convert]::ToBase64String($original)) {
                throw 'config.json changed during import; refusing to replace it.'
            }
            [IO.File]::Replace($temporary, $configFile, $backup)
            $updated++
            Write-Output "Applied $($patch['operations'].Count) selected settings to $configFile; backup: $backup"
        } finally {
            if ($handle) { $handle.Dispose() }
            if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
        }
    }
    Write-Output "Admin settings import complete. Updated profiles: $updated"
}

if ($MyInvocation.InvocationName -ne '.') {
    try { Invoke-AdminSettingsImport $PSBoundParameters; exit 0 }
    catch { Write-Error ('Admin settings import failed: ' + $_.Exception.Message) -ErrorAction Continue; exit 1 }
}
