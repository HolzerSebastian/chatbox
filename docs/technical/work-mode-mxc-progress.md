# Windows MXC implementation progress

The managed MXC PowerShell path stages approved scopes inside a project.
Windows x64 release qualification requires a passing strict source pipeline
for the exact candidate. See
[release acceptance](work-mode-release-acceptance.md).

## 2026-12-23

### Explicit native child dispatch

- The prepared `mxc-dispatch` candidate stopped before desktop execution
  because the guest session was disconnected. The session was reconnected to
  the console and the prerequisite failure was retained.
- A local Windows PowerShell fixture verified the child dispatcher's quoting
  for spaces, literal quotes, trailing backslashes and empty arguments. It
  captured exact stdout and child exit 7. Task completion values are kept
  out of the output streams.
- The next desktop attempt opened the app's login welcome screen and timed
  out in the harness readiness check. The check now accepts the welcome
  screen after the preload IPC bridge is available.
- The retained `KidChatSandbox-20261223-mxc-streams` strict run exited 1.
  It passed 31 MXC cases and failed seven, with 975 regression passes and 14
  existing regression skips. Managed output limits, cancellation, timeout,
  loopback denial and structured outside-project grants passed. The seven
  failures covered private TEMP artifact persistence, a pre-existing and a
  late workspace alias, late root and exact-file replacement, separate exact
  read/write scopes, and workspace writes combined with outside and child
  denial. Raw scope admission returned exit 125 before launch in three
  cases and the three late-race fixtures timed out waiting for launch.
  The independent native late exact-file alias check still returned exit 7.
  The mixed workflow skipped after its MXC probe reported unavailable and
  Python qualification was incomplete.
- Evidence is in `test/output/windows-qa/KidChatSandbox-20261223-mxc-streams/`.
  Verified all 2,669 source inputs against source SHA-256
  `3048d7d6a0380f2d621d07b20b4909e39e8c150d7c5b077887b3751cd1f034f8`
  and all 222 installed helper files against helper SHA-256
  `e9b7b704c117270525e9b21f685d901d8dd3bc238539c98abcd465291f74f33e`.
- The `mxc-welcome` focused desktop task exited 0 and recorded 17 passes.
  It kept all nine managed PowerShell cases and passed child PowerShell,
  bundled Node, ripgrep, and outside-project exact-file checks. Standard
  installed Python returned MXC exit 0 after Allow Once, printed the expected
  output, and wrote the approved project file. Its source digest
  `6cc54a3dd1147d77e6c784b6a1c075330d3c70b4ee4177aecdca48174273bff0`
  matches the frozen source archive. The focused report identifies helper
  `fa1b192a1cb05f750b0154030ded29cbb0f56e83177595799cefaf96d7ba6927`.
- The `mxc-welcome` strict report exited 1 with 19 MXC passes and 19
  failures, 975 regression passes and 14 skips. Verified all 2,669 source
  inputs and all 222 installed helper files. Lower-level helper and native
  identity calls failed intermittently in the MXC stage. The independent
  late exact-file alias case again returned exit 7. Evidence is in
  `test/output/windows-qa/KidChatSandbox-20261223-mxc-welcome/`.
- The strict mixed-workflow receipt shows both installed Python and its
  child executed under MXC with exit 0, shared private TEMP, and used the
  isolated working directory. The fixture failed because it expected the
  original project directory inside both processes. The strict UI verified
  four real approval cases, including Python Deny, Allow Once and a global
  grant, and then timed out recognizing the chat screen after restart.
  The workflow now checks the isolated cwd and original receipt, and the
  harness recognizes the rendered chat input after restarting.

### Private TEMP artifact export

- A download uses the native helper to read one regular file from the
  requesting chat's idle workspace lease. The service authorizes the session
  and the helper binds the file and its ancestors on the dedicated volume.
  The main process publishes the prepared artifact after the helper succeeds.
- The scripted mixed-runtime workflow now probes the native helper after
  test setup, retains the probe reason and fails on a probe error. The local
  run reached its first MXC workload and returned exit 125 during workspace
  admission. Both local Legacy workflow cases passed.
- The helper now requires isolated staging for a reviewed exact read. Raw
  exact admission refuses before launch because the original file's handle
  lease cannot block new links. Focused local tests passed for that refusal
  and rejection of a workspace that already contains an alias. Both report
  exit 125 without a backend or retry. The independent late-alias check
  remains active.
- The bundled-runtime fixture now supplies an approval and matching command
  identity. The positive outside exact read and write and workspace child
  tests now exercise isolated staging. These fixture changes followed the
  `mxc-artifacts` freeze. The local Legacy runtime case passed.
- The broader local regression retry passed 974 cases with 14 skips. One
  Windows outside exact-file case was refused during workspace provisioning
  on the host. That runtime case requires the installed disposable guest
  service. The host regression does not qualify guest installation or
  Windows x64 MXC execution.
- A classified PowerShell read with an approved outside exact file now gets
  a read-only copy isolated from the workspace write grant. The native
  helper maps the matching path literal to that copy, and the command receipt
  retains the original working directory. PowerShell outside writes remain
  refused. The focused Windows fixture also checks denial of the sibling.
- The verified `mxc-scope-temp` strict run exited 1. The MXC stage passed 36
  cases, including private TEMP artifact export and refusal of a missing
  or foreign artifact, with three failures. Those were the late scoped-root
  replacement, late workspace hard-link, and late exact-file replacement
  cases. Each timed out waiting for a workload on the raw launch path. All
  17 focused desktop cases passed, and regression passed 975 cases with
  14 skips. The bundled PowerShell runtime fixture failed on provider
  metadata attached to its TEMP string. The mixed workflow and strict UI
  retained the cwd and restart failures described above. The independent
  same-volume late exact-file alias fixture returned exit 7 again.
- Evidence is in `test/output/windows-qa/KidChatSandbox-20261223-mxc-scope-temp/`.
  Verified all 2,669 source inputs against source SHA-256
  `f8efc55478843597786d3213caea9afdf0e5fac970a2cb397629c9943e5c5cd4`
  and all 222 installed helper files against helper SHA-256
  `3e226aade056c01c3046a92968696913dce04abf337909a04f6aacaf02e6361f`.
- The three late cases now exercise the managed workspace with the original
  directory and file identity checks. The independent exact-file alias
  check still runs and covers the dedicated volume used by actual native
  admission. It verifies an approved snapshot before and after the alias
  attempt. That change set was frozen for `mxc-workflow` as
  `7ce5f99db5bede4771c40cc42a0bc04e2efc716509963a136592b6d7981369ad`.
- The `mxc-workflow` focused task exited 1 before starting its cases. Its
  readiness expression returned a DOM element through CDP and hit the
  object reference limit. The corrected expression returns a boolean for
  the welcome, chat and loading screens. The strict report retained the
  UI failure and exited 1. It recorded 38 MXC passes, one MXC failure,
  five runtime-stage passes, 975 regression passes and 14 skips, and 11
  independent native confinement passes. The remaining MXC fixture observed
  the correct exit 125 when the approved original root was replaced but
  expected exit 0. It now checks for the refusal after a rename, the
  staged contents, and the unchanged outside file.
- The real Python workflow reached its final Smart Approval step after
  checking interpreter launch, child execution, stable TEMP, exit codes,
  timeout, cancellation, and the approved outside read. Interpreter and
  child reads returned MXC exit 0, child failure returned 7, and the owned
  tree timeout returned 124. The cleanup receipts verified termination for
  timeout and cancellation. The outside PowerShell read returned MXC exit 0
  with the approved fixture bytes. Smart Approval's
  `workspace` authorization returned exit 125 because the managed launcher
  required `user` or `persistent` approval even with the matching main-owned
  command identity and selected project. The workspace authorization now
  uses that same identity-bound staging path. The expected MXC backend and
  original cwd receipt are asserted in the workflow fixture.
- Verified the `mxc-workflow` source SHA-256
  `7ce5f99db5bede4771c40cc42a0bc04e2efc716509963a136592b6d7981369ad`
  and installed helper SHA-256
  `1990b885a6224faab4aab83df727f877638f09ba21dd416cd402f9af01943856`.
  Its 2,669 source inputs and 222 helper files match the evidence in
  `test/output/windows-qa/KidChatSandbox-20261223-mxc-workflow/`.
  The updated source is staged for `mxc-ui-ready` with SHA-256
  `10ea881169b045530759c640eb79e5a1e97806b962f08d6049d88b9901a6b32b`.
- The hash-verified `mxc-ui-ready` run passed all 39 MXC cases, all three
  runtime workflows including Python Smart Approval, all five runtime-stage
  cases, and all 11 independent native confinement checks. The 17 focused
  desktop cases and 975 regression cases passed, with 14 regression skips.
  The isolated desktop stage passed seven cases, including restart and
  saved approvals, then failed at private TEMP. Both Python TEMP commands
  returned exit 125 before launch with `workspace_provisioning_unavailable`.
  The QA harness had force-stopped Electron before application cleanup and
  all seven dedicated drive slots were occupied. The harness now uses the
  existing session reset API at scenario boundaries and before stopping
  Electron. The TEMP case retains and asserts the write and read receipts.
- Verified all 2,669 source inputs and 222 installed helper files for
  `mxc-ui-ready`, with helper SHA-256
  `e478c9de92ae42062987f597b11e906ca087966f6a0edcf97d8c83362f4ae77b`.
  The strict suite exited 1 and both overall release qualifications failed
  on the isolated UI stage. Evidence is in
  `test/output/windows-qa/KidChatSandbox-20261223-mxc-ui-ready/`.
- The `mxc-ui-cleanup` strict run again passed all 39 MXC cases, all three
  runtime workflows, the 11 independent confinement checks and all 17
  focused desktop cases. The full desktop stage exited 1 after two cases.
  It clicked Allow Always and timed out waiting for `Runtime.evaluate` while
  reading the tool receipt. The run ended before the TEMP and restart
  cleanup checks. A fresh isolated profile is being used to retry the same
  source. Verified the 2,669 source inputs and 222 installed helper files.
  Source SHA-256 is
  `06acf3a2dbd75aaf4c590c377f37dbe583754491cdde98850674b0565b2a499a`.
  Helper SHA-256 is
  `491e57497b827e0b6b93786d6e2ffb9d3d9d61107a7a334cd2d739e5875d90bd`.
  Evidence is in
  `test/output/windows-qa/KidChatSandbox-20261223-mxc-ui-cleanup/`.
- The same source was retried as `mxc-ui-resume`. The focused desktop and
  all native and interpreter stages passed again. The strict desktop task
  opened a blank renderer and timed out before any approval case. Its
  matched helper SHA-256 is
  `94f5be55aa698274e3b820193d6d5b4787f35686c96a815167720de7031498bb`.
  Evidence is in `test/output/windows-qa/KidChatSandbox-20261223-mxc-ui-resume/`.
  The harness now allows one reload of a blank renderer during startup and
  bounds each read-only receipt poll. That candidate is `mxc-ui-startup`.
- The `mxc-ui-startup` candidate passed all 39 native MXC cases, all 11
  independent confinement checks, all three interpreter workflows, and all
  17 focused desktop cases. Strict exited 1 because the full desktop could
  show a paused command without mounting the Allow Always control after a
  successful Python Allow Once run. The repeated command remained paused.
  The desktop log also recorded a session row revision conflict while
  reading pending approvals. The generation control query now retries that
  typed read conflict once against the current revision. Its focused
  regression verifies that paused controls appear after the retry. The
  consent, timer, and command execution paths use their existing behavior.
- The verified source SHA-256 is
  `23693e1ac6d028bf5fa58299854e37f54a0602b28057d556f6fafa583283c36c` and the
  installed helper SHA-256 is
  `046640b8cb5319e7ad64fb7d5b1519bf017216b2fb098cfb8f7377ebd12a28eb`.
  The retained `mxc-ui-startup` evidence matches 2,669 source inputs and
  222 helper files. No owned QA task or workspace drive remained after
  collection. The updated `mxc-ui-approval` candidate is in verification.
- The final strict Windows x64 run for `mxc-ui-approval` exited 1. All 39
  MXC cases, 11 independent native confinement checks, three interpreter
  workflows, five runtime-stage cases, 17 focused desktop cases and 975
  regressions passed. There were 14 existing regression skips. The full
  desktop passed 14 cases, including Allow Always for Python, restart and
  approval scopes, shared private TEMP and both child-runtime workflows.
- The first remaining failure is `content-independent-write-and-new-target`
  in `scripts/sandbox-validation/ui.mjs`. Use the strict command
  `node scripts/sandbox-validation/run.mjs --suite all --build-native --ui --require-native --require-python`.
  Click Allow Always for a structured outside-project `write_file`. The
  retained file contains the first approved bytes. Request new content for
  that exact path in a new chat. The tool enters `paused` where the fixture
  expects `result`. No second workload launched. Native publication replaces
  the file atomically, and remembered exact approval matching includes the
  reviewed file identity. The transition of the remembered grant after an
  approved publication still needs qualification.
- Verified source SHA-256
  `4141f9ce5a0ff531dad23f8cbfe1a822563903d0a4d1e5ae5acbfaf4f40677ce` and
  helper SHA-256
  `594687f68e75476245a77a5faec03398b6bddf073c9bf3a60ab1429d4190ba7f`.
  All 2,669 source inputs and 222 installed helper files matched. The
  report and both desktop receipts are in
  `test/output/windows-qa/KidChatSandbox-20261223-mxc-ui-approval/`.
  Guest QA collection completed with zero owned tasks and zero mounted
  workspace drives. The strict source, native and overall Python gates
  remain open because the full desktop stage failed.

## 2026-12-21

### Managed child runtimes and lifecycle

- Use the Windows PowerShell directory already admitted by MXC to resolve
  `powershell.exe` in managed child calls. Copy bundled ripgrep into the
  read-only runtime view for structured search and listing. Resolve the
  requested search directory through the staged workspace mapping.
- Stage bundled Node for literal `node` calls recognized by the PowerShell
  parser. Use the staged executable in the existing PowerShell Node shim.
  Dispatch standalone literal Windows PowerShell and Python child calls with
  `ProcessStartInfo` inside MXC. Wait for completion and stream both output
  pipes so the child exit status can reach the command receipt.
- Exercise output limits, timeouts, loopback denial and descendant
  cancellation through the managed native launcher. Bounds apply as bytes
  arrive, and interrupted workloads discard their staged files. The
  remaining native confinement and identity checks stay active.
- The Release native build, TypeScript and all 65 executed local focused
  tests passed. Six focused cases were skipped.
- The `mxc-child-path` and `mxc-interpreters` strict runs each improved to
  25 MXC passes and 13 failures. Both kept 975 regression passes with zero
  failures and 14 skips. The mixed workflow resolved `powershell.exe` by name
  and returned MXC exit 0, then failed to parse the empty child output. The
  second desktop report recorded the same empty child output after the nine
  managed PowerShell cases passed. Its standard Python command returned MXC
  exit 1 with `Cannot run a document in the middle of a pipeline`.
- The first focused run stopped at the growth case when the app presented a
  host approval. The managed policy refused to issue the host token. The
  failure receipt and the second run's passing growth case remain retained.
- Both frozen reports matched 2,669 source inputs and all 222 published and
  installed helper files. Evidence is under `test/output/windows-qa/` in
  `KidChatSandbox-20261221-mxc-child-path/` and
  `KidChatSandbox-20261221-mxc-interpreters/`, respectively. The native and
  Python gates failed on both candidates.

### Direct workspace and exact-file admission

- Direct Node and PowerShell calls can select the managed workspace for the
  validated session working directory. Node runs from a separate copy of
  selected bundled runtime files on the isolated volume. It shares private
  session TEMP with PowerShell and reports the original working directory.
- Structured Node file tools resolve their inputs against the staged view.
  A single approved exact file outside the project has its own staged scope.
  The native runner checks the reviewed file and directory identities before
  copying and uses the existing preimage checks and recovery for write-back.
  Creation and replacement use the same exact-file boundary.
- The outside-write regression uses the production execution entry point with
  consumed capabilities. It checks creation, replacement, refusal of a sibling
  write, and creation after a separate sibling approval. The mixed runtime
  fixture creates its isolated profile directory before native recovery opens it.
- The Release native build, TypeScript, 171 local focused cases, and 12 runner
  contracts passed. Local focused verification excluded the managed-service
  integration case for the disposable Windows guest.
- The first frozen run, `KidChatSandbox-20261221-mxc-direct-node`, reached
  native and strict desktop execution. Its separate focused desktop run
  timed out before the debugger opened. The strict command exited 1 with
  9 MXC passes and 29 failures. With the isolated profile created, the first
  mixed-workflow PowerShell command ran under MXC, exited 0, and published
  the file. The workflow then failed on output assertions for Windows
  PowerShell string metadata and the staged working directory. The source
  and installed helper matched the retained report. Source SHA-256
  `c0560c53e43db130b28bd9c72e4bff4ab5a14b8d3743044affe11d8efdcb6bc4`.
  Helper SHA-256 `ddc2828302eb01c5d282ae30dd661b45fb68bd94f8b160d298138ce29e31cbd3`.
- The next focused run, `KidChatSandbox-20261221-mxc-exact`, passed all nine
  managed PowerShell cases. The direct Node case returned exit 125 before
  workload launch with `exact_file_identity_refused` and no retry. The
  guest's locked pnpm installation reported 18 links on the bundled Electron
  executable and each inspected distribution asset. Runtime staging now uses
  a pinned read handle to copy these selected application files to the isolated
  volume. Project and approved outside files retain their single-link check.
- The same exact-file candidate passed the production outside-write
  regression using the installed Node executable. The strict command
  exited 1 with 974 regression passes, one failure, and 14 skips. The
  regression failure covered missing PowerShell detection, which the next
  candidate restores. MXC reported 9 passes and 29 failures. The strict
  desktop could not open its debugger. Source SHA-256
  `72ab1b9ee19928461c22d20616698babff8b8656027580df8f0f31faf8f63af9`.
  Helper SHA-256 `ae36b3a51cc1f0dfd8e5eed98e0efc79fbf9528143342469f9c1b8ec22bca660`.
- The corrected runtime candidate passed all 13 focused Windows x64 desktop
  cases. Direct bundled Node read and wrote relative paths, published one
  file, and read PowerShell's private TEMP fixture. Its receipt reported MXC,
  exit 0, and the original working directory. The outside exact-file cases
  used real approval clicks for creation, replacement and read. The sibling
  remained unchanged. All nine managed PowerShell cases passed again.
- On that candidate,
  `node scripts/sandbox-validation/run.mjs --suite all --build-native --ui --require-native --require-python`
  exited 1. Regression passed 975 cases with 14 skips and zero failures.
  MXC improved to 19 passes and 19 failures. Eight failures were in the
  production manager tests, ten in the direct native tests, and one in the
  Legacy-to-MXC comparison. The separate native confinement stage still
  returned 1 after its late exact-file alias check returned 7.
- The mixed workflow passed `powershell-project-temp` with MXC exit 0 and
  one published file. It stopped at `powershell-child-cwd-temp` with MXC
  exit 1 because the staged PATH could not resolve `powershell.exe`. The
  isolated UI reached the Python Allow Once case. Its MXC receipt returned
  exit 0 with empty output and zero publications. Both strict gates failed.
- The full reports, receipts, and prior failure evidence are retained under
  `test/output/windows-qa/KidChatSandbox-20261221-mxc-runtime/`. All 2,854
  archived files matched the transfer manifest. Both reports matched 2,669
  source inputs and all 222 collected and installed helper files. The
  provisioner released one idle volume and retained zero. Source SHA-256
  `a0ddc1ee89224b1d66ad8b3581609a0fbc2c3f3cc21a92fcb5a73973fba75294`.
  Helper SHA-256 `69498abca77396a31562abdebe0c3d9bab8e7f1e3e226ac4907aacb67dda845c`.

### Ordinary PowerShell workspace admission

- Reverified the strict `KidChatSandbox-20261221-mxc-session-final` baseline
  against 2,668 source inputs and 222 published and installed helper files.
  The MXC stage reported 9 passes and 29 failures. Seventeen errors carried
  the native filesystem admission refusal. Seven other failures covered direct
  Node and PowerShell execution or structured reads. The remaining five
  assertions covered late confinement, timeout and cancellation. The separate
  native lease test reported exit 7 from its late exact-file alias check.
- The direct launch request puts runtime directories and user paths in the
  same native filesystem policy arrays. The native lease refuses directory
  and writable-file grants before spawning. Direct Node and outside-project
  exact-file workflows still use that launch path. Its filesystem refusals
  carry no host or Legacy retry reference.
- Python 3.12.1 discovery and both Legacy workflow runs succeeded in that
  baseline. The MXC workflow started PowerShell and failed its first relative
  fixture read before reaching the Python admission step. In the separate
  real-click Allow Once case, the command receipt reported MXC and exit 0
  with empty stdout, empty stderr and zero publications. The fixture timed
  out waiting for the resulting file, leaving interpreter launch unverified.
- Bind approved PowerShell commands with unclassified file operations to the
  reviewed workspace directory. The managed runner stages that workspace on
  its dedicated volume and publishes changes through the existing identity
  and preimage checks. Classified commands retain their scoped plans. Staging
  and write-back exclude the launch's denied paths, protected names and the
  attachment seed manifest. Exact approvals for this workspace plan include
  the new scope in their identity.
- Local type checking, the Release native build, 143 focused Vitest cases
  and 18 runner and packaging contracts passed. Six Vitest cases were skipped.
- The frozen Windows x64 guest passed all nine focused desktop cases through
  real approval clicks. The ordinary workspace case read a project-relative
  fixture, published a new file, and kept the protected `.env` fixture outside
  the staged view. The receipt identified MXC, the original project path, exit
  0, and one published file. The original eight managed PowerShell cases passed
  again.
- On the same frozen candidate,
  `node scripts/sandbox-validation/run.mjs --suite all --build-native --ui --require-native --require-python`
  exited 1. MXC recorded 9 passes and 29 failures. Regression recorded 974
  passes, one outside-project exact-write failure, and 14 skips. The mixed
  workflow stopped at `powershell-project-temp` with MXC admission refusal
  `identity_handle_unavailable`, exit 125, and no workload backend or retry
  reference. The test supplies an uncreated mock profile path. Native
  recovery requires an existing profile directory. Both Legacy workflows
  reached and ran Python.
- Native confinement again returned 10 passes and one late exact-file alias
  failure. The owned Node check returned 7 and the native confinement stage
  returned 1. The isolated desktop Python Allow Once receipt reported MXC,
  exit 0, empty stdout and stderr, and zero publications. The fixture timed
  out waiting for `ui-python.txt`. Both strict gates failed.
- Retained the complete reports and receipts under
  `test/output/windows-qa/KidChatSandbox-20261221-smarter-workspace/`.
  All 2,853 archived files matched the transfer manifest, all 2,668 source
  inputs matched both reports, and all 222 collected helper files matched
  both reports and the installed service. The provisioner released the one
  idle volume left by the strict UI and recorded zero retained volumes.
  Source SHA-256 `2688cb8ebd52e655057b349401fde58932ab730f94be3000c2f33110d25e1838`.
  Helper SHA-256 `6b30e2b2255b6f3d2ce40f9cee468de80a622af9516a7d7e58dfd6352c349f96`.
- Two supplemental real-click probes used the same source and helper in
  isolated desktop profiles. The ordinary PowerShell call operator returned
  to PowerShell with an unset `$LASTEXITCODE`, no Python launch marker and
  no publication. Its MXC command receipt reported exit 0. A second command
  used `ProcessStartInfo` to start the same installed interpreter and waited
  for the child to exit. The receipt recorded process creation, the Python
  launch marker, child exit 0 and one published file under MXC. The standard
  PowerShell invocation remains a separate failure. The probe sources and
  hash-verified receipts are retained in `supplemental-python/` and
  `supplemental-python-process/` under the same QA run.

### Streamed workspace candidate

- Rechecked the retained `KidChatSandbox-20261218T125900-mxc4` baseline.
  All 2,849 archived files matched the transfer manifest. All 2,664 UI
  source inputs matched that manifest, and all 222 helper files matched
  both the UI helper digest and the installed service's hash list.
- The candidate copies approved project scopes through fixed-size buffers
  with 64-bit offsets and SHA-256 digests. Exact scopes copy only the
  approved names. Directory scopes copy regular entries in the approved
  tree and exclude protected names. The service provisions a dynamic NTFS
  VHDX sized from its local backing volume and the VHDX format. Destination
  publication checks space for a complete prepared copy. The runner uses
  a new project view for each invocation and keeps TEMP on the session
  volume until a confirmed session release.
- Windows returned sharing violation 32 on both NTFS and ReFS when an
  atomic rename-over targeted a file pinned against deletion. The
  candidate instead moves the pinned original aside, then publishes the
  flushed replacement with a no-replace rename. The destination can
  briefly be absent between renames. The journal supports rollback when
  the prepared file and original backup are present and the target is
  absent. It retains ambiguous or changed destinations for review. Files
  publish individually, and receipts count published, unchanged and
  refused files. Earlier publications remain in place if a later file
  fails or the user cancels.
- The focused publication tests passed on local NTFS and ReFS. They
  verified creation, replacement, preservation of a concurrent creation,
  and repeatable recovery through four simulated checkpoints. NTFS
  filename tunneling changed creation-time metadata after rename. The
  runner now uses the native volume and 128-bit file ID through recovery.
- The first frozen Windows x64 desktop run read the staged bytes after a
  real approval click. Write-back returned exit 125 with zero files
  published and no retry. A limited-user native reproduction reached
  `workload-stopped` and returned `IOException` before publication.
  The desktop run, source manifest and installed helper hashes are
  retained under `test/output/windows-qa/KidChatSandbox-20261221-mxc-streaming/`.
  Source SHA-256 `0ebadeaa2735bd6fae9951be6f68158d15dd44cc7681ce51ce39b04635cd4427`.
  Helper SHA-256 `58d929d4aeafd4dd8efe9271b412bdee6d155fced756cf8df7700399b435e49f`.
- The next native run identified Windows sharing violation `0x80070020`
  in `move_reviewed_original`. The staged runner now pins reviewed
  directories without delete sharing while allowing the write sharing
  required to rename an entry inside the pinned directory. The focused
  NTFS test passed while holding the revised reviewed-directory lease.
- The strict run before the directory-sharing fix retained its failing
  native and Python gates under
  `test/output/windows-qa/KidChatSandbox-20261221-mxc-qualification/`.
  Native build, runner contracts and native policy passed. Regression
  recorded 972 passes, two failures and 14 skips. The MXC stage recorded
  seven passes and 31 failures. The confinement fixture passed 10 checks
  and failed the existing late exact-file alias insertion check.
  The source and all 222 helper files matched the installed service and
  collected evidence. Source SHA-256
  `da67c396dd7b955ae813f2c18249b78f2c495e31e38db9aaa576b1fea206bfcc`.
  Helper SHA-256 `ad30479459282a73b380ea501b8aa8dc4eb07385a082c01ae74ff2e6d3a82bef`.
- The directory-sharing fix published the approved edit in the desktop
  app and in limited-user NTFS and ReFS native fixtures. The desktop
  receipt counted one published file, then returned exit 125 because it
  missed the persistent-session release reply. The app subsequently
  closed the session successfully. The service now keeps a terminal
  reply available until the client closes the pipe, with a bounded
  wait. The failing UI and strict reports are retained under
  `test/output/windows-qa/KidChatSandbox-20261221-mxc-publish/`.
  Source SHA-256 `0b9f748a95787cabcf1958b7aebb9a9941676a4686a786ba8ebf57339aee945d`.
  Helper SHA-256 `9af638eb69aae82a27e088c85c9c8efe54f2f6a26b35d2c9b8582ec087885265`.
- The matching helper completed a full non-sparse NTFS transfer in the
  Windows x64 guest from 4,362,076,160 to 4,362,076,163 bytes. PowerShell
  sought to offset 4,362,076,160 and appended three bytes. The native
  runner's peak working set was 53,583,872 bytes. An independent
  streaming digest of the published file matched
  `9961068b852d06e8ce7e6ad231f0516437977e770be3e664374ef715d4c12603`.
  The fixture missed its first interruption checkpoint because the
  directory listing did not expose an in-progress file length. The
  retained log and independent digest are under
  `test/output/windows-qa/KidChatSandbox-20261221-mxc-large/`.
- Local verification passed TypeScript, the Release native build, the
  installer macro compile, 283 focused Vitest cases and 13 validation
  and packaging contracts. Revalidation rejects an approved missing
  target that another process has since created. The focused test now
  checks that refusal and confirms that a fresh review preserves the
  existing bytes before execution.
- The final helper passed all eight focused real-click desktop cases on
  Windows x64. The harness verified exact relative edits, original
  absolute-path denial, concurrent edits, cancellation, a materialized
  140 MiB input with a larger newly created output, directory-granted
  creation, staged replacement, and stable private TEMP across commands
  with confirmed session cleanup. Receipts reported the original working
  directory and MXC. The source and matching guest evidence are under
  `test/output/windows-qa/KidChatSandbox-20261221-mxc-session-final/`.
  All 2,668 source inputs and 222 helper files matched the staged
  manifest, the collected helper and the installed service.
  Source SHA-256 `d15f6ab5075ad3c2b25aded715ad195472e555313c48c3887cbcf5ae64eee7aa`.
  Helper SHA-256 `3049fced1c56183520f5f704031fe9d0db8a3cc1127619842777c6dd9c14c67b`.
- On this helper the bounded NTFS destination had 236,388,352 bytes free
  and refused publication of a 237,436,928-byte staged output with
  `WorkspaceCapacityExceeded`. The fixture preserved the original.
  The ReFS Dev Drive fixture passed write-back, cancellation with a child
  process, and concurrent-edit refusal under the limited interactive
  user. Both fixture commands exited zero.
- The strict suite on the same frozen source failed its native and
  Python gates. The MXC stage had nine passes and 29 failures, including
  ordinary native workspace admission. The existing late exact-file
  alias regression returned exit 7. The strict isolated UI passed Deny
  and failed at Allow Once. The local test update for a concurrently
  created destination and the Legacy write-capability compatibility
  guard followed the freeze. The current focused suite covers those
  changes. General MXC workspace qualification remains open.
- A supplemental NTFS run used the same installed native helper and a
  separately hashed fixture that detects write-back using process I/O
  counters. The fixture stopped the helper at 4,499,440,721 cumulative
  written bytes, after staging 4,362,076,160 bytes and starting the
  prepared replacement. The original streaming digest stayed unchanged.
  The next invocation recovered the pending copy, published the complete
  4,362,076,163-byte output, matched its streaming digest, and removed the
  recovery payloads. The completed round trip peaked at 47,943,680 bytes
  of runner working set. The logs, fixture hash, and matching executable
  SHA-256 are retained under
  `test/output/windows-qa/KidChatSandbox-20261221-mxc-recovery-io/`.
  The provisioner confirmed release of the one idle workspace left by the
  strict UI harness. Its cleanup receipt recorded zero retained volumes.

## 2026-12-18

### Managed single-file PowerShell milestone

- The standard all-users Program Files installer registers the workspace
  volume service after checking the native runner directory. The service
  creates a fresh 128 MiB dynamic NTFS data VHDX on demand. Its local-only
  pipe accepts allocate and release messages. The service chooses the
  disk path and volume, verifies the partition identity, and grants access
  to the calling user. No VM or disk image ships in the installer.
- The app binds a classified PowerShell command to the existing project
  file and its ancestors at approval. The native runner stages one
  regular file up to 64 KiB and gives MXC the staged project and private
  temporary directories. Receipts retain the original project path and
  show the relative-path compatibility notice. The host-side runner
  reopens the approved file without sharing write or delete access and compares
  identity and bytes before writing. Failed, timed-out or cancelled commands discard the
  edit. Recovery records retain both versions if write-back is interrupted.
- The first native Windows x64 guest run wrote the approved bytes,
  preserved the sibling, and terminated an MXC child on cancellation
  before returning the released-volume receipt. The guest ran the
  provisioner under LocalSystem from protected Program Files and the
  workload under the limited interactive user. The provisioner was
  registered by QA. The first desktop run returned a successful MXC receipt
  after Allow Once, then failed its pre-approval notice assertion because the
  UI showed only the model assessment reason. The notice now travels
  separately from the assessment. The failed run, matching source manifest
  and collected helper are retained under
  `test/output/windows-qa/KidChatSandbox-20261218T122638-39bf815f/`.
- A later NSIS fixture ran the workspace installer macro on the guest and
  started the Windows service from the exact guest-built helper. Native
  write-back and real-child cancellation passed again with that installation.
  The desktop launch in that run timed out before the Electron debugger
  came up. Its startup failure, install receipt, source manifest and helper
  hashes are retained under
  `test/output/windows-qa/KidChatSandbox-20261218T123824-439f7843/`.
  Full signed-package installation, upgrade and repair remain separate.
- A fresh desktop launch verified Allow Once, the compatibility notice,
  byte-for-byte relative write-back, sibling preservation, and denial at the
  original absolute path. The harness could not observe the temporary volume
  in time to make a concurrent edit, and retained that failure under
  `test/output/windows-qa/KidChatSandbox-20261218-MxcProjectEditEntryGate/`.
  The app's receipt and 222 helper files matched the staged manifest and
  installed provisioner in that run.
- The final focused run passed four Windows x64 desktop cases through the
  real approval UI. It verified exact relative write-back, an unchanged
  sibling, the compatibility notice, the original project path and MXC in the
  receipt, original-absolute-path denial, preservation of a concurrent edit,
  and cancellation. The refusals and cancellation issued no host or backend
  retry. The matched native fixture independently exercised a concurrent edit
  and termination of an actual child. The NSIS uninstaller fixture removed
  the idle service after the last volume was released. The staged source,
  helper hashes, native and UI receipts, and uninstall result are retained
  under `test/output/windows-qa/KidChatSandbox-20261218T125900-mxc4/`.
  All 2,664 source inputs and 222 helper files matched the retained manifests.
  Source SHA-256 `cf57dcec88c0f6aeeb39a68138856af119c39c922eb4a987e129193b97d7da4c`.
  Helper SHA-256 `3dd16893217d9f8a00d0d56ad7021ba8657481e4359c7d82ce20ad993809b36a`.
- Type checking, a Release native build and the NSIS install/uninstall
  macro compile passed. The focused Vitest run passed 303 tests, including
  the approval identity check for a same-content replacement. Another 18
  Node contract tests passed for the helper, packaging and QA runner.

### Continuation from `93b12048`

- Verified the two retained guest source archives against their manifests.
  They record older source snapshots and omit the exact executable helper
  hashes. Keep the dedicated-volume and IPC observations as historical evidence.
- Confirmed the connected disposable Windows x64 guest uses local NTFS and has
  an active interactive QA desktop. The private connection file is ignored by
  Git. Locked dependency restore and typechecking passed.
- The approved MXC path contract keeps the original project path in app
  receipts. A workload can see an isolated absolute path. Project-relative
  paths must continue to work, and the integrated flow must show a compatibility
  notice for commands that use original absolute paths.
- Extended the dedicated-volume probe to exercise an approved staged
  replacement, atomic publication of an approved new file, and refusal when
  the user creates the destination before write-back. An exact-source guest
  run verified new-file publication and preservation of the concurrent
  creation. It failed the staged replacement check. The run and executable
  digest are retained in
  `test/output/windows-qa/KidChatSandbox-20261218T111820-988b50e6/`.
  A retry corrected trailing whitespace from the fixture's CMD redirection.
  The guest then verified host write-back of a file replaced by the MXC workload,
  alongside relative-path access and refusal to read the original absolute path.
  That probe and its executable digest are retained in
  `test/output/windows-qa/KidChatSandbox-20261218T112754-8f088884/`.
  A subsequent dedicated-volume run also inspected the flushed recovery record
  after exits before and after writing. It correctly classified the original,
  the applied replacement, and a later user edit requiring review.
  Evidence is retained in
  `test/output/windows-qa/KidChatSandbox-20261218T113622-6c7c241e/`.
  The normal app still requires a trusted provisioner and scope-aware staging,
  recovery, cancellation and cleanup before workspace grants can be enabled.
- Bound preview, export and artifact reads to the chat's own roots. Preview
  URLs are issued for one root and invalidated on chat reset. The chat reset
  also revokes pending host, file, URL and deletion approvals. The shared
  sender guard covers the separate host and deletion channels.
- Focused local Vitest verification passed 191 tests with one skip. In the
  Windows x64 guest, the native deletion helper preserved the unapproved
  sibling, refused a tree that changed after review and successfully removed
  both an exact file and an approved nested tree. Helper SHA-256
  `727599eba7ad73f4c5c359a20b930f0c9db8b02474d6a435656ba5c90e21147a`.
  The guest run's source manifest, interactive output and native receipt live
  under `test/output/windows-qa/KidChatSandbox-20261218T110502-4941aac4/`.
- Added independent isolated UI entry points for manually selected,
  administrator-locked, and automatic-fallback Legacy Windows. Automatic
  fallback needs a separate disposable environment. macOS and Linux
  sandbox-runtime qualification and Windows ARM64 execution still need native
  environments. Signing, updates and the separate Fast Model follow-up remain
  release prerequisites.
- The supported Windows x64 guest passed all 26 cases in the independently
  run manual Legacy UI suite. Real Settings clicks selected Legacy; all four
  launches observed the saved Legacy preference. PowerShell, bundled Electron
  Node, and installed Python used the project and private TEMP. UI cases
  exercised Deny, Allow Once, global/chat/project scopes, revocation,
  persistence and two fresh deletion approvals. The native receipt and UI
  helper executable hashes matched, and the UI source inputs matched the
  staged manifest. Source SHA-256
  `2bfb7e718bfce8e2f8680cb76e7a27232d1d3d636ab42fd65ceada9f786b0713`.
  This report predates the explicit UI child-exit and cancellation cases.
- An independent run with a real administrator policy locking Legacy passed
  all 29 UI cases. The Settings control was disabled and all four launches
  kept the stored MXC preference while running Legacy. PowerShell, bundled
  Node and Python child calls propagated exit 7, and cancellation terminated
  the owned process tree. Command receipts reported Legacy with
  `sandboxed: false`. The source inputs and helper bytes matched the
  collected evidence under
  `test/output/windows-qa/KidChatSandbox-20261218T113029-f8e549ba/guest-results/`.
  Source SHA-256
  `77ad92fc6e281bb85033566a6d024044133e3c4c224427e69b0c234774ee989a`
  and helper executable SHA-256
  `e6c301a978d611baff999c72ac051aade6f4665ac73a4eceb49d9eae707d07fc`.
- The strict runner's two Legacy workflow cases each passed 23 steps with
  actual PowerShell, bundled Electron Node, and installed Python, including
  exit 7 and cancellation of an owned process tree. They select the backend
  with test fixtures. The MXC workflow returned filesystem refusal with
  exit 125 and no retry reference.
- The strict Windows x64 source run failed its native and Python gates.
  Native build, runner contracts and managed-policy checks passed. Regression
  had 970 passes, 14 skips and one exact-file test that reported unavailable
  local-path verification. The MXC stage had 9 passes and 29 failures.
  The mixed native runtime stage's single failure was its MXC comparison.
  The native lease stage failed, and the isolated approval UI verified Deny
  before timing out at Allow Once while waiting for the file. The UI harness
  now reports a nonzero workload result before testing for the resulting file.
  The collected reports and failed run are in
  `test/output/windows-qa/KidChatSandbox-20261218T110922-5d12b4ca/guest-results/`.
  Source SHA-256
  `2339ce10ea71248ef90f6943bcbbceda196709d7e85a8942e13f7a0cefc0a44d`
  and helper executable SHA-256
  `63e5a3cd32cdec3c1b68c7016d0e833dc33fd043da7f7703ad951a83aedeb597`
  matched the staged inputs and collected helper bytes. Later test and
  application edits require their own frozen run.

- Reviewed baseline `496c631f`. The helper refuses directory and writable-file
  scopes. Existing native regressions and the late-alias lease check remain open.
  Earlier runtime and approval UI passes establish behavior before the refusal.
- Recorded outstanding engineering, approval, model, deployment and CI work in
  the release acceptance checklist. This checkout has no retained guest reports
  under `test/output` or the handoff files cited by the baseline commit.
- Removed the main-process creation of empty exact-write targets before native
  admission. Capability revalidation remains in place. A refused request now
  leaves a missing approved target absent, with no host retry reference. The
  workspace and exact-file write acceptance cases still require a safe native
  implementation.
- Windows x64 verification on a supported Windows 11 build. The
  existing helper's probe reported ProcessContainer available. Four focused
  Vitest files passed all 80 cases, including the refusal and absent-file
  regression. Another 66 filesystem tool cases passed with the native write
  acceptance case excluded from that focused run. TypeScript passed.
- The existing helper could not report resource identity in the first Windows
  workspace smoke test. The no-restore rebuild initially failed on a missing
  dependency. Locked restore into a repository-local cache and self-contained
  Windows x64 publish then passed. The fresh helper reached native admission in
  the workspace test and returned confinement refusal (exit 125). The test still
  requires workspace write success and denied outside access. Strict Windows
  x64 source QA has yet to pass on this candidate.
- Inspected the public API in the pinned MXC SDK 1.1.0 assembly. Its filesystem
  policy accepts read/write/deny paths and enumeration roots. It exposes no
  handle- or file-ID-based grant for binding that policy to the objects approved
  by the app. Keep the existing refusal until an enforceable filesystem view is
  available and passes the active tests.
- Indexed the progress guide and remembered approvals. `git diff --check`
  passed. The documentation checker went from 16 to 15 existing findings.

### Projected File System experiment

- Added a standalone [projected workspace probe](../../test/native/projected-workspace/Program.cs).
  It creates an empty disposable NTFS view, registers synchronous Windows
  Projected File System (ProjFS) callbacks, and tests ordinary I/O from a child
  process. On the test machine, write, read, listing, atomic replacement and
  deletion worked. The provider blocked hard-link creation inside the fixture
  and denied an inbound rename. In a separate test, MXC ProcessContainer
  successfully wrote a relative file with the projected directory as its cwd.
  The first in-provider link check was inconclusive because the provider's own
  operation did not receive the expected callback. The repeatable check launches
  a separate process and verifies the provider actually returned the denial.
- The probe uses `PrjFlt` and an NTFS temporary directory. Its source checkout
  can reside on ReFS. It runs with the existing Windows features and managed policy.
- Reviewed the [MXC 1.2.0 .NET types](https://github.com/microsoft/mxc/blob/v1.2.0/docs/api-reference/dotnet/v1/types.md).
  Its public filesystem grants still use paths. The probe uses the repository's
  pinned SDK 1.1.0.
- Ran `dotnet run --project test/native/projected-workspace/KidChat.ProjectedWorkspace.Tests.csproj -c Release --no-restore`
  after restoring into the repository-local NuGet cache. Both parts passed.
  This is feasibility evidence for the kernel projection and MXC admission.
  The application still uses the existing scope lease and refuses directory and
  writable-file grants.

See Microsoft's [notification callback](https://learn.microsoft.com/windows/win32/api/projectedfslib/nc-projectedfslib-prj_notification_cb)
and [rename and hard-link notification contracts](https://learn.microsoft.com/windows/win32/api/projectedfslib/ne-projectedfslib-prj_notification).

### End-to-end project file edit

- The [project file edit probe](../../test/native/projected-workspace/ProjectFileEdit.cs)
  stages one approved existing file from a native handle that verifies local
  ancestors and file identity. The MXC workload reads the staged contents and
  writes through a relative path. The original project is outside the granted
  view and is read and written by the probe's host process.
- After MXC completes, write-back compares both the original file identity
  and bytes using the same handle it writes through. The probe passed on
  Windows x64 for an approved update, an unchanged unapproved sibling, refusal
  after a user content edit, and refusal after the original was replaced with a
  different object containing identical bytes. The displaced file also kept
  its contents.
- The prototype supports in-place edits of one existing file up to 64 KiB in
  an owned fixture. The host holds the staged file open throughout the command.
  The destination write is in-place with best-effort restoration on an I/O
  failure. Atomic, crash-safe write-back, staged replacements, new files, and
  provider lifetime still need implementation and qualification before app
  integration. The app launch path continues to refuse directory and writable
  scopes.
- Verification passed with `dotnet run --project test/native/projected-workspace/KidChat.ProjectedWorkspace.Tests.csproj -c Release --no-restore`.
  The Windows x64 runner build passed with zero warnings or errors. The strict
  Windows x64 reports below predate this probe and remain the application QA record.

### Strict Windows x64 source QA

- Frozen source SHA-256 `423643398e8674c1f88dc5b44b582e6eeded6e63324c2b3f8e37353cfa8dc0d6`.
  Used the native-build, native, Python, and isolated UI requirements with an
  installed Program Files Python. The first run exited 1 and is retained under
  `test/output/sandbox-validation/KidChatSandbox-2026-12-18T09-18-17-458Z-27452/`.
  Windows profile access was denied in the command sandbox, and the isolated
  Electron GPU process exited before CDP startup completed. These failures
  confounded the strict qualification in addition to the open MXC refusal.
- The retry outside the command sandbox completed with exit 1 for the same
  source snapshot. Its local report is retained at
  `test/output/sandbox-validation/KidChatSandbox-2026-12-18T09-23-07-265Z-21648/report.md`.
  Helper SHA-256 `d4c990476f93472eff47a9c980baa97ba24bb2707ae7c9eb6f5580b891d27086`.
  The native build, runner contracts and native policy checks passed. Regression
  had 956 passes, one failed MXC exact-file write, and 14 skips. Both Legacy
  scripted workflows passed. MXC refused the ordinary workspace workload, the
  identity lease suite still failed its late-alias check, and the isolated UI
  verified Deny but timed out waiting for the file after Allow Once. Native,
  Python and the exact-source release gate all rejected the candidate.

### Write-back interruption and workspace lifetime

- The probe flushes a recovery record with the destination identity and both
  versions before modifying the approved file. A separate process exited
  before the destination write and again after flushing it. Both records
  survived, and the observed destination contents matched each checkpoint.
  This preserves the evidence needed for reconciliation. A power loss,
  automated recovery, and atomic replacement remain unqualified.
- The same projected workspace probe passed MXC cancellation and timeout with
  a real child process. The child exited before the provider was released.
  The separate provider-stop check returned exit 1. An already-running MXC
  command could still read an owned, fully materialized fixture after the
  provider stopped. The projection cannot serve as the only enforcement layer
  when its provider fails.
- A two-volume probe ran the edit and write-back without a projection provider.
  Windows refused a cross-volume hard link between the owned fixtures, and
  MXC edited the working copy. Distinct local volumes were verified by native
  identity. The host test volumes are shared with other data, so this only
  establishes the volume boundary and the edit flow.
- The dedicated-volume script passed in a disposable Windows x64 guest on a newly created NTFS
  VHDX. The earlier guest attempt exposed a .NET drive-root directory creation
  error. The corrected source was staged in a new run and passed the edit,
  cross-volume link refusal, write-back, and VHDX cleanup. Evidence is retained
  in `test/output/windows-qa/KidChatSandbox-dedicated-volume-20261218-retry/`.
- Extended the volume probe to use PowerShell, standalone Node, and installed
  Python with private TEMP shared across three MXC invocations. The headless
  recovery-guest run passed the basic volume checks but Windows PowerShell
  exited with `0xC0000142` during startup. The same failure occurred after
  matching the Windows environment and drive enumeration normally supplied by
  the application. The interactive retry used the same source snapshot and
  exited 0. All three runtimes shared the same private TEMP file, and the Node
  and Python child processes completed. The temporary VHDX detached and the
  owned scheduled task was removed. The log and exit receipt are retained in
  `test/output/windows-qa/KidChatSandbox-dedicated-volume-runtimes-20261218-bootstrap/`.

### Next implementation and qualification

A VHDX is a Windows virtual disk file. The product will create an app-owned
NTFS data volume locally when needed. The installer sets up the narrowly scoped
trusted provisioning component. The installer ships without a VM, guest OS,
or prebuilt disk image. The disposable Windows guest and its elevated probe
task are part of QA.

1. **Complete scoped staging and write-back.** Support approved directories
   and exact-file grants, creation, staged replacement, and concurrent edits.
   Remove the 64 KiB input and output limit and the fixed 128 MiB staging
   ceiling. Stream file contents with bounded memory and support file sizes up
   to local filesystem and available storage limits. Qualify crash recovery,
   cancellation, cleanup after descendants exit, and stable private session
   TEMP across commands. Use the
   [new-chat handoff](work-mode-mxc-next-milestone-handoff.md) for implementation
   and acceptance criteria.
2. **Qualify the frozen Windows x64 candidate.** Verify the installed path
   with projects on local NTFS and ReFS. Keep the existing confinement and
   identity tests active. Run the full strict native, bundled Electron Node,
   installed Python and real approval UI suite. Retain source and helper
   hashes with passing and failed reports. Follow the
   [Windows QA runbook](../../scripts/windows-qa/README.md).
3. **Close the independent release gates.** Qualify real automatic Legacy
   fallback when its disposable environment is available. Track Windows ARM64,
   native macOS and Linux, signing and updates, and the other
   [release acceptance checks](work-mode-release-acceptance.md) separately.

### Approval validation and handoff review

- Added strict request schemas for sandbox IPC and limited handlers to the app
  window's main frame on its expected renderer document. A command's file
  approvals are checked as a batch before consumption. A foreign or duplicate
  token cannot consume the other grants, and an accepted batch remains one-use.
- Bound the dedicated-volume probe's directories to native handles through the
  workload. The probe checks distinct native volume serials and verifies that
  a workspace rename is refused while the lease is held. The mounted volume
  remains an isolated QA fixture. Managed provisioning and the app launch path
  remain open.
- Reviewed the release handoff and carried its open platform, package, update,
  owned-process cleanup, and exact-byte acceptance work into the release checklist.
  Earlier unsigned QA artifacts remain evidence for refusal testing only.
- TypeScript and the focused test suite passed with 91 tests passed and one
  existing skip. The interactive Windows x64 guest passed the dedicated-volume
  runtime checks and `ui.mjs --ipc-only`. The IPC smoke verified initialization,
  status, cancellation, reset, and malformed request refusal in Electron after
  building the native helper. Complete application qualification remains open.
