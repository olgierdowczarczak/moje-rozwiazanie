# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

This directory is `recruitment-api/`, one project inside a larger Git repository:

| Path (from the Git root)                   | Role                                                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `recruitment-api/`                         | The new API (NestJS). All work happens here.                                                            |
| `new-recruitment-api/`                     | Original Express and SQLite starter code, kept as a reference for migrations and seed data.             |
| `legacy-api/`                              | The old system. **Never modify it.**                                                                    |
| `.github/workflows/recruitment-api-ci.yml` | CI: `npm ci`, `format:check`, `lint`, `test:unit`, `test:integration`.                                  |
| `docker-compose.yml`                       | Runs the new API (3000), PostgreSQL and the Legacy API (4040); needs `.env` copied from `.env.example`. |

## Project state and documents

The application is being built in stages. The environment, CI and the application skeleton with startup-validated configuration (`.env.example`), the database layer (Prisma schema, migrations, seed data, `database/`), the common API elements (`common/`: API key guard, error format, validation pipe, logging; Swagger at `/docs`), candidate creation (`candidates/`, `POST /candidates`) and the synchronisation with the Legacy API (`legacy-sync/`: first attempt and both background jobs) are in place, and so is listing (`GET /candidates`), and so is Docker support (`Dockerfile`, root `docker-compose.yml`), and so are the request limit (`common/rate-limit.ts`) and `GET /health` (`health/`). Check `context/plan.md` for the current stage.

- `context/task.md`: the recruitment task.
- `context/prd.md`: requirements (FR, NFR), acceptance criteria (AC) and the API contract. Items marked **[A]** are assumptions; the validation rules of section 4, the 3 s timeout, the retry schedule, pagination limits and public Swagger are confirmed.
- `context/stack.md`: chosen technologies, exact versions and the reasons for version constraints.
- `context/lld.md`: low level design of the implemented application, with diagrams. Update it when the structure or a flow changes.
- `context/plan.md`: stages in order, each with a "done when" condition and its own commit. Tick an item only after verifying it.

Documents, code and commit messages are in English.

## Commands

Node.js 26 is required. Integration tests require a running Docker daemon.

```bash
npm ci                      # also generates the Prisma client into src/generated/
npx prisma migrate deploy   # apply migrations to DATABASE_URL
npx prisma generate         # after a schema change
npm run dev                 # watch mode, needs .env (copy .env.example)
npm run build               # nest build into dist/
npm start                   # run the built app
npm run format              # Prettier, writes files
npm run format:check
npm run lint                # ESLint with type-checked rules
npx tsc                     # type check only, including tests
npm test                    # unit and integration tests
npm run test:unit           # src/**/*.spec.ts, no Docker
npm run test:integration    # test/**/*.e2e-spec.ts, Testcontainers
```

The whole system, from the Git root:

```bash
cp .env.example .env
docker compose up --build   # --build after a code change
```

A single file or a single test:

```bash
npm run test:unit -- src/common/decorator-metadata.spec.ts
npm run test:integration -- test/database.e2e-spec.ts -t "PostgreSQL 18"
```

## Architecture

NestJS 12 on Express, PostgreSQL 18 through Prisma with `@prisma/adapter-pg`. Two candidate endpoints: `POST /candidates` and `GET /candidates`, protected by `x-api-key`; `GET /health` and Swagger UI at `/docs` need no key. Each client address may send `RATE_LIMIT_PER_MINUTE` requests (default 100); `/health` and Swagger UI are not limited.

Modules in `src/`: `candidates/`, `legacy-sync/`, `common/` (API key, errors, logging), `config/`, `database/`, `health/`.

The central design concern is keeping the Legacy API in step without depending on its availability:

- The candidate, the job offer links and a `LegacySync` row are written in one transaction. One send attempt follows **after** the commit, never inside it. The response is `201` whatever the Legacy API returns.
- Synchronisation state lives in its own `LegacySync` table, and `candidates/` knows only an interface of `legacy-sync/`, so the integration can be removed once the old system is shut down.
- Two background jobs (`node-cron`, state in PostgreSQL) retry: fast retries of `pending` with backoff and an attempt limit, and an hourly run over `failed` that skips permanent rejections.
- The request path and both jobs reserve a candidate in the database before sending, so one candidate is never sent in parallel, including across several instances.
- How each Legacy API response maps to a state is defined in FR-2.3 of the PRD (`409` counts as synced).

Logs must not contain API keys, emails, phone numbers, names or recruiter notes; refer to a candidate by `id`.

## Constraints that are easy to break

- The project is ESM (`"type": "module"`, `module: nodenext`): relative imports need the `.js` extension.
- The `Candidate` email check constraint exists only in the migration SQL; the Prisma schema cannot express it.
- Dependency versions are exact. All three Prisma packages stay on 7.10.1 and TypeScript stays below 6.1 (see `context/stack.md`).
- Vitest compiles through `unplugin-swc` to emit decorator metadata, which NestJS dependency injection needs.
- A test file has one application configuration: `AppModule` reads the environment once, and the logger keeps the first destination.
- The request limit guard, the API key guard, the exception filter and the validation pipe are global. Settings that need the application instance belong in `src/app.setup.ts`, which the tests share with `main.ts`.
- Log only selected fields: never headers, query strings, bodies or error messages.
- In integration tests the Legacy API is replaced by a controllable HTTP stub, and background jobs are invoked directly instead of waiting for the schedule.

## Workflow

Project skills in `.claude/skills/` are mandatory: `tests-keep-aaa-structure` and `tests-organise-files-by-area` for any test change, `tests-cover-edge-cases` before marking a plan item done, `commits-run-quality-checks`, `commits-review-security-and-structure` and `commits-follow-conventional-format` before every commit. A plan stage ends with `stages-verify-against-context` followed by `stages-publish-feature-branch` (branch `feat/{stageName}`, pull request to `development`). Commit messages carry no `Co-Authored-By` line and no mention of Claude.
