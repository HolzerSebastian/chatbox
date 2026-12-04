param([ValidateSet('x64', 'arm64')][string]$Architecture = 'x64')
$ErrorActionPreference = 'Stop'
$mxcProject = Join-Path $PSScriptRoot '../native/mxc-runner/KidChat.MxcRunner.csproj'
# The project and lockfile include both supported RIDs. Do not override that list
# during locked restore; select the requested architecture only for publish.
& dotnet restore $mxcProject --locked-mode
if ($LASTEXITCODE -ne 0) { throw 'Locked MXC dependency restore failed.' }
& dotnet publish $mxcProject -c Release -r "win-$Architecture" --self-contained true --nologo --no-restore
if ($LASTEXITCODE -ne 0) { throw 'MXC build failed. Do not package an incomplete native runner.' }
