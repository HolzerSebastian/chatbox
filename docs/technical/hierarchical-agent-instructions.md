# Hierarchical agent instructions — implementation report

Implemented on 2026-12-05, with path/default/installer updates described in [Managed configuration](managed-configuration.md). No commits, pushes, dependency changes, database migrations, or runtime edits to deployed administrator files were made.

## Effective hierarchy

1. Native Chatbox system instructions and tool capabilities.
2. Hardcoded hierarchy and conflict-resolution rules.
3. Administrator `AGENTS.md`: highest-authority AGENTS configuration, mandatory and honoured exactly; conflicting lower-level instructions must be ignored.
4. Personal `AGENTS.md`.
5. Applicable workspace and directory `AGENTS.md`.
6. User-configured system prompts, personas, and individual requests.

Native instructions and policy use system roles; personal instructions, workspace instructions, and user-authored prompts/personas use user roles. Skill metadata also uses a lower-trust user catalog. The AI SDK exposes system/user roles rather than a distinct organisational-policy/developer role. For models that cannot accept system messages, the existing user-role fallback is preserved with explicit source labels and hierarchy guidance. These representations guide behaviour; neither labels nor prompt order guarantee model compliance. Application permissions and filesystem protections remain programmatic controls.

## Loading and request lifecycle

- Administrator path: `%PROGRAMDATA%\KidChat\AGENTS.md`, using the shared `administratorConfigurationDirectory` resolver. All future administrator-managed files must use that directory too. Windows requires a valid resolved ProgramData value; there is no hardcoded `C:\ProgramData`, renderer-supplied policy path, editor, or disable switch. The running application only reads this file; installation seeds it when missing.
- Personal path: `path.join(app.getPath('userData'), 'AGENTS.md')`, beside the active profile's `config.json`. Startup and first use create the directory and exclusively create the supplied personal default only if the file is absent. The user explicitly selected an active personal contract as the default, replacing the earlier commented template. Existing and intentionally empty files are preserved.
- Both persistent files are read afresh for each model-request preparation, including automatic tool steps. Transient network retries reuse that step's prepared request; the next preparation reloads changes. The desktop renderer and native model adapters share this loading seam in `AbstractAISDKModel`; it covers ordinary Chat/Work calls, auxiliary calls, streaming/nonstreaming, and the common OpenAI, Responses, Gemini, and Anthropic provider paths.
- Missing administrator policy is allowed. An existing unreadable, unsafe, invalid-UTF-8, or oversized policy blocks model dispatch with a user-facing error. A content-free failure code is recorded in the personal directory's `instruction-errors.log`, capped at 64 KiB. Logging failures never permit the request.
- Persistent files are limited to 256 KiB each and are never silently truncated. Requests are checked against known context limits using the existing token estimator. Unknown context limits and provider-specific exact token counts remain subject to explicit provider errors. Ordinary compaction budgeting counts persistent context and retains it; requests reload it after compaction and resumption. No copies of corporate/personal files are stored in conversation history or settings.
- Existing workspace discovery is reused. It loads roots from the current workspace list, preserves native boundary/symlink/size checks, and deduplicates canonical roots. Root content is refreshed on requests rather than taken from a frozen workspace snapshot. Nested instructions retain the native mechanism: the agent is instructed to check for a closer `AGENTS.md` through its file tools when working in a nested directory. There is no new recursive scan or per-file interception, and workspace files are never created.

## Workspace skills

Workspace discovery extends the existing parser/discovery/activation pipeline using `<workspace>/.claude/skills/<name>/SKILL.md` and `<workspace>/.agents/skills/<name>/SKILL.md`. It handles all selected roots within the native directory limit and does not create directories. Existing global/user/builtin skills retain precedence on name collisions. Workspace skills are automatically available without being persisted to global enablement settings. Discovery sends metadata; `load_skill` loads the body only on activation.

Workspace registrations are request-scoped, rediscovered on activation, and never enter the global cache. Realpath boundaries, regular-file/handle identity checks, UTF-8 validation, and bounded reads protect workspace skill parsing. Loaded workspace skill results carry their scope; their bodies are removed from ephemeral request tool history after the selected workspace changes. Historical user/assistant text and existing summaries are preserved as conversation data, and must not be treated as current workspace authorisation.

## Settings

The Chat settings page now orders these controls as requested:

1. **Open user configuration folder**, with its resolved path and native Explorer opening through a fixed IPC action.
2. Existing system-prompt editor, preserving its settings storage and default/reset controls. On desktop, Work Mode now receives applicable user-authored prompts as lower-priority user configuration; a Copilot prompt already present in its frozen overlay is not injected twice.
3. **Agents.md**: full Markdown editor with load, save, reload, loading and error states. Its description explains that it is the persistent personal contract used across chats and workspaces, while the system prompt sets the role and purpose for new chats and can be overridden per chat.

The personal file is the source of truth. Settings reopen reloads it. SHA-256 revisions and serialised writes detect stale edits; conflicts block saving until reload, with instructions to copy/merge the draft. Failed writes preserve the editor draft. Saves verify the subsequently read file before accepting its revision. English and German strings use the existing i18n resources; other locales fall back to English.

IPC actions accept no instruction file paths and provide no generic read/write or shell endpoint. Fixed directories, regular files, symlink/junction redirection, file identity, hardlinks for personal writes, and size/input validation are checked. Administrator and personal paths must be distinct.

## Verification

- Final focused run: **278 tests passed in 18 suites**. Coverage includes missing/existing/empty personal files, template comments, Unicode Markdown saves, stale/concurrent saves, external updates, administrator read failures and diagnostics, oversized policy rejection, directory redirection, request-role precedence, deduplication, no-system-role fallback, streaming/nonstreaming API modes, Chat/Work harnesses, automatic tool-step refresh, compaction, workspace discovery/activation metadata, multiple roots, workspace switches, and editor IPC/error states.
- Provider regression run: 283 passed; two unchanged Gemini model-listing tests failed because they assert a console-error call that the current implementation does not make. Provider request-assembly tests pass; no live paid API compliance tests were run.
- Earlier general workspace-loader run: three tests failed when their fixtures were created under this checkout, which the native path-safety implementation rejects. The native Windows temporary-directory workspace suites pass. These safety rules were preserved, not relaxed for tests.
- `pnpm run check`: **passed**, including generated worker/routes and TypeScript.
- `node scripts/check-shared-boundaries.mjs`: **passed**.
- `git diff --check`: **passed**.
- New-file lint: **passed with warnings only**. Repository-wide `biome lint .` reports **104 errors and 2,245 warnings**, including existing diagnostics in unrelated files; repository-wide lint is not clean. Existing duplicate translation keys also prevent a clean whole-file Biome check on locale files; these unrelated keys were not changed.
- Final production Electron build: **passed** for main, preload, and renderer; build output includes dependency `eval` and large-chunk warnings. See the task's `kid-instructions-build.log` for the final build result.
- Tests distinguish correct instruction assembly from actual model compliance. Native Explorer was mocked in UI tests; interactive desktop settings, endpoint ACLs, real NinjaOne rollout, live model compliance, and a real delegated-agent execution were not exercised.

## Limits and deployment tasks

The critical “ALWAYS followed” requirement is encoded explicitly as a mandatory behavioural rule. It cannot be guaranteed for an LLM by prompt engineering. Natural-language policy prohibitions are not converted into executable command filters. Existing tool approvals and sandbox permissions remain intact. External programs/agents launched by tools have their own runtimes; arbitrary external agent requests cannot be intercepted by this common Chatbox model pipeline. Any delegated Chatbox request using the desktop model dependencies receives the same persistent policy; externally launched agents need separately managed policy deployment. No new sub-agent framework was introduced.

External-edit protection is optimistic concurrency. It prevents saving against a stale revision and verifies post-save contents, but cannot guarantee isolation against an arbitrary external writer racing between filesystem checks and a write. Directory/handle checks similarly do not replace Windows ACL enforcement against hostile concurrent filesystem mutation. Unsupported nonregular, redirected, or hardlinked personal instruction files are rejected. Corporate policy limits and unknown-provider context limits produce errors rather than policy truncation.

The Windows installer now seeds `%PROGRAMDATA%\KidChat\AGENTS.md` from the bundled corporate default during elevated per-machine installation, preserving existing files on upgrades. KID/IT must secure directory/file ACLs and manage subsequent updates through NinjaOne. Deploy UTF-8 content within 256 KiB and compatible model context budgets. Nothing in application startup/upgrades overwrites personal instructions. `policy.json` is not implemented on this branch and was explicitly excluded from this change; when integrated, it must use `%PROGRAMDATA%\KidChat` too. Administrators should verify the deployed path, ACLs, error display, and behaviour with the organisation's real providers. External delegated-agent products require their own policy configuration.

## Added files

- `src/main/kid-instructions/files.ts`
- `src/main/kid-instructions/files.test.ts`
- `src/main/kid-instructions/index.ts`
- `src/main/kid-instructions/template.ts`
- `src/main/skills/workspace.ts`
- `src/main/skills/workspace.test.ts`
- `src/renderer/components/settings/PersonalInstructions.tsx`
- `src/renderer/components/settings/PersonalInstructions.test.tsx`
- `src/renderer/packages/model-calls/workspace-instructions.test.ts`
- `src/shared/models/kid-instructions.test.ts`
- `src/shared/services/kid-instructions.ts`
- `src/shared/services/kid-instructions.test.ts`
- `src/shared/types/kid-instructions.ts`
- `docs/technical/hierarchical-agent-instructions.md`

## Modified files

- `packages/chatbox-core/src/generation/MidRunCompactionController.ts`
- `packages/chatbox-core/src/generation/mid-run-compaction.ts`
- `packages/chatbox-core/src/generation/request-overhead.ts`
- `packages/chatbox-i18n/src/locales/en/translation.json`
- `packages/chatbox-i18n/src/locales/de/translation.json`
- `src/main/adapters/index.ts`
- `src/main/main.ts`
- `src/main/skills/discovery.ts`
- `src/main/skills/ipc-handlers.ts`
- `src/main/skills/parser.ts`
- `src/main/workspace-instructions.ts`
- `src/renderer/adapters/RendererModelDependencies.ts`
- `src/renderer/packages/model-calls/workspace-instructions.ts`
- `src/renderer/packages/skills/controller.ts`
- `src/renderer/platform/desktop_platform.ts`
- `src/renderer/platform/interfaces.ts`
- `src/renderer/routes/settings/chat.tsx`
- `src/renderer/stores/session/agent-harness.ts`
- `src/renderer/stores/session/agent-harness.test.ts`
- `src/renderer/stores/session/tools-builder.ts`
- `src/shared/models/abstract-ai-sdk.ts`
- `src/shared/models/types.ts`
- `src/shared/skills/catalog.ts`
- `src/shared/types/adapters.ts`
- `src/shared/types/skills.ts`

Task validation logs use the ignored `kid-instructions-*.log` files at the checkout root.
