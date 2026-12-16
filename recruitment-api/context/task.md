# Zadanie rekrutacyjne: nowy system rekrutacyjny (moduł Candidate)

Źródło: `context/task.pdf`

## 1. Kontekst

Dotychczasowy proces rekrutacyjny opiera się na systemie napisanym 25 lat temu przez praktykantów. Działa on w archaicznej technologii, ma szczątkową dokumentację i często się zawiesza, dlatego dział rekrutacji potrzebuje nowego systemu.

Pracę należy rozpocząć od **modułu kandydatów**. Nowy system musi **tymczasowo zachować kompatybilność danych ze starym**, aż do jego całkowitego wyłączenia.

## 2. Moduł: Candidate (Kandydat)

Moduł ma umożliwić pracownikom działu rekrutacji **dodawanie** i **przeglądanie** kandydatów.

### Dane kandydata

- Imię
- Nazwisko
- Adres e-mail (**musi być unikalny**)
- Numer telefonu
- Lata doświadczenia
- Dodatkowe notatki rekrutera
- Status rekrutacji: `nowy`, `w trakcie rozmów`, `zaakceptowany`, `odrzucony`
- Data wyrażenia zgody na udział w rekrutacji

### Wymagania projektowe

1. **Dodawanie kandydata**
   - Przy tworzeniu kandydata w nowym API wymagane jest automatyczne powiązanie go z jedną lub wieloma ofertami pracy. Kandydat musi mieć przypisaną **minimum jedną ofertę** (docelowo może ich mieć wiele) oraz zawierać wszystkie wymagane dane.
   - Tworząc nowego kandydata, należy **równocześnie utworzyć go w starym systemie** (Legacy API).
2. **Przeglądanie kandydatów**
   - Na jedno stanowisko może przypadać nawet 1000 kandydatów. Wymaganiem biznesowym jest **paginacja**.
3. **Testy** powinny pokrywać scenariusz dodawania kandydata.
4. W projekcie użyto frameworka **Express.js**, ale można użyć innej biblioteki lub narzędzia.
5. Kod początkowy jest na GitHubie: <https://github.com/masterborn/masterborn-backend-recruitment-task>. Należy go sklonować i udostępnić rozwiązanie we własnym repozytorium.

### Nice to have

1. Konteneryzacja nowej aplikacji za pomocą **Dockera** (w przyszłości nowe API ma być wdrożone do chmury).

## 3. Pojęcia

| Pojęcie | Znaczenie |
|---|---|
| Nowe API | Projekt z nową aplikacją, która ma zawierać funkcjonalności z treści zadania. |
| Legacy API | Projekt ze starą wersją aplikacji. **Nie należy go modyfikować.** Trzeba jedynie zachować z nim kompatybilność przy tworzeniu kandydata. Dokumentacja znajduje się w README w podkatalogu projektu. |
| Oferta pracy | Model danych reprezentujący ogłoszenia o pracę, w tabeli `JobOffer` w bazie danych nowego API. |

> Uwaga: w PDF-ie numery przypisów (2) i (3) są zamienione (w treści (2) stoi przy ofertach pracy, a w objaśnieniach przy Legacy API). Powyżej pojęcia przypisano według ich znaczenia.
