# Remembered Work Mode approvals

Smart Approval offers **Deny**, **Allow Once** and **Allow Always** for rememberable tools. Only Allow Always creates a persistent grant. Always Ask ignores remembered grants; Full Access keeps its existing behavior except for tools requiring individual approval.

Grants live in `settings.approvalRules` in the app's existing local configuration storage. Version 2 stores one SHA-256 key and a Unix timestamp in milliseconds per grant, deduplicates identical grants and supports indexed lookup. Reusing a grant does not refresh its creation date. Version 1 grants are imported as undated (timestamp zero) without losing their permissions. Commands, file contents and scope paths are not duplicated in the grant store.

An identity includes the tool, exact task arguments and approval boundary. Commands include their resolved working directory; timeout and retry justification are excluded. Different commands, files, edits or shells require separate approval. Host escalation is a separate boundary from normal command execution. Each execution still validates the request; remembered edits use a fresh preview version and host retries must refer to a current failed sandbox call.

The Allow Always split button grants globally when its label is clicked; its separate dropdown offers chat scope and, only when the chat belongs to an existing project, project scope. Projects use the durable session folder ID, including projects without a source directory. The current project is checked when a scoped grant is saved and whenever an automatic project approval is used. Renaming a project preserves the scope; moving a chat changes its project scope. A command's working directory does not implicitly establish project membership.

The bottom of Settings → Agent has Approval Policy controls to revoke all scopes or grants at least N days old (30 by default). The age cutoff is inclusive; undated legacy grants are included in age-based revocation. Revocation changes only remembered decisions, preserving normal safe-command auto-approval. Writes are serialized and rolled back on persistence failures; pending automatic approvals recheck the ledger before executing.

Displayed command, escalation, file-mutation and other app-action approvals have the existing 45-second countdown and are denied on expiry. Deletion approvals have 90 seconds and follow the same timeout-denial path. Existing pauses while explanations are expanded, decisions are applying or image billing is loading remain unchanged. Tool-call-limit pauses do not time out.

Settings backups (V3 and V2) include the grants through the normal settings projection, even when credentials are excluded. Import restores them with settings, and older backups without this optional field remain readable. V1 is a conversation-only format and does not contain settings or grants. Absolute-path tasks still match their original paths after moving computers; paths are not rewritten or broadened during import.

## Tools requiring approval every time

`delete_files` supports a single absolute path or a batch of up to 100 paths, including whole folders and their contents. It is registered on desktop when the native deletion API and a chat identity are available. The model must use this tool only for explicitly requested targets and quote that request from the latest actual user message. Generic cleanup or repair requests do not authorize deletion. Commands and scripts must not be used to delete files.

The UI shows only **Deny** and **Allow Once**, in every Work Mode approval setting. The native service produces a read-only preview of all targets, including folder counts, and binds a one-use token to the IPC sender, chat, call, exact paths and inspected filesystem metadata. The token is consumed before deletion, expires after ten minutes and is never saved as a remembered grant. Changed, expired or restored approvals get a fresh preview and prompt. Roots, the home directory and its ancestors are rejected. Symbolic links are deleted as links without traversing their destinations. Deletion is permanent; partial successes and failures are reported separately and retries require new approval.

Filesystem metadata is checked before the batch and immediately before subsequent targets. A preview is limited to 100,000 entries; larger deletions require smaller selections. As with text edits, these checks are not an operating-system transaction against concurrent external filesystem changes.

Future tools can attach `approvalPolicy: 'once'` to any supported approval pause. The policy survives message persistence and backup, hides Allow Always and prevents remembered-rule lookup or storage. Built-in tools can also be added to `ONCE_ONLY_TOOLS` in core/message-approval; `delete_files` is listed there so its policy cannot be weakened by importing or editing an older pause without the field.
