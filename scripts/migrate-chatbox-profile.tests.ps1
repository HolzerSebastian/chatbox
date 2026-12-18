#Requires -Version 5.1
param([string]$DefaultsPath = "$PSScriptRoot\..\release\build\installer-default-settings.json")
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\migrate-chatbox-profile.ps1" -DefaultsPath $DefaultsPath

function Assert-Test($Condition, [string]$Message) { if (!$Condition) { throw $Message } }
function Assert-Fails([scriptblock]$Action) {
    $failed = $false
    try { & $Action } catch { $failed = $true }
    Assert-Test $failed 'Expected migration to fail.'
}
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('kid-migration-test-' + [Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($testRoot)
$utf8 = New-Object Text.UTF8Encoding($false)
$defaults = Read-AdminJson ([IO.File]::ReadAllText($DefaultsPath))
function New-TestSource([string]$Root, [string]$Name = 'xyz.chatboxapp.app') {
    $source = Join-Path $Root $Name
    [void][IO.Directory]::CreateDirectory((Join-Path $source 'IndexedDB\chatboxstore'))
    [void][IO.Directory]::CreateDirectory((Join-Path $source 'chatbox-blobs'))
    [IO.File]::WriteAllText((Join-Path $source 'config.json'), '{"settings":{"__version":2,"language":"de","theme":0,"defaultPrompt":"mine","showWordCount":false,"favoritedModels":[],"extension":{"webSearch":{"provider":"tavily","tavilyApiKey":"preserve"}},"shortcuts":{"newChat":"custom"},"custom":null},"configVersion":12,"configs":{"uuid":"original"},"chat-sessions-list":[{"id":"chat-1"}],"date":"2026-01-02T03:04:05Z"}', $utf8)
    [IO.File]::WriteAllBytes((Join-Path $source 'IndexedDB\chatboxstore\data.ldb'), [byte[]]@(0,1,2,255))
    [IO.File]::WriteAllText((Join-Path $source 'chatbox-blobs\attachment'), 'attachment-content', $utf8)
    return $source
}
try {
    $fresh = Join-Path $testRoot 'fresh'
    [void][IO.Directory]::CreateDirectory($fresh)
    Invoke-KidProfileMigration $fresh $defaults
    Assert-Test (!(Test-Path (Join-Path $fresh 'KidChat'))) 'Fresh install must not seed a profile.'

    foreach ($name in @('xyz.chatboxapp.app', 'xyz.chatboxapp.ce', 'xyz.chatbox.app', 'xyz.chatbox.ce', 'Chatbox')) {
        $roaming = Join-Path $testRoot $name
        $source = New-TestSource $roaming $name
        $original = [IO.File]::ReadAllText((Join-Path $source 'config.json'))
        Invoke-ChatboxMigration @{ DefaultsPath=$DefaultsPath; RoamingDirectory=$roaming }
        $kid = Join-Path $roaming 'KidChat'
        $configFile = Join-Path $kid 'config.json'
        $result = Read-AdminJson ([IO.File]::ReadAllText($configFile))
        $settings = $result['settings']
        Assert-Test ($settings['language'] -ceq 'de' -and $settings['theme'] -eq 0 -and $settings['showWordCount'] -eq $false -and $settings['defaultPrompt'] -ceq 'mine') 'Existing scalar values were lost.'
        Assert-Test ($settings['favoritedModels'].Count -eq 0 -and $null -eq $settings['custom']) 'Empty array/null changed.'
        Assert-Test ($settings['extension']['webSearch']['tavilyApiKey'] -ceq 'preserve' -and $settings['extension']['webSearch']['queritMaxResults'] -eq $defaults['extension']['webSearch']['queritMaxResults']) 'Nested defaults/credentials incorrect.'
        Assert-Test ($settings['shortcuts']['newChat'] -ceq 'custom' -and $settings['shortcuts']['inputBoxFocus'] -ceq $defaults['shortcuts']['inputBoxFocus']) 'Shortcut defaults incorrect.'
        Assert-Test ($settings['rag']['recallTopK'] -eq $defaults['rag']['recallTopK'] -and $settings['skills']['translationEnabled'] -eq $true -and $settings['extension']['documentParser']['type'] -ceq 'local') 'KidChat feature defaults missing.'
        Assert-Test ($settings['__version'] -eq 2 -and $result['configVersion'] -eq 12 -and $result['configs']['uuid'] -ceq 'original' -and $result['chat-sessions-list'][0]['id'] -ceq 'chat-1' -and $result['date'] -ceq '2026-01-02T03:04:05Z') 'Versions/chat records changed.'
        Assert-Test ([Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $kid 'IndexedDB\chatboxstore\data.ldb'))) -ceq 'AAEC/w==') 'IndexedDB bytes changed.'
        Assert-Test ([IO.File]::ReadAllText((Join-Path $kid 'KID-Chat-Desktop-blobs\attachment')) -ceq 'attachment-content') 'Attachments missing.'
        Assert-Test ([IO.File]::ReadAllText((Join-Path $source 'config.json')) -ceq $original -and (Test-Path (Join-Path $source 'chatbox-blobs\attachment'))) 'Source profile was modified.'
        $accessSection = [Security.AccessControl.AccessControlSections]::Access
        Assert-Test ((Get-Acl $kid).GetSecurityDescriptorSddlForm($accessSection) -ceq (Get-Acl $source).GetSecurityDescriptorSddlForm($accessSection)) 'User access permissions changed.'
        # Admin patch must overwrite migrated values after defaults are filled.
        $patch = Join-Path $testRoot 'admin.json'
        [IO.File]::WriteAllText($patch, '{"format":"kidchat-admin-settings","version":1,"operations":[{"path":["settings","language"],"value":"fr"},{"path":["settings","autoCompaction"],"value":false}]}', $utf8)
        Invoke-AdminSettingsImport @{ JsonPath=$patch; ConfigPath=$configFile; ProcessName='kid-migration-test-no-process' }
        $patched = [IO.File]::ReadAllText($configFile)
        $result = Read-AdminJson $patched
        Assert-Test ($result['settings']['language'] -ceq 'fr' -and $result['settings']['autoCompaction'] -eq $false -and $result['settings']['extension']['webSearch']['tavilyApiKey'] -ceq 'preserve') 'Admin precedence incorrect.'
        Invoke-KidProfileMigration $roaming $defaults
        Assert-Test ([IO.File]::ReadAllText($configFile) -ceq $patched) 'Reinstall reimported Chatbox.'
    }

    $existing = Join-Path $testRoot 'existing-empty'
    [void](New-TestSource $existing)
    [void][IO.Directory]::CreateDirectory((Join-Path $existing 'KidChat'))
    Invoke-KidProfileMigration $existing $defaults
    Assert-Test (@(Get-ChildItem (Join-Path $existing 'KidChat') -Force).Count -eq 0) 'Existing empty KidChat was not preserved.'

    # SYSTEM/all-user discovery is simulated with local profiles; never query
    # or migrate real user profiles during verification.
    $allUserRoaming = Join-Path $testRoot 'all-users'
    [void](New-TestSource $allUserRoaming)
    $discover = ${function:Get-AdminConfigPaths}
    try {
        function Get-AdminConfigPaths($Options) {
            Assert-Test ($Options.AllUsers -eq $true -and $Options.ProfileDirectory -ceq 'KidChat') 'All-user discovery arguments incorrect.'
            Join-Path $allUserRoaming 'KidChat\config.json'
            Join-Path $fresh 'KidChat\config.json'
        }
        Invoke-ChatboxMigration @{ DefaultsPath=$DefaultsPath; AllUsers=$true }
        Assert-Test (Test-Path (Join-Path $allUserRoaming 'KidChat\config.json')) 'All-user profile was not migrated.'
        Assert-Test (!(Test-Path (Join-Path $fresh 'KidChat'))) 'All-user discovery seeded a fresh profile.'
    } finally { ${function:Get-AdminConfigPaths} = $discover }

    $running = Join-Path $testRoot 'running'
    [void](New-TestSource $running)
    $closedCheck = ${function:Assert-ChatboxClosed}
    try {
        function Assert-ChatboxClosed { throw 'Simulated running Chatbox.' }
        Assert-Fails { Invoke-KidProfileMigration $running $defaults }
        Assert-Test (!(Test-Path (Join-Path $running 'KidChat'))) 'Running Chatbox was copied.'
        # An existing KidChat profile skips source/process checks entirely.
        Invoke-KidProfileMigration $existing $defaults
    } finally { ${function:Assert-ChatboxClosed} = $closedCheck }

    $broken = Join-Path $testRoot 'broken'
    $source = New-TestSource $broken
    [IO.File]::WriteAllText((Join-Path $source 'config.json'), '{broken', $utf8)
    Assert-Fails { Invoke-KidProfileMigration $broken $defaults }
    Assert-Test (!(Test-Path (Join-Path $broken 'KidChat'))) 'Malformed config produced a KidChat profile.'

    $locked = Join-Path $testRoot 'locked'
    $source = New-TestSource $locked
    $handle = [IO.File]::Open((Join-Path $source 'IndexedDB\chatboxstore\data.ldb'), 'Open', 'ReadWrite', 'None')
    try { Assert-Fails { Invoke-KidProfileMigration $locked $defaults } } finally { $handle.Dispose() }
    Assert-Test (!(Test-Path (Join-Path $locked 'KidChat')) -and @(Get-ChildItem $locked -Filter 'KidChat.migration-*').Count -eq 0) 'Failed copy left a partial profile.'
    Invoke-KidProfileMigration $locked $defaults
    Assert-Test (Test-Path (Join-Path $locked 'KidChat\config.json')) 'Retry failed.'

    $linked = Join-Path $testRoot 'linked'
    $source = New-TestSource $linked
    $link = Join-Path $source 'junction'
    [void](New-Item -ItemType Junction -Path $link -Target $fresh)
    try {
        Assert-Fails { Invoke-KidProfileMigration $linked $defaults }
        Assert-Test (!(Test-Path (Join-Path $linked 'KidChat'))) 'Junction profile was copied.'
    } finally { Remove-Item -LiteralPath $link -Force }

    $ambiguous = Join-Path $testRoot 'ambiguous'
    [void](New-TestSource $ambiguous 'xyz.chatboxapp.app')
    [void](New-TestSource $ambiguous 'xyz.chatboxapp.ce')
    Assert-Fails { Invoke-KidProfileMigration $ambiguous $defaults }
    Assert-Test (!(Test-Path (Join-Path $ambiguous 'KidChat'))) 'Ambiguous sources were silently chosen.'
    Write-Output 'Chatbox migration PowerShell tests passed.'
} finally {
    $resolvedTestRoot = [IO.Path]::GetFullPath($testRoot)
    $resolvedTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
    if (!$resolvedTestRoot.StartsWith($resolvedTemp, [StringComparison]::OrdinalIgnoreCase) -or (Split-Path $resolvedTestRoot -Leaf) -notlike 'kid-migration-test-*') { throw 'Unsafe test cleanup path.' }
    Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
}
