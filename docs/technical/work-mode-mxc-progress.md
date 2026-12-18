# Windows MXC implementation progress

The first milestone is a usable Windows x64 MXC workspace with the existing
Smart Approval workflows. Completion requires a passing strict source pipeline
for the exact candidate. See [release acceptance](work-mode-release-acceptance.md).

## 2026-12-18

- Reviewed baseline `496c631f`. The helper refuses directory and writable-file
  scopes. Existing native regressions and the late-alias lease check remain open.
  Earlier runtime and approval UI passes establish behavior before the refusal.
- Recorded outstanding engineering, approval, model, deployment and CI work in
  the release acceptance checklist. This checkout has no retained guest reports
  under `test/output` or the handoff files cited by the baseline commit.
- Removed the main-process creation of empty exact-write targets before native
  admission. Capability revalidation remains in place. A refused request now
  leaves a missing approved target absent, with no host retry reference. The
  workspace and exact-file write acceptance cases still require a safe native
  implementation.
- Windows x64 verification on a supported Windows 11 build. The
  existing helper's probe reported ProcessContainer available. Four focused
  Vitest files passed all 80 cases, including the refusal and absent-file
  regression. Another 66 filesystem tool cases passed with the native write
  acceptance case excluded from that focused run. TypeScript passed.
- The existing helper could not report resource identity in the first Windows
  workspace smoke test. The no-restore rebuild initially failed on a missing
  dependency. Locked restore into a repository-local cache and self-contained
  Windows x64 publish then passed. The fresh helper reached native admission in
  the workspace test and returned confinement refusal (exit 125). The test still
  requires workspace write success and denied outside access. Strict Windows
  x64 source QA has yet to pass on this candidate.
- Inspected the public API in the pinned MXC SDK 1.1.0 assembly. Its filesystem
  policy accepts read/write/deny paths and enumeration roots. It exposes no
  handle- or file-ID-based grant for binding that policy to the objects approved
  by the app. Keep the existing refusal until an enforceable filesystem view is
  available and passes the active tests.
- Indexed the progress guide and remembered approvals. `git diff --check`
  passed. The documentation checker went from 16 to 15 existing findings.

### Projected File System experiment

- Added a standalone [projected workspace probe](../../test/native/projected-workspace/Program.cs).
  It creates an empty disposable NTFS view, registers synchronous Windows
  Projected File System (ProjFS) callbacks, and tests ordinary I/O from a child
  process. On the test machine, write, read, listing, atomic replacement and
  deletion worked. The provider blocked hard-link creation inside the fixture
  and denied an inbound rename. In a separate test, MXC ProcessContainer
  successfully wrote a relative file with the projected directory as its cwd.
  The first in-provider link check was inconclusive because the provider's own
  operation did not receive the expected callback. The repeatable check launches
  a separate process and verifies the provider actually returned the denial.
- The probe uses `PrjFlt` and an NTFS temporary directory. Its source checkout
  can reside on ReFS. It runs with the existing Windows features and managed policy.
- Reviewed the [MXC 1.2.0 .NET types](https://github.com/microsoft/mxc/blob/v1.2.0/docs/api-reference/dotnet/v1/types.md).
  Its public filesystem grants still use paths. The probe uses the repository's
  pinned SDK 1.1.0.
- Ran `dotnet run --project test/native/projected-workspace/KidChat.ProjectedWorkspace.Tests.csproj -c Release --no-restore`
  after restoring into the repository-local NuGet cache. Both parts passed.
  This is feasibility evidence for the kernel projection and MXC admission.
  The application still uses the existing scope lease and refuses directory and
  writable-file grants.

See Microsoft's [notification callback](https://learn.microsoft.com/windows/win32/api/projectedfslib/nc-projectedfslib-prj_notification_cb)
and [rename and hard-link notification contracts](https://learn.microsoft.com/windows/win32/api/projectedfslib/ne-projectedfslib-prj_notification).

### End-to-end project file edit

- The [project file edit probe](../../test/native/projected-workspace/ProjectFileEdit.cs)
  stages one approved existing file from a native handle that verifies local
  ancestors and file identity. The MXC workload reads the staged contents and
  writes through a relative path. The original project is outside the granted
  view and is read and written by the probe's host process.
- After MXC completes, write-back compares both the original file identity
  and bytes using the same handle it writes through. The probe passed on
  Windows x64 for an approved update, an unchanged unapproved sibling, refusal
  after a user content edit, and refusal after the original was replaced with a
  different object containing identical bytes. The displaced file also kept
  its contents.
- The prototype supports in-place edits of one existing file up to 64 KiB in
  an owned fixture. The host holds the staged file open throughout the command.
  The destination write is in-place with best-effort restoration on an I/O
  failure. Atomic, crash-safe write-back, staged replacements, new files, and
  provider lifetime still need implementation and qualification before app
  integration. The app launch path continues to refuse directory and writable
  scopes.
- Verification passed with `dotnet run --project test/native/projected-workspace/KidChat.ProjectedWorkspace.Tests.csproj -c Release --no-restore`.
  The Windows x64 runner build passed with zero warnings or errors. The strict
  Windows x64 reports below predate this probe and remain the application QA record.

### Strict Windows x64 source QA

- Frozen source SHA-256 `423643398e8674c1f88dc5b44b582e6eeded6e63324c2b3f8e37353cfa8dc0d6`.
  Used the native-build, native, Python, and isolated UI requirements with an
  installed Program Files Python. The first run exited 1 and is retained under
  `test/output/sandbox-validation/KidChatSandbox-2026-12-18T09-18-17-458Z-27452/`.
  Windows profile access was denied in the command sandbox, and the isolated
  Electron GPU process exited before CDP startup completed. These failures
  confounded the strict qualification in addition to the open MXC refusal.
- The retry outside the command sandbox completed with exit 1 for the same
  source snapshot. Its local report is retained at
  `test/output/sandbox-validation/KidChatSandbox-2026-12-18T09-23-07-265Z-21648/report.md`.
  Helper SHA-256 `d4c990476f93472eff47a9c980baa97ba24bb2707ae7c9eb6f5580b891d27086`.
  The native build, runner contracts and native policy checks passed. Regression
  had 956 passes, one failed MXC exact-file write, and 14 skips. Both Legacy
  scripted workflows passed. MXC refused the ordinary workspace workload, the
  identity lease suite still failed its late-alias check, and the isolated UI
  verified Deny but timed out waiting for the file after Allow Once. Native,
  Python and the exact-source release gate all rejected the candidate.

### Write-back interruption and workspace lifetime

- The probe flushes a recovery record with the destination identity and both
  versions before modifying the approved file. A separate process exited
  before the destination write and again after flushing it. Both records
  survived, and the observed destination contents matched each checkpoint.
  This preserves the evidence needed for reconciliation. A power loss,
  automated recovery, and atomic replacement remain unqualified.
- The same projected workspace probe passed MXC cancellation and timeout with
  a real child process. The child exited before the provider was released.
  The separate provider-stop check returned exit 1. An already-running MXC
  command could still read an owned, fully materialized fixture after the
  provider stopped. The projection cannot serve as the only enforcement layer
  when its provider fails.
- A two-volume probe ran the edit and write-back without a projection provider.
  Windows refused a cross-volume hard link between the owned fixtures, and
  MXC edited the working copy. Distinct local volumes were verified by native
  identity. The host test volumes are shared with other data, so this only
  establishes the volume boundary and the edit flow.
- The dedicated-volume script passed in a disposable Windows x64 guest on a newly created NTFS
  VHDX. The earlier guest attempt exposed a .NET drive-root directory creation
  error. The corrected source was staged in a new run and passed the edit,
  cross-volume link refusal, write-back, and VHDX cleanup. Evidence is retained
  in `test/output/windows-qa/KidChatSandbox-dedicated-volume-20261218-retry/`.
- Extended the volume probe to use PowerShell, standalone Node, and installed
  Python with private TEMP shared across three MXC invocations. The headless
  recovery-guest run passed the basic volume checks but Windows PowerShell
  exited with `0xC0000142` during startup. The same failure occurred after
  matching the Windows environment and drive enumeration normally supplied by
  the application. The interactive retry used the same source snapshot and
  exited 0. All three runtimes shared the same private TEMP file, and the Node
  and Python child processes completed. The temporary VHDX detached and the
  owned scheduled task was removed. The log and exit receipt are retained in
  `test/output/windows-qa/KidChatSandbox-dedicated-volume-runtimes-20261218-bootstrap/`.

### Next implementation and qualification

1. Integrate dedicated app-owned workspace volumes into the managed Windows
   installation and MXC command path. The guest probe provisions a temporary
   VHDX with an elevated QA task. Normal application commands need a trusted
   provisioner that owns volume identity and lifecycle without a per-command
   admin prompt. Bind backing reads to validated local file handles and keep the
   volume attached until every workload descendant has stopped. The probe
   establishes relative paths and stable TEMP. Raw commands that name an
   original workspace by absolute path still need a compatible mapping or a
   documented approval and path behavior.
2. Implement approved write-back to the original project and exact approved
   files, including creation, atomic replacement and concurrent user edits.
   Verify that approved data persists across commands and that copy-back
   cannot change a different object or unapproved sibling. Preserve the original
   project path consistently in tool receipts.
3. Verify the integrated volume and project behavior on clean supported Windows
   installations with NTFS and ReFS. Run the existing native confinement,
   bundled Electron runtime, Python and interactive approval UI suites on the
   exact candidate. The [Windows QA runbook](../../scripts/windows-qa/README.md)
   describes staging, execution and evidence collection.

### Approval validation and handoff review

- Added strict request schemas for sandbox IPC and limited handlers to the app
  window's main frame on its expected renderer document. A command's file
  approvals are checked as a batch before consumption. A foreign or duplicate
  token cannot consume the other grants, and an accepted batch remains one-use.
- Bound the dedicated-volume probe's directories to native handles through the
  workload. The probe checks distinct native volume serials and verifies that
  a workspace rename is refused while the lease is held. The mounted volume
  remains an isolated QA fixture. Managed provisioning and the app launch path
  remain open.
- Reviewed the release handoff and carried its open platform, package, update,
  owned-process cleanup, and exact-byte acceptance work into the release checklist.
  Earlier unsigned QA artifacts remain evidence for refusal testing only.
- TypeScript and the focused test suite passed with 91 tests passed and one
  existing skip. The interactive Windows x64 guest passed the dedicated-volume
  runtime checks and `ui.mjs --ipc-only`. The IPC smoke verified initialization,
  status, cancellation, reset, and malformed request refusal in Electron after
  building the native helper. Complete application qualification remains open.
