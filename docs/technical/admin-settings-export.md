# Provider sharing and administrator settings patches

## Provider JSON

Right-click a configured provider in Settings > Model Provider and choose **Copy to Clipboard** or **Export JSON**. Export JSON uses the native desktop save dialog with a JSON file filter. Both actions produce the same provider-import JSON. They include configured models, model groups, exclusions, proxy preferences, endpoint/deployment options and provider details. API keys, OAuth credentials, AWS access/secret keys and session tokens are omitted, including credentials in provider defaults.

**Import from clipboard** and **Import from File** accept these JSON objects for all registered built-in providers and for custom OpenAI, OpenAI Responses and Anthropic providers. File import is the last action in the Add Model Provider picker and opens the operating system file dialog filtered to JSON. It reads the selected file through the same parser, duplicate-provider check and preview dialog as clipboard import, including UTF-8 BOM handling. Cancelling the file picker does nothing. Import updates supplied fields and preserves omitted fields and credentials on an existing provider. For a new provider, the user supplies their own credentials. Imported model lists replace the model list for that provider; other providers remain unchanged.

Chatbox AI is configured only when the user has an account login token or a nonempty license key. A preset provider record, models or a generic API-key field do not activate it. It remains available for setup, but has no configured indicator or export context menu until activated.

## Admin Settings Export

Settings > Advanced > **Admin Settings Export** opens a page/section/option hierarchy. All selections start unchecked every time the dialog opens. Parent checkboxes select or clear descendants, partial selections show an indeterminate parent, and individual descendants can be changed afterwards. Select all and Unselect all apply to exportable options. Separate underlined links control expansion: Collapse all closes every branch, Expand all opens every branch, and Collapse root nodes closes only pages while opening all their descendants. Opening a page after Collapse all leaves its descendants collapsed. Expansion never changes selections. The dialog fits the application viewport, keeps the action footer visible and scrolls only the hierarchy. Export JSON opens the native save dialog.

The admin GUI calls the thread-naming selection **Fast Model**. New exports address it as `settings.fastModel` (including individually selected provider/model properties). The standalone importer and installer map that alias to the existing `settings.threadNamingModel` storage key. Earlier exports using `threadNamingModel` remain supported. Other settings pages keep their existing names.

The dialog includes the complete current settings schema, plus any additional persisted settings, so new or legacy fields cannot silently disappear. Settings without a stored value are marked as unset/default. Credentials are available as explicit options in this administrator export and are included only when selected; their previews are masked. Treat exports containing selected credentials as private.

Personal AGENTS.md, Soul/memories, installed skill files, image file bytes, the app icon, last-used image models, conversations and attachments are stored outside config.json. They are listed as unavailable and are not deployed by this format. Avatar/background reference keys can be selected, but do not include the referenced image files.

An export is an explicit patch, not a backup:

```json
{
  "format": "kidchat-admin-settings",
  "version": 1,
  "operations": [
    {
      "path": ["settings", "extension", "webSearch", "provider"],
      "value": "tavily"
    }
  ]
}
```

Only these paths are changed. False, null, zero, empty strings and empty arrays are real values. A selected option which is unset on the source emits `"unset": true` instead of a value; the importer removes precisely that property to restore its default/inherited behavior. Objects are expanded into individually selectable properties. Models, custom providers, color presets and MCP servers are addressed by their `modelId` or `id`, preserving unselected entries/properties even if the destination array has a different order. A missing selected entry is created with its identity. Arrays without unique identities are exported as one setting and replaced only if selected. The config/settings version numbers and unrelated config records are not changed.

Do not use Settings > Data > Import Backup for these files; that feature restores whole records. This patch format is consumed by the PowerShell script and Windows installer.

## NinjaOne / PowerShell

Use [scripts/import-admin-settings.ps1](../../scripts/import-admin-settings.ps1). Windows PowerShell 5.1 and PowerShell 7 syntax are supported. Close Chatbox before applying settings and reopen it afterwards. The script refuses to apply a nonempty patch while the configured application process is running. It never creates a missing config.json or silently replaces malformed configuration with defaults.

Every argument first uses an explicitly supplied PowerShell value; if omitted, it uses a process environment variable of the **same name**. Empty environment values are treated as absent. Explicit false switch values override environment true values.

| Parameter / environment variable | Meaning |
| --- | --- |
| `JsonPath` | UTF-8 admin export file. Required unless ContentBase64 is supplied. |
| `ContentBase64` | Base64-encoded UTF-8 export; convenient for a standalone NinjaOne script variable. Mutually exclusive with JsonPath. |
| `ConfigPath` | Exact existing config.json path. Recommended for redirected/offline profiles or QA profiles. |
| `AllUsers` | Discover existing Windows user profiles from ProfileList; requires SYSTEM/elevation. Mutually exclusive with ConfigPath. |
| `ProfileDirectory` | Application profile directory name. Defaults to `KidChat`. |
| `ProcessName` | Application process name, with or without .exe. Defaults to `KID-Chat-Desktop`. |
| `WhatIf` | Validate and report the changes without writing. Boolean environment values: true/false/1/0. |

With neither ConfigPath nor AllUsers, the script uses the executing user's roaming AppData profile. In NinjaOne's SYSTEM context, use **AllUsers** or an explicit ConfigPath so it does not target SYSTEM's own profile. AllUsers honours redirected AppData from loaded user registry hives; for an offline profile with redirected AppData, supply ConfigPath explicitly.

```powershell
# Exact profile, validate first:
.\scripts\import-admin-settings.ps1 -JsonPath C:\IT\admin-settings.json `
  -ConfigPath C:\Users\alice\AppData\Roaming\KidChat\config.json -WhatIf

# NinjaOne as SYSTEM, patch existing profiles:
.\scripts\import-admin-settings.ps1 -JsonPath C:\IT\admin-settings.json -AllUsers

# Standalone NinjaOne script: set ContentBase64 and AllUsers as script variables,
# then run the script itself. JsonPath is not needed in that case.
```

Each profile is validated and staged before atomic replacement. The original config is retained beside it as `config.json.admin-backup-<id>.json`. Unselected values and unrelated top-level records remain semantically unchanged; JSON whitespace/formatting may change. Symbolic links/junctions and ambiguous array selectors are rejected. Imports are atomic per profile, not across multiple profiles; if a later profile fails, earlier successful updates remain applied with their backups. Exit codes are 0 for success/no-op and 1 for failure. Output contains status and paths, not setting values.

## Windows installation

Before building an installer, place the desired export at **assets/admin-settings.json**. The NSIS compiler embeds it and the exact same importer script. During per-machine installation, after the existing application-close step and [first-install Chatbox migration](managed-configuration.md#first-install-chatbox-migration), the installer applies it to existing user profiles as AllUsers before first launch. The profile directory is `KidChat` and the process name comes from electron-builder's application executable name. Selected admin values therefore take precedence over migrated Chatbox values and filled KidChat defaults.

No file at that path means no admin import is invoked; Chatbox migration still runs. A blank file, `{}`, or a valid export with no operations makes no additional admin changes. Profiles without config.json after migration remain untouched. Invalid nonempty exports or importer failures abort installation with an error instead of reporting success.

The installer scopes ExecutionPolicy Bypass to the child PowerShell process to run its embedded trusted script; it does not change machine/user execution policy. Enforced Group Policy still applies. For NinjaOne, use your approved signing/execution policy.

## Validation

Run the provider/export/import Vitest suites and `scripts/import-admin-settings.tests.ps1`. The PowerShell tests use generated temporary profiles only. `test/fixtures/managed-configuration.nsi` compiles the real install hook without running installation; `KID_ADMIN_SETTINGS_FILE` can point to the nonempty/empty fixture exports to validate both variants. These compile checks do not perform a signed installation or change real user profiles.
