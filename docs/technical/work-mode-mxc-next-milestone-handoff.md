# Smarter Approval handoff for a new chat

Copy the prompt below into a Codex chat opened in this repository.

## Prompt

Continue Smarter Approval on `kid/feature/SmarterApproval`. Implement the first
managed MXC milestone and verify it through the normal desktop app on the
disposable Windows x64 QA guest. The milestone is complete when a user can
approve a PowerShell command that edits an existing project-relative file and
the app safely writes the edit back to the original project.

### Establish the baseline

- Follow the active AGENTS.md instructions. Check the branch, recent commits,
  working tree, and index. Preserve existing staged and unstaged work.
- Read the [MXC progress log](work-mode-mxc-progress.md),
  [release checklist](work-mode-release-acceptance.md),
  [security guide](work-mode-security.md),
  [Windows QA runbook](../../scripts/windows-qa/README.md), and
  [validation runbook](../../scripts/sandbox-validation/README.md).
- Verify storage locality before accessing it. Use the approved disposable
  Windows x64 guest and an isolated app profile for native and interactive QA.
  On the configured machine, look for the ignored
  `scripts/windows-qa/connection.local.psd1`. Keep connection values,
  credentials, machine names, and private logs out of tracked files.
- Match retained QA reports to the staged source and helper hashes before
  relying on them. The VHDX probe verified relative writes, denial at the
  original absolute path, new-file publication, staged replacement,
  concurrent edit preservation, and journal recovery. The strict app suite
  failed because the normal MXC path still refuses ordinary workspace and
  writable-file grants. Manual and administrator-locked Legacy passed
  independently. A real automatic-fallback environment is still pending.

### Implement the milestone

- The managed installer sets up the trusted provisioning component. The app
  creates an NTFS data VHDX locally as needed. The installer ships without a
  VM, guest OS, or prebuilt disk image. The disposable VM is for QA.
- Trace the normal entry points in `assets/installer.nsh`,
  `src/main/sandbox/manager.ts`, `src/main/sandbox/mxc.ts`, and
  `native/mxc-runner/Program.cs`. Review the dedicated-volume probe in
  `test/native/projected-workspace/` for the verified file and volume
  operations. Its elevated QA task is a test fixture.
- Use a narrowly scoped trusted provisioner that does not need a per-command
  admin prompt. Keep workload execution under the existing user and MXC
  boundary. Limit privileged operations to app-owned volume provisioning and
  cleanup. Renderer and workload inputs must never authorize arbitrary
  privileged commands, host paths, or disks. Validate local volume identity
  and isolation before admitting the workload.
- Bind staged data and write-back to the exact project and file approved by
  the app. For this first slice, use one existing regular file. Revalidate the
  approved destination before writing and preserve concurrent edits. Keep the
  volume attached until the workload and its descendants exit. Handle failure
  and cancellation without applying an unverified write-back.
- The user approved a different absolute path inside MXC. Keep project-relative
  paths working and keep the original project path in app receipts. Display a
  compatibility notice that explains why the original absolute path cannot
  reach the staged copy. Avoid rewriting arbitrary command text.
- Keep filesystem-policy refusal fail-closed. Admission failure for an
  individual workload must never trigger a Legacy or host retry. Preserve the
  separate automatic Legacy fallback for actual MXC unavailability. Keep the
  existing confinement and identity regressions active.

### Verify and record the result

1. Use the normal app and real approval UI in the isolated guest profile. Run
   a PowerShell command that uses a relative path to read and edit an approved
   disposable project file. Verify the exact resulting bytes on the original
   project and confirm that an unapproved sibling stays unchanged.
2. Inspect the receipt for the actual MXC backend and original project path.
   Verify the user-visible path notice and check original-absolute-path denial.
   Exercise a conflicting destination edit and cancellation. Verify the
   approved destination is preserved when write-back is refused, descendants
   stop before cleanup, and the refusal produces no backend or host retry.
3. Run focused implementation tests. Retain the staged source manifest,
   native helper hashes, receipts, and failed runs in ignored QA output. Update
   the [progress log](work-mode-mxc-progress.md) and
   [release checklist](work-mode-release-acceptance.md). Report any concrete
   blocker with the evidence needed to resolve it.

After this milestone, finish directory and exact-file grants, creation and
replacement, interruption recovery, and stable session TEMP. Full Windows x64
qualification then uses the frozen source and helper candidate:

```powershell
node scripts/sandbox-validation/run.mjs --suite all --build-native --ui --require-native --require-python
```

Keep automatic Legacy fallback, other native platforms, signing, updates, and
exact-byte release acceptance as independent gates. This handoff covers
implementation and disposable QA. Merge, publication, and production deployment
require their own authorization.
