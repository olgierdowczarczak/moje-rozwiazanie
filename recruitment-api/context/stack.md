# Technology stack: recruitment-api

- **Date:** 2026-12-16
- **Sources:** `context/prd.md`, `context/task.md`
- **Applies to:** `recruitment-api/`. The starter code is in `new-recruitment-api/`. The `legacy-api/` directory stays unchanged.

## 1. Summary

| Area | Choice | Version |
|---|---|---|
| Runtime | Node.js (LTS) | 26 |
| Language | TypeScript, ESM modules | 6.0.3 |
| Framework | NestJS on Express 5 | 12.7.2 |
| Database | PostgreSQL | 18 |
| Database access and migrations | Prisma with `@prisma/adapter-pg` | 7.10.1 |
| Validation | `class-validator`, `class-transformer` | 0.15.1, 0.5.1 |
| API documentation | `@nestjs/swagger` | 12.1.3 |
| Configuration | `@nestjs/config` | 12.1.1 |
| Request limit | `@nestjs/throttler` | 6.8.0 |
| Application health | Own `HealthModule` (`GET /health`) | – |
| Background jobs | `node-cron` and state in PostgreSQL | 4.6.0 |
| Legacy API client | `fetch` built into Node.js | – |
| Logs | `nestjs-pino` | 5.3.2 |
| Tests | Vitest and Supertest | 5.1.2, 7.3.2 |
| Database in tests | `@testcontainers/postgresql` | 12.2.3 |
| Running | Docker, Docker Compose | – |
| Formatting | `prettier` | 3.10.3 |
| Static analysis | `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-config-prettier` | 10.17.0, 10.0.1, 8.76.0, 10.2.0 |

### Names

| Place | Name |
|---|---|
| Directory, `package.json`, service and container in Docker Compose | `recruitment-api` |
| Database | `recruitment` |
| Title in Swagger | Recruitment API |

## 2. Rationale

- **NestJS** replaces the Express skeleton of the starter code. It provides modules, dependency injection and Swagger integration. The cost is more overhead for such a small API.
- **Prisma** provides typed data access and migrations in SQL files. The three existing migrations will be ported from SQLite syntax together with the initial data.
- **`node-cron` and a table** need no additional infrastructure, such as Redis. The state of attempts in the database survives a restart.
- **`@nestjs/throttler`** provides the request limit as a global guard. In-memory counters are enough for one instance; several would need a shared store.
- **`HealthModule`** runs one database query with a limit of 2 s. With one checked resource, `@nestjs/terminus` is not needed.
- **`class-validator`** works with NestJS and Swagger. `nestjs-zod` does not declare compatibility with NestJS 12.
- **Vitest** replaces Jest from the starter code.
- **Prettier and ESLint** ensure a uniform format and static analysis before every commit. `eslint-config-prettier` disables ESLint rules that conflict with the formatter.

## 3. Version constraints

| Package | Rule | Reason |
|---|---|---|
| `typescript` | Below 6.1 | `@nestjs/swagger` requires version 5.5+ or 6, and `typescript-eslint` a version below 6.1 |
| `prisma`, `@prisma/client`, `@prisma/adapter-pg` | The same pinned version 7.10.1 | The `latest` tag of the `prisma` package points to the release candidate 8.0.0-rc |
| `vitest` | With the `unplugin-swc` plugin | Dependency injection in NestJS needs decorator metadata |

## 4. Background jobs

| Job | Schedule | Action |
|---|---|---|
| Fast retries | Every 15 s | Sends `pending` candidates whose attempt time has passed |
| Retrying failed ones | `0 * * * *`, changed in configuration | Sends `failed` candidates, except permanently rejected ones (FR-2.10) |

The `noOverlap` option prevents runs from overlapping within one instance. With several instances, a candidate is reserved in the database for a set time before sending, so that the candidate is not sent in parallel (FR-2.7).

## 5. Tests

- Integration tests call the API through Supertest against PostgreSQL from Testcontainers.
- The Legacy API is replaced by a small HTTP server started in the test, so headers and the time limit are checked too.
- Background jobs are invoked directly in tests, without waiting for the schedule.
- Unit tests (`src/**/*.spec.ts`, `npm run test:unit`) do not require Docker. Integration tests (`test/**/*.e2e-spec.ts`, `npm run test:integration`) require it. `npm test` runs both sets.

## 6. Containerisation

- Multi-stage `Dockerfile` of the new API on the `node:26-alpine` image.
- `docker-compose.yml` runs the new API (3000), PostgreSQL (`postgres:18-alpine`, persistent volume) and the Legacy API (4040).
- Migrations are run by `prisma migrate deploy` before the application starts.

## 7. Changes compared with the starter code

| Removed | Replaced by |
|---|---|
| `express` as a direct dependency | NestJS (Express 5 underneath) |
| `sqlite`, `sqlite3` | PostgreSQL, Prisma |
| `jest`, `ts-jest`, `@types/jest` | Vitest |
| `ts-node-dev` | `@nestjs/cli` |

## 8. Rejected alternatives

| Area | Alternatives |
|---|---|
| Framework | Express 5 without NestJS, Fastify |
| Database access | Kysely, Drizzle, plain `pg` |
| Background jobs | pg-boss, BullMQ with Redis |
| Tests | Jest with `ts-jest` |

## 9. What was checked

A minimal prototype outside the repository confirmed that NestJS, Prisma, PostgreSQL 18, validation, Swagger, `node-cron`, Vitest, Supertest and Testcontainers work together in the listed versions. The operation of `nestjs-pino` and `@nestjs/config` and building the Docker image were not checked. For Prettier and ESLint only the versions and the declared compatibility of the packages in the npm registry were checked. These elements were checked later in stages 0, 1, 3 and 8.
