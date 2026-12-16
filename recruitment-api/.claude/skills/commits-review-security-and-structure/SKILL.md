---
name: commits-review-security-and-structure
description: Review of security and of consistency with the existing code structure for all changes in recruitment-api. Use before every git commit.
---

# Security and structure review

Review the complete change set: `git status`, `git diff HEAD` and the content of untracked files.

## Security

- No secrets, keys or passwords in code, tests, documentation or logs. `.env` is not committed.
- External input is validated, and unknown fields are not passed further.
- Database queries are parameterised. No SQL is built by concatenating input.
- Protected endpoints require `x-api-key`.
- Logs and error responses contain no API keys, personal data, recruiter notes or stack traces.
- Calls to external services have a timeout.
- A new dependency is required by `context/stack.md`, has an exact version and is checked with `npm audit`.
- `legacy-api/` is unchanged.

## Structure

Before judging a new file, read the existing files of the same kind. The code follows the standards already used in the repository:

- module and directory layout under `src/`,
- file, class, method and variable naming,
- ESM imports with the `.js` extension,
- dependency injection, configuration access through `ConfigService` and error handling,
- location and structure of tests (`src/**/*.spec.ts`, `test/**/*.e2e-spec.ts`),
- language, tone and amount of comments.

Reuse existing code instead of adding a second solution to the same problem. A deliberate departure from a standard is reported to the user with the reason.

## Result

Correct the findings before committing. After a code correction, repeat the checks from `commits-run-quality-checks`. Report the findings, including those left unresolved.
