# Managed configuration and bundled instruction defaults

## Directory contract

- **Personal configuration:** use Electron's active `app.getPath('userData')` directory. `AGENTS.md` lives beside `config.json`, regardless of packaged/development mode, application ID, or isolated profile. Never hardcode `xyz.chatboxapp.ce`, `.com`, or another profile name.
- **Administrator configuration:** every administrator-managed file belongs in `%PROGRAMDATA%\KidChat`. Resolve the directory through `src/main/managed-configuration.ts` using the operating-system environment, and append a fixed filename. Do not introduce a second corporate directory for future files. The matching installer convention is `KID_ADMIN_DIRECTORY` in `assets/installer.nsh`.
- `policy.json` belongs in that same administrator directory when its implementation is integrated. This branch has no policy loader/schema/default and the user explicitly excluded it from this change. No policy file or policy behaviour is added here.

The previous `%APPDATA%\KID-Chat-Desktop` and `%PROGRAMDATA%\KID-Chat-Desktop` paths are no longer loaded. If custom files have already been deployed there, KID/IT should transfer their desired contents to the new locations before rollout. The application does not copy or delete administrator configuration from the old directory, and does not overwrite a personal file already present in the active profile.

## Default sources

The supplied files are stored verbatim in the portable `src/shared/kid-defaults` directory:

| Repository file | Use |
| --- | --- |
| `SystemPrompt.txt` | Initial/reset user-configured system prompt through the existing settings default. |
| `Personal-Agents.md` | Personal `AGENTS.md` seed, created exclusively when missing. |
| `System-Agents.md` | Corporate `AGENTS.md` seed deployed by the Windows installer. |

`src/shared/kid-defaults.ts` imports user defaults directly as text assets, avoiding divergent embedded copies. Vite and the native worker build support those text assets. The supplied personal file contains active user-selected instructions; it replaces the earlier commented guidance template.

Existing system-prompt settings, chats, and personal instruction files—including empty files—remain unchanged. New installations/missing personal files use the supplied defaults; existing users can explicitly reset their system prompt to the new default.

## Installation and updates

The Windows NSIS installer uses elevated **per-machine** installation so it can deploy trusted corporate configuration. It resolves common AppData with Windows/NSIS shell APIs, creates `KidChat`, and embeds `System-Agents.md` as `AGENTS.md` only if that file is missing. Installation reports write failures. Existing administrator files are preserved during upgrades, including centrally updated NinjaOne versions. The uninstaller does not delete the shared administrator directory.

The running application never deploys or writes the corporate default; it continues to load only the live administrator file and fail closed on unexpected read failures. Other platform installers are unaffected.

KID/IT remains responsible for restrictive ACLs, central updates, and moving any already-deployed corporate configuration from the previous directory. No `policy.json` deployment is included on this branch. All future corporate deployment hooks must share `KidChat` and preserve live centrally managed files.

## Chat settings copy

The existing system-prompt editor now explains that it sets the assistant's role and purpose for new chats and can be overridden per chat. The personal editor is titled **Agents.md** and describes a persistent personal contract of communication preferences and working rules across chats and workspaces. The descriptions use the existing English/German localisation resources and omit the removed storage/policy sentence. The existing folder link opens the current profile's `userData` directory.

## Validation of the path/default update

The three repository defaults have matching SHA-256 hashes with the supplied originals. The targeted path/default/editor run passed all 88 tests. The broader regression run passed 191 tests and failed one unchanged legacy settings assertion: `SettingsService` expects a `chatbox-ai` document parser, while the existing implementation resolves `none`. No document-parser logic was changed.

`pnpm run check`, the shared architecture-boundary check, and the final production main/preload/renderer build passed. Lint on the newly added modules and updated editor is checked separately; a whole-file check still reports the existing static-ID diagnostics in the Chat settings route. Production build output retains existing dependency/chunk warnings.

`test/fixtures/managed-configuration.nsi` compiles the real `customInstall` deployment macro with the bundled corporate file, producing an ignored executable under `release/build`. The available NSIS compiler validated this fixture successfully; its unused `pid` warning comes from installer functionality not exercised by the fixture. This executable is for compilation validation only and was not run. A complete signed installation, real ProgramData writes, and endpoint ACLs were not exercised here.
