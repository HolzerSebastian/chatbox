# Desktop Work Mode security and deployment

> Last updated: 2026-12

Work Mode now uses Microsoft MXC ProcessContainer on Windows and the existing sandbox-runtime backend on macOS/Linux. A working directory is not containment. This document describes implemented guarantees and qualification gaps; it is not a production-readiness certification.

**Release blocker found 2026-12-06:** a pre-existing hard link in a writable
workspace allowed an MXC workload to read/write an ungranted outside file.
Directory/workspace grants do not inherit the exact scoped-file hard-link check.
The strict native suite now exercises this failure and late alias insertion;
passing older confinement cases does not certify this candidate. See
[release acceptance and builder prerequisites](work-mode-release-acceptance.md).

The current remediation refuses directory and writable-file grants in the native helper before
spawning a workload. Both read and write directory grants can expose an outside
object by alias, and a preflight scan cannot enforce late insertion. Exact-file
grants now acquire native no-delete handles, compare reviewed object/ancestor
identities, reject existing hard links and retain those handles until process
completion/disposal. Read-only file leases also prevent writes during use.
The additional native lease test still permits late alias insertion and remains
an active failure; a no-delete handle alone does not guarantee unique names.
The current directory and ordinary writable-file grants return an explicit
filesystem policy refusal without a backend retry. The existing
confinement/runtime tests remain active and must pass with an enforceable
filesystem design before release. Native handle checks are a separate gate.

The managed PowerShell integration supports one approved existing regular project
file of up to 64 KiB. The standard all-users installer registers a protected
volume service. The service provisions and unmounts its own NTFS VHDX and
accepts only lease allocation and release over a local pipe. The user-level
runner stages the reviewed bytes on that volume and runs Windows PowerShell
inside MXC. The command uses the project-relative path and the app receipt keeps
the original project path. A job that fails or is cancelled cannot write back.
The runner compares the approved object's identity and preimage before writing.
A lost lease keeps the disk attached for administrator inspection because
workload exit has not been confirmed. The single slot bounds retained disks.

## Native integration

The MIT-licensed Microsoft.Mxc.Sdk 1.1.0 runs in a self-contained .NET helper. The published Node SDK requires Node 24; this application uses Node 22. PowerShell classification uses the official System.Management.Automation AST. The project and NuGet lockfile pin the SDK, parser and serviced runtime/cryptography dependencies. References checked during implementation:

- [Microsoft MXC](https://github.com/microsoft/mxc), [license](https://github.com/microsoft/mxc/blob/main/LICENSE.md), [OS support](https://github.com/microsoft/mxc/blob/main/docs/backends/process-container/os-version-support.md).
- [Codex MXC implementation](https://github.com/openai/codex/tree/main/codex-rs/mxc-sandbox), used to check native probing, job ownership and PowerShell startup policy.

Microsoft lists ProcessContainer starting at Windows 11 24H2 build 26100.9278, 25H2 build 26200.9278, 26H2 build 26300.9550, and 26H1 build 28000.2804. Runtime probing and request admission remain authoritative. No VM, WSL, sandbox user, ACL fallback, or per-launch elevation is installed. Native assets ship in the SDK. Microsoft documents required SDK diagnostic events in its [telemetry policy](https://github.com/microsoft/mxc/blob/main/docs/telemetry.md).

Build before Windows packaging:

```powershell
./scripts/build-mxc-runner.ps1 -Architecture x64
./scripts/build-mxc-runner.ps1 -Architecture arm64
pnpm run build
```

On Windows, `pnpm run dev`/`start`, main builds (including aggregate builds and packaging), and native Windows tests now check the helper automatically. Missing or changed native inputs/output trigger a locked .NET 10 restore and architecture-specific publish; current artifacts are reused. The packaging hook checks the actual package architecture independently of the development architecture. Web builds, formatting, and ordinary unit tests do not require the helper. The .NET 10 SDK is required only when a rebuild is necessary. `scripts/build-mxc-runner.ps1` remains available for an explicit build.

The existing after-pack hook copies the matching helper and notices to `resources/mxc`; missing helpers fail packaging. NinjaOne should deploy the signed installer machine-wide under Program Files in silent/all-users mode. A per-user installation outside Program Files cannot enable MXC. Repair/upgrades replace the complete native directory. Machine policy remains independent of user settings and backups. Check health with `resources/mxc/KidChat.MxcRunner.exe --probe`.

PowerShell and Node are supported inside MXC. Git Bash/MSYS and WSL require host IPC namespaces which this policy cannot safely grant. Windows `run_command` accepts `shell: "bash"`, rejects the MXC launch before execution, and offers a separate assessed host approval bound to that failure. Administrator host permission remains mandatory. Noncritical exact host commands can use a reviewed remembered grant; critical operations require Allow Once, and timeout approval cannot authorize host execution. Host Bash uses the existing Git Bash/PATH Bash/WSL resolver. PowerShell remains preferred. PowerShell can report blocked `InitializeDefaultDrives` discovery while completing commands successfully; this diagnostic is preserved rather than granting other drives. Chatbox restores TEMP/TMP to the session `.kid-chat/tmp` inside PowerShell/Node after MXC initializes the process, so temp files survive successive launches. Legacy uses the real Windows profile/LocalAppData for PowerShell startup metadata while keeping TEMP private. Host-temp resources from older chats require explicit absolute paths and scoped approval; they are not copied or implicitly granted.

PowerShell's `node` command invokes the bundled runtime directly in both MXC and Legacy Windows, independently of PATH/NVM installations. Use `process.execPath` for child Node processes; these inherit their parent's execution boundary. Windows `HOME`, `USERPROFILE`, `APPDATA` and `LOCALAPPDATA` are initialized from native Windows special folders, independently of the working directory and private TEMP. MXC redirects LocalAppData (including the known-folder API) into its package `AC` directory beneath the real profile's `AppData\Local\Packages`; it must not create that profile structure under the workspace. Legacy uses the actual Windows special folders. These paths do not grant general access to the user's profile inside MXC.

## Protected administration

Settings distinguishes the selected backend from the active backend and shows the native probe's fallback reason. Agent tool instructions report automatic Legacy fallback rather than a missing sandbox. Unsupported Windows builds use Legacy Windows without requiring administrator permission; an OS update is needed only to enable MXC containment. Host policy flags do not enable MXC and are not required for Legacy operations. Trusted-folder validation explains the rejected path and whether it is too broad, application storage, a system directory, or protected credentials. Windows paths are checked against Windows system roots; POSIX roots such as `/dev` do not block ordinary folders under `C:\dev`.

Policy locations are `%ProgramData%\KID-Chat-Desktop\policy.json`, `/Library/Application Support/KID-Chat-Desktop/policy.json`, and `/etc/kid-chat-desktop/policy.json`. Windows uses native owner/ACL/reparse checks; Unix requires root ownership, non-writable ancestors and no symlinks. Invalid policy fails closed.

On Windows, the policy file and its immediate directory reject all untrusted write access. Higher ancestors must have trusted ownership, no reparse points, and no untrusted delete/rename, delete-child, permission-change, or ownership-takeover rights. Ordinary child creation and metadata writes on ancestors such as `C:\ProgramData` are permitted: they do not authorize replacement of the separately protected policy subtree. Do not remove standard `ProgramData` permissions to satisfy the validator. Validation failures report the affected path and a bounded reason; workload command/environment output is not included.

Missing policy uses:

```json
{
  "version": 1,
  "networkMode": "internet_only",
  "essentialServices": [],
  "internalServices": [],
  "runtimeReadPaths": [],
  "allowHostExecution": false,
  "allowUnrestrictedHostExecution": false,
  "allowSandboxSwitching": false,
  "useLegacyWindowsSandbox": false,
  "allowLocalMcp": false
}
```

### Policy configuration reference

These are all supported top-level keys in `policy.json`. Only `version` is required; omitted options use the defaults below. Unknown keys and invalid values are rejected. Boolean values must be JSON `true` or `false`, without quotation marks. An empty array (`[]`) configures no entries.

| Option | Default | Allowed values and purpose |
| --- | --- | --- |
| `version` | Required | Integer `1` only. Identifies the policy file format, not the application version. Other versions are unsupported. |
| `networkMode` | `"internet_only"` | `"internet_only"`, `"internet_and_localhost"`, `"whitelisted_internal"`, or `"unrestricted"`. Controls destination access through the agent's `fetch_url` HTTP/S broker. See the mode table below. |
| `essentialServices` | `[]` | Array of at most 128 service endpoint objects. Matching endpoints are permitted in **every** network mode, including private or localhost endpoints. Use for services that agents must be able to request regardless of the selected mode. User approval is still required. |
| `internalServices` | `[]` | Array of at most 128 service endpoint objects. Adds internal-service exceptions in `whitelisted_internal`; `unrestricted` permits internal destinations generally. Listing a service does not enable it in `internet_only`. The general loopback exception in `internet_and_localhost` still applies. Entries also identify internal services hosted on public IPs, so those are not mistaken for ordinary public internet destinations. |
| `runtimeReadPaths` | `[]` | Array of at most 128 nonempty path strings. Adds read access for sandbox process dependencies, such as a compiler/toolchain installed outside the built-in runtime paths. Use narrow, absolute local file/directory paths. It grants no write access and does not classify the path as a workspace or Trusted Folder. |
| `allowHostExecution` | `false` | `false`: unrestricted host command execution is disabled. `true`: host commands become eligible only when `allowUnrestrictedHostExecution` is also `true` and the user authorizes the exact command/context. Noncritical commands support global/chat/project remembered approvals; critical commands require Allow Once. This does not move normal Work Mode commands out of their selected backend. |
| `allowUnrestrictedHostExecution` | `false` | `false`: host command execution remains disabled even if `allowHostExecution` is `true`. `true`: explicitly accepts that approved host commands run outside sandbox filesystem/network protections. Both host flags must be `true`. This is independent of `networkMode`, and workloads are not elevated to administrator. |
| `allowSandboxSwitching` | `false` | Controls **manual user selection only**. `false`: the administrator's `useLegacyWindowsSandbox` default is enforced, ignoring user overrides. `true`: enables the user's MXC/Legacy Windows selector, starting from the administrator's default. Unavailable MXC automatically falls back to Legacy Windows; the fallback selector stays disabled. macOS/Linux continue using SRT. Neither this flag nor the host flags block automatic Legacy fallback. |
| `useLegacyWindowsSandbox` | `false` | Windows backend default: `false` selects MXC when available; `true` selects Legacy Windows. With switching disabled this locks the backend; with switching enabled an explicit user selection can override it. Legacy has application path checks and approvals but **no OS filesystem/network containment**. Ignored on macOS/Linux. |
| `allowLocalMcp` | `false` | Boolean reserved for local MCP support. **Neither `false` nor `true` currently enables local stdio MCP servers**; that execution path remains disabled. Configured remote MCP integrations retain their existing behavior. |

#### `networkMode` values

Network mode controls the HTTP/S broker, not a system-wide firewall. All four modes still require manual full-URL **Allow Once** approval, including for essential services. They do not grant filesystem access, enable SMB/network shares, or turn on network access for arbitrary MXC/SRT processes. Configured application model connections and remote MCP integrations use their existing transport/authentication paths.

| Value | Permitted broker destinations | Typical use |
| --- | --- | --- |
| `"internet_only"` | Public internet plus exact `essentialServices` exceptions. Unlisted internal/private, loopback, link-local and other special-use destinations are blocked. Declared internal services remain internal even when hosted on public IPs. | Default isolation when agents need public HTTP/S resources and only a few explicitly designated internal services. |
| `"internet_and_localhost"` | The same public internet and essential-service access, plus loopback: `127.0.0.0/8`, `::1`, and IPv4-mapped IPv6 loopback. A hostname such as `localhost` qualifies for this exception only when every resolved address is loopback. Other private/LAN or link-local destinations remain blocked unless an essential-service exception applies. | Local development servers or local HTTP APIs without enabling general LAN access. A server still needs to be running on the requested port. |
| `"whitelisted_internal"` | Public internet plus exact `essentialServices` and `internalServices` exceptions. Other internal/private destinations remain blocked. | Agents need selected company HTTP/S services while retaining destination restrictions for the rest of the internal network. |
| `"unrestricted"` | Public and internal/private HTTP/S destinations, including loopback, without requiring an endpoint allowlist match. Manual URL approval, credential-free requests, TLS validation and broker limits remain in place. | Administrator-approved broad HTTP/S access when maintaining an internal endpoint allowlist is unsuitable. |

Host commands and Legacy Windows execution do not provide these sandbox network guarantees. Administrators can keep the broker in a restricted mode while separately accepting unrestricted host execution through the two host flags.

#### Service endpoint fields

Both `essentialServices` and `internalServices` use this object format. `host`, `port`, and `protocol` are required; `addresses` is optional. Unknown endpoint fields are rejected.

| Field | Allowed values | Meaning |
| --- | --- | --- |
| `host` | Exact DNS hostname or IPv4/IPv6 address; 1–253 characters. | The destination hostname/address, without a URL scheme, path, port, wildcard, or IPv6 brackets. Examples: `api.internal.example.test`, `127.0.0.1`, `::1`. Host matching is case-insensitive and normalizes a trailing dot. |
| `port` | Integer `1`–`65535`. | Exact destination port. URLs without an explicit port use `80` for HTTP and `443` for HTTPS. Other ports do not match the entry. |
| `protocol` | `"http"` or `"https"`. | Exact URL protocol. HTTP permits plaintext HTTP; HTTPS retains normal certificate validation. Allowing one protocol does not allow the other through this entry. |
| `addresses` | Optional array of at most 32 exact IPv4/IPv6 address strings. | Restricts an endpoint exception to these IPs and identifies internal services on public addresses. Every DNS answer must match a listed pin for that exception to apply. Omitted or empty means no IP pins. It does not replace DNS resolution; hostnames, CIDR ranges and wildcards are not IP pins. |

These entries describe endpoints, not URL paths. The user separately approves the complete requested URL, including path/query. Redirect destinations need their own approval. Pins restrict an allowlist exception; `unrestricted` permits destinations without requiring that exception to match. The `internet_and_localhost` loopback exception likewise permits loopback destinations independently of a service entry.

Example: permit a specific internal HTTPS API while retaining general internal-network restrictions. Replace the illustrative hostname/address with the actual service:

```json
{
  "version": 1,
  "networkMode": "whitelisted_internal",
  "internalServices": [
    {
      "host": "api.internal.example.test",
      "port": 8443,
      "protocol": "https",
      "addresses": ["10.20.30.40"]
    }
  ]
}
```

Example: allow manually approved host execution while keeping the HTTP broker restricted to public internet and essential-service exceptions:

```json
{
  "version": 1,
  "networkMode": "internet_only",
  "allowHostExecution": true,
  "allowUnrestrictedHostExecution": true
}
```

The user's `backend`, explicit `backendOverride` selection and `trustedFolders` are **user settings**, not supported keys in `policy.json`. An absent override follows the administrator's default; existing explicit Legacy selections are retained when switching is allowed. User settings, projects, Skills, Agents.md and remembered grants cannot change administrator policy. Machine policy is not included in user backups.

### Deploying and updating policy

Run `scripts/deploy-work-mode-policy.ps1 -PolicyFile <reviewed-local-json>` through NinjaOne as SYSTEM/administrator. Interactive non-elevated runs request UAC elevation automatically; denial stops deployment. `-NoElevation` supports managed noninteractive deployment, and `-ValidateOnly` checks the policy without elevation or machine changes. Ownership is assigned to Administrators in a separate `icacls /setowner` operation. The directory/file DACLs are then replaced with SYSTEM/Administrators full access and Users read access; inheritance and stale explicit grants are removed. Never invoke it from an agent to authorize itself. Resource/host grants recheck current policy; Unix sandbox configuration is rebuilt for each launch. Policy changes apply to subsequent launches, not retroactively to existing containers.

## User sandbox settings and folder trust

Settings → Agents & Memory/Agent → Sandbox appears below Approval Policy on desktop. Windows uses the administrator's default (`useLegacyWindowsSandbox`) and automatically uses Legacy when the native probe reports MXC unavailable. Fallback applies even with no policy file, switching disabled, and both host flags false. With switching enabled the user can explicitly choose either available backend; revocation restores the administrator's default. Saved overrides are preserved but ignored while locked or while MXC is unavailable. macOS/Linux retain SRT.

Legacy Windows restores native execution with application-level path checks and the new approval system. **It has no OS filesystem or network containment.** Scripts may bypass application checks after explicit approval. Settings and agent instructions identify the active Legacy backend and automatic fallback reason. Results identify legacy commands as `executionMode: "legacy"`, `sandboxed: false` based on their actual launch, even if settings change during execution. This describes the execution boundary; it does not disable registered command, script, bundled Node, child-process or file tools, and does not require a host retry. Requests to use the app's selected Work Mode backend may continue in Legacy; requests that explicitly require OS containment cannot be satisfied there. TEMP remains private session storage. File grants retain execution mode in their identity and must be reviewed again after a backend change. Host `user_exec` remains a separate two-flag administrator permission.

Automatic fallback is chosen before execution from native availability or the installation's MXC eligibility. A per-user installation outside Program Files uses Legacy automatically; its bundled helper still performs local-path checks, command planning and protected policy validation. MXC launches and unrestricted host approval policy retain the protected-installation requirement. A missing/corrupt helper or invalid protected policy is still a repair/policy error: Legacy also needs that helper. Per-command MXC launch failures are not automatically re-executed in Legacy, because a workload may already have started.

Trusted Folders are global user settings, included in settings backups. Direct structured reads automatically receive narrow, one-use resource capabilities. Write access defaults off; when enabled, automatic writes are limited to known data/document paths and low-risk operations. Multiple writes, append commands, larger writes, script/executable modifications, and unknown behavior retain approval boundaries. Workspace grants accept known medium-risk file operations; Regular resources retain scoped approval and remembered decisions. Unknown commands and scripts require command-specific authorization; noncritical exact commands can be remembered in every execution mode. Folder trust alone does not approve arbitrary scripts, deletion or network transfers.

Trusted paths must be existing, canonical local directories. Protected profile/app/credential resources remain forbidden; structured searches skip sensitive entries. Each automatic token revalidates current trust before execution. Removing a folder or disabling writes removes derived automatic permissions for subsequent operations, while explicitly remembered approvals remain independent. Trusted folders are not mounted wholesale for arbitrary scripts: only identified resource operations receive automatic scope. Canonical aliases and imported settings are revalidated locally. Current resource checks retain the replacement/hard-link qualification limitations listed below.

## Execution and approvals

- With MXC/SRT selected, commands remain inside the OS sandbox even in Full Access. Always Ask still asks before sandbox commands. Default permissions cover canonical selected workspaces, the session workspace, isolated temporary storage and necessary runtime paths. Parent environment secrets are excluded. Windows helper files are denied to workloads. Child processes retain confinement and MXC job lifetime. Administrator-enabled Legacy Windows has the weaker behavior described above.
- PowerShell AST planning recognizes literal read/list/write/append operations, including compound known operations. Unknown executables, aliases, expansions and unsupported arguments gain no inferred outside permissions. Arbitrary scripts/builds rely on enforced sandbox permissions. The advisory allowlist uses positive arguments and shell-quote parsing; unknown help/version flags cannot authorize execution. AI requires a supplied authorized capability context and cannot expand permissions. Scoped capability comparisons validate and normalize schema fields before comparison, so IPC/backup property order does not invalidate an otherwise identical approval.
- Direct read/list/search/write/edit/image tools authorize outside resources before reading content or previews and execute inside the sandbox. Mentioning a path is not consent. Read and write are separate. Scoped grants bind canonical resource, platform, execution mode and current policy. Directory capabilities cover descendants in the selected global/chat/project scope; ordinary content changes are excluded from identity. Known missing file permissions are bundled and checked independently; a partial grant cannot authorize the invocation.
- The first accepted chat/project working directory is the default for relative file paths and sandbox scripts. With no accepted directory, the private `KidChatSandbox-sandbox/<chat-id>` folder is the default. Private scratch TEMP stays under that session folder even when the default directory is a project. The folder name is independent of the selected backend. Explicit absolute paths keep their normal workspace/trusted/regular authorization. Structured file paths are literal and do not expand environment variables or fixture placeholders.
- Directory read grants cover child file reads in both MXC/SRT and administrator-enabled Legacy Windows, while execution mode and policy remain part of the identity. File-tool receipts expose the canonical path, authorization source and whether a new approval decision was required. They do not attest that an approval dialog was shown or seen.
- Main revalidates scoped writes before native admission without creating or changing the target. The current MXC helper refuses writable-file grants. A usable implementation must support approved creation at the exact target inside the confinement boundary while preserving sibling isolation and leaving the target untouched on admission refusal.
- Attachment payload writes and comparisons also run inside the sandbox. Large attachments use bounded 2 MiB chunks. An interrupted copy may leave a partial workspace file and reports failure; it never records a completed seed. Seed records are atomic app-owned files under `userData/attachment-seeds`, keyed by canonical workspace identity. Legacy workspace sidecars are ignored; existing uploads are reconciled without overwriting working copies. App storage is denied to workloads and scoped grants, including custom storage locations.
- The existing SHA-256/timestamp ledger adds optional inspectable capability metadata. Settings exposes individual revocation as well as revoke-all/revoke-age. Backup/import includes the ledger and metadata; destination policy/path revalidation remains mandatory. Legacy exact approvals cannot authorize host execution or silently broaden into capabilities.
- `delete_files` retains the explicit-user-request check, preview fingerprint, one-use token and Deny/Allow Once UI. System/managed resources are rejected. Arbitrary sandbox scripts have the effects permitted by their writable roots, including deletion: the backend does not provide a write-without-delete guarantee. The instruction to use `delete_files` is not claimed as a kernel per-operation restriction.
- Direct skill-script IPC and local stdio MCP launch are disabled because they cannot enforce session isolation. Use `run_command` for Skills. Remote services keep their own authentication and server-side authorization; local isolation is not claimed for remote execution. Trusted application model/MCP connections continue through the existing configured integrations. The agent broker is not a system-wide firewall for the application or remote servers.

Every command assessment and approval summary uses the configured **Fast Model** (`threadNamingModel`, or the configured remote Fast Model when that slot is automatic). The chat model is never a fallback. The Fast Model receives the actual shell, working directory, private TEMP, independently parsed file operations and sandbox/Legacy/host mode, and returns summary, reason, risk grade, criticality and an advisory decision. Simple requested reads and bounded reversible data writes in session roots can run automatically in Smart Approval, including interpreter commands assessed safe. Always Ask still pauses; unknown/unsafe or critical effects still require review. Commands are assessed on approved replays too. Deterministic resource and machine-policy restrictions remain authoritative. An unknown grade receives one reassessment with the same Fast Model; persistent uncertainty is reported honestly. Failed assessment reports its cause and disables automatic/remembered approval for that attempt.

PowerShell file planning recognizes literal targets, simple string assignments and `Join-Path` using the main-owned TEMP/TMP path, plus ordinary output statements. File capability approvals bind the resource and operation independently of write content. Unknown arbitrary scripts retain exact-command identity, so changing their script bytes requires reassessment and a new approval unless Smart Approval assesses the new command safe. New transient sandbox, command capture and test directories use `KidChatSandbox-*`; old artifacts retain read/preview compatibility and are not moved or deleted during upgrade. Native command exit codes are propagated through PowerShell even if a later output statement succeeds.

Installed Python is a first-class external runtime for these command workflows. Use its absolute executable through the registered script tools, and `subprocess.run`/`Popen` with `sys.executable` for children. Do not install Python, launch a Store execution alias, or retry a runtime-read denial through host execution. Python shares the stable session TEMP/TMP and selected cwd with PowerShell and bundled Node. MXC LocalAppData is virtualized under the real profile and can differ between containers; it is not a workspace `AppData` directory. The PowerShell wrapper preserves earlier failed cmdlets as well as native child exit codes.

Reviewed directory capabilities include native object identity; exact read capabilities reject file replacement while tolerating ordinary content changes. Pending file tokens snapshot the reviewed target and revalidate it before execution. Exact arbitrary-command identity includes the native cwd object, shell, backend and current policy. Command-associated resource prompts display and bind the actual command bytes; they do not grant inferred access from arbitrary Python/Node/PowerShell source. These checks reject tested pre-execution canonical/reparse/resource replacement; they do not claim handle-pinned protection against every late race.

One-use host and full-URL broker approvals bind the owner, chat and tool invocation. An invalid concurrent caller cannot consume the intended invocation's token. URL grants additionally bind the complete URL, and host grants bind policy/command identity even when the renderer omits the optional identity. Dedicated deletion still requires fresh per-invocation consent; arbitrary scripts can delete within writable roots.

The app's main-frame and document validation applies to sandbox IPC, host
execution and dedicated deletion. Resetting a chat revokes its pending
capabilities and preview URLs. Artifact reads, previews and exports resolve against
that chat's approved project and storage. On Windows the deletion helper
holds the reviewed tree and parent handles, checks their identity and metadata,
and marks the approved handles for deletion. macOS and Linux still revalidate
before pathname-based removal.

Approval requests show the emoji risk grade and command-specific summary **before** the exact command or file preview. The reason remains below. Normal exact commands support Allow Once and global/chat/project Allow Always in MXC, SRT, Legacy and host execution. Main binds each command grant to exact command bytes, the actual shell, canonical working directory, execution mode and current managed policy; summary wording and default/explicit equivalent shell arguments do not alter that identity. Older grants without this boundary require reapproval. Critical commands and dedicated deletion/data-transfer approvals retain fresh manual decisions.

Host execution still requires both `allowHostExecution: true` and `allowUnrestrictedHostExecution: true`, independently of network mode. Each authorized launch receives a fresh owner/invocation/command/canonical-cwd/shell-bound main token, whether the authorization is a current click or a matching noncritical remembered grant. AI recommendations, whitelist and timeout responses alone do not authorize unrestricted host execution. Administrators explicitly accept that host commands can bypass broker/sandbox network restrictions; the HTTP broker may remain restricted. No OS elevation occurs for workloads. Confirmed pre-launch MXC failures can receive one-use retry references; ordinary or uncertain partial failures never silently retry.

## Network and remaining restrictions

Arbitrary MXC/SRT processes are offline. Administrator-enabled Legacy Windows and host execution lack that OS network isolation. IP filtering cannot prove browsing-only/download-only behavior or confidentiality of encrypted transfers; the sandbox process path stays restricted. `fetch_url` uses a controlled HTTP/S broker and requires manual full-URL Allow Once consent because path/query data can transmit information. No cookies, application credentials, custom headers or bodies are forwarded. `download_to` supports bounded binary/text downloads into separately validated sandbox destinations, reviewed in the same once-only dialog.

Every DNS answer is checked, connections pin the checked address, proxy environment variables are ignored, and TLS validation remains enabled. Redirects are returned for another approval. Unlisted private, special-use, loopback/link-local, mapped-IPv6 and declared internal public-IP destinations are blocked in Internet Only. The new `internet_and_localhost` mode additionally permits loopback (`127.0.0.0/8`, `::1`, and loopback-mapped IPv6), including localhost names whose every DNS answer is loopback; it does not grant other private/link-local access. Essential endpoints work in every mode; additional internal endpoints require their configured mode. All requests still require manual full-URL approval. Sandbox processes remain offline in every mode. Downloads are bounded to 2 MB. Streaming large downloads, authenticated service-specific brokers, arbitrary process-network consent and a sandboxed local MCP lifecycle require additional implementation. SMB/UNC/mapped-drive access remains refused, including in Unrestricted, rather than silently weakening filesystem/network restrictions.

MXC cannot allow private outbound access while denying private inbound capability, which reinforces the offline process policy. MXC also documents independent hard-link-name permissions. Direct tools reject known hard-linked files; arbitrary scripts and hard-link/replacement races still need qualification. Handle-pinned root replacement, complete IPC adversarial coverage, resource exhaustion, enterprise DNS/VPN/proxy behavior, and unknown internal resources on public IPs are not certified. General shell capability taxonomy is intentionally conservative; unknown behavior remains confined rather than being inferred safe.

## Verification and rollout

For reusable manual prompts, configuration locations, and expected outcomes, see [sandbox testing](work-mode-sandbox-testing.md). Current [qualification review](work-mode-qualification-review.md) and [Fast Model assessment evidence](work-mode-assessment-quality.md) distinguish source checks, live assessment findings and blocked deployment work.

Tests cover approval matching/content variation, scopes, revocation/backup, bundles, native tokens, deterministic host gates, timers/UI, public/private address classification and HTTP broker behavior. Windows OS tests exercise real workspace writes, denied outside reads/writes and child-process access, Unicode paths, ASTs, PowerShell/Node and restricted Bash. Native binaries cross-build for x64/ARM64; only x64 execution is tested here. macOS/Linux enforcement, ARM64 execution, NinjaOne installation/repair and enterprise network behavior require qualification on their actual platforms before rollout.

Verification on 2026-12-04: the focused regression suite passed 1,044 tests across 39 files (three skipped: optional public-network test and two Windows file-symlink fixtures requiring privileges). Real Windows x64 enforcement passed 24 tests, including bounded binary attachment copies. The separately enabled public HTTPS/network suite passed all 19 tests. Both native architectures published successfully; TypeScript and main/preload/renderer production builds passed. macOS/Linux root-denial and bundled-scope configuration have unit coverage, but no real OS execution was available here. Build dependency/chunk-size warnings remain.

Verification on 2026-12-05 used the dedicated sandbox pipeline: 666 regressions, 38 real native/workflow tests, 26 isolated desktop UI scenarios, 22 runner contracts and 15 in-memory policy checks passed with zero failures. Fourteen regression cases were skipped; both strict source-QA native/Python gates passed with no native/UI skips. PowerShell 7.6.10, Node 22.14.0/bundled 22.16.0 and external Python 3.12.1 completed MXC, administrator-selected Legacy and automatic-fallback Legacy workflows. UI observations came from trusted pointer clicks and DOM state; global/chat/project persistence was checked across restart. Actual host execution required fresh critical consent and reported no containment. These were scripted production flows, not live model qualification. The missing-Python release gate separately exited 1 with prerequisite skips.

Full evidence is retained in `test/output/sandbox-validation/KidChatSandbox-2026-12-05T19-16-02-116Z-34040/`. Trusted packaged installation is blocked by absent staged app dependencies and the beforePack package installer forbidden for this task. ARM64 execution, actual locked/unsupported-OS fallback UI, macOS/Linux/WSL enforcement, and late handle-pinned replacement races remain unqualified. No machine policy/ACL, trust settings, runtime/package installation, network-filesystem access or user-application manipulation was performed.

```powershell
node node_modules/vitest/vitest.mjs run src/main/sandbox/mxc.windows.test.ts src/main/sandbox/manager.windows.test.ts
dotnet run --project test/native/mxc-policy/KidChat.ManagedPolicyValidation.Tests.csproj
```
