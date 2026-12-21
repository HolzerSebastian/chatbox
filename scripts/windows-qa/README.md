# Disposable Windows build and test orchestration

Codex stays on the host. The host working tree is the source of truth, including
uncommitted and untracked source changes. These scripts use PowerShell Direct
and `Copy-Item -ToSession/-FromSession`; no network filesystem is mounted.
They never operate the host application, restore checkpoints, publish or deploy.

## Recreate the environment

1. Enable Hyper-V on another Windows computer and provision a dedicated Windows
   11 Pro x64 VM with a locally chosen name, local NTFS storage and sufficient
   disk space. Update to an MXC-supported build; the native helper probe is still
   authoritative. ARM64 requires an actual separate ARM64 guest/machine.
2. Create a guest administrator account with a locally chosen username. Install Visual Studio 2022
   Build Tools with `Microsoft.VisualStudio.Component.VC.Tools.x86.x64` and the
   Windows SDK. Verify the selected guest has this component.
3. On the host, save a prompted credential as encrypted CLIXML:

   ```powershell
   $qaGuestUser = 'YOUR_GUEST_USER'
   $credentialDirectory = Join-Path $env:LOCALAPPDATA 'SandboxQa'
   New-Item -ItemType Directory -Path $credentialDirectory -Force | Out-Null
   Get-Credential -UserName $qaGuestUser | Export-Clixml (Join-Path $credentialDirectory 'credentials.xml')
   ```

   Windows DPAPI binds this file to the host user/computer. Recreate it on another
   computer; never commit it, print the credential object or extract its password.
4. Inspect first. Separately authorize guest dependency installation and creation
   of a baseline checkpoint. The pinned setup uses Node 22.14.0 alongside the
   existing Node, pnpm 10.33.0, .NET SDK 10.0.101, PowerShell 7.6.10 and Python
   3.12.1. It verifies installer Authenticode signatures/publishers and the Node
   archive against the official SHA-256 manifest. It makes no trust-store or
   execution-policy changes and does not update/restart Windows. Installer logs
   and signer/hash evidence stay beneath the guest toolchains directory.
5. Log in to an interactive guest account for UI QA. PowerShell Direct alone is
   not an interactive desktop. `TestUi -InteractiveUser <guest-user>` requires an
   active session for the explicitly selected dedicated QA account. A temporary limited interactive task launches
   only the owned Electron harness, never the host application.

The supplied untracked `scripts/setup-build-environment.ps1` is preserved. It
uses floating LTS versions and is not the pinned repository qualification setup.

## Commands from the host repository

```powershell
# Keep actual connection values in private local configuration, never in Git.
$qaGuestUser = 'YOUR_GUEST_USER'
$qaConnection = @{ VMName = 'YOUR_DISPOSABLE_VM'; CredentialPath = (Join-Path $env:LOCALAPPDATA 'SandboxQa\credentials.xml'); CheckpointName = 'QA-Baseline'; GuestRoot = 'C:\SandboxQa' }
# Read-only guest probe; reports are written only to host test/output/windows-qa.
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action Inspect

# Only after separate authorization. Creates, never restores, a checkpoint.
./scripts/windows-qa/Install-WindowsQaDependencies.ps1 @qaConnection -AuthorizeInstallation -CreateCheckpoint

# Separately authorized selected OS update and guest restart, never host restart.
./scripts/windows-qa/Update-WindowsQaGuest.ps1 @qaConnection -AuthorizeUpdate -RestartIfRequired

# If Windows Update cannot retrieve that exact revision, the reviewed Catalog
# route verifies the matching 26H2/x64 package's full signature and hashes.
./scripts/windows-qa/Install-CatalogWindowsQaUpdate.ps1 @qaConnection -AuthorizeUpdate -RestartIfRequired

# Stage current bytes, including uncommitted changes; returns an owned RunId.
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action Stage
$qaRun = 'KidChatSandbox-<returned-id>'

# Required dependency downloads are separately authorized on the disposable VM.
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action Dependencies -RunId $qaRun -AllowDependencyInstall
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action NativeBuild -RunId $qaRun -AllowDependencyInstall
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action Contracts -RunId $qaRun
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action Build -RunId $qaRun -AllowDependencyInstall
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action Test -RunId $qaRun

# Asynchronous full native/Python/UI pipeline in a logged-in guest session.
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action TestUi -RunId $qaRun -InteractiveUser $qaGuestUser

# Use fresh runs to retain independent UI reports for the compatibility backend.
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action TestLegacyManual -RunId $qaRun -InteractiveUser $qaGuestUser

# After completion, collect failures and successes and verify transferred hashes.
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action Collect -RunId $qaRun
```

`VMName`, `CredentialPath`, `CheckpointName`, `GuestRoot`, `Architecture` and
`InteractiveUser` are configurable. Use a fresh run for new source bytes. Stage
requires an explicit `VMName`; UI QA also requires an explicit `InteractiveUser`.
Keep actual connection values and inventories private. Local `*.local.psd1`
connection files and `credentials*.xml` under this directory are Git-ignored;
prefer storing encrypted credentials outside the repository.
Stage excludes credentials, environment files, Git metadata and generated dependencies.
It rejects reparse points/submodule directories rather than following them.
Every included source file is hashed before transfer and verified after transfer.
Git in the guest uses a **synthetic transport commit**, not the host commit; the
retained source manifest explicitly maps its bytes to host HEAD and status.
The existing source gate uses that guest candidate manifest without pretending
that the transport commit is a merge candidate. No host index/commit is changed.

Inspect logs at `test/output/windows-qa/<RunId>/`. `inventory.json` records
dependency, OS, CPU, disk and session prerequisites. `host.json` records VM and
checkpoint availability. `source-manifest.json` retains host source identity;
`guest-results/` retains source pipelines, build logs, helper bytes and package
artifacts. Collection runs under guest PowerShell 7, transfers a ZIP over
PowerShell Direct and verifies both archive and per-file hashes. This avoids
Windows PowerShell 5's recursive-copy path limits; earlier failed copies are
preserved. Owned UI profiles use the shorter guest-local `<run>/ui` path because
Chromium LevelDB also rejects long paths. `artifact-hashes.json` is checked after transfer. Failed preparation
remains evidence; a failure is never retried through Legacy or host execution.

`Test` is deliberately headless evidence only. `TestUi` runs the complete strict
pipeline and source gate; Python remains mandatory. A missing prerequisite is
not a containment pass. Query the owned scheduled task inside the guest for
progress; collect only after it stops. Collection removes only a matching owned
task and retains guest-local fixtures/evidence. It never kills unrelated apps.

`TestLegacyManual` starts with MXC available and administrator switching
enabled, selects Legacy Windows in the application, and reads the saved
selection after restart. `TestLegacyAdmin` expects a real administrator policy
that selects Legacy and disables switching. `TestLegacyFallback` expects a real
automatic fallback and records its visible reason. The harness does not change
machine policy on its own. Run these separately with `Collect` on each staged
run. The fallback environment is pending.

For the single-file MXC milestone, prepare the staged run's locked dependencies
and native helper, then provision the volume service from the matching helper
under protected guest-local Program Files. Install the service only on the
authorized disposable guest. Use `TestMxcProjectEdit -InteractiveUser <guest-user>`
to check actual approval clicks, the backend receipt, path compatibility,
concurrent edits and cancellation. Use
`test/native/projected-workspace/Test-ManagedWorkspaceVolume.ps1` in the same
limited interactive desktop for the descendant cancellation check. Keep the
service and runner hashes together with the source manifest and receipts.

Current confinement remediation refuses ordinary native directory and writable-file scopes before
execution until an enforceable filesystem view is implemented. Exact-file
identity/handle checks are tested separately by `NativeBuild` and are mandatory
in the full source pipeline. Active MXC runtime/confinement tests remain release
blockers; their expected successful directory workloads are not skipped or
relabeled as passes because refusal now prevents execution.

The native lease's extra late-alias assertion is also still failing and is
retained as failure evidence. File data/no-delete handles stop tested replacement
and writes but do not prevent adding another name. No passing release candidate
is inferred from the remaining identity checks. Filesystem policy refusal has an
explicit error code and cannot issue a host retry reference; Python policy
refusal is separate from a missing or runtime-blocked interpreter.

## Package and release boundaries

`Package` requires successful strict native/Python/UI qualification, a frozen
candidate, a legitimate `custom_win_sign.js`, a reviewed `UpdateChannel` and
`-AllowPackageDependencyInstall`. It invokes only explicit Windows/current CPU
`electron-builder ... --publish never`. `beforePack` still always deletes and
reinstalls staged app dependencies with `npm ci`; runtime dependency and version
verifiers remain enforced. `release/app` is a real pnpm workspace importer so
the version verifier and electron-builder collector see its locked dependency
tree. The effective root npm registry is retained. The producer loads the base
config with electron-builder, replaces NSIS targets with the requested architecture
and emits a complete configuration with further inheritance disabled. CLI flags
and layered overrides retain/concatenate inherited architecture arrays. Contracts
verify the generated configuration through electron-builder's actual loader.
Do not use `electron:publish-*` or `package:all`.
Signing/feed ownership must be resolved before invoking this action.

The user separately authorized an **unqualified negative-test** unsigned QA
installer despite the retained confinement/functional failures. For that purpose
only, `-UnsignedQa` accepts a completed failed full pipeline and a passed
typecheck/build, verifies the frozen source and records `releaseQualified=false`.
It uses `xyz.kidchat.qa` / `KID-Chat-QA`, embedded update-disable metadata, no
signing and `--publish never`. Normal release gates remain strict.

```powershell
# Only with the separately authorized negative-test purpose/dependency install.
./scripts/windows-qa/Invoke-WindowsQa.ps1 @qaConnection -Action Package -RunId $qaRun `
  -UnsignedQa -AllowPackageDependencyInstall -UpdateChannel qa
```

Installer deployment, policy/ACL/trust changes and installed UI persistence are
separate authorized disposable-environment work, not implemented release passes
by this orchestration. No qualified package currently exists for release acceptance. Windows
ARM64, both macOS targets (including notarization) and both Linux desktop targets
still need actual native environments and their platform-specific harnesses.
WSL does not qualify them. See
[release acceptance](../../docs/technical/work-mode-release-acceptance.md).

The intended merge target remains `kid/main`. Reverify it and target changes
before later merge preparation. User acceptance and subsequent authorization are
required before any merge, publish or deployment.
