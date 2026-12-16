# PRD: new recruitment system, Candidate module

- **Status:** draft for approval
- **Date:** 2026-12-16
- **Sources:** `context/task.md`, the code of `legacy-api/` and `new-recruitment-api/`

The mark **[A]** indicates an assumption made while writing the PRD that does not follow from the task or from earlier agreements. It requires confirmation when the document is approved.

## 1. Problem and goal

The recruitment department uses a 25-year-old system that often hangs and has rudimentary documentation. The new system is built in stages, starting with the candidate module. Until the old system is shut down, every new candidate must reach both.

**Goal of this version:** a recruiter can add a candidate linked to job offers and browse candidates, and an outage of the Legacy API does not block their work.

The scope matches a recruitment task: it covers the requirements of the task, error handling, tests and the agreed extras.

### Success criteria

1. Unavailability of the Legacy API does not prevent adding a candidate.
2. Every candidate reaches the Legacy API or has a visible `failed` state. None is lost silently.
3. A list of 1000 candidates of one offer can be browsed page by page, without gaps or repetitions, as long as no new ones arrive in the meantime.
4. The whole system starts with the single command `docker compose up`.

## 2. Users

| Who | Need |
|---|---|
| Employee of the recruitment department | Adds and browses candidates through a client application that uses the API |
| Developer integrating with the API | Knows the endpoints, formats and errors thanks to Swagger |
| Maintainer of the system | Sees which candidates did not reach the Legacy API and why |

## 3. Scope

### In scope

- Adding a candidate linked to at least one job offer
- Paginated list of candidates with a filter by offer
- Synchronisation of new candidates with the Legacy API, with retries in the background
- API key authentication
- Request limit and application health check
- Swagger (OpenAPI) documentation
- Move from SQLite to PostgreSQL
- Containerisation of the new API
- Automated tests

### Out of scope

- Editing and deleting candidates, including changes of status and assigned offers
- Viewing a single candidate under a separate address
- Managing job offers and an endpoint listing them (identifiers come from the initial data)
- User accounts and roles
- Import of existing candidates from the Legacy API (it offers no reading)
- Manual resumption of synchronisation through the API
- Graphical interface
- Cloud deployment
- Any changes in `legacy-api/`

## 4. Candidate data

| API field | Meaning | Required | Rules |
|---|---|---|---|
| `firstName` | First name | Yes | 1–100 characters after trimming surrounding spaces **[A]** |
| `lastName` | Last name | Yes | 1–100 characters after trimming surrounding spaces **[A]** |
| `email` | Email address | Yes | Valid format, unique regardless of letter case; stored in lower case **[A]** |
| `phone` | Phone number | Yes | 7–15 digits; `+`, spaces, hyphens and parentheses allowed **[A]** |
| `consentDate` | Date of consent to take part in the recruitment | Yes | `YYYY-MM-DD`, not in the future according to Europe/Warsaw time **[A]** |
| `jobOfferIds` | Job offers | Yes | At least one identifier; all must exist; repetitions are ignored **[A]** |
| `yearsOfExperience` | Years of experience | No | Integer 0–60 **[A]** |
| `recruiterNotes` | Recruiter notes | No | Up to 5000 characters **[A]** |
| `status` | Recruitment status | No | `new` by default |

**Recruitment statuses** (names in the API **[A]**): `new` (new), `in_progress` (in interviews), `accepted` (accepted), `rejected` (rejected).

**Fields assigned by the system:** `id`, `createdAt`, `legacySyncStatus`.

The **synchronisation state** is independent of the recruitment status:

| `legacySyncStatus` | Meaning |
|---|---|
| `pending` | The candidate is waiting to be sent or retried |
| `synced` | The candidate exists in the Legacy API |
| `failed` | Permanent error or the fast retry limit is used up; most such candidates are retried by the hourly job (FR-2.10) |

Candidate and job offer are in a many-to-many relation.

## 5. Functional requirements

### FR-1. Adding a candidate: `POST /candidates`

- **FR-1.1** The API checks the data according to section 4 and returns all validation errors at once.
- **FR-1.2** The candidate and the links to offers are saved in one transaction: all or nothing.
- **FR-1.3** Email uniqueness is ensured by the database, also with simultaneous requests.
- **FR-1.4** A request rejected by the new API does not cause a call to the Legacy API.
- **FR-1.5** After the local write, the API makes one attempt to send the candidate to the Legacy API within the same request (FR-2).
- **FR-1.6** After the local write, the response is `201` with the candidate data, regardless of the result of that attempt. The result is given by `legacySyncStatus`.

### FR-2. Synchronisation with the Legacy API

- **FR-2.1** Only `firstName`, `lastName` and `email` are sent, with the key in the `x-api-key` header.
- **FR-2.2** An attempt has a time limit of 3 s **[A]**.
- **FR-2.3** The result of an attempt is interpreted as follows:

| Result | Effect |
|---|---|
| `201` | `synced` |
| `409` | `synced`, because the candidate already exists in the Legacy API |
| `504`, other `5xx`, time limit exceeded, network error | `pending` and a retry, up to the attempt limit |
| `403` | `failed` at once, without fast retries; the hourly job keeps retrying |
| `400`, other `4xx` | `failed` at once, without any retries, because the same data will be rejected again |
| Another code, e.g. `200`, `202`, `3xx` | As a transient error: `pending` and a retry; redirects are not followed |

- **FR-2.4** The fast retry limit is 10 attempts including the first one. After the tenth failed attempt the state changes to `failed`.
- **FR-2.5** The first retry follows after 30 s, and each next interval is twice as long, 60 min at most **[A]**. This gives about 3 hours of retrying.
- **FR-2.6** Pending synchronisations survive a restart of the new API. This also applies to an interruption between the local write and the first attempt.
- **FR-2.7** The same candidate is not sent in parallel, also with several instances of the new API.
- **FR-2.8** The system stores the number of attempts, the last error and the time of the next attempt. This data is not returned by the API.
- **FR-2.9** A transition to the `failed` state writes an error to the logs with the candidate identifier and the reason.
- **FR-2.10** A scheduled (CRON) job retries sending candidates in the `failed` state every hour, except permanently rejected ones (`400`, other `4xx` except `403`). In one run each gets one attempt, with no limit on the number of runs **[A]**. Success or `409` changes the state to `synced`, and on a transient error or `403` the candidate stays `failed` until the next run.
- **FR-2.11** Runs of a job do not overlap. The schedule comes from an environment variable, `0 * * * *` by default.
- **FR-2.12** Each run writes to the logs the number of candidates synchronised and still failing.

### FR-3. Browsing candidates: `GET /candidates`

| Parameter | Default | Rules |
|---|---|---|
| `page` | 1 | Integer from 1 |
| `limit` | 20 **[A]** | Integer 1–100 **[A]** |
| `jobOfferId` | none | Returns only the candidates assigned to this offer |

- **FR-3.1** Order: newest first, and by `id` descending for the same date **[A]**.
- **FR-3.2** Each item contains all candidate fields, `legacySyncStatus` and the assigned offers (`id`, `title`).
- **FR-3.3** The response gives the page number, the limit, the total number of results and the number of pages.
- **FR-3.4** A page out of range and a filter by a non-existent offer return `200` with an empty list **[A]**.
- **FR-3.5** When filtering by offer, a candidate still shows all their offers and appears on the list once.

### FR-4. Authentication

- **FR-4.1** Both candidate endpoints require a key in the `x-api-key` header. A missing or wrong key gives `401`, and `429` once the limit of FR-6 is exceeded.
- **FR-4.2** The key of the new API is different from the key of the Legacy API. Both come from environment variables.
- **FR-4.3** The application does not start when required configuration is missing, and it names the missing variable.

### FR-5. Swagger documentation

- **FR-5.1** Swagger UI is available at `/docs` without a key **[A]**.
- **FR-5.2** It describes all endpoints, schemas, authentication, examples and all response codes.
- **FR-5.3** It allows entering the key and executing a request from the browser.

### FR-6. Request limit

- **FR-6.1** One IP address may send 100 requests per minute, shared by the whole API. The value comes from the `RATE_LIMIT_PER_MINUTE` variable.
- **FR-6.2** Once the limit is exceeded, the API responds with `429` and a `Retry-After` header. The block lasts one minute from the first rejected request.
- **FR-6.3** The limit is checked before the key, so attempts with a wrong key also count.
- **FR-6.4** `GET /health` and Swagger UI are not subject to the limit.
- **FR-6.5** Requests rejected before an endpoint is matched (invalid JSON, body too large, unknown path) are not counted. Counters are kept in memory, separately in each instance. Behind a proxy, clients may share an address and therefore a counter.

### FR-7. Application health: `GET /health`

- **FR-7.1** The endpoint requires no key and checks the database connection: `200` with `{ "status": "ok" }`.
- **FR-7.2** When the database does not answer within 2 s or returns an error, the response is `503`.
- **FR-7.3** Unavailability of the Legacy API does not mean that the application is down.

## 6. API contract

### Request `POST /candidates`

```json
{
  "firstName": "Jan",
  "lastName": "Kowalski",
  "email": "jan.kowalski@example.com",
  "phone": "+48 123 456 789",
  "consentDate": "2026-12-15",
  "jobOfferIds": [1, 6],
  "yearsOfExperience": 5,
  "recruiterNotes": "Available from February"
}
```

### Response `201`

```json
{
  "id": 1,
  "firstName": "Jan",
  "lastName": "Kowalski",
  "email": "jan.kowalski@example.com",
  "phone": "+48 123 456 789",
  "consentDate": "2026-12-15",
  "yearsOfExperience": 5,
  "recruiterNotes": "Available from February",
  "status": "new",
  "jobOffers": [
    { "id": 1, "title": "Software Engineer" },
    { "id": 6, "title": "Full Stack Developer" }
  ],
  "legacySyncStatus": "synced",
  "createdAt": "2026-12-16T10:00:00.000Z"
}
```

Optional fields that were not sent have the value `null` in the response.

### Response `GET /candidates?jobOfferId=1&page=2&limit=20`

```json
{
  "data": [],
  "pagination": { "page": 2, "limit": 20, "total": 1000, "totalPages": 50 }
}
```

`data` holds objects like the one in the `201` response; they are omitted here for readability.

### Errors

```json
{
  "message": "Validation failed",
  "errors": [{ "field": "email", "message": "Invalid email format" }]
}
```

The `errors` field appears for validation errors only.

| Code | When |
|---|---|
| `400` | Invalid data or parameters, a non-existent offer in `jobOfferIds`, invalid JSON |
| `401` | Missing or wrong API key |
| `404` | Unknown path |
| `409` | A candidate with this email exists in the new system |
| `413` | Request body too large |
| `415` | Unsupported character set or content encoding |
| `429` | Request limit of one address exceeded |
| `500` | Unexpected error, without internal details in the response |
| `503` | `GET /health` only: database unavailable |

## 7. Non-functional requirements

- **NFR-1. Performance [A]:** 95% of `GET /candidates` responses under 300 ms with 1000 candidates of one offer, in a local environment.
- **NFR-2. Privacy:** logs contain no API keys, emails, phone numbers, names or notes. A candidate is referred to in them by `id`.
- **NFR-3. Database:** PostgreSQL in the application and in tests. The existing migrations are ported from SQLite syntax, keeping 15 offers and 5 recruiters. Migrations run at start-up and do not duplicate data on later starts.
- **NFR-4. Containerisation:** one `docker-compose.yml` runs the new API (port 3000), PostgreSQL and the Legacy API (port 4040). PostgreSQL data survives a restart of the containers. The new API waits for the database to be ready but does not require a running Legacy API.
- **NFR-5. Configuration:** the database address, the address and key of the Legacy API, the key of the new API, the port, the CRON schedule and the request limit come from environment variables. The repository contains `.env.example`.
- **NFR-6. Shutting down Legacy:** the integration is separated so that it can be removed without changes in the logic of adding and browsing candidates.

## 8. Tests

Integration tests run over HTTP against a real PostgreSQL started by Testcontainers. The Legacy API is replaced by a controllable stub, because its random errors would give unstable results. `npm test` requires only a running Docker.

## 9. Acceptance criteria

Each of the criteria AC-1–AC-16 has at least one automated test.

**Adding**

- **AC-1** Valid data with two offers: `201`, the candidate and both links saved, `status` is `new`.
- **AC-2** Any required field missing or an empty list of offers: `400` naming the field, nothing saved and no call to the Legacy API.
- **AC-3** One of the given offers does not exist: `400`, nothing saved.
- **AC-4** The same email written in a different letter case: `409`.
- **AC-5** Two simultaneous requests with the same email: one `201`, the other `409`.

**Synchronisation**

- **AC-6** The Legacy API returns `201`: `legacySyncStatus` is `synced`, and exactly three fields and the key were sent.
- **AC-7** The Legacy API returns `409`: response `201`, state `synced`.
- **AC-8** The Legacy API returns `504` or exceeds the time limit: response `201`, state `pending`; `synced` after a successful retry.
- **AC-9** The Legacy API returns `400` or `403`: response `201`, state `failed`, no fast retries.
- **AC-10** Ten failed attempts: state `failed`, no further attempt until the hourly job runs.
- **AC-11** Restart of the new API with a candidate in the `pending` state: sending is resumed.
- **AC-12** A run of the hourly job with a working Legacy API: a candidate in the `failed` state after using up the attempts or after `403` becomes `synced`. While the Legacy API still does not work, the candidate stays `failed` and is retried in the next run.
- **AC-13** A candidate rejected by the Legacy API with code `400` is not sent by the hourly job.

**Browsing and access**

- **AC-14** 1000 candidates of one offer: going through all pages returns each exactly once, and `total` is 1000.
- **AC-15** The offer filter returns only its candidates. An invalid `page` or `limit` gives `400`.
- **AC-16** A request without a key or with a wrong key: `401`.

**Running (checked manually)**

- **AC-17** After cloning the repository and copying `.env.example` to `.env`, the command `docker compose up` starts the whole system, and `/docs` allows adding a candidate.
- **AC-18** The `legacy-api/` directory has no changes compared with the starter code.

## 10. Risks and limitations

| Risk | Effect | Handling |
|---|---|---|
| Legacy API outage longer than about 3 h | Candidates move to `failed` | The hourly job sends them in the first run after the Legacy API is restored |
| Wrong key to the Legacy API | Every new candidate gets `failed` at once | As above, after the key is corrected |
| Permanent rejection of data by the Legacy API (`400`) | The candidate stays `failed` | Unlikely, because the new API checks the same fields at least as strictly; requires manual analysis based on the logs |
| `409` from the Legacy API treated as success | First and last name may differ between the systems | Knowingly accepted; the Legacy API does not allow checking this |
| The Legacy API distinguishes letter case in emails | A person saved there earlier as `Jan@…` may be duplicated as `jan@…` | Accepted; the Legacy API cannot be changed |
| The provided Legacy API keeps data in memory | After its restart, candidates marked `synced` disappear from the old system | Outside the control of the new API |
| New candidates added during browsing | An item may repeat on the next page | Accepted with pagination by page numbers |

## 11. Decisions made

| Area | Decision |
|---|---|
| Goal of the PRD | Scope of a recruitment task |
| Legacy API outage | Local write and synchronisation in the background |
| First sending attempt | During the request |
| `409` from the Legacy API | Treated as synchronised |
| Retrying | Up to 10 fast attempts, then `failed` and an hourly CRON job; no retries for `400` |
| Visibility of synchronisation | On adding and on the list |
| Browsing | Page numbers and a filter by offer |
| Required fields | First name, last name, email, phone, consent date, at least one offer |
| Initial status | Optional, `new` by default |
| Database | PostgreSQL |
| Tests | Testcontainers |
| Extras | Docker, API key, Swagger, request limit, `GET /health` |

## 12. To be confirmed

Assumptions marked **[A]**, especially the retry intervals. The rules of section 4 and the status names were approved on 2026-12-16; the time limit, retry intervals, CRON schedule, pagination and public Swagger before stage 5; and the request limit before stage 9.
