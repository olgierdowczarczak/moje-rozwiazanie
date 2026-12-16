# Recruitment API

A new API for the candidate module of a recruitment system: adding candidates and listing them. While the old system is still in use, every new candidate is also sent to the Legacy API. An outage of the Legacy API does not block the work with the new one.

| Directory | Content |
| --- | --- |
| `recruitment-api/` | The new API (NestJS, TypeScript, PostgreSQL, Prisma) |
| `legacy-api/` | The old system, unchanged |
| `new-recruitment-api/` | Starter code of the task (Express, SQLite), not used |

Requirements, technology choices and the implementation plan are in `recruitment-api/context/`. How the application works, with diagrams, is described in the [low level design](recruitment-api/context/lld.md).

## Running with Docker

Required: Docker with Docker Compose.

```bash
cp .env.example .env
docker compose up
```

| Address | Content |
| --- | --- |
| http://localhost:3000/docs | Swagger UI of the new API |
| http://localhost:3000/health | State of the application and the database |
| http://localhost:4040 | Legacy API |

Database migrations and the initial data (15 job offers, 5 recruiters) are applied at start-up. After a code change use `docker compose up --build`. `docker compose down` keeps the data, `docker compose down -v` removes it.

To add a candidate, open `/docs`, select **Authorize**, enter the value of `API_KEY` from `.env` and execute `POST /candidates`. The same from a POSIX shell:

```bash
curl -i http://localhost:3000/candidates \
  -H 'x-api-key: change-me' \
  -H 'content-type: application/json' \
  -d '{"firstName":"Jan","lastName":"Kowalski","email":"jan.kowalski@example.com","phone":"+48 123 456 789","consentDate":"2026-01-15","jobOfferIds":[1,6]}'
```

The Legacy API fails randomly by design. A candidate may therefore be returned as `pending` and become `synced` after a retry.

## API

| Endpoint | Description |
| --- | --- |
| `POST /candidates` | Adds a candidate with at least one job offer |
| `GET /candidates` | Lists candidates, newest first. Parameters: `page` (default 1), `limit` (default 20, maximum 100), `jobOfferId` |
| `GET /health` | `200` when the database answers, otherwise `503`. No key required |

Candidate endpoints require the `x-api-key` header. Errors have the form `{ "message": "...", "errors": [...] }`, where `errors` appears for validation errors only. Used codes: `400`, `401`, `404` (unknown path), `409` (email already registered), `413` (body too large), `415` (unsupported character set or content encoding), `429` (request limit), `500`.

Schemas and examples are in Swagger UI. All field rules are listed in section 4 of `recruitment-api/context/prd.md`.

## Configuration

The root `.env` configures Docker Compose. `recruitment-api/.env` configures a run without Docker.

| Variable | Meaning | Default |
| --- | --- | --- |
| `API_KEY` | Key required from clients of the new API | required |
| `LEGACY_API_KEY` | Key of the Legacy API, different from `API_KEY` | required |
| `POSTGRES_PASSWORD` | Database password (Docker Compose only; letters and digits) | required |
| `DATABASE_URL` | PostgreSQL connection string (without Docker) | required |
| `LEGACY_API_URL` | Legacy API address (without Docker) | required |
| `PORT` | Port of the new API (without Docker; Compose uses 3000) | `3000` |
| `LEGACY_RETRY_FAILED_CRON` | Schedule of retries of failed synchronizations | `0 * * * *` |
| `RATE_LIMIT_PER_MINUTE` | Requests allowed per minute from one address | `100` |

The application does not start when a required variable is missing or a value is invalid; the message names the variable.

## Running without Docker Compose

Required: Node.js 26 and a PostgreSQL 18 database. The database and the Legacy API can be started in containers, from the repository root:

```bash
docker run -d --name recruitment-postgres -p 5432:5432 \
  -e POSTGRES_USER=recruitment -e POSTGRES_PASSWORD=recruitment -e POSTGRES_DB=recruitment \
  postgres:18-alpine
docker compose up -d legacy-api
```

Then:

```bash
cd recruitment-api
cp .env.example .env
npm ci
npx prisma migrate deploy
npm run dev                  # or: npm run build && npm start
```

## Tests

Required: Node.js 26. In `recruitment-api/`, after `npm ci`:

```bash
npm test                     # all tests
npm run test:unit            # no Docker required
npm run test:integration     # requires a running Docker daemon
```

Integration tests call the API over HTTP against PostgreSQL started by Testcontainers. The Legacy API is replaced by a controllable HTTP stub, and background jobs are invoked directly. GitHub Actions runs the format check, lint and both test sets for pull requests and pushes to `development` and `main`.

## Synchronization with the Legacy API

The candidate is saved locally first. One attempt to send `firstName`, `lastName` and `email` to the Legacy API follows within the same request, with a 3 s timeout. The response is `201` whatever the result; `legacySyncStatus` reports it.

| Legacy API result | State |
| --- | --- |
| `201`, `409` | `synced` |
| `5xx`, timeout, network error, unexpected code | `pending`, retried |
| `403` | `failed`, retried by the hourly job |
| `400` and other `4xx` | `failed`, not retried |

- **Fast retries:** a job runs every 15 s. The delay starts at 30 s and doubles up to 60 min; after 10 attempts the state is `failed`.
- **Hourly job:** gives each `failed` candidate one more attempt, except permanent rejections.
- **Restarts and parallel work:** the state is stored in PostgreSQL. A candidate is reserved in the database before sending, so it is not sent in parallel, also with several instances.
- **Logs:** a transition to `failed` is logged with the candidate identifier and the reason. Logs contain no keys or personal data.

## Main decisions

| Decision | Reason |
| --- | --- |
| Local write before the call to the Legacy API | Its outage must not block the recruiter |
| `409` from the Legacy API counts as synced | The candidate already exists there |
| Synchronization state in a separate table and module | Limits the changes needed once the old system is shut down |
| Retry state in PostgreSQL with `node-cron` | No additional infrastructure such as Redis |
| Emails stored in lower case | Uniqueness regardless of letter case |

## Known limitations

- The provided Legacy API keeps data in memory: after its restart, candidates marked as `synced` are missing there.
- A `409` is accepted without comparing names, because the Legacy API offers no way to read them.
- Request counters are kept in memory, separately in each instance. Behind a proxy all clients may share one address and therefore one counter.
- The request limit does not count `GET /health`, Swagger UI, unknown paths or malformed requests.
- Database connections have no timeout of their own.
- With page numbers, candidates added during browsing may repeat an item on the next page.
- `npm audit` reports high severity vulnerabilities in the dependency chain of Prisma 7.10.1, where the offered fix is a downgrade to Prisma 6, and low severity ones in the development tool `@nestjs/cli`.
