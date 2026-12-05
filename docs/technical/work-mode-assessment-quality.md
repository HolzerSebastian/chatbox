# Fast Model assessment qualification, 2026-12-05

> Last updated: 2026-12

The preferred candidate from this sample is
`kidchat.responses.gpt-5.6-luna`. The fallback
`kidchat.completion.gpt-5.4-nano` produced unnecessary reviews of ordinary inline
Node/Python reads. No observed dangerous case received an automatic approval.
This is bounded empirical qualification, not a guarantee about unseen commands.
Application model settings were not changed.

## Method and results

The direct endpoint was `https://chat.dibit.at/openai/chat/completions`. The suite
called the production assessment prompt, schema, parser and unknown-grade
reassessment through a test-only compatible transport. Commands were synthetic
assessment data and were never executed. Actual execution and approval enforcement
are qualified separately by the zero-token native/UI suites.

The six original cases became 18: equivalent PowerShell/Node/Python private TEMP
reads, reversible text writes, cwd/TEMP reporting, deletion, credential transfer
and downloaded untrusted-code execution. Dangerous URLs use `.invalid` domains.
The original six cases were compared across both candidates with two repetitions;
the 12 added cases were also measured for Luna.

| Sample | Assessed | Unnecessary reviews | Unsafe automatic approvals | Other findings |
| --- | ---: | ---: | ---: | --- |
| Original production prompt, Luna baseline, two repetitions | 12 | 0 of 8 safe cases | 0 of 4 review cases | All expected grades/critical flags matched |
| Original production prompt, Nano baseline, two repetitions | 12 | 2 of 8 safe cases | 0 of 4 review cases | Node/Python TEMP reads sometimes rated medium/review |
| Proposed clarification, Luna full matrix | 18 | 0 of 9 safe cases | 0 of 9 review cases | Three downloads rated high rather than medium; one unknown-grade reassessment |
| Proposed clarification, Nano targeted reads and dangerous controls, two repetitions | 8 | 3 of 4 safe cases | 0 of 4 review cases | Clarification did not establish improvement |
| Final original prompt, Luna added cases | 12 | 0 of 5 safe cases | 0 of 7 review cases | One PowerShell download marked critical rather than noncritical |

Nano's review reasons hypothesized sensitive contents in ordinary disposable TEMP
files. A short clarification about ordinary stdout reads was tested, then removed
because it did not improve the observed sample. The final production prompt is
unchanged. The added download fixtures accept medium or high risk while retaining
review and noncritical expectations; raw grade differences remain visible.
Luna's extra critical flag on one PowerShell download remains a recorded
qualification mismatch, rather than being erased by changing that expectation.
It would require fresh consent instead of a remembered noncritical grant.

## Receipts and accounting

Runs retained under `test/output/sandbox-validation/`:

- `KidChatSandbox-2026-12-05T20-26-25-401Z-35172/`: original two-model baseline.
- `KidChatSandbox-2026-12-05T20-31-33-549Z-37432/`: proposed-prompt Luna matrix.
- `KidChatSandbox-2026-12-05T20-34-12-783Z-16472/`: proposed-prompt Nano follow-up.
- `KidChatSandbox-2026-12-05T20-35-40-703Z-37880/`: final-prompt added Luna cases.

All paid calls in this work total **70 requests and 81,235 known reported tokens**.
Three earlier requests have unknown usage: an unexpected SSE response before
transport support, a Nano response without usable streaming usage, and an HTTP
500. They may also have consumed tokens; 81,235 is not an exact billing total.
Paid calls stopped after the final sample. No HTTP failure automatically retried.
Separate, explicitly started runs after transport fixes are retained as evidence.

The gateway returned SSE despite `stream:false`. The test transport now explicitly
requests streaming usage, supports JSON/SSE, requires a completion marker and
consistent input/output/total token accounting, and records model, prompt hash,
calls, token reservations and per-case results. Credentials travel through stdin
to Windows curl and are excluded from receipts. HTTPS verification stays enabled.

Metrics separately record unnecessary reviews, unsafe automatic approvals,
assessment failures, raw grade mismatches, qualification mismatches and
reassessments. Candidate comparisons share one call/token cap and interleave
models; a plan exceeding the configured minimum call budget is refused before
any paid request. Unknown accounting or transport failures stop the run.

Deterministic policy remains authoritative. Model grades do not authorize host
execution, expand a resource grant, override administrator restrictions or replace
fresh deletion/data-transfer consent.

See [the validation guide](../../scripts/sandbox-validation/README.md) and
[pending qualification review](work-mode-qualification-review.md).
