# Telemetry comparison with two Chatbox forks

Reviewed on 2026-12-05 against local baseline `f2115903f5c42cccfaeb87fcb7105ad81a4f7381`. The local working tree was clean before this task. Source histories were downloaded from the two requested repositories; no fork code was installed, built or executed.

## Result

The collectors and unsolicited request paths removed by these forks are also removed, inert, or gated behind explicit online actions in this project. **No additional active telemetry collector was identified in this comparison.** Two unused request transports were still present and were removed/disabled during this pass:

- `getProviderModelsInfo` could POST model IDs to `/api/provider_models_info`. It had no application callers; model enrichment already uses the local registry. Its implementation and response schema are now deleted.
- `checkLoginStatus` could POST a legacy device-login ticket to `/api/auth/login_status`. It also had no application callers, and ticket creation was already disabled. Both legacy helpers now reject locally. Email-code login remains functional.

These were dormant capabilities, not demonstrated startup requests. The privacy guard now rejects their endpoint literals, API-origin discovery endpoints, the forks' shared GA measurement identifier and app-added `HTTP-Referer` headers in runtime code. Two stale tests that expected analytics sending/device-ticket creation were updated to require no event/request.

Chatbox AI has deliberately been retained. Login, activation, account refresh, selected-provider requests, explicitly selected cloud parsing and other requested Chatbox integrations can contact its servers. Saved credentials, a license, opening local settings or starting/focusing/reconnecting the application do not themselves authorize those requests in the reviewed flows.

## Pinned upstream evidence

| Repository | Reviewed HEAD | Main changes examined |
| --- | --- | --- |
| [metaory/chatbox-unbundled](https://github.com/metaory/chatbox-unbundled) | [`f4639f38`](https://github.com/metaory/chatbox-unbundled/tree/f4639f38a45f13019399ec51bcfc2267f387ad0a) | [`7c15b2f`](https://github.com/metaory/chatbox-unbundled/commit/7c15b2f29b22b302c2f4ad19d5165d5090d086c1): collectors, credentials, reporting and updater removal; subsequent account/provider/parser removals; [`77be2d4`](https://github.com/metaory/chatbox-unbundled/commit/77be2d4): partner-API guards, offline copilots and built-in skill synchronization guard. Reviewed the fork changes from `4c5417c` through HEAD. |
| [ivandmpk/workspaice](https://github.com/ivandmpk/workspaice) | [`a63d01db`](https://github.com/ivandmpk/workspaice/tree/a63d01dbc78ec3c203dc5dfbefb64205c75a0991) | [`2c3ab36`](https://github.com/ivandmpk/workspaice/commit/2c3ab365bd9e7221367acfc44bf431eec32f39f5): collectors, credentials, redirects and SDK removal; [`8cb3161`](https://github.com/ivandmpk/workspaice/commit/8cb3161462b42402c77eace1e9c8691714ce3db3): updates, proxy, preview, seeds and remote config; [`b878a7f`](https://github.com/ivandmpk/workspaice/commit/b878a7f): accounts, hosted parser, copilots and hosted KB/RAG; [`ce10b62`](https://github.com/ivandmpk/workspaice/commit/ce10b62557cd7078924e48d41307d4b90f349e69): restored asset guard; [`6b06c0d`](https://github.com/ivandmpk/workspaice/commit/6b06c0d13d5124e94241a974bdda30be63f8fc3d): remaining hosted paths; [`0ff93e3`](https://github.com/ivandmpk/workspaice/commit/0ff93e3f93a0e1d7cc5eeaf211fe2dd99747d86d): no-op event plumbing; later Sentry-shim cleanup and hosted-deploy removal. |

README claims were checked against commit diffs and current source. WorkspAIce has renamed some upstream domains/types to `workspaiceai`; comparison follows request functions, payloads and callers rather than assuming those renamed literals are a separate collector. Relevant patch snapshots are retained locally under the ignored `docs/_build/fork-telemetry-review/` directory.

## Comparison of request paths

| Fork finding/removal | Status in this project and traced boundary |
| --- | --- |
| GA renderer scripts and mobile/platform tracking | No GA scripts or measurement credentials in runtime entries. Platform `initTracking`/`trackingEvent` and `setup/ga_init.ts` remain inert compatibility methods. |
| GA Measurement Protocol main client, installation ID and IPC | `main/analystic-node.ts` and its reporting transport are absent. No GA collection endpoint or credential remains in runtime source. |
| Plausible script, page-view observers and event queue | Scripts and observers removed; `setup/plausible_init.ts` and `utils/track.ts` do not send, queue or observe. Pure normalization utilities remain; their names are not evidence of requests. |
| First-party clicks, generation, agent-mode, model-selection and conversion events | `analytics/jk.ts`, `analytics/agent-mode.ts`, `analytics/model-selection.ts` and generation/event compatibility hooks are inert. Copilot usage/share and advanced-model click functions cannot send. |
| Sentry renderer/main SDKs, exception capture and React reporting boundary | SDK dependencies, initialization and upload transports removed. Local error handling remains. The source/privacy guard rejects SDK imports and old reporting destinations. |
| Sentry build plugins, release/source-map uploads and credentials | No Sentry Vite/webpack plugin or configured upload remains. Build/test output is local. |
| Content-report uploads | `remote.reportContent` and `shared/services/native-report.ts` reject locally; no report upload transport exists. |
| Software updates and version polling | Updater dependency/feeds/download/install behavior removed. `qa-runtime.ts` always sets `startAppUpdater: false`; `useVersion.ts` reads local version only. Legacy updater calls/settings cannot enable updates. Release publishing is disabled. |
| Hosted marketing dialogs, notifications, premium prices and remote feature flags | Dialog/notification APIs are inert, marketing timers removed, price transport deleted, automatic remote-config initialization absent. `getRemoteConfig` allows only an explicitly requested knowledge-base model configuration. Reading the local remote-config atom performs no request. |
| Anti-piracy/domain redirect | `setup/protect.ts` and its initialization import are absent. No dormant encoded redirect remains. |
| API-origin discovery, retry probes and advertised fallback hosts | `shared/request/chatboxai_pool.ts` has inert probe/failure-report methods. Requests use the configured origin; no `/api/api_origins` request or dynamic server-provided pool. |
| Chatbox CORS relay for third-party providers and URLs | Relay removed. Requested providers/pages are contacted directly. Desktop HTTP uses the app-owned native transport; failures do not forward private inputs to Chatbox. |
| Platform/device/session metadata and referral headers | Shared fetch ignores legacy platform-info inputs. App-added installation/device/session reporting fields and `HTTP-Referer` provider headers are absent. Required provider/account authentication remains. |
| Provider model-information endpoint | Previously unused `/api/provider_models_info` implementation deleted in this pass. `packages/model-registry/enrich.ts` uses local cached/bundled metadata. Other provider refreshes do not fall back to Chatbox. |
| Hosted HTML artifact preview | `components/Artifact.tsx` uses local content with resource/CSP controls; there is no hosted preview frame. External resources require explicit enabling. The separate desktop preview server is tokenized and loopback-scoped. |
| Seed/demo remote images and persisted remote assets | Seed images are local. `Image.tsx`, `OnDemandImage.tsx`, `common/Avatar.tsx`, provider icons and image history prevent automatic remote resource loads; explicitly requested loading remains available. This covers more than the forks' specific seeded-domain filters. |
| External export scripts/styles/branding images | Export resources are embedded/local; external branding images removed. Ordinary clickable credit/help links do not fetch a resource until clicked. |
| Startup account/license reconciliation and login removal | Startup automatic reconciliation removed; account/license screens use an explicit load/refresh action and suppress focus/reconnect/remount refreshes. Actual email-code login and activation remain user actions. The unused legacy device-status transport is now disabled too. |
| Hosted model/provider catalogs and copilot browsing | Initial reads use bundled/cached state. Explicit catalog refresh/browsing/search can contact the chosen service. Opening the selector or local home does not fetch. Copilot telemetry is disabled regardless of catalog use. |
| Hosted document parsing and KB/RAG fallback | Cloud parsing requires configuration. Desktop defaults local, non-desktop defaults `none`; old migrations no longer enable cloud parsing. Local failures stay local unless the Chatbox parser was explicitly selected. A license alone does not activate draft cloud indexing; configured embedding/reranking is used for requested work. |
| Hosted/built-in MCP provisioning | Startup registers servers idle. Connect/test or submitted work using configured enabled tools can connect/spawn them. Inline OAuth metadata removes an unrelated Chatbox-hosted metadata dependency. |
| Built-in skill background downloads | `syncBuiltinSkills` is inert; built-in snapshots seed/update from bundled local data. Explicit skill search/download remains available. |
| Hosted deployment/publication | Publication remains a separate explicit action. Our VibeDrop dialog requires Chatbox sign-in and Publish before obtaining a partner key/contacting VibeDrop; opening a preview/dialog performs no publication request. Built-in publishing instructions forbid interpreting local preview intent as upload authorization. |
| App Store rating flow and platform/English-only deletions | WorkspAIce removed its inherited rating flow and mobile/web paths; Unbundled removed other languages. These are product choices, not additional collectors. Our iOS rating dialog stores only local state and opens the store only after the user's action. |

## Why the forks are comparison sources, not network-silence certificates

Unbundled's HEAD still contains partner request implementations behind the constant `REMOTE_PARTNER_API_ENABLED = false`, an unused API-origin discovery implementation and a dormant encoded domain redirect with its invocation commented out. That discovery helper has no callers in the reviewed source. Replacing a domain or disabling a caller does not prove the underlying capability was removed; our corresponding discovery/redirect capabilities have been removed or made inert.

Both forks also remove entire wanted features. This project retains them with explicit triggers. Neither deleting all Chatbox literals nor copying the forks wholesale would satisfy the requested feature-preservation policy.

WorkspAIce's later CSP, dependency/Electron upgrades, encrypted configuration and process-approval work also merits security review, but is distinct from telemetry. Existing [security recommendations](security-assessment.md#recommended-next-security-work) cover runtime provenance, renderer authority, callback validation, tool isolation and broader traffic testing; this comparison does not claim those recommendations have all been implemented.

## Verification

- 192 local tests across 22 files passed, including inert collector initialization/events, no origin probes, legacy login rejection, working explicit email login, manual account/catalog refresh, signed-out guide input, parser upload boundaries, external resources, local previews, skill sync and disabled updater policy.
- Nine combined privacy/security guards and TypeScript passed. Lint on the changed TypeScript files completed with 25 warnings and no errors; `git diff --check` passed. The existing full-repository lint limitation from the earlier reports was not rechecked.
- Production and development renderer builds passed, refreshing `release/app/dist/renderer` and `out/renderer`. Main/preload code did not change. A scan of built JavaScript/HTML in both output trees found none of the targeted collectors, GA credential identifier, old Chatbox CORS relay, update-check, model-information, discovery or legacy device-login endpoints. This is a targeted pattern check, not complete dependency verification.
- Local evidence: `fork-review-regression.log`, `fork-review-guards.log`, `fork-review-typecheck.log`, `fork-review-lint.log`, and `fork-review-build-<mode>-renderer.log`. Changes remain uncommitted.
- No fork code execution, live provider/Chatbox calls, installer packaging or new packet capture. GitHub downloads were explicitly requested for this review. The earlier isolated Electron evidence remains described in the security assessment; it is not a fresh live capture for this pass.

The comparison verifies reviewed app flows and known removed transports. Opened websites, user-activated skills, shell commands and MCP processes can generate their own traffic. It does not establish universal OS-level network silence.
