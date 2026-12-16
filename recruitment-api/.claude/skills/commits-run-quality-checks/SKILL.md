---
name: commits-run-quality-checks
description: Mandatory verification before a commit in recruitment-api (formatter, ESLint, unit tests, integration tests). Use before every git commit.
---

# Pre-commit checks

Run in the `recruitment-api/` directory, in exactly this order:

1. `npm run format` (Prettier)
2. `npm run lint` (ESLint)
3. `npm run test:unit`
4. `npm run test:integration` (requires a running Docker daemon)

## Rules

- A step starts only after the previous one has passed.
- After any code correction, restart from step 1.
- Commit only when all four steps have passed. If a step fails or Docker is unavailable, do not commit and inform the user.
- Do not bypass checks: no `eslint-disable` to suppress an error, no `it.skip`, no `--no-verify`.
- After formatting, stage the files modified by the formatter.
- If a script is missing from `package.json`, report it and add it before committing. Do not skip the step.

For the commit that completes a plan stage, `stages-verify-against-context` performs these checks, with format and lint running in parallel. They are not repeated if no file has changed since.

Run `commits-review-security-and-structure` before committing. The commit message follows the `commits-follow-conventional-format` skill.
