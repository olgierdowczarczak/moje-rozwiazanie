# Low Level Design: Recruitment API

This document describes how the implemented application works: its parts, the connections between them and the flow of data. Requirements are defined in `prd.md`, technology choices in `stack.md`. Where this document and the code differ, the code is authoritative.

## 1. System context

```mermaid
flowchart LR
    client["API client"]
    subgraph compose["Docker Compose"]
        api["recruitment-api<br/>NestJS, port 3000"]
        db[("postgres<br/>PostgreSQL 18")]
        legacy["legacy-api<br/>Express, port 4040"]
    end

    client -- "HTTP, x-api-key" --> api
    api -- "Prisma, TCP 5432" --> db
    api -- "POST /candidates, x-api-key" --> legacy
```

| Component | Role | State |
| --- | --- | --- |
| `recruitment-api` | New API: validation, storage, listing, synchronization | None; all state is in PostgreSQL, except the request counters |
| `postgres` | Source of truth for candidates and their synchronization state | Volume `postgres-data` |
| `legacy-api` | Old system, not modified | In memory; lost on restart |

The two APIs use different keys. The start-up validation rejects a configuration in which `API_KEY` equals `LEGACY_API_KEY`. The new API does not wait for the Legacy API to start and works without it.

## 2. Modules

```mermaid
flowchart TD
    app["AppModule"]
    config["ConfigModule<br/>(global)"]
    common["CommonModule<br/>guards, filter, pipe, logging"]
    database["DatabaseModule<br/>PrismaService"]
    candidates["CandidatesModule"]
    sync["LegacySyncModule"]
    health["HealthModule"]

    app --> config
    app --> common
    app --> database
    app --> candidates
    app --> health
    candidates --> database
    candidates --> sync
    sync --> database
    health --> database
```

### 2.1 Classes and dependencies

```mermaid
classDiagram
    direction LR
    class CandidatesController {
        +list(query)
        +create(body)
    }
    class CreateCandidatePipe {
        +transform(body)
    }
    class CandidatesService {
        +create(request)
        +list(query)
        +findMissingJobOfferIds(ids)
    }
    class CandidateSynchronizer {
        <<abstract>>
        +synchronize(candidate)
    }
    class LegacySyncService {
        +synchronize(candidate)
        +retryPending()
        +retryFailed()
    }
    class LegacySyncScheduler {
        +onApplicationBootstrap()
        +onModuleDestroy()
    }
    class LegacyApiClient {
        +addCandidate(candidate)
    }
    class HealthController {
        +check()
    }
    class PrismaService

    CandidatesController --> CreateCandidatePipe : validates the body
    CandidatesController --> CandidatesService
    CreateCandidatePipe --> CandidatesService : checks job offers
    CandidatesService --> PrismaService
    CandidatesService --> CandidateSynchronizer
    CandidateSynchronizer <|-- LegacySyncService
    LegacySyncScheduler --> LegacySyncService
    LegacySyncService --> LegacyApiClient
    LegacySyncService --> PrismaService
    HealthController --> PrismaService
```

`CandidatesModule` depends on the abstract `CandidateSynchronizer` only. `LegacySyncModule` binds it to `LegacySyncService`. The candidate queries and the response also read the `LegacySync` table, so removing the integration requires changes in `candidates.service.ts` and `candidate.response.ts`.

### 2.2 Source layout

| Path in `src/` | Content |
| --- | --- |
| `main.ts`, `app.module.ts`, `app.setup.ts` | Start-up, module composition, logger and Swagger setup |
| `config/` | Environment variables and their validation |
| `common/` | API key guard, request limit, validation pipe, exception filter, logging |
| `database/` | `PrismaService` |
| `candidates/` | Controller, service, request and response classes, validation |
| `legacy-sync/` | Synchronizer interface, service, scheduler, HTTP client |
| `health/` | Health check |

## 3. Endpoints

| Method and path | API key | Request limit | Success |
| --- | --- | --- | --- |
| `POST /candidates` | Required | Counted | `201`, candidate |
| `GET /candidates` | Required | Counted | `200`, page of candidates |
| `GET /health` | Not required | Exempt | `200`, `{"status":"ok"}` |
| `GET /docs`, `GET /docs-json` | Not required | Not counted | Swagger UI, OpenAPI document |

## 4. Request processing

The global guards, pipe and filter are registered in `CommonModule`.

```mermaid
flowchart TD
    request["HTTP request"] --> parser["Body parser"]
    parser -- "unreadable body" --> filter
    parser --> logger["Request logger (pino)"]
    logger --> throttler["ThrottlerGuard<br/>counter per client address"]
    throttler -- "limit exceeded: 429" --> filter
    throttler --> key["ApiKeyGuard<br/>constant-time comparison"]
    key -- "missing or wrong key: 401" --> filter
    key --> pipe["Validation pipe"]
    pipe -- "invalid data: 400" --> filter
    pipe --> handler["Controller and service"]
    handler -- "409 or unexpected error" --> filter
    handler --> response["Response"]
    filter["ApiExceptionFilter"] --> response
```

- The request limit is checked before the key, so attempts with a wrong key are counted.
- The body parser runs before the guards. A body that cannot be read is rejected without a key check and is not counted against the limit.
- A request to an unknown route receives `404` without passing the guards.

### 4.1 Error format

Every error is returned as `{"message": "..."}`. Validation errors add `errors`, one entry per invalid field: `{"field": "email", "message": "Invalid email format"}`.

| Status | Cause |
| --- | --- |
| `400` | Invalid data, unknown job offer, invalid JSON, body nested too deeply, invalid query parameter |
| `401` | Missing or invalid API key |
| `404` | Unknown route |
| `409` | A candidate with this email already exists |
| `413` | Request body too large |
| `415` | Unsupported character set or content encoding |
| `429` | Request limit exceeded |
| `500` | Unexpected error; the response carries no details |
| `503` | `/health` only: the database did not answer within 2 s |

## 5. Data model

```mermaid
erDiagram
    Candidate ||--|{ CandidateJobOffer : "applies for"
    JobOffer ||--o{ CandidateJobOffer : "receives"
    Candidate ||--|| LegacySync : "is tracked by"

    Candidate {
        int id PK
        string firstName
        string lastName
        string email UK "lowercase"
        string phone
        date consentDate
        int yearsOfExperience "nullable"
        string recruiterNotes "nullable"
        enum status "new, in_progress, accepted, rejected"
        timestamptz createdAt
    }
    CandidateJobOffer {
        int candidateId PK, FK
        int jobOfferId PK, FK
    }
    JobOffer {
        int id PK
        string title
        string description
        string salaryRange "nullable"
        string location "nullable"
        timestamptz createdAt
    }
    LegacySync {
        int candidateId PK, FK
        enum status "pending, synced, failed"
        int attempts
        string lastError "nullable"
        boolean permanentlyRejected
        timestamptz nextAttemptAt "nullable"
        timestamptz leaseExpiresAt "nullable"
    }
    Recruiter {
        int id PK
        string name
        string email UK
        string phone "nullable"
        string company
        timestamptz createdAt
    }
```

- Email uniqueness ignores letter case: the value is lowercased before storage, a check constraint rejects other values and the column is unique.
- Deleting a candidate removes its `CandidateJobOffer` and `LegacySync` rows. A job offer with candidates cannot be deleted.
- Indexes: `Candidate(createdAt, id)` for listing, `CandidateJobOffer(jobOfferId)` for the offer filter, `LegacySync(status, nextAttemptAt)` for the jobs.
- `JobOffer` and `Recruiter` are filled by migrations. `Recruiter` is not used by any endpoint.

## 6. Adding a candidate

```mermaid
sequenceDiagram
    autonumber
    actor C as Client
    participant A as Controller and pipe
    participant S as CandidatesService
    participant Y as LegacySyncService
    participant D as PostgreSQL
    participant L as Legacy API

    C->>A: POST /candidates
    A->>A: validate and normalize the fields
    A->>D: find the job offers
    alt invalid fields or unknown offers
        A-->>C: 400 with all errors
    else valid
        A->>S: create(request)
        S->>D: insert Candidate, offer links and LegacySync (one transaction)
        alt email already exists
            D-->>S: unique violation
            S-->>C: 409
        else stored
            S->>Y: synchronize(candidate)
            Y->>D: reserve the candidate
            Y->>L: POST /candidates (timeout 3 s)
            L-->>Y: response, error or timeout
            Y->>D: record the result and release the reservation
            Y-->>S: pending, synced or failed
            S-->>C: 201 with legacySyncStatus
        end
    end
```

- The Legacy API is called after the commit, never inside the transaction. Its result does not change the `201` status.
- If the attempt is interrupted, for example by a database error while the result is recorded, the response reports `pending` and a background job sends the candidate later.
- If a background job reserves the candidate first, no second request is sent and the stored status is returned.

### 6.1 Validation and normalization

| Field | Normalization | Rule |
| --- | --- | --- |
| `firstName`, `lastName` | Trimmed | 1 to 100 characters |
| `email` | Trimmed, lowercased | Valid email format |
| `phone` | Trimmed | 7 to 15 digits; spaces, `+`, `-` and brackets allowed |
| `consentDate` | None | Existing date `YYYY-MM-DD`, not later than today in `Europe/Warsaw` |
| `jobOfferIds` | Duplicates removed | Non-empty list of existing identifiers |
| `yearsOfExperience` | None | Optional integer from 0 to 60 |
| `recruiterNotes` | None | Optional, at most 5000 characters |
| `status` | None | Optional; default `new` |

Unknown fields are dropped. Text containing the NUL character or a lone surrogate is rejected.

## 7. Listing candidates

`GET /candidates?page=1&limit=20&jobOfferId=3`

```mermaid
sequenceDiagram
    actor C as Client
    participant A as CandidatesController
    participant S as CandidatesService
    participant D as PostgreSQL

    C->>A: GET /candidates
    A->>A: validate page, limit and jobOfferId
    A->>S: list(query)
    S->>D: count and select the page (one REPEATABLE READ transaction)
    D-->>S: total and candidates with offers and sync status
    S-->>C: 200 with data and pagination
```

- Order: newest first (`createdAt`, then `id`).
- `limit` is from 1 to 100, default 20. A page beyond the last one is empty.
- The response contains `data` and `pagination` (`page`, `limit`, `total`, `totalPages`).

## 8. Synchronization with the Legacy API

Only `firstName`, `lastName` and `email` are sent. Redirects are not followed, so the Legacy API key is not passed to another address.

### 8.1 Interpretation of the response

| Legacy API result | Outcome | Effect on a `pending` candidate |
| --- | --- | --- |
| `201` or `409` | synced | `synced` |
| `403` | refused | `failed`; the hourly job retries it |
| Other `4xx` | rejected | `failed`, marked as permanently rejected; not retried |
| Any other status, timeout, no response | retry | Stays `pending`; `failed` after the 10th attempt |

`409` counts as success because it means that the Legacy API already holds the email, for example after a response that was lost.

### 8.2 States

```mermaid
stateDiagram-v2
    [*] --> pending : candidate stored
    pending --> synced : 201 or 409
    pending --> pending : temporary failure, attempts below 10
    pending --> failed : 10th temporary failure
    pending --> failed : 403 or other 4xx
    failed --> synced : hourly retry, 201 or 409
    failed --> failed : hourly retry failed
    synced --> [*]
```

A permanently rejected candidate stays `failed` and is excluded from the hourly retry.

### 8.3 Background jobs

| Job | Schedule | Selection |
| --- | --- | --- |
| `fast-retry` | Every 15 s | `pending`, `nextAttemptAt` due, not reserved |
| `failed-retry` | `LEGACY_RETRY_FAILED_CRON`, default hourly | `failed`, not permanently rejected, not reserved |

- The delay after the n-th failed attempt is `30 s * 2^(n-1)`, at most 1 hour: 30 s, 1 min, 2 min, 4 min, 8 min, 16 min, 32 min, then 1 hour.
- A job sends one candidate at a time. A run is skipped while the previous run of the same job is in progress.
- An error for one candidate does not stop the run.

```mermaid
flowchart TD
    tick["Job starts"] --> select["Select the due candidates"]
    select --> more{"Next candidate?<br/>Application not stopping?"}
    more -- no --> done["End of run"]
    more -- yes --> reserve{"Reserve"}
    reserve -- "taken by another caller" --> more
    reserve -- ok --> send["Send to the Legacy API"]
    send --> record["Record the result,<br/>release the reservation"]
    record --> more
```

### 8.4 Reservation

A candidate is reserved by a single conditional update of its `LegacySync` row: `status` and `attempts` must be unchanged and no unexpired reservation may exist. The reservation lasts 10 s, longer than the 3 s request timeout.

```mermaid
sequenceDiagram
    participant R as Request or job A
    participant D as PostgreSQL
    participant J as Job B

    R->>D: UPDATE leaseExpiresAt where the row is free
    D-->>R: 1 row, reserved
    J->>D: UPDATE leaseExpiresAt where the row is free
    D-->>J: 0 rows, skipped
    R->>D: record the result, leaseExpiresAt = null
```

This prevents parallel sending of one candidate, also with several application instances. After a crash the reservation expires and the candidate is sent again. Delivery is therefore at least once, and the `409` rule makes a repeated request harmless.

## 9. Start-up and shutdown

```mermaid
flowchart LR
    wait["postgres is healthy"] --> migrate["prisma migrate deploy"]
    migrate --> validate["Validate environment variables"]
    validate -- invalid --> stop["Stop with the variable name"]
    validate -- valid --> init["Create modules"]
    init --> jobs["Start background jobs"]
    jobs --> listen["Listen on PORT"]
```

The database connection is opened by the first query.

On a stop signal the jobs are destroyed, attempts in progress are completed and saved, no further candidate is started and the database connection is closed.

## 10. Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | required | PostgreSQL connection string |
| `API_KEY` | required | Key expected from clients |
| `LEGACY_API_URL` | required | Address of the Legacy API |
| `LEGACY_API_KEY` | required | Key sent to the Legacy API |
| `LEGACY_RETRY_FAILED_CRON` | `0 * * * *` | Schedule of `failed-retry` |
| `RATE_LIMIT_PER_MINUTE` | `100` | Requests per minute per client address |
| `PORT` | `3000` | HTTP port |

## 11. Logging and security

- Logs are JSON lines (pino). A request entry holds the identifier, method, path without the query string and status code.
- Headers, query strings, bodies and error messages are never logged. An error is described by its name, code and stack frames. A candidate is referred to by `id`.
- The API key is compared as SHA-256 digests in constant time.
- Database queries are built by Prisma or are fixed statements.
- The request counters are kept in memory, separately in each instance. Clients behind one proxy share a counter.

## 12. Tests and CI

| Level | Location | Environment |
| --- | --- | --- |
| Unit | `src/**/*.spec.ts` | No external services |
| Integration | `test/**/*.e2e-spec.ts` | PostgreSQL in Testcontainers, HTTP stub in place of the Legacy API |

GitHub Actions runs the format check, lint, unit tests and integration tests for pull requests and pushes to `development` and `main`.
