# Telemetry and background network audit

The [2026-12-05 final security/privacy audit](security-privacy-final-audit-2026-12-05.md) records the latest caller/data-flow recheck, security fixes, verification and remaining risks.

The [2026-12-05 fork comparison](fork-telemetry-comparison.md) verifies the removal work against `metaory/chatbox-unbundled` and `ivandmpk/workspaice`, including two additional dormant transport removals.

See the [2026-12-04 repeat audit](network-request-review-2026-12-04.md) for additional findings, current behavior and the latest verification.

The later [domain and request review](network-request-review.md) found additional paths missed by this audit, including local-parser uploads, third-party provider routing through Chatbox and device metadata. That review and its address inventory describe the latest changes; the earlier verification counts below refer to their respective passes.

The audit was completed before changes. [The candidate inventory](telemetry-candidates.md) records matching files and original line numbers from 2,596 tracked text files, including source, workspace packages, tests, scripts, build configuration, assets and documentation. It distinguishes potential reporting from ordinary network operations. Binary artifacts, installed dependencies and ignored build caches are not a line-by-line source audit; dependency behavior was checked at the integration points described below.

| Finding | Original implementation | Result |
| --- | --- | --- |
| Google Analytics | HTML entries loaded Google's script unconditionally; platform adapters and `main/analystic-node.ts` emitted events, installation UUID, platform, version and engagement data | Scripts, credentials, transport and initialization removed |
| Plausible | HTML entries loaded `plausible.midway.run`; navigation and feature events were queued and sent | Scripts, queue, navigation subscriptions and sending removed |
| Custom analytics | `renderer/analytics/jk.ts` was already an inert open-source stub, but callers assembled session/model/action payloads | Event implementations and generation-service dispatch removed; compatibility signatures remain inert |
| Sentry | Main and renderer SDKs sent exceptions to `sentry.midway.run/697`, including UI, storage, tokenization, RAG, tool and startup errors | SDK dependencies, initialization, capture scopes and transports removed; React fallback/retry uses a local error boundary |
| Build-time reporting | Vite and legacy webpack optionally uploaded releases and source maps to Sentry | Upload plugins and authentication configuration removed |
| Desktop updates | `main/app-updater.ts` contacted five upstream feed hosts, downloaded updates and installed on quit; startup and hourly timers | Updater dependency, feeds, timers and installation removed |
| Version polling | `renderer/hooks/useVersion.ts` called `chatbox_need_update` every two hours with UUID, OS and reporting preference | Hook now reads only local version information; remote check is inert |
| Skill updates | Startup built-in sync fetched remote manifests/content; installed-skill checks contacted GitHub | Remote built-in synchronization, stale-skill refetch instructions and installed-skill checks removed; bundled seeding and explicit installation remain |
| API discovery | Main/renderer probed upstream aliases, cached server-advertised fallback hosts and repeated probes after failures | No probes or dynamic fallback discovery; requests use the configured service origin |
| Model catalog updates | `renderer/packages/model-registry/fetch.ts` automatically refreshed stale/missing catalogs and unknown models from models.dev | Automatic reads use local cache/bundled snapshot. Explicit catalog refresh remains a user-requested network feature |
| Copilot telemetry | Renderer and shared featured-copilot client sent `record_usage` with a device UUID; share-record sent copilot details | Both recording paths removed; browsing the remote catalog remains |
| Model click telemetry | `remote.recordAdvancedModelListClick` sent a license key and selected model to `behavior_events/record` | Recording removed |
| Content reports | Message/image report actions submitted message text, prompts, image URLs, model metadata and user-entered details through `native-report.ts` | Upload transport and reporting UI actions removed; legacy API rejects requests explicitly |
| Notifications/marketing | Remote dialog and notification requests sent installation/version/locale or previously displayed batch IDs; startup fetched promotional configuration | Background requests removed; no remote notifications/dialogs are returned |
| Diagnostic logs | electron-log, renderer memory logging, desktop IPC logging, web IndexedDB logging and mobile file logging collected messages/errors | Log collectors, buffers, file writers and transports removed; existing log APIs return empty/inert results |
| Performance metrics | `reportWebVitals.ts` could collect browser performance metrics | Collection removed |
| Seeded image resources | Example sessions loaded upstream avatars and demo images | Avatars removed and demo images use a bundled placeholder |
| Storybook tooling | The installed Storybook CLI defaults to telemetry and version checks | CLI reporting/update checks and core telemetry/crash reporting/update notifications disabled |
| Exported HTML resources | Exported chats loaded Tailwind scripts, KaTeX stylesheet and upstream branding images | Automatic third-party resources removed; basic styling is embedded |
| Release publication | electron-builder configured an upstream S3/R2 release destination and publishing scripts | Destination removed and publishing disabled |

Old reporting/update setting keys remain readable for backup compatibility, default to false, and cannot activate any collector. The reporting/update switches were removed. Inert APIs retain historical names so existing host adapters and workspace consumers remain compatible; they have no SDK, requests, buffers or timers.

The AI SDK already explicitly disables telemetry in both generation paths. OpenTelemetry packages also exist transitively in AI/Mastra dependencies; no exporter or telemetry instance is initialized by this application. Mastra vectors use local `file:` databases and now explicitly receive the library's inert logger. Its tracing code remains a transitive library capability, rather than an active reporting integration. Application entry points also disable library console diagnostics. Storybook telemetry, crash reporting and version checks are disabled; Sentry build uploads are removed. Build tools still print build/test output.

The follow-up audit also removed automatic functional requests. Removing collectors alone did not prevent startup calls to account services, remote catalogs or configured tools. Known application startup, focus, reconnect and restored-history paths now use local state or wait for the relevant user action.

| Feature | Network trigger after the follow-up changes |
| --- | --- |
| License and quota | Startup and global quota hints read saved license details. Account/license screens require an explicit online load/refresh action. Signing in, activating a license, checking image cost or generating images can contact the account/billing service |
| Chatbox model catalogs | Shared hooks are disabled by default. The selector's explicit “Refresh Chatbox models” action or Fetch Models in provider settings refreshes it. Opening/expanding the selector, changing entitlement, focusing or reconnecting the app does not refresh it |
| Other image catalogs | Bundled model registry supplies local catalogs. An explicit OpenRouter catalog request contacts OpenRouter directly, without falling back to Chatbox |
| OAuth credentials | No proactive refresh timer or expired-token refresh on UI mount. A provider request can refresh its required credentials |
| Copilots | The home page and local overview read cached recommendations only. Explicit online browsing/search requests the catalog |
| MCP | Startup registers idle servers without connecting or spawning processes. Explicit connect/configuration actions or a submitted agent task using enabled tools can connect them |
| Skills | Local listings and bundled skills stay local. Opening/searching the marketplace and explicitly installing a skill can download content. Online translation requires enabling “Translate online (Microsoft)” for the current view; saved preferences alone cannot upload descriptions |
| Error messages | Toasts no longer send error text for automatic online translation. The explicit “Translate online (Microsoft)” action remains available; translator failure never sends text to a second provider |
| Saved remote images | Markdown, general image components, picture galleries and generated-image history require “Load external image” before exposing remote sources or probing their dimensions. Remote avatar URLs and remote session wallpaper are replaced by local defaults |
| HTML previews | Generated HTML uses local iframe documents rather than the upstream preview service. External resources and scripts are blocked by default; meta refresh is removed. “Load external resources” explicitly enables scripts and external requests. Task-created local preview servers and explicitly opened mobile previews remain functional |
| Interrupted document work | Pending/processing knowledge-base files are paused on startup; pending/indexing session attachments are failed until explicitly retried. Cleanup failure prevents worker startup rather than resuming uploads |
| Provider attribution | App-supplied `HTTP-Referer` and `X-Title` headers and `utm_*` URL parameters are removed |

Remaining network features are functional requests: selected AI providers (including Chatbox AI), OAuth/login/license/billing, explicitly configured MCP servers, skill installation/marketplace browsing, web search and URL retrieval, selected remote document parsers/OCR, image generation/downloads, VibeDrop publishing, remote copilot browsing, explicit model catalog refresh, external links, and the manually invoked proxy connectivity test. These services receive the input required for their features. Authentication, license instance IDs and existing service protocol metadata are retained. An active user-requested task can poll for completion or keep its connections open. Downloaded skills, MCP subprocesses, opened websites and explicitly enabled preview scripts can make their own network requests; the changes do not sandbox every external program or guarantee those services have no tracking. Command output and chat/history persistence are application data rather than diagnostic logging.

This change does not erase previous user logs, modify external account data, or replace already installed application binaries. Rebuild/reinstall to use the changed source. Static checks and local mocked tests verify removed integrations; no live service, network filesystem or packet-capture verification was used.

Verification covered TypeScript checking, local regression tests, privacy regression guards, and production main/preload/renderer builds. A fresh package-manager installation was not tested: the local NVM trust policy blocked `pnpm`. The lockfile was updated locally, pruning unreachable reporting dependencies while validating that surviving dependency snapshots stayed identical.

The follow-up passed 369 regression tests across 27 files, TypeScript, all three privacy guards, and production main/preload/renderer builds. Tests cover idle MCP registration, disabled catalogs, skill translation opt-in, cached quota hints, explicit image-cost approval, local preview policy, external-image loading and exported image links. Changed files were formatted and checked for unused imports; full lint also reported existing warnings in touched files. Native attachment database assertions passed, but the existing Windows test teardown could not delete a SQLite file (`EBUSY`); that suite is not reported as passing. No GUI startup traffic capture has been performed.
