# Desktop Work Mode security and deployment

Work Mode now uses Microsoft MXC ProcessContainer on Windows and the existing sandbox-runtime backend on macOS/Linux. A working directory is not containment. This document describes implemented guarantees and qualification gaps; it is not a production-readiness certification.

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

The existing after-pack hook copies the matching helper and notices to `resources/mxc`; missing helpers fail packaging. NinjaOne should deploy the signed installer machine-wide under Program Files in silent/all-users mode. A per-user installation outside Program Files cannot enable MXC. Repair/upgrades replace the complete native directory. Machine policy remains independent of user settings and backups. Check health with `resources/mxc/KidChat.MxcRunner.exe --probe`.

PowerShell and Node are supported inside MXC. Git Bash/MSYS and WSL require host IPC namespaces which this policy cannot safely grant. Windows `run_command` accepts `shell: "bash"`, rejects the sandbox launch before execution, and offers a separate manual Allow Once host approval bound to that failure. Administrator host permission remains mandatory; persistent and timeout approvals never authorize this exception. Host Bash uses the existing Git Bash/PATH Bash/WSL resolver. PowerShell remains preferred. PowerShell can report blocked `InitializeDefaultDrives` discovery while completing commands successfully; this diagnostic is preserved rather than granting other drives. Chatbox restores TEMP/TMP to the session `.kid-chat/tmp` inside PowerShell/Node after MXC initializes the process, so temp files survive successive launches. Host-temp resources from older chats require explicit absolute paths and scoped approval; they are not copied or implicitly granted.

## Protected administration

Policy locations are `%ProgramData%\KID-Chat-Desktop\policy.json`, `/Library/Application Support/KID-Chat-Desktop/policy.json`, and `/etc/kid-chat-desktop/policy.json`. Windows uses native owner/ACL/reparse checks; Unix requires root ownership, non-writable ancestors and no symlinks. Invalid policy fails closed. Missing policy uses:

```json
{
  "version": 1,
  "networkMode": "internet_only",
  "essentialServices": [],
  "internalServices": [],
  "runtimeReadPaths": [],
  "allowHostExecution": false,
  "allowUnrestrictedHostExecution": false,
  "allowLocalMcp": false
}
```

Administrators supply actual essential endpoints; no production hostnames are invented. Entries specify exact `host`, `port`, and `protocol` (`http`/`https`). Optional `addresses` pins DNS results and identifies internal servers on public IPs. Essential endpoints work in every broker mode. Additional endpoints require `whitelisted_internal` or `unrestricted`. `runtimeReadPaths` adds narrowly chosen toolchain dependencies. User settings, projects, Skills, Agents.md and remembered grants cannot edit this policy.

Run `scripts/deploy-work-mode-policy.ps1 -PolicyFile <reviewed-local-json>` through NinjaOne as SYSTEM/administrator. It grants SYSTEM/Administrators write access and Users read access. Never invoke it from an agent to authorize itself. Resource/host grants recheck current policy; Unix sandbox configuration is rebuilt for each launch. Policy changes apply to subsequent launches, not retroactively to existing containers.

## Execution and approvals

- Commands remain inside the OS sandbox even in Full Access. Always Ask still asks before sandbox commands. Default permissions cover canonical selected workspaces, the session workspace, isolated temporary storage and necessary runtime paths. Parent environment secrets are excluded. Windows helper files are denied to workloads. Child processes retain confinement and MXC job lifetime.
- PowerShell AST planning recognizes literal read/list/write/append operations, including compound known operations. Unknown executables, aliases, expansions and unsupported arguments gain no inferred outside permissions. Arbitrary scripts/builds rely on enforced sandbox permissions. The advisory allowlist uses positive arguments and shell-quote parsing; unknown help/version flags cannot authorize execution. AI requires a supplied authorized capability context and cannot expand permissions. Scoped capability comparisons validate and normalize schema fields before comparison, so IPC/backup property order does not invalidate an otherwise identical approval.
- Direct read/list/search/write/edit/image tools authorize outside resources before reading content or previews and execute inside the sandbox. Mentioning a path is not consent. Read and write are separate. Scoped grants bind canonical resource, platform, execution mode and current policy. Directory capabilities cover descendants in the selected global/chat/project scope; ordinary content changes are excluded from identity. Known missing file permissions are bundled and checked independently; a partial grant cannot authorize the invocation.
- Attachment payload writes and comparisons also run inside the sandbox. Large attachments use bounded 2 MiB chunks. An interrupted copy may leave a partial workspace file and reports failure; it never records a completed seed. Seed records are atomic app-owned files under `userData/attachment-seeds`, keyed by canonical workspace identity. Legacy workspace sidecars are ignored; existing uploads are reconciled without overwriting working copies. App storage is denied to workloads and scoped grants, including custom storage locations.
- The existing SHA-256/timestamp ledger adds optional inspectable capability metadata. Settings exposes individual revocation as well as revoke-all/revoke-age. Backup/import includes the ledger and metadata; destination policy/path revalidation remains mandatory. Legacy exact approvals cannot authorize host execution or silently broaden into capabilities.
- `delete_files` retains the explicit-user-request check, preview fingerprint, one-use token and Deny/Allow Once UI. System/managed resources are rejected. Arbitrary sandbox scripts have the effects permitted by their writable roots, including deletion: the backend does not provide a write-without-delete guarantee. The instruction to use `delete_files` is not claimed as a kernel per-operation restriction.
- Direct skill-script IPC and local stdio MCP launch are disabled because they cannot enforce session isolation. Use `run_command` for Skills. Remote services keep their own authentication and server-side authorization; local isolation is not claimed for remote execution. Trusted application model/MCP connections continue through the existing configured integrations. The agent broker is not a system-wide firewall for the application or remote servers.

Host execution requires a fresh manual Allow Once decision. Main issues and consumes an owner/invocation/command/canonical-cwd/shell/context-bound token. Persistent, AI, whitelist and timeout approval cannot authorize host execution, including ambiguous legacy pauses. The UI warns that employee host permissions apply outside sandbox protections. Administrative permission requires all of `allowHostExecution: true`, `allowUnrestrictedHostExecution: true`, and `networkMode: "unrestricted"`; otherwise host execution is denied. These explicitly accept restrictions that cannot be enforced on the host. No OS elevation occurs. Confirmed pre-launch MXC failures can receive one-use retry references; ordinary or uncertain partial failures never silently retry.

## Network and remaining restrictions

Arbitrary processes are offline on both native backends. IP filtering cannot prove browsing-only/download-only behavior or confidentiality of encrypted transfers; this path stays restricted. `fetch_url` uses a controlled HTTP/S broker and requires manual full-URL Allow Once consent because path/query data can transmit information. No cookies, application credentials, custom headers or bodies are forwarded. `download_to` supports bounded binary/text downloads into separately validated sandbox destinations, reviewed in the same once-only dialog.

Every DNS answer is checked, connections pin the checked address, proxy environment variables are ignored, and TLS validation remains enabled. Redirects are returned for another approval. Unlisted private, special-use, loopback/link-local, mapped-IPv6 and declared internal public-IP destinations are blocked in Internet Only. Essential endpoints work in every mode; additional endpoints require their configured mode. Downloads are bounded to 2 MB. Streaming large downloads, authenticated service-specific brokers, arbitrary process-network consent and a sandboxed local MCP lifecycle require additional implementation. SMB/UNC/mapped-drive access remains refused, including in Unrestricted, rather than silently weakening filesystem/network restrictions.

MXC cannot allow private outbound access while denying private inbound capability, which reinforces the offline process policy. MXC also documents independent hard-link-name permissions. Direct tools reject known hard-linked files; arbitrary scripts and hard-link/replacement races still need qualification. Handle-pinned root replacement, complete IPC adversarial coverage, resource exhaustion, enterprise DNS/VPN/proxy behavior, and unknown internal resources on public IPs are not certified. General shell capability taxonomy is intentionally conservative; unknown behavior remains confined rather than being inferred safe.

## Verification and rollout

For reusable manual prompts, configuration locations, and expected outcomes, see [sandbox testing](work-mode-sandbox-testing.md).

Tests cover approval matching/content variation, scopes, revocation/backup, bundles, native tokens, deterministic host gates, timers/UI, public/private address classification and HTTP broker behavior. Windows OS tests exercise real workspace writes, denied outside reads/writes and child-process access, Unicode paths, ASTs, PowerShell/Node and restricted Bash. Native binaries cross-build for x64/ARM64; only x64 execution is tested here. macOS/Linux enforcement, ARM64 execution, NinjaOne installation/repair and enterprise network behavior require qualification on their actual platforms before rollout.

Verification on 2026-12-04: the focused regression suite passed 1,044 tests across 39 files (three skipped: optional public-network test and two Windows file-symlink fixtures requiring privileges). Real Windows x64 enforcement passed 24 tests, including bounded binary attachment copies. The separately enabled public HTTPS/network suite passed all 19 tests. Both native architectures published successfully; TypeScript and main/preload/renderer production builds passed. macOS/Linux root-denial and bundled-scope configuration have unit coverage, but no real OS execution was available here. Build dependency/chunk-size warnings remain.

```powershell
node node_modules/vitest/vitest.mjs run src/main/sandbox/mxc.windows.test.ts src/main/sandbox/manager.windows.test.ts
```
