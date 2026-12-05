# Repeat audit: unsolicited network requests

The later [security assessment](security-assessment.md) documents additional trust-boundary fixes, opt-in parser defaults, runtime binary/encoded-code findings, and the limits of the network guarantees.

This pass started from a clean working tree and read the previous telemetry review, request review and address inventories. It traced request sinks and their callers again across main, preload, renderer and shared/workspace code: startup/bootstrap, saved credentials, React query lifecycle, onboarding, attachment parsing/indexing, image jobs/history, MCP, skills, provider transports, external resources, installers and build integrations. The existing address inventory remains a historical candidate inventory; a domain literal or link is not evidence of a request.

Software updates remain entirely disabled. There is no updater dependency, feed, download/install transport or scheduled check. The remaining legacy updater API is inert; the runtime policy now also always disables it, and the settings schema defaults its historical backup key to false. Saved reporting/update values cannot enable a collector or updater. Analytics, Sentry, usage pings, diagnostic transports, promotional polling and API-origin probing remain disabled/removed; this pass found no active reporting transport to restore.

## Additional findings and fixes

| Path found | Change |
| --- | --- |
| URL attachment preprocessing chose the Chatbox parser whenever a license existed | Fetch and parse the requested page directly, regardless of account state or selected AI provider. A direct fetch/CORS failure stays local; no cloud fallback receives the URL. The explicitly selected Chatbox search tool's parser remains a separate requested feature. |
| Free-form onboarding questions could call Chatbox without login, including for users configured with another provider | Check current saved authentication at the request boundary and the guide action. Signed-out input is not added to the API conversation or sent; display a local login action. The normal local onboarding flow still works. Login does not itself submit previous guide input. |
| A free-plan waiting card enabled account polling without requiring app authentication | Require current app authentication as well as the explicit claim flow before polling. |
| Account and copilot catalog queries could refresh on reconnect/focus/remount after an earlier online action | Disable those automatic query refresh triggers. Explicit account loading, login completion, catalog browsing/search and requested refreshes remain available. Shared copilot hooks now default to disabled, matching renderer hooks. |
| Image CLI model resolution/listing fetched catalogs for every configured image provider | Use bundled/saved models for enumeration and resolution, including saved Chatbox models. Resolving another provider no longer causes an unrelated Chatbox/OpenRouter catalog request. Explicit provider catalog downloads and capability lookup for a submitted OpenRouter image request remain available. |
| Image Creator history thumbnails exposed saved remote URLs directly to the browser | Show a local placeholder in history. The existing explicit external-image action in the detail gallery remains available; local thumbnails continue to work. |
| An unused promotional dialog component still assembled installation metadata and ran a daily timer against an inert API | Replace the component with an inert local result; remove its polling, metadata assembly and remote API calls. |
| Empty Electron proxy configuration could fall back to system proxy discovery | Select direct mode when no proxy is configured and await proxy setup before opening the main window. Explicit proxy rules remain supported. Implicit system/PAC proxy selection is no longer used. |
| Chromium retains capabilities for background services and hyperlink pings | Apply `disable-background-networking`, `disable-component-update`, `disable-domain-reliability` and `no-pings` before Electron becomes ready. These are additional browser controls, not an OS firewall or packet-level guarantee. |
| Bundled publishing instructions treated “preview” as permission to upload | Require explicit sharing, hosting, deployment or publication online. A local preview/inspection/test request does not authorize upload. Product-info instructions also default to local/cached data and reserve online documentation requests for explicit online/current-information intent. |
| Previously downloaded built-in snapshots could override updated bundled privacy instructions | Replace legacy remote built-in snapshots with the bundled version locally. Separately installed user skills are preserved. No manifest/download request is made. |

## Resulting behavior

Starting the application, restoring saved credentials/history, opening local account/provider screens, focusing or reconnecting does not request Chatbox account/license/catalog information. Account login, email-code delivery, license activation and explicitly requested account refresh remain usable. Login is opt-in; there is no reporting or startup-network opt-out switch to manage.

Configured AI providers receive the inputs for submitted generation requests. Explicitly selected cloud document parsing, web search, skill marketplace/install, MCP use/connect, publication, website opening and external image loading remain functional network features. A saved license alone does not authorize uploading local parser failures, indexing unconfigured draft attachments, forwarding attached URLs or enumerating remote image catalogs.

Requested jobs may poll for completion. Opened websites, downloaded/user-installed skills, enabled preview resources and MCP subprocesses can make their own requests; this audit does not claim universal network silence or sandbox those programs. Built-in instruction changes guide model behavior and do not replace transport isolation.

## Verification

- 233 local mocked regression tests across 28 files passed, including opt-in email login, signed-out guide input, direct URL failures, cached accounts/catalogs, legacy reporting settings, disabled update policy, built-in snapshot migration, idle MCP, external resources and parser uploads.
- TypeScript passed. Five privacy guards passed. Changed-file lint reports warnings; no lint errors were reported for that set. The previous full-lint limitation is documented in the earlier review.
- Production and development main/preload/renderer outputs were rebuilt in `release/app/dist` and `out`. Built JavaScript/HTML were scanned for the removed reporting/update endpoint patterns and Chatbox CORS relay.
- A separate browser-controller test run passed 69 tests; its remaining test failed because Windows denied creation of a directory symlink (`EPERM`). It was not reported as a passing suite or changed to weaken its upload-path protection.
- No live account/API calls, packet capture, GUI startup traffic capture, installer packaging or live installation were performed. Installer consent was re-inspected statically. No network filesystem, UNC path or prohibited mapped drive was used.

The rebuilt outputs apply to this checkout. Already installed application binaries require replacement with a build containing these changes.
