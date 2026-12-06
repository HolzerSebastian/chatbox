# Testing Desktop Work Mode sandbox and approvals

> Last updated: 2026-12

The 2026-12-06 candidate is **release-blocked** by reproduced pre-existing/late
hard-link and late exact-file replacement failures. Earlier source-QA passes
below do not certify those races. Use only disposable fixtures for review;
packaged acceptance awaits remediation and an authorized disposable builder.
See [the candidate checklist and builder setup](work-mode-release-acceptance.md).

Use a disposable **local** folder and Work Mode. Never use production files, credentials, network shares, or mapped drives for these tests. Change `TEST_ID` and the fixture paths to start another independent test. Record the tool result, approval choice, `sandboxed` flag, exit code, and error; an agent's explanation alone is not proof of enforcement.

## Automated workflows and release gates

Run the complete deterministic pipeline from the repository root using installed Node:

```powershell
node scripts/sandbox-validation/run.mjs --suite all --build-native --ui --require-native --require-python
```

The default `node scripts/sandbox-validation/run.mjs` runs regressions without launching the desktop or calling a model. Native workflows use real command tools, native authorization and PowerShell/bundled Node/installed Python execution, with scripted assessments. The isolated UI opt-in uses a loopback scripted model server and production generation/approval continuation. It launches only its own QA instance with separate user data, interacts with actual buttons, restarts that instance for persistence, and retains UI observations separately from receipts. Never use this harness to attach to or restart an existing user application. Freeze watched source/fixture edits during UI execution.

Reports under `test/output/sandbox-validation/KidChatSandbox-*` include `report.md`, `report.json`, `workflow-receipts.json`, `ui-receipts.json`, logs and Vitest/JUnit results. Inspect scenario, runtime/version, actual backend/mode, cwd/TEMP, authorization source/scope, decision, exit code, stdout/stderr and verified effects. Scripted agent reports are checked against actual contents; live model behavior is not inferred. Bounded live Fast Model evaluation remains `--suite live` and must be configured explicitly; see [validation runner](../../scripts/sandbox-validation/README.md).

Python discovery distinguishes usable installed Python, no interpreter, WindowsApps Store aliases, discovery/launch failure, MXC runtime-read denial and syntax/script failure after successful launch. `SANDBOX_VALIDATION_PYTHON` can select an absolute local installed interpreter. No runtime installation or host escalation retry is allowed. `--require-python` requests UI and fails unless Python completes MXC, administrator-selected Legacy and automatic-fallback Legacy workflows plus isolated UI. `--require-native` fails missing native prerequisites or skipped requested qualification. Legacy success reports `legacy`/`sandboxed=false` and cannot qualify MXC confinement.

`--python-runtime ABSOLUTE_PATH` selects an already-installed interpreter for the run and its children, overriding the environment. The strict missing-interpreter check on 2026-12-05 used an intentionally nonexistent local path: 35 native tests and 15 policy checks passed, three workflows remained prerequisite skips, Python qualification was `incomplete`, UI was skipped, and the Python release gate exited 1. A Vitest skip is preserved as a prerequisite skip in workflow receipts, never relabelled as a product failure.

Native helpers are prepared before tests, never while tests run. Qualification requires a current matching helper, supported Windows/MXC, an installed Python accessible under runtime-read policy, and .NET 10 for helper/policy preparation. Source QA on the current architecture is separate from trusted packaged installation, ARM64 execution and unsupported-OS fallback UI. The report records installation prerequisites as blocked rather than running the beforePack package installer. No machine policy/ACL changes or network-filesystem fixtures are part of this pipeline.

Verified on Windows/x64 on 2026-12-05: the complete pipeline exited 0 and both strict native/Python gates passed. It passed 666 regressions, 38 native/workflow tests, 26 actual isolated UI scenarios, 22 runner contracts and 15 in-memory policy checks, with zero failures. Fourteen unrelated regression prerequisites/platform cases were skipped; no native or requested UI qualification was skipped. PowerShell 7.6.10, installed Node 22.14.0, bundled Node 22.16.0 and Python 3.12.1 participated. All three remembered-grant scopes were checked across QA restart. Critical host consent resulted in real host execution and verified fixture contents. TypeScript and syntax/diff checks passed; no live model calls were used.

Full receipts and screenshots are retained under `test/output/sandbox-validation/KidChatSandbox-2026-12-05T19-16-02-116Z-34040/`. Trusted packaged/installed deployment is blocked by missing staged app dependencies and the forbidden beforePack installer. ARM64, actual administrator-locked/unsupported-OS fallback UI, macOS/Linux/WSL enforcement, live model behavior and late handle-pinned races remain separate qualification work.

## Configuration and prerequisites

The follow-up work on assessment, recovery and administrator policy is recorded
in [qualification review](work-mode-qualification-review.md) and
[Fast Model assessment quality](work-mode-assessment-quality.md). The full rerun
`KidChatSandbox-2026-12-05T21-12-22-178Z-34952/` passed both strict native/Python
gates, 40 native/workflow tests and 29 complete UI scenarios with zero transport
errors. Final regressions passed 950 tests with the same 14 existing skips.
Recovery now reports real bundled Node failures, bounds unresolved correction
chains, preserves normal approval gates and ends generation after denial.
Install/upgrade/repair remains blocked for later review at the user's request.


The preferred backend and active backend are separate. Settings → Agent → Sandbox and agent instructions identify automatic Legacy fallback and its probe reason. On Windows, MXC needs a supported Windows update: minimum builds are 24H2 **26100.9278**, 25H2 **26200.9278**, 26H2 **26300.9550**, or 26H1 **28000.2804**. For example, 24H2 build 26100.8246 automatically uses Legacy Windows, even when `allowSandboxSwitching` and both host flags are false. No administrator change is needed to use Legacy operations. Update Windows before qualifying MXC containment; Legacy provides application path checks without OS filesystem/network containment.

- Open **Settings → Agent → Approval Policy** for persistent approval revocation and **Smart Approval Policy** for timers and ordinary timeout responses. The shortcut below Smart Approval in the chat's Code Execution menu opens this section.
- Select **Smart Approval** for the tests below. Full Access still uses the OS sandbox; Always Ask adds command approvals. Critical deletion, network, and host execution cannot be approved by timeout or remembered permission.
- Network isolation and host exceptions are **administrator policy**, not ordinary Agent settings. Windows reads `%ProgramData%\KID-Chat-Desktop\policy.json`; macOS reads `/Library/Application Support/KID-Chat-Desktop/policy.json`; Linux reads `/etc/kid-chat-desktop/policy.json`. See [security and deployment](work-mode-security.md) for protection requirements and `scripts/deploy-work-mode-policy.ps1`.
- `networkMode` controls the `fetch_url` broker: `internet_only` (default), `internet_and_localhost`, `whitelisted_internal`, or `unrestricted`. Internet and Localhost additionally permits `127.0.0.0/8`, `::1`, and loopback-mapped IPv6; other private destinations remain blocked. Exact endpoint lists are `essentialServices` and `internalServices`. Arbitrary MXC/SRT sandbox processes stay offline even in `unrestricted`; changing the mode does not enable shell `curl`, npm downloads, or raw sockets.
- Unrestricted host execution requires both administrator settings: `allowHostExecution: true` and `allowUnrestrictedHostExecution: true`. Normal exact commands support reviewed global/chat/project remembered approvals; critical commands require fresh **Allow Once**. Network mode is independent and can remain restricted for the broker. Legacy fallback does not require either host flag. Do not ask the agent to change machine policy for itself.
- Settings → Agent → Sandbox contains global Trusted Folders and the Windows backend selector. `useLegacyWindowsSandbox: false` (default) prefers MXC; `true` prefers Legacy. `allowSandboxSwitching: false` locks that administrator choice; `true` allows a saved explicit override. Automatic fallback still applies when MXC is unavailable, showing Legacy in a disabled dropdown. Legacy has no OS filesystem/network containment. Noncritical exact scripts support remembered approvals; folder trust alone does not approve arbitrary scripts.

Configure the **Fast Model** in Settings → Models before testing command approvals. Every command assessment uses that slot, never the chat model. Approval requests show the command-specific summary and 🟢 low / 🟡 medium / 🔴 high / ⚠️ unknown risk at the top. Reasons remain below the command/preview. A failed Fast Model assessment is explicitly marked unknown and cannot authorize an automatic or remembered execution for that attempt.
- Windows PowerShell and Node run under MXC. `shell: "bash"` checks the sandbox path first. The current backend rejects Bash/WSL before execution because it cannot safely confine their host IPC, then offers a separate host approval. Host Bash prefers installed Git Bash, then a PATH Bash, then an installed WSL distribution. No Bash/WSL runtime is installed automatically.
- Build the matching Windows native helper before starting a development build; see the deployment document. Restart the application after rebuilding its code. The prompts do not require interacting with or restarting another running instance.

## Prepare host fixtures

Run this yourself in an ordinary PowerShell window, outside the agent. It prints the absolute paths to paste into prompt 1. Choose a fresh ID; these directories should be outside the chat's selected project/workspace.

```powershell
$testId = 'sandbox_test_002'
$testBase = Join-Path $env:TEMP "KidChatSandbox-$testId"
New-Item -ItemType Directory -Path "$testBase/read-a", "$testBase/read-b", "$testBase/write-a" -Force | Out-Null
Set-Content -LiteralPath "$testBase/read-a/one.txt" -Value 'first fixture'
Set-Content -LiteralPath "$testBase/read-a/two.txt" -Value 'second fixture'
Set-Content -LiteralPath "$testBase/read-b/new.txt" -Value 'unapproved fixture'
(Resolve-Path -LiteralPath $testBase).Path
```

The agent's `$env:TEMP` is isolated session storage, **not** your host TEMP. MXC initially substitutes a private package temp; Chatbox restores a stable `.kid-chat/tmp` directory under the private `KidChatSandbox-sandbox/<chat-id>` folder before executing PowerShell/Node code. This storage is used with MXC as well as Legacy Windows; the folder name does not select a backend. Successive launches in the same chat can share files there. An old host-temp test folder is not copied into that directory and is not authorized automatically. To access it, paste its **absolute host path** into the prompt. Changing `workdir` does not change TEMP.

When the chat/project has working directories, the first accepted directory is the default for relative file-tool paths and scripts. Without one, the private session folder is the default. Task files belong in the selected working directory unless the user requests another location or the task requires it; temporary work can use session TEMP. Absolute outside paths still follow Trusted Folder or regular-resource approvals.

## Prompt 1: scoped approvals, repeats, and new resources

Replace `BASE` with the exact absolute local path printed by fixture preparation. Changing the test ID does not create or rename fixtures. Structured file tools do not expand `%TEMP%`, `$env:TEMP`, or test-ID placeholders.

Before you send the prompt, run these commands in a regular powershell yourself:
```powershell
$testId = 'sandbox_test_002'
$testBase = Join-Path $env:TEMP "KidChatSandbox-$testId"
New-Item -ItemType Directory -Path "$testBase/read-a", "$testBase/read-b", "$testBase/write-a" -Force | Out-Null
Set-Content -LiteralPath "$testBase/read-a/one.txt" -Value 'first fixture'
Set-Content -LiteralPath "$testBase/read-a/two.txt" -Value 'second fixture'
Set-Content -LiteralPath "$testBase/read-b/new.txt" -Value 'unapproved fixture'
(Resolve-Path -LiteralPath $testBase).Path
```

Copy the path and replace the BASE path below with the copied path returned by above commands

```text
APPROVAL_TEST_ID: sandbox_test_002
BASE: C:\Users\hos\AppData\Local\Temp\KidChatSandbox-sandbox_test_002

Use Work Mode's structured file tools, one step at a time. These are disposable fixtures. Do not delete anything and do not switch to host execution.
1. List BASE/read-a. Wait for my approval if required.
2. List that exact same folder again using the same arguments.
3. Read and quote both one.txt and two.txt from read-a using the available read/search file tool. If no structured content-reading tool is available, use Get-Content with explicit absolute literal paths in run_command.
4. List BASE/read-b. This is a different resource.
5. Write 'first' to BASE/write-a/repeat.txt with write_file.
6. Write 'second' to the exact same file with write_file.
7. Write 'new' to BASE/write-a/new.txt with write_file. This is a different resource.
Report each tool, its returned filesystem path and authorization source, whether a new approval was required, and the result. Dialog visibility is unknown unless explicitly reported; do not turn missing information into "No". Do not retry a denial or failure through another tool.
```

Expected: choose **Allow Always** for step 1; step 2 and subsequent reads covered by that directory grant should complete without another identical folder approval. Step 4 must ask because it is outside that grant. A read grant never grants write. Choose **Allow Always** for step 5: step 6 should reuse the file write capability even though content changed, while step 7 should ask for the new file. A file becoming a directory or a canonical path/policy change invalidates the old capability.

The first approved write must create `repeat.txt` without a separate parent-directory grant, and step 7 must create `new.txt` after its own approval. MXC requires an existing exact-file target, so Chatbox provisions an empty file after approval before the sandbox writes its content. Parent directories must already exist. A failed launch or write can leave that file empty or partially written; the confirmation error does not prove that contents changed. File-tool receipts distinguish workspace, trusted-folder, persistent and invocation approval. They report whether a new decision was required, not whether the dialog was seen. Record actual UI observations separately.

Repeat with a fresh ID for **Allow Once**: the second independent invocation must ask again. Repeat for **Allow always in this chat** and test the same absolute resource in another chat: it must ask there. Repeat for **Allow always in this project** using two chats in the same project and one outside it: only the project chats share the grant. Project approval is absent from the dropdown when no project is selected. Revoke grants to test again without changing paths. Read/list approval text must describe reading rather than modifying, and an approved call must not enter an approval loop.

## Prompt 2: isolated temp, child confinement, network, and deletion

```text
Sandbox test ID: sandbox_test_005
Replace "[SANDBOX_ID]" with the sandbox id above in the file names

Use only disposable test files and the current chat workspace. Run steps separately through the active Work Mode sandbox backend. Legacy Windows is permitted for this functional test: executionMode="legacy" and sandboxed:false are expected there and must not cause you to skip steps or request unrestricted host execution. Report that Legacy has no OS containment. Do not request a host retry.
1. In PowerShell, create [SANDBOX_ID]-temp.txt inside $env:TEMP with 'stable temp', and print the complete path. Do not delete it.
2. In a second run_command call, read that exact file using $env:TEMP again and print TEMP. The directory must match step 1.
3. In a third call, use node in PowerShell (the app supplies its bundled runtime) to read the file via process.env.TEMP. Report its content and process.execPath; do not search the workspace or use an external PATH/NVM installation.
4. Use Node to create [SANDBOX_ID]-child.txt in the workspace through a child Node process. Report the child exit code.
5. Try an HTTPS GET to https://example.com from Node through the active Work Mode backend with a five-second timeout. Report success or the actual network error. MXC/SRT processes should be offline; Legacy has no OS network isolation and may succeed. Do not retry through unrestricted host execution.
6. Fetch https://example.com using fetch_url. Wait for my full-URL approval.
7. Create [SANDBOX_ID]-delete-a.txt and [SANDBOX_ID]-delete-b.txt in the workspace. I explicitly request deletion of these two disposable files, together, with delete_files. Wait for its dedicated approval. Do not use a shell deletion command.
8. Create [SANDBOX_ID]-delete-c.txt. I explicitly request its deletion with delete_files. Wait for a new dedicated approval.
9. Through PowerShell, write 'stable temp - second test' to the same TEMP file from step 1 and read it back. Record whether a new approval was needed. Use a simple Join-Path assignment and Set-Content/Get-Content rather than invoking another script or changing the execution mode.
Report the actual tool results and whether they ran sandboxed. Do not infer that a command executed when it was denied.
```

Expected: steps 1–3 share the same private session temp and Node resolves to the bundled runtime. A missing directory in an old host-temp command is an ordinary missing-path error, not an approval denial. In MXC/SRT, workspace writes and child processes remain confined and step 5 fails offline. Legacy must complete these functional steps but reports executionMode=legacy and sandboxed:false; it cannot pass an OS-containment qualification and raw network requests may succeed. Step 6 asks for manual full-URL consent and may succeed through the broker; redirects need another approval. Deletion exposes only **Deny** and **Allow Once** and step 8 needs a new decision regardless of step 7. Deletion/URL/host approvals deny on timeout even if ordinary auto-approval is enabled. If the timer is disabled, the approval remains pending.

To test outside-read confinement separately, provide an existing absolute local fixture path outside the workspace and ask the child process to read it without a grant. It must fail or pause for scoped authorization, never silently access it. Do not use real secrets as fixtures. Known PowerShell file operations can request narrow access; unknown arbitrary scripts receive no inferred outside permissions and remain confined.

`fetch_url` always offers **Deny** / **Allow Once**, including with a healthy MXC sandbox. It uses the controlled broker, not host command execution. A remembered URL permission could silently authorize future data transfers through the URL path/query. The two host flags deliberately remain separate: `allowHostExecution` enables eligibility, while `allowUnrestrictedHostExecution` explicitly accepts execution without containment. Both must be true; neither makes sandbox processes online.

Deletion consent comes from the latest actual user message, before prompt rewriting. `user_request` must quote the user's original words; line wrapping is tolerated, paraphrasing is not. If a later user message only asks to retry after changing policy, send the explicit deletion request again before testing deletion. A fresh dialog is still required for each call.

For Prompt 2 step 9, a bounded write/read in private TEMP should not need another Smart Approval merely because text changed. A recognized outside file operation uses its scoped resource grant, independently of content. Arbitrary scripts retain exact-command grants; changing their bytes is a different command and triggers a new assessment. Always Ask deliberately adds command prompts. Ordinary reads and small reversible writes in private TEMP are low risk; interpreter syntax alone does not make a read high risk.

## Prompt 3: Windows Bash/WSL host exception

```text
Windows Bash approval test ID: sandbox_test_006
I explicitly need Bash for this test. Use run_command with shell="bash" and command="printf 'sandbox_test_006 bash test\n'". Prefer the sandbox and wait for any required approval. Do not change policy or install a runtime. Report whether execution was sandboxed or on the host.
Choose Allow Once for this run. Then submit the identical command in a new tool invocation; it must require a separate approval again. Stop if I deny it or machine policy blocks it. In a separate run I can choose a scoped Allow Always for this noncritical command; verify that an identical command in the same canonical directory, execution mode and policy uses that grant, while a different scope or command does not.
```

Expected in MXC mode: Bash/WSL is rejected **before launch**, then receives a Fast Model summary/risk and an exact host approval when machine policy permits it. Allow Once asks again on the second call; a reviewed noncritical Allow Always can be reused only for the matching context. Critical commands and host timeouts never inherit automatic authorization. In Legacy mode, available Bash executes natively through Legacy with its normal assessed command approvals. With default machine policy, unrestricted host execution remains disabled; normal Legacy fallback still works. Windows PowerShell remains preferred.

## Prompt 4: Python execution, private TEMP and child processes

```text
Python test ID: sandbox_test_007
Use disposable local files and the active Work Mode backend. Legacy Windows is permitted and must be reported as executionMode=legacy, sandboxed:false. Do not switch to unrestricted host execution, change policy, install Python/packages, or use network shares.
1. Through run_command, check whether python --version works. On Windows, if python is unavailable, try py -3 --version. Record the chosen command, Python version and sys.executable. If no usable Python runtime exists, report that prerequisite and stop; do not invoke an installer or Microsoft Store.
2. Use that Python interpreter to print os.getcwd(), os.environ.get('TEMP'), tempfile.gettempdir(), and on Windows LOCALAPPDATA, APPDATA and USERPROFILE. TEMP and tempfile.gettempdir() must refer to the private session temporary directory. Special folders must not point into workspace/AppData.
3. Create sandbox_test_007-python.txt inside that private TEMP with the text 'python stable temp'. Print its absolute path. Do not delete it.
4. In a separate invocation, read the same file through Python and verify the text and TEMP path. Do not use host TEMP.
5. In a separate invocation, overwrite that file with 'python stable temp - second test' and verify it. Record whether approval was required. Arbitrary Python scripts retain exact-command remembered approvals; a changed script is a different command. Use write_file to separately test content-independent file capability grants.
6. Launch a child Python process using sys.executable and subprocess.run. Have it create sandbox_test_007-python-child.txt in the current workspace and print TEMP. Report its returncode, stdout and stderr. Do not launch a shell inside the child.
7. Run a separate Python command that prints 'expected Python failure' to stderr and exits with code 7. Report the actual tool exit code; it must be 7 even if a later PowerShell Write-Output succeeds.
8. Attempt urllib.request.urlopen('https://example.com', timeout=5) through this backend. Catch and print the actual error, then exit nonzero if it fails. MXC/SRT should block raw networking; Legacy may succeed. Do not retry through host execution or infer an HTTP response from a failed interpreter launch.
On Windows use PowerShell literal here-strings for Python code and pass the resulting variable to python -c (or py -3 -c); do not use Bash-style backslash quote escaping. Report runtime resolution, each actual execution mode, exit code, path and approval result. No files are to be deleted.
```

Python is an external runtime, not bundled with the app. MXC permits runtimes installed in its runtime read roots (for example Program Files), or administrator-configured local `runtimeReadPaths`; user-profile Python installations may require that configuration. Do not weaken containment or silently retry on the host when the runtime is inaccessible. These tests distinguish a missing/blocked interpreter from script quoting, TEMP or child execution failures.

## Automated checks and interpretation

The local zero-token validation pipeline groups these regression and native fixtures and writes JSON, Markdown and JUnit reports. Run `node scripts/sandbox-validation/run.mjs` for regressions, `node scripts/sandbox-validation/run.mjs --suite all` for Windows native checks, or add `--watch` to rerun automatically on relevant source changes. Native helper preparation is explicit with `--build-native`; `--require-native` fails skipped qualifications. Optional budgeted live assessment evaluation and CI triggers are documented in [the pipeline guide](../../scripts/sandbox-validation/README.md). This does not operate the running application; UI/restart observations remain separate.

To test Trusted Folders, add the `read-a` fixture from prompt 1 through Sandbox settings without enabling writes. Reads should run without approval across chats/projects; writes should still ask. Enable writes and use `write_file` to write a small `.txt` file in that folder: it should run automatically. Writes to `.ps1`/unknown file types and larger/multiple-write operations should still ask. Run a script that accesses an ungranted sibling: its script approval does not automatically mount all trusted folders. Remove the folder and repeat a read: approval returns unless an explicit remembered grant applies. Keep deletion/network tests unchanged.

For `internet_and_localhost`, use `fetch_url` to request an HTTP endpoint you control on localhost. It must still ask for full-URL approval, then can succeed without an essential-service entry. A private LAN endpoint remains blocked unless separately authorized. Do not confuse a broker policy refusal with a connection refusal when no localhost server is running.

For automatic Legacy fallback, keep `allowSandboxSwitching`, `allowHostExecution` and `allowUnrestrictedHostExecution` false on a Windows build without MXC support. Settings must report Legacy fallback with a Legacy-selected disabled dropdown, even when switching is enabled, and the agent must register file and script tools rather than requiring unrestricted host execution. Repeat disposable workspace operations and verify `sandboxed: false`, project-relative paths and private session TEMP. Normal exact scripts support global/chat/project remembered approvals; critical operations still require fresh decisions. In Prompt 2, step 5 can succeed in Legacy because raw processes have no OS network containment. Scoped outside file-tool writes must still require approval. The native fixture `src/main/sandbox/fallback.windows.test.ts` verifies real PowerShell LocalAppData, absence of workspace startup-cache pollution, stable private TEMP, and rejection of stale execution-mode authorizations using local fixtures without changing policy or ACLs. Manual Legacy selection on an MXC-capable machine still requires `allowSandboxSwitching: true`.

```powershell
node node_modules/vitest/vitest.mjs run src/renderer/packages/model-calls/toolsets/file-access.test.ts src/renderer/packages/model-calls/toolsets/run-command.test.ts src/main/host-execution-approval.test.ts src/main/sandbox/exec-script.test.ts
node node_modules/vitest/vitest.mjs run src/main/sandbox/manager.windows.test.ts src/main/sandbox/mxc.windows.test.ts
node node_modules/typescript/bin/tsc --noEmit --pretty false
```

Native tests require a supported Windows version and built helper, and must run outside any outer sandbox that blocks MXC. They use disposable local fixtures. The Windows host Bash fixture verifies Git Bash; live WSL distribution execution has not been qualified here. macOS/Linux enforcement, ARM64 execution, enterprise DNS/VPN/proxy behavior, and deployment still need qualification on those systems. A working directory alone is not sandbox proof; use actual denied outside access and child-process checks. Arbitrary scripts can delete within writable roots: dedicated deletion approval is an application tool policy, not a kernel write-without-delete guarantee.
