# Stack technologiczny: recruitment-api

- **Data:** 2026-12-16
- **Źródła:** `context/prd.md`, `context/task.md`
- **Dotyczy:** `recruitment-api/`. Kod startowy znajduje się w `new-recruitment-api/`. Katalog `legacy-api/` pozostaje bez zmian.

## 1. Podsumowanie

| Obszar | Wybór | Wersja |
|---|---|---|
| Środowisko | Node.js (LTS) | 26 |
| Język | TypeScript, moduły ESM | 6.0.3 |
| Framework | NestJS na Express 5 | 12.7.2 |
| Baza danych | PostgreSQL | 18 |
| Dostęp do bazy i migracje | Prisma z `@prisma/adapter-pg` | 7.10.1 |
| Walidacja | `class-validator`, `class-transformer` | 0.15.1, 0.5.1 |
| Dokumentacja API | `@nestjs/swagger` | 12.1.3 |
| Konfiguracja | `@nestjs/config` | 12.1.1 |
| Limit żądań | `@nestjs/throttler` | 6.8.0 |
| Stan aplikacji | Własny `HealthModule` (`GET /health`) | – |
| Zadania w tle | `node-cron` i stan w PostgreSQL | 4.6.0 |
| Klient Legacy API | `fetch` wbudowany w Node.js | – |
| Logi | `nestjs-pino` | 5.3.2 |
| Testy | Vitest i Supertest | 5.1.2, 7.3.2 |
| Baza w testach | `@testcontainers/postgresql` | 12.2.3 |
| Uruchamianie | Docker, Docker Compose | – |
| Formatowanie | `prettier` | 3.10.3 |
| Analiza statyczna | `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-config-prettier` | 10.17.0, 10.0.1, 8.76.0, 10.2.0 |

### Nazwy

| Miejsce | Nazwa |
|---|---|
| Katalog, `package.json`, usługa i kontener w Docker Compose | `recruitment-api` |
| Baza danych | `recruitment` |
| Tytuł w Swaggerze | Recruitment API |

## 2. Uzasadnienie

- **NestJS** zastępuje szkielet Express z kodu startowego. Daje moduły, wstrzykiwanie zależności i integrację ze Swaggerem. Koszt to większy narzut przy tak małym API.
- **Prisma** daje typowany dostęp do danych i migracje w plikach SQL. Trzy istniejące migracje zostaną przeniesione ze składni SQLite razem z danymi startowymi.
- **`node-cron` i tabela** nie wymagają dodatkowej infrastruktury, np. Redisa. Stan prób w bazie przetrwa restart.
- **`@nestjs/throttler`** daje limit żądań jako globalny guard. Liczniki w pamięci wystarczają dla jednej instancji; przy kilku potrzebny byłby wspólny magazyn.
- **`HealthModule`** wykonuje jedno zapytanie do bazy z limitem 2 s. Przy jednym sprawdzanym zasobie nie potrzeba `@nestjs/terminus`.
- **`class-validator`** współpracuje z NestJS i Swaggerem. `nestjs-zod` nie deklaruje zgodności z NestJS 12.
- **Vitest** zastępuje Jest z kodu startowego.
- **Prettier i ESLint** zapewniają jednolity format i analizę statyczną przed każdym commitem. `eslint-config-prettier` wyłącza reguły ESLinta kolidujące z formatterem.

## 3. Ograniczenia wersji

| Pakiet | Zasada | Powód |
|---|---|---|
| `typescript` | Poniżej 6.1 | `@nestjs/swagger` wymaga wersji 5.5+ lub 6, a `typescript-eslint` wersji poniżej 6.1 |
| `prisma`, `@prisma/client`, `@prisma/adapter-pg` | Ta sama, przypięta wersja 7.10.1 | Tag `latest` pakietu `prisma` wskazuje na wydanie kandydujące 8.0.0-rc |
| `vitest` | Z wtyczką `unplugin-swc` | Wstrzykiwanie zależności w NestJS potrzebuje metadanych dekoratorów |

## 4. Zadania w tle

| Zadanie | Harmonogram | Działanie |
|---|---|---|
| Szybkie ponowienia | Co 15 s | Wysyła kandydatów `pending`, których termin próby minął |
| Ponawianie nieudanych | `0 * * * *`, zmieniany w konfiguracji | Wysyła kandydatów `failed`, poza odrzuconymi trwale (FR-2.10) |

Opcja `noOverlap` zapobiega nakładaniu się przebiegów w jednej instancji. Przy kilku instancjach kandydat jest przed wysyłką rezerwowany w bazie na określony czas, aby nie został wysłany równolegle (FR-2.7).

## 5. Testy

- Testy integracyjne wywołują API przez Supertest na PostgreSQL z Testcontainers.
- Legacy API zastępuje mały serwer HTTP uruchamiany w teście, dzięki czemu sprawdzane są też nagłówki i limit czasu.
- Zadania w tle są wywoływane w testach bezpośrednio, bez czekania na harmonogram.
- Testy jednostkowe (`src/**/*.spec.ts`, `npm run test:unit`) nie wymagają Dockera. Testy integracyjne (`test/**/*.e2e-spec.ts`, `npm run test:integration`) go wymagają. `npm test` uruchamia oba zestawy.

## 6. Konteneryzacja

- Wieloetapowy `Dockerfile` nowego API na obrazie `node:26-alpine`.
- `docker-compose.yml` uruchamia nowe API (3000), PostgreSQL (`postgres:18-alpine`, trwały wolumen) i Legacy API (4040).
- Migracje wykonuje `prisma migrate deploy` przed startem aplikacji.

## 7. Zmiany względem kodu startowego

| Usuwane | Zastępowane przez |
|---|---|
| `express` jako bezpośrednia zależność | NestJS (Express 5 pod spodem) |
| `sqlite`, `sqlite3` | PostgreSQL, Prisma |
| `jest`, `ts-jest`, `@types/jest` | Vitest |
| `ts-node-dev` | `@nestjs/cli` |

## 8. Odrzucone alternatywy

| Obszar | Alternatywy |
|---|---|
| Framework | Express 5 bez NestJS, Fastify |
| Dostęp do bazy | Kysely, Drizzle, samo `pg` |
| Zadania w tle | pg-boss, BullMQ z Redisem |
| Testy | Jest z `ts-jest` |

## 9. Co sprawdzono

Minimalny prototyp poza repozytorium potwierdził, że NestJS, Prisma, PostgreSQL 18, walidacja, Swagger, `node-cron`, Vitest, Supertest i Testcontainers działają razem w podanych wersjach. Nie sprawdzono działania `nestjs-pino` i `@nestjs/config` ani budowania obrazu Docker. Dla Prettiera i ESLinta sprawdzono tylko wersje i deklarowaną zgodność pakietów w rejestrze npm. Te elementy zostały później sprawdzone w etapach 0, 1, 3 i 8.
