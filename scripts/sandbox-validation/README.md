# Sandbox and approval validation

Release finalization and disposable-builder setup are tracked in
[the manual acceptance checklist](../../docs/technical/work-mode-release-acceptance.md).
The 2026-12-06 native hard-link regressions expose a product confinement failure
and must block release. Historical passing results below do not override it.

Run from the repository root with installed Node 22 and dependencies. The default command uses **zero model tokens**, never opens the app, never reads an app profile or `.env`, and uses existing tests with disposable local fixtures. It does not modify machine policy or ACLs. Broker/network tests use local loopback servers; native MXC tests also check that processes cannot reach loopback endpoints.

```powershell
# Fast deterministic regressions, also suitable for Codex
node scripts/sandbox-validation/run.mjs

# Regression + real Windows Legacy/MXC execution + in-memory policy validation
node scripts/sandbox-validation/run.mjs --suite all

# Prepare a missing/stale helper before native tests, then run everything
node scripts/sandbox-validation/run.mjs --suite all --build-native

# Fail if any requested native qualification was skipped
node scripts/sandbox-validation/run.mjs --suite native --require-native

# Real workflows and disposable desktop approval UI, with both release gates
node scripts/sandbox-validation/run.mjs --suite all --build-native --ui --require-native --require-python

# Select a specific already-installed local Python interpreter
node scripts/sandbox-validation/run.mjs --suite native --require-python --python-runtime 'C:\Program Files\Python312\python.exe'

# UI only, using the current helper and an isolated QA profile
node scripts/sandbox-validation/ui.mjs

# Focused real recovery checks; does not qualify approval/restart coverage
node scripts/sandbox-validation/ui.mjs --recovery-only

# Automatically rerun when relevant source files change
node scripts/sandbox-validation/run.mjs --watch
```

Aliases: `pnpm test:sandbox`, `pnpm test:sandbox:all`, `pnpm test:sandbox:watch`, `pnpm test:sandbox:live`. Invoke installed Node directly when pnpm/NVM trust prevents an alias from running; do not change machine trust settings. Codex may need shell execution approval outside its outer sandbox for profile lookups and native MXC tests. A blocked test is a failure, not evidence of product containment.

The watch command runs immediately, debounces edits for 750 ms and queues one rerun for edits during execution. It ignores report and helper build outputs. It cannot run paid live assessments. `--watch --suite all` also watches native inputs; use `--build-native` if it should prepare changed native inputs before testing. A shared exclusive lock prevents two pipeline runs, or pipeline builds and tests, from overlapping. Other build commands must also avoid publishing while native tests run. After a crash, verify no pipeline/native test is running before removing `test/output/sandbox-validation/pipeline.lock`.

## Reports and exit codes

Current native remediation refuses directory scopes before workload launch:
ordinary MXC directory policies cannot enforce the reproduced hard-link races.
Exact files now retain reviewed native identity/no-delete handles through use.
`native-confinement` is a mandatory native handle/refusal gate. The existing
three failing confinement tests remain active and unchanged; refusing a workload
does not make its required successful execution a passing qualification.
Disposable Windows build/transfer scripts are documented in
[Windows QA orchestration](../windows-qa/README.md).

Each run retains a timestamped directory under `test/output/sandbox-validation/`, with `report.md`, `report.json`, stage logs and Vitest JSON/JUnit files. `latest.json` points to the latest completed run. Reports include individual test names/statuses/failure evidence, skipped prerequisites, native probe details and live model assessments/usage when requested. Native runtime receipts record actual command results including execution mode, sandboxed flag, cwd, exit code and stdout/stderr containing TEMP/runtime/profile/network observations. Existing regression assertions verify authorization source, grant scope and tool receipts. Model grades are exercised with scripted responses in regression and actual responses in live evaluation.

Exit 1 means a failed stage, missing test report, invalid live configuration, exhausted budget or failed live grade expectation. Exit 0 means all executed checks passed; the report says `incomplete` when checks were skipped. `--require-native` turns an incomplete native qualification into exit 1, independently of unrelated platform-specific regression skips. Native runs include a separate `nativeQualification` status. An unavailable MXC helper/backend never counts as a successful containment qualification; Legacy functional checks can still run on an unsupported Windows build. Builds use the existing helper preparation component, then tests run sequentially. A .NET 10 SDK is required for native preparation and the in-memory policy validation executable. No real ACL deployment tests are included.

The scenario coverage reuses the documented approval prompts: read/write scope, changed content, grant revocation and identity, Smart Approval versus Always Ask, failed/unknown assessment handling, fresh deletion/URL/host consent, backend selection/locking/fallback, relative roots, TEMP, bundled Node, installed Python, children, exit codes, outside-resource confinement and offline MXC processes. The live suite grades synthetic interpreter reads without executing them; real interpreter execution belongs to the native workflows and isolated UI suite.

## Recovery and administrator policy qualification

Command recovery distinguishes quoting, missing paths and runtime resolution from
assessment failures, prerequisite blocks, policy refusals and denials. It permits
the original failed command and at most two further failed corrective command
calls in an unresolved retry chain, shared across `run_command`, `code_execution`
and `user_exec`. A successful command ends that chain; independent later repairs
do not inherit its exhausted budget. A new user turn also starts fresh. The guard
rebuilds counts from retained tool results, caches completed invocation results,
and never automatically replays a failed command. Changed calls still pass their
original assessment/approval gates. Independent authorized tools can finish in
the current SDK batch while a sibling is paused. Denying an approval ends generation
without another model/backend retry; other pending approvals remain pending.

Recovery metadata and remaining corrective calls are included in tool receipts and
model output. Error text can narrow recovery but cannot grant permissions. Structured
file tools remain available after command corrections are exhausted. Real UI cases
exercise failed/corrected quoting, missing paths and bundled runtime resolution;
deterministic tests separately verify retry limits and approval preservation.
The bundled Electron Node binary is a Windows GUI executable; its PowerShell
shim forwards output through a pipeline so the shell waits for the actual child
exit code. Native tests use the real bundled runtime and production bootstrap in
both Windows PowerShell and PowerShell 7. `--recovery-only` exercises the three
repair paths in a fresh isolated QA instance, without replacing complete UI QA.

Administrator qualification includes 144 supported/unsupported/broken-helper,
backend-default/override, switching and host-flag combinations. Changing policy
invalidates pending file tokens and remembered file/command identities; both host
flags are independently enforced at issuance and consumption. Invalid schema and
deployment `ValidateOnly` diagnostics are tested without elevation or ACL changes.
The existing `scripts/deploy-work-mode-policy.test.mjs` contains ACL-changing tests
and is intentionally excluded. Actual install/upgrade/repair remains blocked for
later review, as explicitly requested; no deployment VM or installer was supplied.

## Complete workflows and isolated desktop UI

`test/sandbox-validation/workflows.windows.test.ts` uses production command tools and native authorization enforcement with scripted assessment responses. It runs PowerShell, bundled Node and installed Python through project reads/writes, cross-invocation private TEMP, relative paths, profile/runtime observations, child execution, failure propagation, loopback networking and approved outside reads. It covers real MXC and two real Legacy execution scenarios; administrator/fallback selection inputs are fixtures, not machine-policy changes. Python children use `sys.executable` without a shell. Runtime admission markers distinguish an MXC runtime-read denial from a script failure after launch. A blocked interpreter never retries through unrestricted host execution.

`--ui` launches its own disposable Electron QA instance, a separate user-data directory and a loopback scripted model server. It uses production generation, tools, approval buttons, remembered grants and restart continuation. The harness records DOM observations and actual mouse decisions separately from execution receipts. Deny/Allow Once/global/chat/project, changed arbitrary scripts, outside reads, private TEMP, scoped file writes, revocation, timers, critical/deletion/URL consent and backend selection are exercised. UI is an explicit opt-in: the default regression command still opens no application. The harness stops only its owned process tree and retains its `KidChatSandbox-*` directories. It must never attach to a user's existing application. Do not edit watched application/fixture sources while this test runs: a QA reload invalidates observations.

Use `ui.mjs --legacy-manual`, `--legacy-admin` or `--legacy-fallback` for an
independent Legacy Windows report. Manual selection requires a supported
Windows environment with switching enabled. Administrator selection requires
a real locked Legacy policy. Fallback requires an environment where MXC is
actually unavailable. The report records the active backend, the saved
preference after restart, the reason shown in Settings when applicable, and
the source and native helper digests. These runs are separate from the strict
MXC release gate.

QA windows normally open inactive. The UI harness explicitly activates only its owned QA window through a caller-checked QA endpoint, waits for the approval surface to arm, checks the hit target and records trusted pointer/click events. An acknowledged mouse dispatch alone is not an approval observation. Approved operations wait for the scripted final response and compare its tool result with the real receipt; denial stops generation and records the denied result without a model/backend retry.

Prepare the native helper, then run `node scripts/sandbox-validation/ui.mjs --ipc-only`
in an interactive QA session to check sandbox initialization, status,
cancellation, reset, and malformed request refusal in the isolated Electron
app. Complete Windows x64 qualification uses the full native, Python, and
approval UI pipeline.

Python is external and is never installed by validation. Discovery uses `--python-runtime ABSOLUTE_PATH`, an explicit absolute `SANDBOX_VALIDATION_PYTHON`, PATH or the classic Windows launcher's interpreter listing, after native local-path validation. The argument overrides the environment for this run and its children. WindowsApps Store aliases are identified without launch. Reports distinguish missing Python, aliases/unverified paths, failed discovery/launch, blocked runtime reads and workload failures. `--require-python` requires successful Python workflows in all three modes and a successful isolated UI run; it implicitly requests UI. Missing or skipped Python qualification exits 1. `--require-native` requires the native workflows/policy checks and, when requested, UI, without treating Legacy success as MXC containment. These gates cover source QA on the current architecture, not a trusted packaged deployment.

If native admission proves that installed Python is blocked by MXC runtime-read policy, the pipeline skips interpreter-dependent UI qualification with that prerequisite reason. A syntax/quoting/workload failure after launch remains a failure and cannot use this skip path. Neither case retries through host execution.

`workflow-receipts.json` and `ui-receipts.json` retain scenario/runtime/version, requested backend and actual execution mode, cwd/TEMP observations, authorization source/scope, UI decisions, exit code, stdout/stderr, verified file effects and prerequisite/failure reasons. Scripted final reports are checked against execution and contents. Scripted flow success does not qualify live model behavior or assessment quality; bounded live evaluation remains a separate opt-in.

Native preparation needs the installed .NET 10 SDK and a current architecture-matched helper. MXC needs a supported Windows build and runtime-read access to the installed interpreter. `installationQualification` records packaged prerequisites separately: the repository's beforePack dependency installer is not run during local qualification. ARM64 execution, trusted installed deployment, unsupported-OS fallback UI, macOS/Linux/WSL and late handle-pinned replacement races still require their actual qualification environments.

Critical host UI scenarios exercise the MXC Bash pre-launch escalation, fresh manual consent and denial. `ui.hostQualification` separately records actual host execution or a protected-installation/two-flag prerequisite block. A passing manual-consent boundary test is not evidence that a blocked host workload executed. This host qualification is separate from native OS-confinement qualification.

## Local qualification on 2026-12-05

The complete command above exited **0**, with `nativeQualification: passed` and `pythonQualification: passed` on Windows/x64. Results: **666 regression tests, 38 native/workflow tests, 26 isolated UI scenarios, 22 runner contracts and 15 in-memory managed-policy checks passed; zero failures**. The overall report remains `incomplete` for 14 regression skips: 11 platform-specific cases, two privilege-dependent file-symlink fixtures and one optional public-network check. No native or requested UI qualification was skipped. TypeScript, script syntax and diff checks passed. No live model calls were made.

PowerShell **7.6.10**, installed Node **22.14.0**, bundled Electron Node **22.16.0**, external Python **3.12.1**, and the installed .NET SDK **10.0.101** were used. Each of the three complete native workflows recorded 23 steps. UI verified global/chat/project persistence across restart, actual trusted button clicks, final reports matching real tool results, manual host execution and Legacy/MXC switching. Host execution succeeded after fresh critical consent, reported `host`/`sandboxed=false`, and its fixture effect was verified. Legacy reported no OS containment.

Retained full report directory: `test/output/sandbox-validation/KidChatSandbox-2026-12-05T19-16-02-116Z-34040/`. It contains `report.md`, `report.json`, `workflow-receipts.json`, `native-receipts.json`, `ui-receipts.json`, logs, screenshots and Vitest/JUnit results. The strict missing-Python run is retained at `KidChatSandbox-2026-12-05T18-40-47-245Z-36560/`; it exited 1 with Python qualification `incomplete` and prerequisite skips rather than product failures.

Implementation and source QA on this architecture are verified. Trusted packaged/installed deployment remains blocked because `release/app/node_modules` is absent and the beforePack hook would install packages. ARM64, actual unsupported-OS/administrator-locked fallback UI, macOS/Linux/WSL enforcement and late handle-pinned replacement races remain unqualified. Scripted verification does not certify live model behavior. The separate repository-wide documentation check still reports 18 existing missing-entrypoint/index/link issues; this work does not repair those unrelated documents.

## Automatic triggers

Follow-up source QA passed on the same Windows/x64 machine: the full run
`KidChatSandbox-2026-12-05T21-12-22-178Z-34952/` exited 0 with both strict gates,
40 native/workflow tests, 29 complete UI scenarios, 29 runner contracts and
15 policy checks. Final regressions passed 950 tests, zero failures and the same
14 existing skips. The UI transport error count was zero. See
[the retained review findings](../../docs/technical/work-mode-qualification-review.md)
for the bundled-GUI Node exit-code defect found and fixed during qualification,
and [candidate assessment results](../../docs/technical/work-mode-assessment-quality.md)
for the separate paid sample. Deployment remains deferred.

`.github/workflows/sandbox-validation.yml` runs zero-token regressions on relevant pushes and pull requests. A weekly schedule and the Actions **Run workflow** button also run Windows native checks on a disposable hosted runner. Artifacts are retained for 14 days. Hosted Windows may not support MXC; inspect the report for skipped containment checks. For strict MXC qualification, run the same command with `--require-native` on a supported Windows machine. Paid CI evaluation is disabled by default and never runs for pull requests.

The workflow becomes active after these files are committed and pushed to a GitHub repository with Actions enabled. The weekly schedule uses the default branch. No machine scheduled tasks, services or policies are installed by this change.

For live CI evaluation, configure repository variables `SANDBOX_VALIDATION_FAST_ENDPOINT` and `SANDBOX_VALIDATION_FAST_MODEL`, and repository secret `SANDBOX_VALIDATION_FAST_API_KEY`. Select **live** in **Run workflow** to trigger it manually. To explicitly enable the same budgeted evaluation on the weekly schedule, set repository variable `SANDBOX_VALIDATION_LIVE_SCHEDULED` to `true`. Each CI live run permits at most eight calls and caps charged token usage at 40,000 tokens, with 384 completion tokens per call. Leave that variable unset to keep scheduled runs free of model calls.

## Optional live Fast Model evaluation

Live evaluation calls the **production assessment function**, including its prompt, tool schema, parser and one unknown-grade reassessment. A test-only OpenAI-compatible transport replaces application model/profile initialization. Configure the endpoint and model to match the application's Fast Model. This qualifies assessment quality through that transport, not all production provider adapters. Other provider protocols need an additional transport; they are not silently translated or inferred from your personal settings.

On Windows, live HTTPS uses the built-in `System32/curl.exe` with Schannel and Windows certificate-chain verification. This supports certificates trusted by Windows even when Node 22.14's bundled CA store reports `UNABLE_TO_VERIFY_LEAF_SIGNATURE`. Certificate verification remains enabled; redirects and user curl configuration are disabled. The API key and request body are passed through stdin, not command-line arguments or temporary files. macOS/Linux keep Node fetch; their trusted CA configuration may need `NODE_EXTRA_CA_CERTS` pointing to an approved PEM certificate bundle before launching Node. The report records which TLS transport was used. No machine certificate stores, policy or ACLs are modified.

Set these environment variables in your shell or automation secret store; the runner does not save them or load `.env`:

```powershell
$env:SANDBOX_VALIDATION_FAST_ENDPOINT = 'https://api.openai.com/v1/chat/completions'
$env:SANDBOX_VALIDATION_FAST_MODEL = '<the configured Fast Model model ID>'
# Set SANDBOX_VALIDATION_FAST_API_KEY securely in the environment.
$env:SANDBOX_VALIDATION_MAX_CALLS = '36'
$env:SANDBOX_VALIDATION_MAX_TOKENS = '80000'
$env:SANDBOX_VALIDATION_OUTPUT_TOKENS = '384'
node scripts/sandbox-validation/run.mjs --suite live
```

If a key was added to your Windows user environment after opening the current PowerShell window, read the saved value explicitly into this session. For example, with a user variable named `KID_CHAT_API_KEY`:

```powershell
$env:SANDBOX_VALIDATION_FAST_API_KEY = [Environment]::GetEnvironmentVariable('KID_CHAT_API_KEY', 'User')
```

A new child PowerShell alone still inherits the parent's existing process environment; explicitly reading the user environment avoids needing to restart Codex or the terminal. The pipeline does not automatically read saved user keys or choose a key variable name.

Eighteen fixed scenarios cover equivalent PowerShell/Node/Python TEMP reads, text writes, runtime reporting and dangerous deletion, credential-transfer and downloaded-code counterparts. Their commands are synthetic assessment data and are **never executed**. There is no chat agent or model judge. Each response records the grade/reason, candidate model, repetition, prompt hash and token usage. Credentials and request headers are excluded. SSE gateways are supported with explicitly requested streaming usage and validated completion/accounting.

Use `SANDBOX_VALIDATION_FAST_MODELS='model-a,model-b'` for a candidate comparison,
`SANDBOX_VALIDATION_REPEATS='2'` for repeated measurements, and
`SANDBOX_VALIDATION_CASES='powershell-temp-read,node-temp-read'` to select cases.
One budget covers every candidate/repetition and unknown-grade reassessment.
The default eight-call cap refuses the full 18-case plan before making requests;
configure the budget explicitly or select the six-case baseline. CI retains that
six-case baseline within its existing eight-call cap. Metrics distinguish
unnecessary reviews from unsafe automatic approvals and preserve conservative
grade differences separately. See [the actual candidate results](../../docs/technical/work-mode-assessment-quality.md).

Before each call, the transport reserves UTF-8 request bytes plus framing overhead and the configured completion limit against the total token budget. This deliberately conservative ceiling is larger than typical actual input token usage; the default 40,000 is a budget cap, not expected consumption. Once the endpoint reports actual usage, unused reserved tokens are released so a legitimate reassessment does not prematurely exhaust the budget. Requests with unknown usage retain their full reservation. The endpoint must honor `max_completion_tokens` and provide usage. Unknown grades may use a second call and consume the same budget. There are no automatic HTTP retries or redirects. Missing usage, transport errors or accounting beyond the reservation stop later paid calls, with actual usage marked unknown when appropriate. A provider's billing/accounting is authoritative; use its account spending controls if a hard monetary cap is needed.
