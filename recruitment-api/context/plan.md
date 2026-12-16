# Plan realizacji: recruitment-api

- **Data:** 2026-12-16
- **Źródła:** `context/task.md`, `context/prd.md`, `context/stack.md`
- **Oznaczenia:** FR, NFR i AC odnoszą się do `prd.md`

## Zasady pracy

- Etapy wykonujemy po kolei. Następny zaczyna się, gdy spełniony jest warunek „Gotowe, gdy”.
- Testy powstają w tym samym etapie co funkcja, której dotyczą.
- Każdy etap to osobny commit na gałęzi `feat/{nazwaEtapu}` z pull requestem do `development`.
- Przed zakończeniem etapu weryfikujemy go względem dokumentów z `context/` (skill `stages-verify-against-context`).
- Przed każdym commitem sprawdzamy bezpieczeństwo i spójność struktury kodu (skill `commits-review-security-and-structure`).
- `legacy-api/` pozostaje bez zmian przez cały czas (AC-18).

## Przegląd

| Etap | Wynik | Pokrywa |
|---|---|---|
| 0. Środowisko | Struktura `src/`, zainstalowane zależności, działające narzędzia | – |
| 0a. CI | GitHub Actions: format, ESLint, testy jednostkowe i integracyjne | – |
| 1. Szkielet | Aplikacja startuje z konfiguracją | NFR-5, FR-4.3 |
| 2. Baza danych | Schemat, migracje, dane startowe | NFR-3 |
| 3. Elementy wspólne API | Klucz, błędy, logi, Swagger | FR-4, FR-5, NFR-2 |
| 4. Dodawanie | `POST /candidates` z zapisem lokalnym | FR-1, AC-1–AC-5, AC-16 |
| 5. Wysyłka do Legacy API | Pierwsza próba w trakcie żądania | FR-2.1–2.3, AC-6, AC-7, AC-9 |
| 6. Zadania w tle | Szybkie ponowienia i CRON | FR-2.4–2.12, AC-8, AC-10–AC-13 |
| 7. Przeglądanie | `GET /candidates` | FR-3, AC-14, AC-15, NFR-1 |
| 8. Docker | Całość jednym poleceniem | NFR-4, AC-17 |
| 9. Rozszerzenia | Limit żądań, `HealthModule` | – |
| 10. Zamknięcie | Dokumentacja, porządki, odbiór | AC-17, AC-18 |

Etap 7 zależy tylko od etapu 4, więc w razie potrzeby można go wykonać przed etapami 5 i 6.

## Do potwierdzenia

- [x] Przed etapem 2: reguły walidacji **[Z]** z sekcji 4 `prd.md`. Ich późniejsza zmiana oznacza poprawki w etapach 2 i 4.
- [x] Przed etapem 5: pozostałe założenia **[Z]** (limit czasu, odstępy ponowień, stronicowanie, Swagger).
- [x] Przed etapem 9: wartości limitu żądań (100 na minutę z jednego adresu, bez `/health`).
- [x] Przed etapem 10: usunięcie `new-recruitment-api/`. Decyzja: katalog zostaje.

## Etap 0. Przygotowanie środowiska

- [x] Sprawdzić narzędzia: Node.js 26, npm i działający Docker.
- [x] Utworzyć `package.json` (nazwa `recruitment-api`, ESM, wymagany Node.js 26) ze skryptami `build`, `start`, `dev`, `format`, `lint`, `test`, `test:unit` i `test:integration`.
- [x] Zainstalować zależności w dokładnych wersjach ze `stack.md`, razem z wymaganymi przez nie pakietami, i zachować `package-lock.json`.
- [x] Utworzyć strukturę katalogów:

```text
recruitment-api/
├── context/          dokumentacja (już istnieje)
├── prisma/           schemat i migracje
├── src/
│   ├── candidates/   dodawanie i przeglądanie kandydatów
│   ├── legacy-sync/  integracja z Legacy API i zadania w tle
│   ├── common/       klucz API, błędy, logi
│   ├── config/       konfiguracja
│   └── database/     połączenie z bazą
└── test/             testy integracyjne i ich narzędzia
```

- [x] Skonfigurować TypeScript (tryb `strict`, dekoratory), NestJS CLI i Vitest z `unplugin-swc`.
- [x] Skonfigurować Prettiera i ESLinta (`eslint.config.mjs` z `typescript-eslint` i `eslint-config-prettier`), z pominięciem wygenerowanego kodu Prismy i `dist`.
- [x] Sprawdzić, czy `.gitignore` obejmuje `node_modules`, `dist`, `.env` i wygenerowany kod Prismy.

Puste katalogi nie trafiają do Gita, więc pojawią się w repozytorium razem z pierwszymi plikami.

**Gotowe, gdy:** `npm ci` kończy się bez konfliktów wersji, próbny plik się kompiluje, a `format`, `lint`, `test:unit` i `test:integration` przechodzą na próbnych plikach.

## Etap 0a. CI w GitHub Actions

- [x] Dodać skrypt `format:check` (`prettier --check .`). CI sprawdza format, ale nie zmienia plików.
- [x] Utworzyć `.github/workflows/recruitment-api-ci.yml` w katalogu głównym repozytorium, z `recruitment-api/` jako katalogiem roboczym.
- [x] Uruchamiać workflow przy `pull_request` do `development` i `main` oraz przy `push` do tych gałęzi, czyli także po zmergowaniu PR.
- [x] Na `ubuntu-latest` z Node.js 26 wykonać po `npm ci`, w tej kolejności: `format:check`, `lint`, `test:unit`, `test:integration`. Testy integracyjne korzystają z Dockera dostępnego na runnerze.

**Gotowe, gdy:** workflow przechodzi na pull requeście i po merge’u, a błąd w którymkolwiek kroku oznacza go jako nieudany.

## Etap 1. Szkielet aplikacji

- [x] Utworzyć główny moduł NestJS i punkt startowy `src/main.ts`.
- [x] Dodać konfigurację sprawdzaną przy starcie i plik `.env.example`:

| Zmienna | Znaczenie |
|---|---|
| `PORT` | Port API, domyślnie 3000 |
| `DATABASE_URL` | Adres PostgreSQL |
| `API_KEY` | Klucz nowego API |
| `LEGACY_API_URL`, `LEGACY_API_KEY` | Adres i klucz Legacy API |
| `LEGACY_RETRY_FAILED_CRON` | Harmonogram ponawiania `failed`, domyślnie `0 * * * *` |

**Gotowe, gdy:** aplikacja się buduje i startuje, a bez wymaganej zmiennej kończy działanie i podaje jej nazwę.

## Etap 2. Baza danych

- [x] Przenieść trzy migracje z `new-recruitment-api/migrations/` na PostgreSQL z zachowaniem 15 ofert i 5 rekruterów.
- [x] Dodać tabele:
  - **`Candidate`**: dane kandydata, unikalny e-mail, indeks po `createdAt` i `id`
  - **`CandidateJobOffer`**: powiązanie kandydata z ofertą, unikalna para, indeks po ofercie
  - **`LegacySync`**: jeden wiersz na kandydata ze stanem, liczbą prób, ostatnim błędem, informacją o trwałym odrzuceniu, terminem następnej próby i terminem wygaśnięcia rezerwacji
- [x] Przygotować wspólną obsługę bazy w testach: kontener Testcontainers, migracje i czyszczenie danych między testami.

Stan synchronizacji jest w osobnej tabeli, aby po wyłączeniu Legacy API dało się go usunąć bez zmian w danych kandydata (NFR-6).

**Gotowe, gdy:** migracje działają na pustej bazie, ponowne uruchomienie niczego nie powiela, a test potwierdza liczbę ofert i rekruterów.

## Etap 3. Elementy wspólne API

- [x] Dodać sprawdzanie `x-api-key` dla endpointów kandydatów; `/docs` pozostaje dostępne bez klucza.
- [x] Ujednolicić format błędów `400`, `401`, `409` i `500`, w tym dla niepoprawnego JSON-a.
- [x] Skonfigurować logi bez kluczy i danych osobowych (NFR-2).
- [x] Włączyć Swagger UI pod `/docs` z obsługą klucza.

**Gotowe, gdy:** `/docs` się otwiera, a test potwierdza, że logi żądania nie zawierają klucza ani treści kandydata.

## Etap 4. Dodawanie kandydata

- [x] Dodać walidację pól z sekcji 4 PRD: usuwanie skrajnych spacji, e-mail małymi literami, data zgody według czasu Europe/Warsaw.
- [x] Sprawdzać istnienie wszystkich ofert i pomijać powtórzone identyfikatory.
- [x] Zapisywać kandydata, powiązania i wiersz `LegacySync` (`pending`) w jednej transakcji.
- [x] Zamieniać naruszenie unikalności e-maila w bazie na `409`.
- [x] Opisać endpoint w Swaggerze.
- [x] Napisać testy AC-1–AC-5 i AC-16. Część AC-2 o braku wywołania Legacy API dochodzi w etapie 5.

**Gotowe, gdy:** testy przechodzą, a odpowiedź `201` jest zgodna z sekcją 6 PRD.

## Etap 5. Wysyłka do Legacy API

- [x] Utworzyć osobny moduł integracji. Moduł kandydatów zna tylko jego interfejs.
- [x] Napisać klienta HTTP z limitem czasu 3 s i interpretacją wyników z FR-2.3.
- [x] Wykonywać jedną próbę po zatwierdzeniu transakcji, nigdy w jej trakcie.
- [x] Przed próbą rezerwować kandydata w bazie na czas dłuższy niż limit żądania, aby zadanie w tle nie wysłało go równolegle (FR-2.7).
- [x] Przygotować w testach sterowaną atrapę Legacy API jako serwer HTTP.
- [x] Napisać testy AC-6, AC-7 i AC-9, uzupełnić AC-2 oraz sprawdzić `pending` po `504` i przekroczeniu czasu.

**Gotowe, gdy:** żaden wynik z Legacy API nie zmienia kodu odpowiedzi `201`.

## Etap 6. Zadania w tle

- [x] Dodać zadanie szybkich ponowień co 15 s: odstępy od 30 s do 60 min, limit 10 prób.
- [x] Dodać zadanie CRON dla `failed`, które pomija kandydatów odrzuconych trwale i zapisuje w logach podsumowanie.
- [x] Użyć w obu zadaniach tej samej rezerwacji i obsługi wyniku co w etapie 5.
- [x] Wygasłe rezerwacje traktować jako wolne, aby przerwanie pracy aplikacji nie blokowało kandydata.
- [x] Zatrzymywać zadania przy zamykaniu aplikacji.
- [x] Napisać testy AC-8 i AC-10–AC-13 oraz test dwóch równoczesnych przebiegów, które wysyłają kandydata tylko raz. Zadania wywoływać bezpośrednio, a czas kontrolować w teście.

**Gotowe, gdy:** testy przechodzą bez czekania na harmonogram.

## Etap 7. Przeglądanie kandydatów

- [x] Dodać `GET /candidates` z `page`, `limit` i `jobOfferId`, kolejnością z FR-3.1 i danymi stronicowania.
- [x] Pobierać oferty całej strony razem, bez osobnego zapytania na kandydata.
- [x] Opisać endpoint w Swaggerze.
- [x] Napisać testy AC-14 i AC-15 oraz przypadki z FR-3.4 i FR-3.5.
- [x] Zmierzyć czas odpowiedzi przy 1000 kandydatów jednej oferty.

**Gotowe, gdy:** testy przechodzą, a 95% odpowiedzi mieści się w 300 ms (NFR-1).

## Etap 8. Docker

- [x] Napisać wieloetapowy `Dockerfile` i `.dockerignore`. Obraz końcowy musi zawierać narzędzie Prisma do uruchamiania migracji.
- [x] Uruchamiać `prisma migrate deploy` przed startem aplikacji (NFR-3).
- [x] Rozszerzyć główny `docker-compose.yml` o `recruitment-api` i PostgreSQL ze sprawdzaniem gotowości. Konfiguracja Legacy API zostaje bez zmian.
- [x] Podłączyć trwały wolumen. Obraz PostgreSQL 18 wymaga ścieżki `/var/lib/postgresql`, innej niż w starszych wersjach.
- [x] Umieścić `.env.example` obok `docker-compose.yml`, aby kroki z AC-17 działały z katalogu głównego.
- [x] Sprawdzić ręcznie start od zera, zachowanie danych po restarcie i dodanie kandydata przy zatrzymanym Legacy API.

**Gotowe, gdy:** po `docker compose up` kandydat dodany przez `/docs` ma stan `synced`, od razu albo po szybkim ponowieniu.

## Etap 9. Rozszerzenia

- [x] `@nestjs/config`: używany od etapu 1. Ustawienia nowych elementów dodać do tej samej konfiguracji sprawdzanej przy starcie i do `.env.example`.
- [x] `@nestjs/throttler`: ograniczyć liczbę żądań do API, z odpowiedzią `429` w ujednoliconym formacie błędów i opisem w Swaggerze.
- [x] Utworzyć `HealthModule` z endpointem `GET /health`, dostępnym bez klucza, który sprawdza połączenie z bazą. Niedostępność Legacy API nie oznacza awarii.

**Gotowe, gdy:** wszystkie dotychczasowe testy przechodzą, przekroczenie limitu daje `429`, a `/health` zgłasza błąd przy niedostępnej bazie.

## Etap 10. Zamknięcie

- [x] Zaktualizować `prd.md` i `stack.md` o limit żądań i `HealthModule`.
- [x] Zaktualizować główny `README.md`: uruchomienie, testy, konfiguracja, działanie synchronizacji i najważniejsze decyzje.
- [x] Usunąć `new-recruitment-api/`, jeśli zostało to potwierdzone. Nie zostało: katalog zostaje jako nieużywany kod startowy.
- [x] Przejść wszystkie kryteria AC-1–AC-18.
- [x] Wykonać AC-17 na świeżym klonie repozytorium.
- [x] Potwierdzić przez `git diff` względem pierwszego commita brak zmian w `legacy-api/`.

**Gotowe, gdy:** wszystkie kryteria akceptacji są spełnione, a repozytorium można udostępnić.

## Największe ryzyka

| Ryzyko | Etap | Jak ograniczamy |
|---|---|---|
| Podwójna wysyłka kandydata przez żądanie i zadanie w tle | 5, 6 | Wspólna rezerwacja w bazie i test równoczesnych przebiegów |
| Niesprawdzone `nestjs-pino` i `@nestjs/config` | 1, 3 | Używamy ich od początku, więc problem wyjdzie wcześnie |
| Prisma w obrazie Alpine nie była sprawdzona | 8 | W razie problemów przejście na `node:26-slim` |
| Testy wymagają Dockera | 2 | Wymóg opisany w README |
