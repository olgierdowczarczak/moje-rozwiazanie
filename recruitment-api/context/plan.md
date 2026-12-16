# Implementation plan: recruitment-api

- **Date:** 2026-12-16
- **Sources:** `context/task.md`, `context/prd.md`, `context/stack.md`
- **References:** FR, NFR and AC refer to `prd.md`

## Working rules

- Stages are carried out in order. The next one starts when the "Done when" condition is met.
- Tests are written in the same stage as the feature they concern.
- Each stage is a separate commit on a `feat/{stageName}` branch with a pull request to `development`.
- Before a stage is finished, it is verified against the documents in `context/` (skill `stages-verify-against-context`).
- Before every commit, security and consistency of the code structure are checked (skill `commits-review-security-and-structure`).
- `legacy-api/` stays unchanged the whole time (AC-18).

## Overview

| Stage | Result | Covers |
|---|---|---|
| 0. Environment | `src/` structure, installed dependencies, working tools | – |
| 0a. CI | GitHub Actions: format, ESLint, unit and integration tests | – |
| 1. Skeleton | The application starts with configuration | NFR-5, FR-4.3 |
| 2. Database | Schema, migrations, initial data | NFR-3 |
| 3. Common API elements | Key, errors, logs, Swagger | FR-4, FR-5, NFR-2 |
| 4. Adding | `POST /candidates` with a local write | FR-1, AC-1–AC-5, AC-16 |
| 5. Sending to the Legacy API | First attempt during the request | FR-2.1–2.3, AC-6, AC-7, AC-9 |
| 6. Background jobs | Fast retries and CRON | FR-2.4–2.12, AC-8, AC-10–AC-13 |
| 7. Browsing | `GET /candidates` | FR-3, AC-14, AC-15, NFR-1 |
| 8. Docker | The whole system with one command | NFR-4, AC-17 |
| 9. Extensions | Request limit, `HealthModule` | – |
| 10. Closing | Documentation, clean-up, acceptance | AC-17, AC-18 |

Stage 7 depends only on stage 4, so it can be carried out before stages 5 and 6 if needed.

## To be confirmed

- [x] Before stage 2: validation rules **[A]** of section 4 of `prd.md`. A later change means corrections in stages 2 and 4.
- [x] Before stage 5: the remaining assumptions **[A]** (time limit, retry intervals, pagination, Swagger).
- [x] Before stage 9: request limit values (100 per minute from one address, without `/health`).
- [x] Before stage 10: removal of `new-recruitment-api/`. Decision: the directory stays.

## Stage 0. Preparing the environment

- [x] Check the tools: Node.js 26, npm and a working Docker.
- [x] Create `package.json` (name `recruitment-api`, ESM, Node.js 26 required) with the scripts `build`, `start`, `dev`, `format`, `lint`, `test`, `test:unit` and `test:integration`.
- [x] Install the dependencies in the exact versions from `stack.md`, together with the packages they require, and keep `package-lock.json`.
- [x] Create the directory structure:

```text
recruitment-api/
├── context/          documentation (already exists)
├── prisma/           schema and migrations
├── src/
│   ├── candidates/   adding and browsing candidates
│   ├── legacy-sync/  Legacy API integration and background jobs
│   ├── common/       API key, errors, logs
│   ├── config/       configuration
│   └── database/     database connection
└── test/             integration tests and their tools
```

- [x] Configure TypeScript (`strict` mode, decorators), NestJS CLI and Vitest with `unplugin-swc`.
- [x] Configure Prettier and ESLint (`eslint.config.mjs` with `typescript-eslint` and `eslint-config-prettier`), excluding the generated Prisma code and `dist`.
- [x] Check that `.gitignore` covers `node_modules`, `dist`, `.env` and the generated Prisma code.

Empty directories are not tracked by Git, so they will appear in the repository together with their first files.

**Done when:** `npm ci` finishes without version conflicts, a sample file compiles, and `format`, `lint`, `test:unit` and `test:integration` pass on sample files.

## Stage 0a. CI in GitHub Actions

- [x] Add the `format:check` script (`prettier --check .`). CI checks the format but does not change files.
- [x] Create `.github/workflows/recruitment-api-ci.yml` in the repository root, with `recruitment-api/` as the working directory.
- [x] Run the workflow on `pull_request` to `development` and `main` and on `push` to these branches, so also after a PR is merged.
- [x] On `ubuntu-latest` with Node.js 26, after `npm ci`, run in this order: `format:check`, `lint`, `test:unit`, `test:integration`. Integration tests use the Docker available on the runner.

**Done when:** the workflow passes on a pull request and after the merge, and an error in any step marks it as failed.

## Stage 1. Application skeleton

- [x] Create the main NestJS module and the entry point `src/main.ts`.
- [x] Add configuration validated at start-up and the `.env.example` file:

| Variable | Meaning |
|---|---|
| `PORT` | API port, 3000 by default |
| `DATABASE_URL` | PostgreSQL address |
| `API_KEY` | Key of the new API |
| `LEGACY_API_URL`, `LEGACY_API_KEY` | Address and key of the Legacy API |
| `LEGACY_RETRY_FAILED_CRON` | Schedule of retrying `failed`, `0 * * * *` by default |

**Done when:** the application builds and starts, and without a required variable it stops and names the variable.

## Stage 2. Database

- [x] Port the three migrations from `new-recruitment-api/migrations/` to PostgreSQL, keeping 15 offers and 5 recruiters.
- [x] Add the tables:
  - **`Candidate`**: candidate data, unique email, index on `createdAt` and `id`
  - **`CandidateJobOffer`**: link between a candidate and an offer, unique pair, index on the offer
  - **`LegacySync`**: one row per candidate with the state, number of attempts, last error, information about permanent rejection, time of the next attempt and expiry time of the reservation
- [x] Prepare shared database handling in tests: a Testcontainers container, migrations and clearing data between tests.

The synchronisation state is in a separate table, so that after the Legacy API is shut down it can be removed without changes in candidate data (NFR-6).

**Done when:** migrations work on an empty database, running them again duplicates nothing, and a test confirms the number of offers and recruiters.

## Stage 3. Common API elements

- [x] Add the `x-api-key` check for candidate endpoints; `/docs` stays available without a key.
- [x] Unify the format of the errors `400`, `401`, `409` and `500`, including for invalid JSON.
- [x] Configure logs without keys and personal data (NFR-2).
- [x] Enable Swagger UI at `/docs` with key support.

**Done when:** `/docs` opens, and a test confirms that request logs contain neither the key nor candidate content.

## Stage 4. Adding a candidate

- [x] Add validation of the fields of section 4 of the PRD: trimming surrounding spaces, email in lower case, consent date according to Europe/Warsaw time.
- [x] Check that all offers exist and ignore repeated identifiers.
- [x] Save the candidate, the links and the `LegacySync` row (`pending`) in one transaction.
- [x] Turn a violation of email uniqueness in the database into `409`.
- [x] Describe the endpoint in Swagger.
- [x] Write tests AC-1–AC-5 and AC-16. The part of AC-2 about no call to the Legacy API is added in stage 5.

**Done when:** the tests pass, and the `201` response matches section 6 of the PRD.

## Stage 5. Sending to the Legacy API

- [x] Create a separate integration module. The candidate module knows only its interface.
- [x] Write an HTTP client with a time limit of 3 s and interpretation of results from FR-2.3.
- [x] Make one attempt after the transaction is committed, never during it.
- [x] Before the attempt, reserve the candidate in the database for longer than the request limit, so that a background job does not send the candidate in parallel (FR-2.7).
- [x] Prepare a controllable Legacy API stub in tests as an HTTP server.
- [x] Write tests AC-6, AC-7 and AC-9, complete AC-2 and check `pending` after `504` and after exceeding the time limit.

**Done when:** no result from the Legacy API changes the `201` response code.

## Stage 6. Background jobs

- [x] Add the fast retry job every 15 s: intervals from 30 s to 60 min, limit of 10 attempts.
- [x] Add the CRON job for `failed`, which skips permanently rejected candidates and writes a summary to the logs.
- [x] Use the same reservation and result handling in both jobs as in stage 5.
- [x] Treat expired reservations as free, so that an interruption of the application does not block a candidate.
- [x] Stop the jobs when the application closes.
- [x] Write tests AC-8 and AC-10–AC-13 and a test of two simultaneous runs that send a candidate only once. Invoke the jobs directly and control time in the test.

**Done when:** the tests pass without waiting for the schedule.

## Stage 7. Browsing candidates

- [x] Add `GET /candidates` with `page`, `limit` and `jobOfferId`, the order from FR-3.1 and pagination data.
- [x] Fetch the offers of a whole page together, without a separate query per candidate.
- [x] Describe the endpoint in Swagger.
- [x] Write tests AC-14 and AC-15 and the cases from FR-3.4 and FR-3.5.
- [x] Measure the response time with 1000 candidates of one offer.

**Done when:** the tests pass, and 95% of responses fit within 300 ms (NFR-1).

## Stage 8. Docker

- [x] Write a multi-stage `Dockerfile` and `.dockerignore`. The final image must contain the Prisma tool for running migrations.
- [x] Run `prisma migrate deploy` before the application starts (NFR-3).
- [x] Extend the root `docker-compose.yml` with `recruitment-api` and PostgreSQL with a readiness check. The Legacy API configuration stays unchanged.
- [x] Attach a persistent volume. The PostgreSQL 18 image requires the path `/var/lib/postgresql`, different from older versions.
- [x] Place `.env.example` next to `docker-compose.yml`, so that the steps of AC-17 work from the root directory.
- [x] Check manually the start from scratch, data retention after a restart and adding a candidate with the Legacy API stopped.

**Done when:** after `docker compose up`, a candidate added through `/docs` has the `synced` state, at once or after a fast retry.

## Stage 9. Extensions

- [x] `@nestjs/config`: used since stage 1. Add the settings of new elements to the same configuration validated at start-up and to `.env.example`.
- [x] `@nestjs/throttler`: limit the number of requests to the API, with a `429` response in the unified error format and a description in Swagger.
- [x] Create `HealthModule` with a `GET /health` endpoint, available without a key, which checks the database connection. Unavailability of the Legacy API does not mean a failure.

**Done when:** all existing tests pass, exceeding the limit gives `429`, and `/health` reports an error when the database is unavailable.

## Stage 10. Closing

- [x] Update `prd.md` and `stack.md` with the request limit and `HealthModule`.
- [x] Update the root `README.md`: running, tests, configuration, how synchronisation works and the main decisions.
- [x] Remove `new-recruitment-api/`, if confirmed. It was not: the directory stays as unused starter code.
- [x] Go through all the criteria AC-1–AC-18.
- [x] Carry out AC-17 on a fresh clone of the repository.
- [x] Confirm with `git diff` against the first commit that there are no changes in `legacy-api/`.

**Done when:** all acceptance criteria are met, and the repository can be shared.

## Main risks

| Risk | Stage | How it is reduced |
|---|---|---|
| Double sending of a candidate by the request and a background job | 5, 6 | Shared reservation in the database and a test of simultaneous runs |
| `nestjs-pino` and `@nestjs/config` not checked | 1, 3 | They are used from the start, so a problem will show early |
| Prisma in the Alpine image was not checked | 8 | In case of problems, move to `node:26-slim` |
| Tests require Docker | 2 | The requirement is described in the README |
