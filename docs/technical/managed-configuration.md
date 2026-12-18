# Managed configuration and bundled instruction defaults

## Directory contract

- **Personal configuration:** use Electron's active `app.getPath('userData')` directory: `%APPDATA%\KidChat` in packaged production and `%APPDATA%\KidChatDev` in development. Explicit isolated profiles remain supported. `AGENTS.md` lives beside `config.json`.
- **Administrator configuration:** every administrator-managed file belongs in `%PROGRAMDATA%\KidChat` in production or `%PROGRAMDATA%\KidChatDev` in development. Resolve the directory through `src/main/managed-configuration.ts` using the operating-system environment and packaged mode, and append a fixed filename. The matching production installer convention is `KID_ADMIN_DIRECTORY` in `assets/installer.nsh`.
- **Installation:** the Windows default installation directory is `KidChat`, independently of the application, executable, and shortcut name `KID-Chat-Desktop`. The installer preserves existing installation locations during upgrades and supports choosing a custom location.
- `policy.json` belongs in that same administrator directory when its implementation is integrated. This branch has no policy loader/schema/default and the user explicitly excluded it from this change. No policy file or policy behaviour is added here.

The application loads only the active profile. The Windows installer migrates released Chatbox profiles as described below. Previous `%APPDATA%\KID-Chat-Desktop`, `%APPDATA%\KID-Chat-Desktop-DEV`, development Chatbox profiles, and `%PROGRAMDATA%\KID-Chat-Desktop` still require an explicit IT transfer before rollout.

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

### First-install Chatbox migration

`scripts/migrate-chatbox-profile.ps1` runs during every Windows installation, before optional administrator settings import and first launch. It discovers existing user profiles through the same ProfileList and loaded-hive AppData lookup as the admin importer, including installation as SYSTEM. The decision is made per user:

| Roaming profile state | Installer action |
| --- | --- |
| No Chatbox profile | Normal install/update; no personal profile is seeded. |
| Chatbox exists, KidChat absent | Copy Chatbox data into KidChat, fill missing settings, then apply the admin export if supplied. |
| KidChat already exists | Skip migration, even for an empty directory; apply the admin export as usual to an existing config.json. |

The source must contain `config.json` in exactly one of `xyz.chatboxapp.app`, `xyz.chatboxapp.ce`, `xyz.chatbox.app`, `xyz.chatbox.ce`, or `Chatbox`. Multiple matching profiles abort with an explicit diagnostic instead of selecting a user's history arbitrarily. Close Chatbox before starting installation. A running source application, locked files, malformed configuration, attachment-directory conflicts, or symbolic links/junctions abort migration and report failure. The installer does not uninstall or modify Chatbox.

The complete profile is copied, including Chromium IndexedDB/Local Storage, databases and sidecars, chats, instructions and resources. `chatbox-blobs` becomes `KID-Chat-Desktop-blobs` in the copy. The copy is staged in a sibling temporary directory and published only when complete; failures clean up staging and leave the original intact. Root access permissions come from the source so the user can continue writing the profile after elevated installation; ownership remains with the creating installer identity. Atomic publication refuses to overwrite a concurrently created KidChat directory.

Missing settings are filled recursively from the current application's `createDefaultSettings()` and desktop document-parser default. Existing values, including false, zero, empty strings/arrays, null, credentials and custom fields, remain intact. Settings/config version markers are preserved for the application's normal format upgrades. Administrator-selected settings overwrite the migrated/default values afterwards, using the existing importer and backup behavior. Fresh installations without a personal config retain the usual admin-import behavior.

The Windows `beforePack` hook generates `release/build/installer-default-settings.json` from the application sources, including text defaults. It is embedded by NSIS and is not a separately maintained settings template. For standalone compile checks, generate it first with `node scripts/build-installer-default-settings.cjs`. Run `pwsh -NoProfile -File scripts/migrate-chatbox-profile.tests.ps1` for isolated local migration/precedence/failure tests; real user profiles are not touched. For offline redirected profiles, IT can use `-RoamingDirectory <path>` explicitly with the script; the installer discovers redirects only from loaded hives.

The running application never deploys or writes the corporate default; it continues to load only the live administrator file and fail closed on unexpected read failures. Other platform installers are unaffected.

KID/IT remains responsible for restrictive ACLs, central updates, and moving any already-deployed corporate configuration from the previous directory. No `policy.json` deployment is included on this branch. All future corporate deployment hooks must share `KidChat` and preserve live centrally managed files.

## Chat settings copy

The existing system-prompt editor now explains that it sets the assistant's role and purpose for new chats and can be overridden per chat. The personal editor is titled **Agents.md** and describes a persistent personal contract of communication preferences and working rules across chats and workspaces. The descriptions use the existing English/German localisation resources and omit the removed storage/policy sentence. The existing folder link opens the current profile's `userData` directory.

**Reset to Default** replaces only the editor draft with the bundled personal contract. It does not write the file. Save becomes enabled if the draft differs from the last loaded/saved file; resetting an already-saved default leaves Save disabled. The user must click **Save** to persist the reset. An existing external-edit conflict remains blocked until reload/merge rather than bypassing revision protection.

## NinjaOne and local administrator deployment

Use `scripts/deploy-global-agents-md.ps1` to deploy or update corporate `AGENTS.md` independently of application installation. The script runs on Windows PowerShell 5.1 or PowerShell 7. Run it as **SYSTEM** in NinjaOne or from an elevated local PowerShell session, using the organisation's approved script execution/signing policy. It never changes the machine's execution policy or requests interactive elevation.

The script is standalone: with no arguments or environment variables it deploys an embedded, byte-identical copy of `src/shared/kid-defaults/System-Agents.md`. This embedded deployment payload is necessary for NinjaOne's single-script delivery; automated tests check it against the repository source. Update the payload when changing that default. It has no repository-file dependency, network download, or interactive prompt.

Every explicit parameter falls back to the **same-name process environment variable** when omitted. Explicit arguments take precedence, including `-WhatIf:$false` over an environment value of `true`. Empty environment values are treated as absent.

| Argument / environment variable | Purpose |
| --- | --- |
| `SourcePath` | UTF-8 file to deploy; relative paths resolve from the working directory. |
| `ContentBase64` | Base64-encoded UTF-8 bytes, convenient for NinjaOne script variables. |
| `ExpectedSha256` | Optional expected content hash; mismatch prevents all deployment changes. |
| `WhatIf` | Validate inputs and show the plan without changes; environment accepts `true`, `false`, `1`, or `0`. |

`SourcePath` and `ContentBase64` are mutually exclusive, including values from the environment. Use neither for the bundled default. The destination is fixed to Windows common AppData\KidChat\AGENTS.md; callers cannot redirect it through a deployment parameter.

Local examples:

```powershell
# Validate the default plan without elevation or writes.
.\scripts\deploy-global-agents-md.ps1 -WhatIf

# In an elevated session, deploy the bundled default.
.\scripts\deploy-global-agents-md.ps1

# Deploy an approved replacement file with optional hash verification.
.\scripts\deploy-global-agents-md.ps1 -SourcePath C:\IT\AGENTS.md -ExpectedSha256 <SHA256>
```

NinjaOne can run the same script as SYSTEM with no arguments for the default. For a custom payload, set `ContentBase64` and optionally `ExpectedSha256` as script environment variables. For example, generate the value from the approved source on an administrator workstation:

```powershell
$env:ContentBase64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes('C:\IT\AGENTS.md'))
$env:ExpectedSha256 = (Get-FileHash -LiteralPath C:\IT\AGENTS.md -Algorithm SHA256).Hash
.\scripts\deploy-global-agents-md.ps1
```

Deployments intentionally replace the live corporate file. The script validates UTF-8, the 256 KiB application size limit, an optional hash, and directory/file types before changes; rejects symbolic-link/junction paths; protects the directory and existing file first; stages a new file; and replaces it atomically. It does not alter personal instructions or other files. A successful run verifies the final ACL and exits **0**; failures exit **1**. Output contains status/path metadata, never the instruction content. No application restart is needed; subsequent model-request preparation reloads the deployed file.

The directory and `AGENTS.md` have protected ACLs with the built-in **Administrators** group (`S-1-5-32-544`) as owner, **Administrators** and **SYSTEM** (`S-1-5-18`) with Full Control, and built-in **Users** (`S-1-5-32-545`) with read/traverse access to the directory and read access to the file. Existing inherited/explicit write permissions are replaced. No deny ACE is used, which would also affect administrators belonging to Users. Principals are specified by SID rather than translated names, so the same ACL works with English **Administrators** and German **Administratoren**, as well as other Windows languages.

Run `pwsh -NoProfile -File scripts/deploy-global-agents-md.tests.ps1` for isolated payload/argument/ACL-description tests. When elevated, it also applies and verifies ACLs and atomic updates in a generated temporary directory; otherwise it explicitly skips those live tests. The test script does not deploy to real ProgramData. This environment's unsigned-script policy prevented direct Windows PowerShell 5.1 execution; syntax was validated without bypassing the endpoint policy. Use a trusted signed script or the approved NinjaOne execution context for an actual 5.1 deployment.

The reset/deployment update passed 86 Vitest tests plus the standalone PowerShell validation, TypeScript, shared architecture checks, and the production build. Code lint passed with an existing test-mock warning. Live ACL application was not exercised because the available token was not elevated; the required SID identities, protected ACL structure, and non-administrator deployment rejection were verified.

See [instruction assembly and precedence testing](agent-instruction-testing.md) for deterministic request checks and controlled model-behaviour tests.

## Validation of the path/default update

The three repository defaults have matching SHA-256 hashes with the supplied originals. The targeted path/default/editor run passed all 88 tests. The broader regression run passed 191 tests and failed one unchanged legacy settings assertion: `SettingsService` expects a `chatbox-ai` document parser, while the existing implementation resolves `none`. No document-parser logic was changed.

`pnpm run check`, the shared architecture-boundary check, and the final production main/preload/renderer build passed. Lint on the newly added modules and updated editor is checked separately; a whole-file check still reports the existing static-ID diagnostics in the Chat settings route. Production build output retains existing dependency/chunk warnings.

`test/fixtures/managed-configuration.nsi` compiles the real `customInstall` deployment macro with the bundled corporate file, producing an ignored executable under `release/build`. The available NSIS compiler validated this fixture successfully; its unused `pid` warning comes from installer functionality not exercised by the fixture. This executable is for compilation validation only and was not run. A complete signed installation, real ProgramData writes, and endpoint ACLs were not exercised here.
