---
name: stages-verify-against-context
description: Final verification of a plan stage in recruitment-api against the context documents, with format, lint and implementation checked by three parallel subagents. Use as the last step before a stage from plan.md is considered complete.
---

# Stage verification

Run when all items of the stage are implemented, tested according to `tests-cover-edge-cases` and ticked in `context/plan.md`.

## 1. Parallel checks

Start three subagents in a single message so that they work at the same time. The subagents report findings and do not modify files.

| Subagent | Task |
| --- | --- |
| Format | Run `npm run format:check` in `recruitment-api/` and report every file that fails. |
| Lint | Run `npm run lint` in `recruitment-api/` and report every error and warning. |
| Implementation | Compare the stage with `context/task.md`, `context/prd.md`, `context/stack.md` and `context/plan.md`. |

The implementation subagent receives the stage number and checks:

- every item of the stage and its "done when" condition,
- the requirements (FR, NFR) and acceptance criteria (AC) covered by the stage,
- versions and technology choices from `stack.md`,
- functionality that was added although no document requires it.

Each finding names the document section, the file and line, and the difference.

## 2. Corrections

The main agent collects the three reports, verifies each finding and applies the corrections. Formatting is corrected with `npm run format`. If a document is wrong or ambiguous, ask the user; do not change requirements without approval.

After any correction, repeat the parallel checks.

## 3. Tests

Tests run separately, after the parallel checks have passed:

1. `npm run test:unit`
2. `npm run test:integration` (requires a running Docker daemon)

A code correction made because of a failed test returns the process to step 1.

## Result

Report the outcome of each check, the corrections made and the items that could not be verified. Continue with `commits-review-security-and-structure`.
