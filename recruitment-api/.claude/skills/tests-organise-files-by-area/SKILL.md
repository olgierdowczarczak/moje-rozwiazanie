---
name: tests-organise-files-by-area
description: File layout and naming of tests in recruitment-api, one file per part of the application. Use whenever a test file is created, renamed or a test is added.
---

# Test file organisation

## Rule

One test file is responsible for one part of the application. A test is added to the file of the part it verifies. A new file is created only when no file covers that part.

## End-to-end tests: `test/`

Files are named `{area}.e2e-spec.ts`, where `area` is a part of the application or a cross-cutting concern, in kebab-case.

| File | Content |
| --- | --- |
| `security.e2e-spec.ts` | API key, access to `/docs`, secrets and personal data in logs and error responses |
| `database.e2e-spec.ts` | migrations, seed data, constraints |
| `startup.e2e-spec.ts` | application start and configuration |
| `candidates.e2e-spec.ts` | adding and listing candidates |
| `rate-limit.e2e-spec.ts` | request limit per client address |
| `health.e2e-spec.ts` | `GET /health` |
| `legacy-sync.e2e-spec.ts` | synchronisation with the Legacy API and background jobs |

Shared helpers are placed in `test/support/` and contain no tests.

## Unit tests: `src/`

A test is placed next to the tested file and takes its name with the `.spec.ts` suffix: `auth.service.ts` is tested by `auth.service.spec.ts`. One spec file tests one source file.

## Rules

- A test file is not named after a plan stage, a task or a defect.
- Tests of one area are not spread over several files. Scenarios are grouped with `describe`.
- A file with a name outside these patterns is not run by Vitest. After adding a file, confirm that the test count has increased.
- The structure inside a test follows `tests-keep-aaa-structure`.
