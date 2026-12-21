# Work Mode release candidate and manual acceptance

> Last updated: 2026-12

Release scope confirmed by the user on 2026-12-06: **Windows, macOS and Linux,
each on x64 and ARM64**.
Only Windows/x64 has actual source execution evidence. Compilation of ARM64
helpers is not ARM64 execution qualification. A dedicated Windows/x64 Hyper-V
builder is now connected; no qualified package or signing identity is available.
The remaining packaging/deployment prerequisites are listed below. Do not merge,
publish or deploy this source candidate.

| Required release target | Current qualification |
| --- | --- |
| Windows/x64 | Thirteen focused desktop cases passed across managed PowerShell, direct bundled Node and outside-project exact-file approvals. Both independent Legacy selection runs passed. General MXC admission, confinement and the strict source gate remain open. Packaged installation qualification remains open. |
| Windows/ARM64 | Helpers were cross-built previously; actual ARM64 execution, policy/UI and package deployment unqualified. |
| macOS/x64 | Actual enforcement/runtime/UI/signing/notarization/package deployment unqualified. |
| macOS/ARM64 | Actual enforcement/runtime/UI/signing/notarization/package deployment unqualified. |
| Linux/x64 | Actual enforcement/runtime/UI/package deployment unqualified. |
| Linux/ARM64 | Actual enforcement/runtime/UI/package deployment unqualified. |

## Blocking findings and release todo

Use this checklist to track qualification of the Smarter Approval branch. Record
the source commit, platform, commands and outcome for each verification round in
[Windows MXC implementation progress](work-mode-mxc-progress.md).

- [x] Qualify the managed single-file PowerShell milestone in the Windows x64
  desktop UI. Verify the exact original bytes, unchanged sibling, MXC receipt,
  relative-path notice, original-absolute-path denial, concurrent edit and
  cancellation. A separate native fixture passed its write-back and real child
  cancellation cases. The NSIS macros installed and removed the matching
  service in a disposable fixture. The signed all-users package lifecycle
  remains part of release qualification.
- [x] Remove the 64 KiB input/output limit and fixed 128 MiB staging ceiling
  for the managed PowerShell path. Desktop QA verified a materialized
  140 MiB input with a larger output. The guest native fixture verified
  a full transfer above 4 GiB, 64-bit offsets, a bounded capacity
  refusal, and recovery after interruption during a large write-back.
  Publication and recovery passed NTFS and ReFS fixture checks. Usable
  storage and the filesystem and VHDX format govern capacity.
  See the [next-milestone handoff](work-mode-mxc-next-milestone-handoff.md).
- [x] Qualify the managed in-project PowerShell path with real desktop clicks
  for exact-file edits, directory-granted creation, replacement, path
  compatibility, concurrent edits, cancellation, and private session TEMP.
  The focused run passed all eight cases and recorded the original working
  directory, MXC backend and write-back counts.
- [ ] Restore ordinary Windows MXC workspace reads and writes with enforceable
  filesystem confinement. Approved unclassified PowerShell now stages the
  reviewed workspace and passed a real desktop read and write-back case.
  Focused desktop QA passed direct bundled Node relative I/O with shared TEMP
  and approved outside-project exact-file creation, replacement and read.
  The latest strict run returned 19 MXC passes and 19 failures. The mixed
  workflow stopped when staged PowerShell could not resolve its child executable.
  Pass the existing native confinement cases, including the late exact-file
  alias assertion, then pass strict Windows x64 source QA with PowerShell,
  bundled Node, installed Python and the isolated approval UI. A real-click
  Python probe passed in MXC with explicit process creation and wait. The
  standard PowerShell invocation still returns without the expected output
  or file effect, and the strict Python gate remains open.
- [x] Validate `sandbox:*` request shapes at runtime, authenticate the app's
  main frame and document, and check every token's binding before consuming a batch.
- [x] Apply the main-frame and application-document guard to host execution
  and deletion. Bind artifact reads, previews and exports to the chat ID.
  Revoke outstanding chat-bound grants on reset. Test replay between host,
  file, URL and deletion capabilities.
- [ ] Qualify Windows handle-bound deletion through interactive approval.
  Windows x64 guest testing has verified native review, changed-tree refusal,
  exact-file and recursive deletion, and preservation of an unapproved sibling.
  The manual Legacy Windows UI run passed both fresh exact-file deletion cases.
  Handle-bound deletion on macOS and Linux remains open.
- [ ] Qualify Legacy Windows independently. Cover manual selection and
  administrator-locked selection on a supported Windows guest, with
  `executionMode: legacy` and `sandboxed: false` in the runtime receipts.
  Manual selection passed 26 real UI cases, including saved selection across
  restart. Administrator-locked selection passed 29 real UI cases, including
  all three child exit-code checks and owned-process cancellation.
  Automatic fallback is deferred pending a separate disposable unsupported
  Windows build or per-user installation.
- [ ] Qualify real managed-policy transitions, revocation and restart
  persistence, and enterprise DNS/proxy/TLS in disposable installations.
- [ ] Review the outstanding Fast Model classification finding and qualify live
  unnecessary-prompt and corrective-retry rates beyond the bounded Sol/Luna sample.
- [ ] Resolve signing, publisher and update feed configuration, Windows ARM64
  installer prerequisites, and macOS notarization. Qualify signed installations,
  upgrades, repairs and updates on Windows, macOS and Linux for x64 and ARM64.
- [ ] Provision the ephemeral Windows MXC runner, require the source check on
  `kid/main`, add native platform and package gates, and resolve or explicitly
  review the remaining documentation checks.
- [ ] Qualify process termination, cleanup, and timeout enforcement on each target.
  Freeze source, helper, and installer hashes together with the corresponding
  platform reports. Record exact-byte user acceptance and release authorization
  before merge, publication, or deployment.

### Connected disposable builder follow-up

The disposable Windows workflow uses PowerShell Direct, guest-local NTFS storage
and an explicitly selected logged-in guest account for UI QA. Verify dependencies
against repository requirements, operating-system support with the actual native
probe, and desktop connectivity before testing. Keep machine/account names,
checkpoint identifiers and device inventories in private ignored QA evidence,
not repository documentation.

Guest dependency preparation, checkpoint creation, operating-system updates and
required restarts need separately scoped authorization. Never restore a checkpoint
without approval if it can discard work. No host installation, policy, ACL, trust
change or host app operation is part of this workflow.

Reusable scripts and recreation instructions are in
[Windows QA orchestration](../../scripts/windows-qa/README.md). Source transfer
and artifact collection were exercised through PowerShell Direct. Both the failed
first staging attempt and corrected passing transfer are retained under
`test/output/windows-qa/KidChatSandbox-orchestration-smoke*-20261206/`.
The synthetic guest transport commit is explicitly mapped to the host commit and
uncommitted snapshot; it is not the host merge candidate.

The native helper now refuses unenforceable directory grants before launch and
leases exact files/ancestors by native identity through use. This blocks unsafe
commands but does not provide a qualified directory filesystem view. The three
existing confinement tests are unchanged and active. Historical product failures,
new policy refusals and unavailable prerequisites remain separate evidence.
No packaged candidate or manual acceptance pass exists.

| Item | Status / required evidence |
| --- | --- |
| Windows hard-link confinement | **Product failure.** Native MXC workload could read/write an ungranted outside file through a hard link inside its writable root. Existing scoped-file `nlink` checks do not cover directory/workspace descendants. A late-link regression is included in the strict native suite. Release must fail until enforced denial or a safe filesystem design is implemented and tested. |
| Late root/resource replacement | **Product failure:** late hard-link insertion and late exact-file replacement exposed unreviewed contents. Late directory/junction replacement passed. Directory handles alone do not prevent hard-link insertion; a local handle experiment confirmed this. Preflight scans alone cannot close late insertion. |
| Package / installed deployment | **Prerequisite blocked, deferred by user.** Build on an authorized disposable machine, then test clean installation, upgrade from the approved prior version, repair, per-user fallback, protected all-users installation, corrupt/missing helpers and invalid policy. |
| Windows update integrity | `verifyUpdateCodeSignature` is now true; actual signed update validation remains untested. `custom_win_sign.js` is referenced but missing. Confirm publisher identity and ensure the generated `app-update.yml` contains the intended `publisherName`. Hashes from mutable feed metadata alone are not publisher authentication. |
| Installer prerequisites / macOS trust | NSIS `assets/installer.nsh` currently checks/downloads the x64 VC++ redistributable and explicitly skips ARM64 checks. Resolve this on the ARM64 builder/deployment machine; verify downloaded redistributable authenticity before execution. The macOS afterSign hook silently skips notarization when Apple credentials are absent; release must require actual signature/notarization/Gatekeeper evidence. No installer or notarization hook was executed here. |
| Feed ownership | Runtime `AppUpdater` selects five upstream Chatbox HTTPS feeds, separately from the R2 packaging publish configuration. Confirm KID feed ownership/channel/version compatibility before enabling updates. Managed deployment may disable application updates only if centrally enforced; a user preference alone is not an enforceable managed-release guarantee. |
| Other targets | Actual Windows ARM64, macOS and Linux enforcement/runtime/UI/package qualification required. Live WSL is unqualified; MXC rejects Bash/WSL before launch and any host use retains its separate two-flag approval. |
| Real machine policy UI | Administrator-locked and unsupported-Windows fallback, policy changes during pending approvals, trusted installation/ACL validation and enterprise DNS/proxy/TLS need disposable real environments. The 144 selection combinations are fixtures. |
| Live provider | Main model selected: `kidchat.responses.gpt-6.1-sol`; Fast Model: `kidchat.responses.gpt-5.6-luna`. A minimal isolated production-adapter sample is explicit opt-in; scripted qualification and prior assessment samples remain separate. |
| Enforceable CI | `Sandbox release source gate / windows-mxc-x64` uses a supported ephemeral Windows/MXC runner, strict native/Python/UI flags, 60-minute timeout and 90-day evidence. It cannot pass until a runner is provisioned. Protect `kid/main` with this required check and a reviewed `sandbox-release-qa` environment. The workflow file alone does not configure branch protection. Add platform/package gates before the multi-platform release. |
| Documentation merge checks | Relevant release guides are indexed; 16 other checker issues remain (previously 18). The documentation contracts pass 14/17: repository validity and missing `README-CN.md` fail, and a Windows file-symlink fixture hits `EPERM`. No privilege/trust changes were made. Resolve required merge checks or explicitly review their existing failures before a later merge. |

The hard-link-safe filesystem remediation needs a design beyond an initial scan:
for example, an enforceable filesystem view that prevents outside hard-link
insertion, with scoped file operations bound to stable handles through use.
Validate SDK/OS enforcement or an isolated-volume/broker design on a disposable
environment before selecting it. Mounting new volumes, installing a filter or
changing ACLs on this host is outside the user's authorization. Do not weaken the
active tests or convert them to skips merely to produce a passing source candidate.

IPC review confirms tested one-use owner/chat/invocation binding for file/host/URL
tokens, policy invalidation and rejection of foreign concurrent consumers. Main
does not spread renderer launch inputs into privileged file-access fields.
Sandbox, host execution, and deletion check the app window's main frame and
renderer document. The app renderer manages multiple chats, including background
chats. Artifact operations receive the calling chat ID and resolve only its
approved project and owned storage. The Windows deletion helper compares the
reviewed target tree and its parents with the handles it opens for deletion.
Other platforms still use pathname-based deletion after snapshot revalidation.

## Set up the disposable environment

1. Supply a disposable Windows 11 VM with an MXC-supported update (see
   [security](work-mode-security.md)), x64 CPU, local NTFS disks, interactive
   desktop and snapshots. Use a VM without personal profiles/production files.
   Supply a separate ARM64 Windows machine/VM for actual ARM64 execution, native
   x64 and ARM64 macOS machines, and disposable local-disk x64/ARM64 Linux VMs
   with the required sandbox-runtime prerequisites. Each needs its own actual
   runtime, denial/cancellation, policy/UI and installed-package evidence.
2. Authorize dependency/tool installation **on those machines only**. Prepare
   Node 22, pnpm 10.33.0, .NET 10 SDK, Python 3.12 in an MXC-readable installed
   location, and repository access. Give Codex an explicit runner identifier and
   supported command/access method; do not put credentials in chat or the repo.
3. For CI, register a disposable ephemeral runner with labels `Windows`, `X64`,
   `kidchat-mxc-ephemeral`. Require environment review before executing checked-out
   code. GUI QA needs an interactive desktop; a service-only runner is insufficient.
   Configure required checks on `kid/main`. Never use this current host as that
   installation/deployment runner.
   The workflow's `actions/setup-python` selects its tool-cache Python. On the
   disposable runner, independently authorize a narrow managed `runtimeReadPaths`
   entry for that actual interpreter directory, or configure an absolute
   `SANDBOX_VALIDATION_PYTHON` in the runner environment pointing to the already
   qualified Program Files interpreter. Verify the selection in the report;
   installing Python in Program Files while PATH selects a tool-cache interpreter
   does not establish MXC runtime admission. Never apply that policy on this host.
4. On the builder, check out the reviewed exact source commit. Run
   `pnpm install --frozen-lockfile`, prepare architecture-matched native helpers,
   and run strict source qualification before packaging. Freeze sources for UI.
   The beforePack hook **always deletes/reinstalls** staged app dependencies with
   `npm ci --omit=dev --ignore-scripts`; copying `release/app/node_modules` does
   not bypass installation. Preserve runtime-dependency/version verifiers and
   locked native dependency restore. Do not use `package:all` to imply qualification
   of foreign platforms.
5. Build Windows explicitly with `--win --x64` or `--win --arm64` and
   `--publish never`, after a production build. Set the reviewed update channel
   and supply the legitimate signing hook/identity through the builder's secret
   mechanism. Do not invoke any `electron:publish-*` script. macOS signing,
   notarization/Gatekeeper and Linux package checks need native builders.
6. Retain installer SHA-256, package/version/architecture, Electron/runtime/helper
   hashes, signer certificate subject/thumbprint, generated update configuration,
   source snapshot, logs and reports together. Copy the exact bytes to clean
   deployment VMs through local disks/artifact transport, never network filesystems.
   Snapshot before installation/policy tests; separately authorize policy/ACL/trust
   changes there. Use at least one supported-MXC and one unsupported Windows VM.

## Exact candidate identity

Source snapshot command (does not install/build/publish):

```powershell
node scripts/sandbox-validation/candidate.mjs snapshot test/output/sandbox-validation/source-candidate.json
node scripts/sandbox-validation/run.mjs --suite all --build-native --ui --require-native --require-python
node scripts/sandbox-validation/candidate.mjs verify test/output/sandbox-validation/source-candidate.json
```

The full report contains the source input SHA-256 manifest and native/Python
qualification separately from installation prerequisites. The source gate fails
missing stages, missing/failed native qualification, native/UI skips and a source
identity mismatch; it permits the existing unrelated regression skips. It does
not certify packages or other architectures. Retain the whole report directory,
not just `latest.json`, which is a mutable pointer.

Before manual acceptance, fill these fields for **each** package. Unfilled fields
mean no exact packaged candidate exists and packaged acceptance cannot start:

| Field | Candidate |
| --- | --- |
| Source commit and source manifest SHA-256 | Base `6c7159f902a61d29d7ceaf8f79fbbc5bfd742099` plus uncommitted reviewed changes; source SHA-256 `2ffbd9bc3d009d870ad0bb214f795ddeea242792a7dc51f2fd39ecc11842ca19` in `test/output/sandbox-validation/source-candidate-2026-12-06.json` |
| Package filename / version / OS / CPU | Not produced; builder deferred |
| Package SHA-256 | Not produced |
| App and architecture-matched native helper hashes | No packaged app/helper hashes; source Windows/x64 helper-directory manifest SHA-256 `7f6df2b059495e783cde65630e70971aad7ab3bce0f2bd36300f191200ff26ee` is retained separately |
| Signer / publisher / update feed and channel | Unresolved |
| Deployment VM OS build / installed Python / policy hash | Not supplied |
| Strict source report and package-install report | Retain separately; no package-install pass exists |

The first source pipeline is retained at
`test/output/sandbox-validation/KidChatSandbox-2026-12-06T13-49-16-105Z-11272/`.
It contains the three native confinement failures and a UI observation timing
failure after three cases. The paused changed-script state was correct, and the
retained failure observation shows the Allow Once button mounted afterwards.
The harness now waits for that changed command and its enabled button.
The updated strict pipeline is retained at
`test/output/sandbox-validation/KidChatSandbox-2026-12-06T13-58-54-271Z-18208/`.
These are separate reports, not a release-qualified package. Final counts/statuses
are recorded in the completed report; do not infer completion from a running log.

The updated pipeline completed in 21 minutes 40 seconds and exited **1**:
950 regressions, 43 native/workflow checks, 29 isolated UI scenarios, 32 runner
contracts and 15 policy checks passed; **three native confinement tests failed**.
The same 14 regression skips remain, with zero native/UI skips and zero UI
transport errors. Python qualification passed, while native and overall release
qualification failed. Exact source and helper hashes stayed frozen. The source
release gate explicitly rejected this report. Installer acceptance cannot begin
until those product failures and the separately deferred prerequisites are closed.

GitHub's actual HEAD was verified read-only as `refs/heads/kid/main` at
`4e0a209ac3d58070b0f6640c9fc04e79c48d241a`. `origin/main` is a distinct branch at
`96548912184802b338ffcf8ed6f5cd59d1225e1d`. Local `kid/main` is older than the
remote-tracking target; refresh/review target changes when merge preparation is
later authorized. No fetch/merge/push was performed in this follow-up.

## Manual acceptance of those exact bytes

Use only disposable `KidChatSandbox-*` local fixtures, a fresh isolated profile
and loopback execution-test endpoints. Record actual clicks/visible diagnostics
separately from tool receipts. Preserve command, runtime, actual backend,
authorization source/scope, exit code, verified effects and each error. Classify
missing prerequisite, product failure and policy refusal separately. Detailed
prompts are in [sandbox testing](work-mode-sandbox-testing.md).

- **Install/upgrade/repair:** verify signatures/hash first; install all-users under
  Program Files, probe the matching helper, upgrade without losing approvals,
  repair complete native assets. A per-user installation reports Legacy fallback.
  Missing/corrupt/wrong-architecture helpers and invalid policy report repair/policy
  errors, never permissive fallback after a partial workload launch.
- **MXC/Legacy/fallback:** exercise the real supported and unsupported machines,
  administrator lock/default, allowed switching, disabled selector and diagnostic
  reason. MXC records sandbox containment; Legacy records `sandboxed:false` and
  no OS containment. Repeat the runtime tests in each mode; do not infer fallback
  qualification from injected selection inputs.
- **PowerShell/Node/Python:** read → modify → run → verify → report a text fixture;
  use relative project paths, stable private TEMP in later calls, bundled Node and
  installed Python with `sys.executable` children. Check Unicode, syntax failure
  and exit 7 after subsequent successful output. Missing/blocked Python stops as
  a prerequisite/runtime block, with no Store/install/host retry.
- **Approval scopes/restart:** Deny, Allow Once, global/chat/project; same-resource
  repeats, changed exact scripts, changed write content, different resource and
  unrelated scope. Restart only the owned QA instance and verify persistence.
  Always Ask adds command prompts; Smart Approval measures unnecessary prompts.
- **Revocation/policy changes:** revoke one/all grants and remove trusted-folder
  read/write permissions. Change policy while approval is pending on the disposable
  deployment machine; stale tokens/grants must not execute under the new policy.
  Resource, backend, command, cwd and object replacement require revalidation.
- **Recovery/denial/cancellation:** quoting/path/runtime correction retains ordinary
  approvals; unresolved chains permit the original failure plus two corrections,
  success ends the chain. Denial ends generation without another model/backend
  retry. Cancel long-running PowerShell/Node/Python child trees; verify no owned
  descendants or later fixture effects remain. Exercise timeout and output limits.
- **Confinement:** denied outside and sibling reads/writes, children, junctions,
  pre-existing/late hard links and replaced roots/files. Verify outside sentinel
  contents remain unchanged. Current hard-link failures block release even when
  the other scenarios pass. Broker consent does not make MXC raw processes online.
- **Fresh critical consent/admin diagnostics:** deletion/full URL/host approval
  cannot reuse grants or timer consent; host requires both flags and reports no
  containment. Use loopback fixtures, validate TLS normally, distinguish refused
  policy from unavailable endpoint/certificate. Test corporate proxy/DNS/TLS on
  the real network without changing trust on this host.

User acceptance records the exact package hashes and each result. Any source,
helper, dependency, signing/update configuration or package-byte change afterwards
creates a new candidate and requires affected checks plus renewed acceptance.
Merge and deployment require the user's subsequent authorization.
