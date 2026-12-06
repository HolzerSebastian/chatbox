# Work Mode qualification findings for later review

> Last updated: 2026-12

Recorded on 2026-12-05 from the retained run
`test/output/sandbox-validation/KidChatSandbox-2026-12-05T19-16-02-116Z-34040/`.
This is a review record, not a release certification. No application was launched
or restarted to perform this evidence review; the working tree was clean.

## Release follow-up on 2026-12-06

### Disposable Windows builder continuation

A disposable Windows reference environment exercised PowerShell Direct source
transfer and hash-verified artifact collection. Connection/account names,
checkpoint identifiers and actual device inventories belong only in private,
ignored QA evidence. Repository scripts require an explicit VM name and use
generic credential/checkpoint/storage defaults. Dependency installation,
checkpoint creation and operating-system updates require separately scoped
authorization; no automatic checkpoint restoration is allowed.

Native tests exposed two implementation assumptions: Windows Node `stat.dev`
was zero rather than the native volume serial, and attribute-only handles did
not block rename. Review/use now share native object identity and data/list
handles with no-delete sharing. Those handles stop tested file/ancestor rename
and read-lease writes. They still permit adding a hard-link name. The extra
late-alias assertion stays active and failing; all directory and writable-file
scopes are now refused before execution. Refusals have an explicit policy code,
no host retry reference, and are not Python/runtime prerequisite skips.

The original three Windows/MXC confinement tests are unchanged. Full applicable
source reruns and a usable enforceable filesystem view remain required. Package
and other-platform acceptance remain open. Current scripts and recreation steps
are in [Windows QA orchestration](../../scripts/windows-qa/README.md); setup and
failure evidence is under `test/output/windows-qa/`.

The source branch remains `kid/feature/SmarterApproval`; `origin/HEAD` resolves
to `origin/kid/main`, confirming the intended merge target. No merge or deployment
was performed. The user confirmed x64 and ARM64 on Windows, macOS and Linux,
selected main model `kidchat.responses.gpt-6.1-sol`, and deferred packaging because
no disposable builder/deployment environment exists. Setup and a manual checklist
are in [release acceptance](work-mode-release-acceptance.md).

An added native test found a **product confinement failure**: MXC read and wrote
an outside sentinel through a pre-existing hard link in its writable root.
The outside file was a disposable fixture, never a personal resource. The late
directory/junction replacement scenario passed. A directory handle experiment
without share-write/delete still permitted insertion of a new hard link and
creation of ordinary files; pinning directories alone is not a sufficient fix.
Neither a preflight scan nor the earlier `nlink` check closes late insertion.
The full follow-up native test execution also confirms failures for a hard link
introduced after launch and late replacement of an approved exact file. The new
native output-exhaustion and timeout tests passed, verified owned process death,
and preserved partial/uncertain-outcome reporting without a backend retry.
The new failing native tests remain active release blockers, with strict gates
required to fail. Do not claim the historical source passes qualify these gaps.

The first full follow-up run at
`KidChatSandbox-2026-12-06T13-49-16-105Z-11272/` passed 950 regressions, 32 runner
contracts, 43 native/workflow checks and 15 policy checks, while the three new
native security regressions failed. UI stopped after three passing cases because
the harness observed the changed-script action bar immediately after generation
paused, before its button mounted. The persisted tool was correctly paused and
the later failure DOM shows the enabled Allow Once button. The harness now waits
for both changed command text and the enabled button, without loosening the
approval assertion. The full pipeline was explicitly rerun after that change;
the first failure remains durable evidence, not replaced by later passes.

The final full command
`node scripts/sandbox-validation/run.mjs --suite all --build-native --ui --require-native --require-python`
completed in **21 minutes 40 seconds**, exited **1**, and is retained at
`test/output/sandbox-validation/KidChatSandbox-2026-12-06T13-58-54-271Z-18208/`.
Results: **950 regressions, 43 native/workflow checks, 29 complete isolated UI
scenarios, 32 runner contracts and 15 in-memory policy checks passed**. The same
14 existing regression skips remain. UI had zero transport errors; all requested
runtime/UI checks executed. The three new native confinement regressions failed.
`pythonQualification` is `passed`; `nativeQualification` and overall status are
`failed`. The separate exact-source gate also exited 1 for those native failures.
No source/helper freeze mismatch was reported.

Final source SHA-256:
`2ffbd9bc3d009d870ad0bb214f795ddeea242792a7dc51f2fd39ecc11842ca19`.
Windows/x64 helper-directory manifest SHA-256:
`7f6df2b059495e783cde65630e70971aad7ab3bce0f2bd36300f191200ff26ee`.
The report embeds every input/helper file hash. TypeScript, syntax and release
workflow/package configuration checks passed; the documentation failures above
remain separate. These are **tested, rejected source-candidate** results; no
installer, trusted packaged installation, other CPU/OS containment or live WSL
qualification was produced. No source candidate should be merged/deployed from
these passing functional counts while the active native failures remain.

Windows updater signature verification is enabled and package names include
architecture. The referenced `custom_win_sign.js` is absent; publisher/signing
and the upstream runtime update-feed ownership need deployment review. Existing
dependency/version verification and beforePack behavior are preserved. Scheduled
native validation is strict, its timeout is 60 minutes, and an additional protected
ephemeral Windows/MXC source gate is prepared. Runner/environment/branch-protection
provisioning and other platform/package gates remain prerequisites, not executed
CI evidence. Source hashes and reports are retained for exact-candidate review.

Relevant release documentation is indexed, including the two previously missing
security/testing guide entries. The documentation checker now reports **16**
remaining issues, down from the previous 18, without expanding into unrelated
missing entrypoints/product documents. Its contract run passed 14 of 17 tests:
the checked-in repository validity test still fails on those missing documents,
another expects the absent `README-CN.md`, and the symlink fixture fails with
Windows `EPERM` under the existing privilege constraint. These are not sandbox
product passes/failures, and no symlink privilege/trust/ACL change was made.
Logs: `sandbox-release-docs.log` and `sandbox-release-doc-contracts.log`.

The run passed 666 regressions, 38 native/workflow tests, 26 isolated desktop UI
scenarios, 22 runner contracts and 15 in-memory policy checks. Native and Python
source-QA gates passed on Windows/x64. Fourteen regression cases were skipped.

## Completed source QA and remaining evidence

- Step 1: scripted read/modify/run/verify/report workflows passed in MXC,
  administrator-selected Legacy and automatic-fallback Legacy, with 23 recorded
  steps per workflow. Working directory, stable TEMP, bundled Node, installed
  Python, child processes and exit codes were verified. Backend selection inputs
  were fixtures. Live-agent completion and aggregate unnecessary-prompt/retry
  rates remain unqualified.
- Step 2: actual disposable UI clicks, Deny/Allow Once/global/chat/project,
  continuation, timers, revocation and restart persistence passed. The retained
  UI receipts also contain repeated JSON parsing errors in `transportErrors`.
  Their cause and impact need investigation before treating transport evidence
  as clean; the passing scenario count does not erase these errors.
- Step 3: content-independent file capabilities, changed command/target checks,
  read/write separation, sibling boundaries and pre-execution replacement checks
  passed. Late handle-pinned replacement/hard-link races remain unqualified.
  Two privilege-dependent file-symlink regression fixtures were skipped.
- Step 6: Windows/x64 source execution, installed Python and owned child-tree
  cancellation passed. Packaged/installed builds, upgrades, installed helper
  availability and ARM64 execution remain unqualified. Actual unsupported-Windows
  and administrator-locked fallback UI need their own environment. macOS/Linux/WSL
  enforcement is also unqualified.

## Packaging prerequisite block

The packaging process expects staged application dependencies under
`release/app/node_modules`; that directory was absent. The repository's
`beforePack` hook normally installs application dependencies. The qualification
constraints prohibit installs, so the hook was not run and no disposable package
was installed or tested.

This is a missing prerequisite, not an observed packaging/product failure.
Final deployment qualification needs a disposable deployment machine with an
already-prepared package, or separately authorized dependency preparation. It
must exercise installed helpers, install/upgrade/repair and protected policy
validation in the real installation environment. Source tests and in-memory
policy tests cannot substitute for that evidence.

## Follow-up recovery findings

The follow-up full run
`KidChatSandbox-2026-12-05T20-36-38-695Z-13532/` passed 949 regressions,
38 native/workflow tests, 29 runner contracts, 15 in-memory policy checks and
the original 26 UI scenarios. The new recovery check then found a product failure:
bundled Electron Node printed a syntax error while PowerShell reported exit 0.
The strict gates correctly failed this run; it is retained as failure evidence.

Electron is a GUI executable on Windows. PowerShell must wait for that child
before reading its exit status. The shim now forwards output through a pipeline
to force that wait. Actual bundled-runtime tests using the production UTF-8
bootstrap passed in Windows PowerShell and PowerShell 7: syntax error exit 1,
native exit 7 preserved after a later successful print, and Unicode success exit 0.
No execution-policy override or trust change was used.

Focused isolated UI qualification then passed all three recovery cases, with
real failed/corrected calls using the same cwd/backend and zero transport errors:
`test/output/sandbox-validation/KidChatSandbox-ui-1796504699075-29900/ui.json`.
The focused suite does not substitute for complete approval/restart qualification;
a full rerun is required after the fix.

The former JSON transport errors arose from parsing truncated QA markers in
background title requests with no executable tools. The scripted transport now
returns a harmless title for those excerpts, still rejects malformed executable
requests, and refuses to pass UI qualification with transport errors. The
follow-up 26-scenario run and focused recovery run both had zero such errors.

## Final source verification

The full rerun
`test/output/sandbox-validation/KidChatSandbox-2026-12-05T21-12-22-178Z-34952/`
exited **0**. Native and Python qualification gates both passed on Windows/x64.
It passed 949 regressions, 40 native/workflow tests (including the two real bundled
GUI-runtime tests), 29 complete isolated UI scenarios, 29 runner contracts and
15 in-memory policy checks. Zero failures, zero requested native/UI skips and
zero UI transport errors were reported. Fourteen existing regression skips keep
the overall report `incomplete`; they do not invalidate these strict source gates.

A final refinement ends a recovery chain after a successful command, allowing
independent later operations to have their own correction budget. Unresolved
chains still stop after the original failure and two failed corrections. The
final regression run at
`KidChatSandbox-2026-12-05T21-37-54-891Z-18668/` exited 0 with **950 passes**, zero
failures and the same 14 skips. An intervening outer-sandbox run failed Windows
profile lookups (`uv_os_get_passwd`); rerunning outside that sandbox passed.
This prerequisite restriction was not a product containment failure.

The repository documentation check retains its same 18 pre-existing missing
entrypoint/index/link issues. The two new review documents are indexed and add
no new documentation-check failures. Deployment remains explicitly deferred;
the original packaged/ARM64/unsupported-OS/other-OS/late-race qualification gaps
are still open. For the live candidate findings and accounting, see
[Fast Model assessment quality](work-mode-assessment-quality.md).

## Review constraints

The user confirmed that real installation/upgrade/repair qualification should
remain blocked for later review. No disposable deployment machine or prepared
installer was provided. Local `ValidateOnly`, schema, backend-selection and
authorization tests are source/policy qualification only. Do not run the existing
`scripts/deploy-work-mode-policy.test.mjs` in this constrained pipeline: its first
two cases change real fixture ACLs. The sandbox pipeline instead includes a
separate validation-only test, without elevation or execution-policy overrides.

Use only disposable isolated QA instances, `KidChatSandbox-*` fixtures and
loopback test endpoints. Never operate or restart the user's app. Do not install
runtimes/packages, use network filesystems, or change machine policy, ACLs or
trust. Prepare native helpers before tests and never publish during tests.
Keep prerequisite blocks distinct from product failures. Live assessment model
IDs, endpoint and total call/token budget must be supplied before paid comparison.

See [the validation guide](../../scripts/sandbox-validation/README.md),
[security and deployment](work-mode-security.md), and
[sandbox testing](work-mode-sandbox-testing.md).
