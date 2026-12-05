# Work Mode qualification findings for later review

> Last updated: 2026-12

Recorded on 2026-12-05 from the retained run
`test/output/sandbox-validation/KidChatSandbox-2026-12-05T19-16-02-116Z-34040/`.
This is a review record, not a release certification. No application was launched
or restarted to perform this evidence review; the working tree was clean.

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
