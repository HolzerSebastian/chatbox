#Requires -Version 5.1
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\import-admin-settings.ps1"

function Assert-Test($Condition, [string]$Message) { if (!$Condition) { throw $Message } }
function Assert-Fails([scriptblock]$Action) {
    $failed = $false
    try { & $Action } catch { $failed = $true }
    Assert-Test $failed 'Expected operation to fail.'
}

$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('kid-admin-test-' + [Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($testRoot)
$configFile = Join-Path $testRoot 'config.json'
$patchFile = Join-Path $testRoot 'patch.json'
$utf8 = New-Object Text.UTF8Encoding($false)
function Write-TestJson([string]$Path, $Value) { [IO.File]::WriteAllText($Path, (ConvertTo-Json -InputObject $Value -Depth 100), $utf8) }
function Invoke-TestImport { Invoke-AdminSettingsImport @{ JsonPath = $patchFile; ConfigPath = $configFile; ProcessName = 'kid-admin-test-no-process' } }

try {
    $defaults = Resolve-AdminSettingsOptions @{ JsonPath = $patchFile; ProfileDirectory = ''; ProcessName = '' }
    Assert-Test ($defaults.ProfileDirectory -ceq 'KidChat') 'Default profile directory must be KidChat.'
    Assert-Test ($defaults.ProcessName -ceq 'KID-Chat-Desktop') 'Application process name must be preserved.'
    $dateProbe = Read-AdminJson '{"date":"2026-01-02T03:04:05Z","offset":"2026-01-02T03:04:05+01:00"}'
    Assert-Test ($dateProbe['date'] -is [string] -and $dateProbe['date'] -ceq '2026-01-02T03:04:05Z' -and $dateProbe['offset'] -ceq '2026-01-02T03:04:05+01:00') 'JSON date strings must not be converted or reformatted.'
    $original = '{"settings":{"__version":9,"language":"de","theme":2,"temperature":0.8,"providers":{"mine":{"apiKey":"keep-secret","useProxy":true,"models":[{"modelId":"a","nickname":"old","contextWindow":8000},{"modelId":"b","nickname":"keep"}]},"other":{"apiKey":"other-secret"}},"extension":{"webSearch":{"provider":"bing","tavilyApiKey":"keep-tavily","queritTimeRange":"day"}}},"configVersion":15,"configs":{"uuid":"unchanged"}}'
    [IO.File]::WriteAllText($configFile, $original, $utf8)
    Write-TestJson $patchFile @{
        format = 'kidchat-admin-settings'; version = 1; operations = @(
            @{ path = @('settings', 'extension', 'webSearch', 'provider'); value = 'tavily' },
            @{ path = @('settings', 'providers', 'mine', 'models', @{key='modelId'; value='a'}, 'nickname'); value = 'renamed' },
            @{ path = @('settings', 'providers', 'mine', 'models', @{key='modelId'; value='c'}, 'nickname'); value = 'new' },
            @{ path = @('settings', 'providers', 'mine', 'useProxy'); value = $false },
            @{ path = @('settings', 'extension', 'webSearch', 'queritTimeRange'); value = $null },
            @{ path = @('settings', 'temperature'); unset = $true },
            @{ path = @('settings', 'favoritedModels'); value = @() },
            @{ path = @('settings', 'fastModel', 'provider'); value = 'mine' },
            @{ path = @('settings', 'fastModel', 'model'); value = 'fast' }
        )
    }
    Invoke-TestImport
    $result = Read-AdminJson ([IO.File]::ReadAllText($configFile))
    Assert-Test ($result['settings']['extension']['webSearch']['provider'] -eq 'tavily') 'Search provider was not updated.'
    Assert-Test ($result['settings']['extension']['webSearch']['tavilyApiKey'] -eq 'keep-tavily') 'Unselected search credential changed.'
    Assert-Test ($result['settings']['providers']['mine']['apiKey'] -eq 'keep-secret') 'Unselected provider credential changed.'
    Assert-Test ($result['settings']['providers']['other']['apiKey'] -eq 'other-secret') 'Other provider changed.'
    $models = $result['settings']['providers']['mine']['models']
    Assert-Test ($models.Count -eq 3 -and $models[0]['nickname'] -eq 'renamed' -and $models[0]['contextWindow'] -eq 8000 -and $models[1]['nickname'] -eq 'keep' -and $models[2]['modelId'] -eq 'c') 'Array selector did not preserve other models/fields.'
    Assert-Test ($result['settings']['providers']['mine']['useProxy'] -eq $false) 'False value lost.'
    Assert-Test ($null -eq $result['settings']['extension']['webSearch']['queritTimeRange']) 'Null value lost.'
    Assert-Test (!$result['settings'].ContainsKey('temperature')) 'Unset property remained.'
    Assert-Test ($result['settings']['favoritedModels'].Count -eq 0) 'Empty array was not preserved.'
    Assert-Test ($result['settings']['threadNamingModel']['model'] -eq 'fast' -and $result['settings']['threadNamingModel']['provider'] -eq 'mine' -and !$result['settings'].ContainsKey('fastModel')) 'Fast Model was not mapped to the app storage key.'
    Assert-Test ($result['settings']['language'] -eq 'de' -and $result['settings']['theme'] -eq 2 -and $result['settings']['__version'] -eq 9 -and $result['configs']['uuid'] -eq 'unchanged') 'Unselected config changed.'
    Assert-Test (@(Get-ChildItem $testRoot -Filter '*.admin-backup-*.json').Count -eq 1) 'Original backup missing.'

    foreach ($empty in @('', '{}', '{"format":"kidchat-admin-settings","version":1,"operations":[]}')) {
        $before = [IO.File]::ReadAllText($configFile)
        [IO.File]::WriteAllText($patchFile, $empty, $utf8)
        Invoke-TestImport
        Assert-Test ([IO.File]::ReadAllText($configFile) -ceq $before) 'Empty patch modified config bytes.'
    }
    Write-TestJson $patchFile @{ format='kidchat-admin-settings'; version=1; operations=@(@{path=@('settings','language'); value='fr'}) }
    $before = [IO.File]::ReadAllText($configFile)
    Invoke-AdminSettingsImport @{ JsonPath=$patchFile; ConfigPath=$configFile; ProcessName='kid-admin-test-no-process'; WhatIf=$true }
    Assert-Test ([IO.File]::ReadAllText($configFile) -ceq $before) 'WhatIf changed config.'
    Assert-Fails { Resolve-AdminSettingsOptions @{} }
    Assert-Fails { Resolve-AdminSettingsOptions @{JsonPath='x'; ContentBase64='x'} }
    Assert-Fails { Assert-AdminPatch (Read-AdminJson '{"format":"kidchat-admin-settings","version":2,"operations":[]}') }
    Assert-Fails { Assert-AdminPatch (Read-AdminJson '{"format":"kidchat-admin-settings","version":1,"operations":[{"path":["configs","uuid"],"value":"x"}]}') }
    Assert-Fails { Assert-AdminPatch (Read-AdminJson '{"format":"kidchat-admin-settings","version":1,"operations":[{"path":["settings","__version"],"value":0}]}') }
    Assert-Fails { Assert-AdminPatch (Read-AdminJson '{"format":"kidchat-admin-settings","version":1,"operations":[{"path":["settings","models",{"key":"modelId","value":"a"},"modelId"],"value":"b"}]}') }
    $savedEnvironment = [Environment]::GetEnvironmentVariable('JsonPath','Process')
    try {
        [Environment]::SetEnvironmentVariable('JsonPath','from-environment','Process')
        Assert-Test ((Resolve-AdminSettingsOptions @{}).JsonPath -eq 'from-environment') 'Environment fallback failed.'
        Assert-Test ((Resolve-AdminSettingsOptions @{JsonPath='explicit'}).JsonPath -eq 'explicit') 'Explicit argument did not win.'
    } finally { [Environment]::SetEnvironmentVariable('JsonPath',$savedEnvironment,'Process') }

    # Malformed config is preserved rather than replaced with defaults.
    [IO.File]::WriteAllText($configFile, '{broken', $utf8)
    Assert-Fails { Invoke-TestImport }
    Assert-Test ([IO.File]::ReadAllText($configFile) -eq '{broken') 'Malformed config was overwritten.'
    Write-Output 'Admin settings PowerShell tests passed.'
} finally {
    $resolvedTestRoot = [IO.Path]::GetFullPath($testRoot)
    $resolvedTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
    if (!$resolvedTestRoot.StartsWith($resolvedTemp, [StringComparison]::OrdinalIgnoreCase) -or (Split-Path $resolvedTestRoot -Leaf) -notlike 'kid-admin-test-*') { throw 'Unsafe test cleanup path.' }
    Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
}
