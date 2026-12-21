# Smarter Approval handoff for a new Codex chat

Copy everything under **Prompt** into a new Codex chat opened in this repository.

## Prompt

Continue Smarter Approval on `kid/feature/SmarterApproval`. Implement the next
managed Windows MXC milestone through the normal desktop app. Users must be able
to work with approved files of any size the supported local filesystem and
available storage can accommodate. Remove the 64 KiB application limit on both
input and output, and remove the fixed 128 MiB staging volume as a workload
ceiling. Complete scoped file and directory grants, file creation and replacement,
interrupted write-back recovery, and stable private TEMP across commands in the
same session.

### Establish the baseline

- Follow active AGENTS.md instructions. Check the branch, recent commits,
  working tree, and index. Preserve existing staged and unstaged work.
- Read the [MXC progress log](work-mode-mxc-progress.md),
  [release checklist](work-mode-release-acceptance.md),
  [security guide](work-mode-security.md),
  [Windows QA runbook](../../scripts/windows-qa/README.md), and
  [validation runbook](../../scripts/sandbox-validation/README.md).
- Commit `87d5aecc` completed the first managed milestone. The normal
  PowerShell approval UI can stage and edit one existing project file, preserve
  a concurrent edit, deny the original absolute path, and discard a cancelled
  edit. Use the retained `KidChatSandbox-20261218T125900-mxc4` evidence after
  matching it to the source manifest and native helper hashes. The strict
  source gate for general MXC workspace operations is still open.
- Start with `native/mxc-runner/StagedProjectEdit.cs`,
  `WorkspaceVolumeService.cs`, `ConfinementScopeLease.cs`, `Program.cs`,
  `src/main/sandbox/manager.ts`, `command-identity.ts`, and `mxc.ts`.
  Review `test/native/projected-workspace/` and the existing approval UI
  scenarios in `scripts/sandbox-validation/ui.mjs`.
- Verify storage locality before accessing it. Use the approved disposable
  Windows x64 guest and an isolated app profile. If available, use the ignored
  `scripts/windows-qa/connection.local.psd1`. Keep connection details,
  credentials, machine names, and private reports in ignored QA output.

### Implement

- Replace whole-file buffering with bounded streaming for staging, change
  detection, write-back, and recovery. Use 64-bit file sizes, offsets, and
  capacity calculations end to end. Store recovery payloads as streamed data
  with small metadata records. Avoid carrying file contents through JSON, IPC,
  or receipts. Keep memory use independent of file size.
- Size staging for the approved input and support output that grows while the
  workload runs, including newly created files. Account for usable space on the
  host staging disk and the destination and recovery volumes, including
  temporary copies. Handle space exhaustion before or during staging, execution,
  or publication without damaging the original or losing required recovery
  data. Show a clear capacity error. The filesystem and available storage set
  the size limit. Avoid adding a fixed per-file or per-workspace application cap.
- Keep the privileged service limited to app-owned volume provisioning and
  cleanup. Any sizing or growth request must be interpreted and validated by
  the service against the owned volume and real capacity. Renderer and
  workload inputs must never authorize elevated commands, host paths, or disks.
  Keep workload execution under the existing user inside MXC with no per-command
  elevation prompt. Validate the local volume identity and isolation before
  admission and after any operation that can change the mount.
- Support approved directory and exact-file read/write scopes. Bind staging
  and write-back to the approved project, file, and parent identities. Recheck
  identity and contents at publication and preserve concurrent edits. A
  concurrent creation at an approved new destination must be preserved. Stage
  and publish replacements without exposing partial data. Keep unapproved
  resources outside the workload's view and protected from write-back.
- Make interruption recovery durable and repeatable. Cover interruptions
  before, during, and after publication. Preserve later user edits and report
  unresolved conflicts for review. If several files are involved, define what
  happens when only some were published and expose that outcome in the receipt.
  Keep a workspace volume attached until its workload and descendants exit.
  Give each session private TEMP that survives successive invocations and is
  cleaned up when the session ends safely.
- Keep project-relative paths working without rewriting command text. Keep the
  original project path in receipts, show the existing compatibility notice,
  and deny access through the original absolute project path. Filesystem
  refusals must never authorize a host or Legacy retry. Preserve the separate
  automatic Legacy fallback for genuine MXC unavailability and keep the existing
  confinement and identity regressions active.

### Verify and record

1. Use real approval clicks in the normal desktop app on the disposable
   Windows x64 guest. Verify edits, creation, replacement, directory grants,
   exact-file grants, stable session TEMP, the path notice, and original
   absolute-path denial. Check exact bytes with streaming hashes, unchanged
   unapproved siblings, and the actual backend and original project path in
   receipts.
2. Exercise input and output above 64 KiB, a materialized file above the old
   128 MiB volume ceiling, and output that grows beyond its input size. Exercise
   64-bit offsets above 4 GiB on the disposable guest and run a full streaming
   round trip above 4 GiB where guest storage permits. Record fixture sizes and
   memory use. Report any storage prerequisite that prevents a case from
   running, and distinguish sparse-offset checks from full transfers.
3. Simulate capacity exhaustion in an owned, bounded fixture. Exercise
   cancellation with descendants, destination conflicts, and interruptions
   during large-file write-back. Verify preserved original or concurrent data,
   correct recovery and cleanup, and the absence of a fallback retry. Exercise
   local NTFS and ReFS project fixtures as called for by the release checklist.
4. Run focused implementation tests and then run this strict suite on the
   frozen Windows x64 source and helper candidate.

   ```powershell
   node scripts/sandbox-validation/run.mjs --suite all --build-native --ui --require-native --require-python
   ```

5. Retain passing and failing reports, source and helper hashes, and receipts
   in ignored QA output. Update the progress log and release checklist. Report
   any remaining blocker with concrete reproduction evidence.

Real automatic Legacy fallback, other native platforms, signed installer
qualification, updates, and exact-byte release acceptance have independent
gates. This handoff authorizes implementation and disposable QA. Merge,
publication, and production deployment require their own authorization.
