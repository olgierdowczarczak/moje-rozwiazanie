# PRD: nowy system rekrutacyjny, moduł Candidate

- **Status:** wersja robocza do akceptacji
- **Data:** 2026-12-16
- **Źródła:** `context/task.md`, kod `legacy-api/` i `new-recruitment-api/`

Oznaczenie **[Z]** wskazuje założenie przyjęte przy pisaniu PRD, które nie wynika z zadania ani z dotychczasowych ustaleń. Wymaga potwierdzenia przy akceptacji dokumentu.

## 1. Problem i cel

Dział rekrutacji korzysta z 25-letniego systemu, który często się zawiesza i ma szczątkową dokumentację. Nowy system powstaje etapami, zaczynając od modułu kandydatów. Do czasu wyłączenia starego systemu każdy nowy kandydat musi trafić do obu.

**Cel tej wersji:** rekruter może dodać kandydata powiązanego z ofertami pracy i przeglądać kandydatów, a awaria Legacy API nie blokuje jego pracy.

Zakres jest dobrany do zadania rekrutacyjnego: obejmuje wymagania z zadania, obsługę błędów, testy i uzgodnione dodatki.

### Kryteria sukcesu

1. Niedostępność Legacy API nie uniemożliwia dodania kandydata.
2. Każdy kandydat trafia do Legacy API albo ma widoczny stan `failed`. Żaden nie ginie po cichu.
3. Listę 1000 kandydatów jednej oferty można przejrzeć strona po stronie, bez braków i powtórzeń, o ile w trakcie nie przybywają nowi.
4. Całość uruchamia się jednym poleceniem `docker compose up`.

## 2. Użytkownicy

| Kto | Potrzeba |
|---|---|
| Pracownik działu rekrutacji | Dodaje i przegląda kandydatów za pośrednictwem aplikacji klienckiej korzystającej z API |
| Programista integrujący się z API | Zna endpointy, formaty i błędy dzięki Swaggerowi |
| Osoba utrzymująca system | Widzi, którzy kandydaci nie trafili do Legacy API i dlaczego |

## 3. Zakres

### W zakresie

- Dodawanie kandydata z powiązaniem z co najmniej jedną ofertą pracy
- Stronicowana lista kandydatów z filtrem po ofercie
- Synchronizacja nowych kandydatów z Legacy API, z ponawianiem w tle
- Uwierzytelnianie kluczem API
- Limit liczby żądań i sprawdzanie stanu aplikacji
- Dokumentacja Swagger (OpenAPI)
- Przejście z SQLite na PostgreSQL
- Konteneryzacja nowego API
- Testy automatyczne

### Poza zakresem

- Edycja i usuwanie kandydatów, w tym zmiana statusu i przypisanych ofert
- Podgląd pojedynczego kandydata pod osobnym adresem
- Zarządzanie ofertami pracy i endpoint z ich listą (identyfikatory pochodzą z danych startowych)
- Konta użytkowników i role
- Import istniejących kandydatów z Legacy API (nie udostępnia ono odczytu)
- Ręczne wznawianie synchronizacji przez API
- Interfejs graficzny
- Wdrożenie do chmury
- Jakiekolwiek zmiany w `legacy-api/`

## 4. Dane kandydata

| Pole w API | Znaczenie | Wymagane | Reguły |
|---|---|---|---|
| `firstName` | Imię | Tak | 1–100 znaków po usunięciu skrajnych spacji **[Z]** |
| `lastName` | Nazwisko | Tak | 1–100 znaków po usunięciu skrajnych spacji **[Z]** |
| `email` | Adres e-mail | Tak | Poprawny format, unikalny bez względu na wielkość liter; zapisywany małymi literami **[Z]** |
| `phone` | Numer telefonu | Tak | 7–15 cyfr; dozwolone `+`, spacje, myślniki i nawiasy **[Z]** |
| `consentDate` | Data zgody na udział w rekrutacji | Tak | `RRRR-MM-DD`, nie z przyszłości według czasu Europe/Warsaw **[Z]** |
| `jobOfferIds` | Oferty pracy | Tak | Co najmniej jeden identyfikator; wszystkie muszą istnieć; powtórzenia są pomijane **[Z]** |
| `yearsOfExperience` | Lata doświadczenia | Nie | Liczba całkowita 0–60 **[Z]** |
| `recruiterNotes` | Notatki rekrutera | Nie | Do 5000 znaków **[Z]** |
| `status` | Status rekrutacji | Nie | Domyślnie `new` |

**Statusy rekrutacji** (nazwy w API **[Z]**): `new` (nowy), `in_progress` (w trakcie rozmów), `accepted` (zaakceptowany), `rejected` (odrzucony).

**Pola nadawane przez system:** `id`, `createdAt`, `legacySyncStatus`.

**Stan synchronizacji** jest niezależny od statusu rekrutacji:

| `legacySyncStatus` | Znaczenie |
|---|---|
| `pending` | Kandydat czeka na wysłanie lub ponowienie |
| `synced` | Kandydat istnieje w Legacy API |
| `failed` | Błąd trwały lub wyczerpany limit szybkich ponowień; większość takich kandydatów ponawia cogodzinne zadanie (FR-2.10) |

Kandydat i oferta pracy są w relacji wiele do wielu.

## 5. Wymagania funkcjonalne

### FR-1. Dodawanie kandydata: `POST /candidates`

- **FR-1.1** API sprawdza dane według sekcji 4 i zwraca wszystkie błędy walidacji naraz.
- **FR-1.2** Kandydat i jego powiązania z ofertami zapisują się w jednej transakcji: albo wszystko, albo nic.
- **FR-1.3** Unikalność e-maila zapewnia baza danych, także przy równoczesnych żądaniach.
- **FR-1.4** Żądanie odrzucone w nowym API nie powoduje wywołania Legacy API.
- **FR-1.5** Po zapisie lokalnym API wykonuje w ramach tego samego żądania jedną próbę wysłania kandydata do Legacy API (FR-2).
- **FR-1.6** Po zapisie lokalnym odpowiedzią jest `201` z danymi kandydata, niezależnie od wyniku tej próby. Wynik podaje `legacySyncStatus`.

### FR-2. Synchronizacja z Legacy API

- **FR-2.1** Wysyłane są wyłącznie `firstName`, `lastName` i `email`, z kluczem w nagłówku `x-api-key`.
- **FR-2.2** Próba ma limit czasu 3 s **[Z]**.
- **FR-2.3** Wynik próby jest interpretowany następująco:

| Wynik | Skutek |
|---|---|
| `201` | `synced` |
| `409` | `synced`, bo kandydat już istnieje w Legacy API |
| `504`, inne `5xx`, przekroczony czas, błąd sieci | `pending` i ponowienie, do limitu prób |
| `403` | `failed` od razu, bez szybkich ponowień; dalej ponawia zadanie cogodzinne |
| `400`, inne `4xx` | `failed` od razu, bez żadnego ponawiania, bo te same dane zostaną znów odrzucone |
| Inny kod, np. `200`, `202`, `3xx` | Jak błąd przejściowy: `pending` i ponowienie; przekierowania nie są śledzone |

- **FR-2.4** Limit szybkich ponowień wynosi 10 prób łącznie z pierwszą. Po dziesiątej nieudanej stan zmienia się na `failed`.
- **FR-2.5** Pierwsze ponowienie następuje po 30 s, a każdy kolejny odstęp jest dwa razy dłuższy, maksymalnie 60 min **[Z]**. Daje to około 3 godzin ponawiania.
- **FR-2.6** Oczekujące synchronizacje przetrwają restart nowego API. Dotyczy to też przerwania pracy między zapisem lokalnym a pierwszą próbą.
- **FR-2.7** Ten sam kandydat nie jest wysyłany równolegle, także przy kilku instancjach nowego API.
- **FR-2.8** System przechowuje liczbę prób, ostatni błąd i termin następnej próby. Dane te nie są zwracane przez API.
- **FR-2.9** Przejście w stan `failed` zapisuje w logach błąd z identyfikatorem kandydata i przyczyną.
- **FR-2.10** Zadanie cykliczne (CRON) co godzinę ponawia wysyłkę kandydatów w stanie `failed`, z wyjątkiem odrzuconych trwale (`400`, inne `4xx` poza `403`). W jednym przebiegu każdy dostaje jedną próbę, bez limitu liczby przebiegów **[Z]**. Sukces lub `409` zmienia stan na `synced`, a przy błędzie przejściowym lub `403` kandydat zostaje w `failed` do następnego przebiegu.
- **FR-2.11** Przebiegi zadania nie nakładają się na siebie. Harmonogram pochodzi ze zmiennej środowiskowej, domyślnie `0 * * * *`.
- **FR-2.12** Każdy przebieg zapisuje w logach liczbę kandydatów zsynchronizowanych i nadal nieudanych.

### FR-3. Przeglądanie kandydatów: `GET /candidates`

| Parametr | Domyślnie | Reguły |
|---|---|---|
| `page` | 1 | Liczba całkowita od 1 |
| `limit` | 20 **[Z]** | Liczba całkowita 1–100 **[Z]** |
| `jobOfferId` | brak | Zwraca tylko kandydatów przypisanych do tej oferty |

- **FR-3.1** Kolejność: od najnowszych, a przy tej samej dacie według `id` malejąco **[Z]**.
- **FR-3.2** Każdy element zawiera wszystkie pola kandydata, `legacySyncStatus` i przypisane oferty (`id`, `title`).
- **FR-3.3** Odpowiedź podaje numer strony, limit, łączną liczbę wyników i liczbę stron.
- **FR-3.4** Strona poza zakresem i filtr po nieistniejącej ofercie zwracają `200` z pustą listą **[Z]**.
- **FR-3.5** Przy filtrowaniu po ofercie kandydat nadal pokazuje wszystkie swoje oferty, a na liście występuje raz.

### FR-4. Uwierzytelnianie

- **FR-4.1** Oba endpointy kandydatów wymagają klucza w nagłówku `x-api-key`. Brak lub błędny klucz daje `401`, a po przekroczeniu limitu z FR-6 `429`.
- **FR-4.2** Klucz nowego API jest inny niż klucz do Legacy API. Oba pochodzą ze zmiennych środowiskowych.
- **FR-4.3** Aplikacja nie startuje, gdy brakuje wymaganej konfiguracji, i wskazuje brakującą zmienną.

### FR-5. Dokumentacja Swagger

- **FR-5.1** Swagger UI jest dostępny pod `/docs` bez klucza **[Z]**.
- **FR-5.2** Opisuje wszystkie endpointy, schematy, uwierzytelnianie, przykłady i wszystkie kody odpowiedzi.
- **FR-5.3** Pozwala podać klucz i wykonać żądanie z przeglądarki.

### FR-6. Limit żądań

- **FR-6.1** Z jednego adresu IP można wysłać 100 żądań na minutę, wspólnie dla całego API. Wartość pochodzi ze zmiennej `RATE_LIMIT_PER_MINUTE`.
- **FR-6.2** Po przekroczeniu limitu API odpowiada `429` z nagłówkiem `Retry-After`. Blokada trwa minutę od pierwszego odrzuconego żądania.
- **FR-6.3** Limit jest sprawdzany przed kluczem, więc próby z błędnym kluczem też się liczą.
- **FR-6.4** `GET /health` i Swagger UI nie podlegają limitowi.
- **FR-6.5** Żądania odrzucone przed dopasowaniem endpointu (niepoprawny JSON, za duża treść, nieznana ścieżka) nie są liczone. Liczniki są trzymane w pamięci, osobno w każdej instancji. Za proxy klienci mogą mieć wspólny adres, a więc i licznik.

### FR-7. Stan aplikacji: `GET /health`

- **FR-7.1** Endpoint nie wymaga klucza i sprawdza połączenie z bazą: `200` z `{ "status": "ok" }`.
- **FR-7.2** Gdy baza nie odpowie w ciągu 2 s lub zwróci błąd, odpowiedzią jest `503`.
- **FR-7.3** Niedostępność Legacy API nie oznacza awarii aplikacji.

## 6. Kontrakt API

### Żądanie `POST /candidates`

```json
{
  "firstName": "Jan",
  "lastName": "Kowalski",
  "email": "jan.kowalski@example.com",
  "phone": "+48 123 456 789",
  "consentDate": "2026-12-15",
  "jobOfferIds": [1, 6],
  "yearsOfExperience": 5,
  "recruiterNotes": "Dostępny od lutego"
}
```

### Odpowiedź `201`

```json
{
  "id": 1,
  "firstName": "Jan",
  "lastName": "Kowalski",
  "email": "jan.kowalski@example.com",
  "phone": "+48 123 456 789",
  "consentDate": "2026-12-15",
  "yearsOfExperience": 5,
  "recruiterNotes": "Dostępny od lutego",
  "status": "new",
  "jobOffers": [
    { "id": 1, "title": "Software Engineer" },
    { "id": 6, "title": "Full Stack Developer" }
  ],
  "legacySyncStatus": "synced",
  "createdAt": "2026-12-16T10:00:00.000Z"
}
```

Niepodane pola opcjonalne mają w odpowiedzi wartość `null`.

### Odpowiedź `GET /candidates?jobOfferId=1&page=2&limit=20`

```json
{
  "data": [],
  "pagination": { "page": 2, "limit": 20, "total": 1000, "totalPages": 50 }
}
```

W `data` znajdują się obiekty takie jak w odpowiedzi `201`; tu pominięto je dla czytelności.

### Błędy

```json
{
  "message": "Validation failed",
  "errors": [{ "field": "email", "message": "Invalid email format" }]
}
```

Pole `errors` występuje tylko przy błędach walidacji.

| Kod | Kiedy |
|---|---|
| `400` | Niepoprawne dane lub parametry, nieistniejąca oferta w `jobOfferIds`, niepoprawny JSON |
| `401` | Brak lub błędny klucz API |
| `404` | Nieznana ścieżka |
| `409` | Kandydat z tym e-mailem istnieje w nowym systemie |
| `413` | Zbyt duża treść żądania |
| `415` | Nieobsługiwany zestaw znaków lub kodowanie treści |
| `429` | Przekroczony limit żądań z jednego adresu |
| `500` | Nieoczekiwany błąd, bez szczegółów wewnętrznych w odpowiedzi |
| `503` | Tylko `GET /health`: baza danych niedostępna |

## 7. Wymagania niefunkcjonalne

- **NFR-1. Wydajność [Z]:** 95% odpowiedzi `GET /candidates` poniżej 300 ms przy 1000 kandydatów jednej oferty, w środowisku lokalnym.
- **NFR-2. Prywatność:** logi nie zawierają kluczy API, e-maili, telefonów, nazwisk ani notatek. Kandydat jest w nich wskazywany przez `id`.
- **NFR-3. Baza danych:** PostgreSQL w aplikacji i w testach. Istniejące migracje zostają przeniesione ze składni SQLite, z zachowaniem 15 ofert i 5 rekruterów. Migracje uruchamiają się przy starcie i nie powielają danych przy kolejnych.
- **NFR-4. Konteneryzacja:** jeden `docker-compose.yml` uruchamia nowe API (port 3000), PostgreSQL i Legacy API (port 4040). Dane PostgreSQL przetrwają restart kontenerów. Nowe API czeka na gotowość bazy, ale nie wymaga działającego Legacy API.
- **NFR-5. Konfiguracja:** adres bazy, adres i klucz Legacy API, klucz nowego API, port, harmonogram CRON i limit żądań pochodzą ze zmiennych środowiskowych. Repozytorium zawiera `.env.example`.
- **NFR-6. Wyłączenie Legacy:** integracja jest wydzielona tak, aby można ją było usunąć bez zmian w logice dodawania i przeglądania kandydatów.

## 8. Testy

Testy integracyjne działają przez HTTP na prawdziwym PostgreSQL uruchamianym przez Testcontainers. Legacy API jest zastąpione sterowaną atrapą, bo jego losowe błędy dawałyby niestabilne wyniki. `npm test` wymaga jedynie działającego Dockera.

## 9. Kryteria akceptacji

Każde kryterium AC-1–AC-16 ma co najmniej jeden test automatyczny.

**Dodawanie**

- **AC-1** Poprawne dane z dwiema ofertami: `201`, kandydat i oba powiązania zapisane, `status` to `new`.
- **AC-2** Brak dowolnego wymaganego pola lub pusta lista ofert: `400` ze wskazaniem pola, brak zapisu i brak wywołania Legacy API.
- **AC-3** Jedna z podanych ofert nie istnieje: `400`, brak zapisu.
- **AC-4** Ten sam e-mail zapisany inną wielkością liter: `409`.
- **AC-5** Dwa równoczesne żądania z tym samym e-mailem: jedno `201`, drugie `409`.

**Synchronizacja**

- **AC-6** Legacy API zwraca `201`: `legacySyncStatus` to `synced`, a wysłano dokładnie trzy pola i klucz.
- **AC-7** Legacy API zwraca `409`: odpowiedź `201`, stan `synced`.
- **AC-8** Legacy API zwraca `504` lub przekracza limit czasu: odpowiedź `201`, stan `pending`; po udanym ponowieniu `synced`.
- **AC-9** Legacy API zwraca `400` lub `403`: odpowiedź `201`, stan `failed`, brak szybkich ponowień.
- **AC-10** Dziesięć nieudanych prób: stan `failed`, brak kolejnej próby do czasu przebiegu zadania cogodzinnego.
- **AC-11** Restart nowego API z kandydatem w stanie `pending`: wysyłka zostaje wznowiona.
- **AC-12** Przebieg zadania cogodzinnego przy działającym Legacy API: kandydat w stanie `failed` po wyczerpaniu prób lub po `403` przechodzi w `synced`. Gdy Legacy API nadal nie działa, zostaje w `failed` i jest ponawiany w następnym przebiegu.
- **AC-13** Kandydat odrzucony przez Legacy API z kodem `400` nie jest wysyłany przez zadanie cogodzinne.

**Przeglądanie i dostęp**

- **AC-14** 1000 kandydatów jednej oferty: przejście wszystkich stron zwraca każdego dokładnie raz, a `total` wynosi 1000.
- **AC-15** Filtr po ofercie zwraca tylko jej kandydatów. Niepoprawne `page` lub `limit` daje `400`.
- **AC-16** Żądanie bez klucza lub z błędnym kluczem: `401`.

**Uruchomienie (sprawdzane ręcznie)**

- **AC-17** Po sklonowaniu repozytorium i skopiowaniu `.env.example` do `.env` polecenie `docker compose up` uruchamia całość, a `/docs` pozwala dodać kandydata.
- **AC-18** Katalog `legacy-api/` nie ma żadnych zmian względem kodu początkowego.

## 10. Ryzyka i ograniczenia

| Ryzyko | Skutek | Postępowanie |
|---|---|---|
| Awaria Legacy API dłuższa niż około 3 h | Kandydaci przechodzą w `failed` | Zadanie cogodzinne wyśle ich w pierwszym przebiegu po przywróceniu Legacy API |
| Błędny klucz do Legacy API | Każdy nowy kandydat od razu dostaje `failed` | Jak wyżej, po poprawieniu klucza |
| Trwałe odrzucenie danych przez Legacy API (`400`) | Kandydat zostaje w `failed` | Mało prawdopodobne, bo nowe API sprawdza te same pola co najmniej tak samo ściśle; wymaga ręcznej analizy na podstawie logów |
| `409` z Legacy API uznawane za sukces | Imię i nazwisko mogą się różnić między systemami | Świadomie zaakceptowane; Legacy API nie pozwala tego sprawdzić |
| Legacy API rozróżnia wielkość liter w e-mailach | Osoba zapisana tam wcześniej jako `Jan@…` może zostać zdublowana jako `jan@…` | Zaakceptowane; Legacy API nie może być zmieniane |
| Dostarczone Legacy API trzyma dane w pamięci | Po jego restarcie kandydaci oznaczeni `synced` znikają ze starego systemu | Poza kontrolą nowego API |
| Nowi kandydaci dodani podczas przeglądania | Element może się powtórzyć na następnej stronie | Zaakceptowane przy stronicowaniu numerami stron |

## 11. Podjęte decyzje

| Obszar | Decyzja |
|---|---|
| Cel PRD | Zakres zadania rekrutacyjnego |
| Awaria Legacy API | Zapis lokalny i synchronizacja w tle |
| Pierwsza próba wysyłki | W trakcie żądania |
| `409` z Legacy API | Traktowane jako zsynchronizowane |
| Ponawianie | Do 10 szybkich prób, potem `failed` i zadanie CRON co godzinę; `400` bez ponawiania |
| Widoczność synchronizacji | Przy dodawaniu i na liście |
| Przeglądanie | Numery stron i filtr po ofercie |
| Pola wymagane | Imię, nazwisko, e-mail, telefon, data zgody, minimum jedna oferta |
| Status początkowy | Opcjonalny, domyślnie `new` |
| Baza danych | PostgreSQL |
| Testy | Testcontainers |
| Dodatki | Docker, klucz API, Swagger, limit żądań, `GET /health` |

## 12. Do potwierdzenia

Założenia oznaczone **[Z]**, zwłaszcza odstępy ponowień. Reguły z sekcji 4 i nazwy statusów zatwierdzono 2026-12-16, a limit czasu, odstępy ponowień, harmonogram CRON, stronicowanie i publiczny Swagger przed etapem 5, a limit żądań przed etapem 9.
