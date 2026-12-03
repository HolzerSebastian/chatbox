# Remembered Work Mode approvals

Smart Approval offers **Deny**, **Allow Once** and **Allow Always**. Only Allow Always creates a persistent grant. Always Ask ignores remembered grants; Full Access keeps its existing behavior.

Grants live in `settings.approvalRules` in the app's existing local configuration storage. The versioned format stores one SHA-256 key and a `1` per grant, deduplicates identical grants and supports indexed lookup. Commands, file contents and scope paths are not duplicated in the grant store.

An identity includes the tool, exact task arguments and approval boundary. Commands include their resolved working directory; timeout and retry justification are excluded. Different commands, files, edits or shells require separate approval. Host escalation is a separate boundary from normal command execution. Each execution still validates the request; remembered edits use a fresh preview version and host retries must refer to a current failed sandbox call.

The shared rule API supports global, chat-ID and stable project-ID scopes. The UI currently creates only global grants. Hosts can provide `BuildToolsOptions.projectId` when project controls are added; a command's working directory does not implicitly establish project membership.

Settings backups (V3 and V2) include the grants through the normal settings projection, even when credentials are excluded. Import restores them with settings, and older backups without this optional field remain readable. V1 is a conversation-only format and does not contain settings or grants. Absolute-path tasks still match their original paths after moving computers; paths are not rewritten or broadened during import.
