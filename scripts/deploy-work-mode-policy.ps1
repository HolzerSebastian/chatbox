param([Parameter(Mandatory)][string]$PolicyFile)
$ErrorActionPreference = 'Stop'
# Intended for NinjaOne running as SYSTEM/administrator. Never invoked by the agent or application.
$mxcIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$mxcPrincipal = [Security.Principal.WindowsPrincipal]::new($mxcIdentity)
if (-not $mxcPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run policy deployment as an administrator or SYSTEM.' }
$policyContent = Get-Content -Raw -LiteralPath $PolicyFile
$policyObject = $policyContent | ConvertFrom-Json
if ($policyObject.version -ne 1) { throw 'Unsupported managed Work Mode policy version.' }
$policyDirectory = Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'KID-Chat-Desktop'
if ((Test-Path -LiteralPath $policyDirectory) -and ((Get-Item -LiteralPath $policyDirectory).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Policy directory must not be a reparse point.' }
New-Item -ItemType Directory -Path $policyDirectory -Force | Out-Null
& icacls.exe $policyDirectory /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' /setowner '*S-1-5-32-544' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Failed to protect managed policy directory.' }
$policyTarget = Join-Path $policyDirectory 'policy.json'
if ((Test-Path -LiteralPath $policyTarget) -and ((Get-Item -LiteralPath $policyTarget).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Policy file must not be a reparse point.' }
[IO.File]::WriteAllText($policyTarget, $policyContent, [Text.UTF8Encoding]::new($false))
& icacls.exe $policyTarget /inheritance:r /grant:r '*S-1-5-18:F' '*S-1-5-32-544:F' '*S-1-5-32-545:R' /setowner '*S-1-5-32-544' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Failed to protect managed policy file.' }
