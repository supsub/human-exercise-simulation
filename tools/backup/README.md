# Kopie zapasowe bazy

Darmowy plan Supabase nie robi kopii, więc robi je workflow [`.github/workflows/backup.yml`](../../.github/workflows/backup.yml):
codziennie o 3:23 UTC (i na żądanie: Actions → „Kopia zapasowa bazy” → Run workflow).

1. **Zrzut** (`pg_dump`) tabel `auth.users`, `auth.identities` (konta i logowania – bez nich planów nie da się
   przypisać do użytkowników) i `public.user_data` (plany, treningi, historia), plus schemat `public` dla porządku.
2. **Szyfrowanie** kluczem [age](https://age-encryption.org) (`backup.sh`). Klucz prywatny jest w sekretach GitHuba.
   Główne repo jest publiczne, więc kopie nigdy nie trafiają do niego ani do artefaktów workflowu.
3. **Próba odtworzenia jak po awarii** (`verify.sh`): CI odszyfrowuje zaszyfrowany plik kluczem z sekretów, w pustym
   Postgresie stawia tabele kont i migracje z `supabase/migrations` (z wyzwalaczami, jak na produkcji), wczytuje dane
   skryptem `restore.sh` – tym samym, którego używa się po awarii – i porównuje liczby wierszy z manifestem kopii.
   Jeśli ustawiony jest sekret `BACKUP_CHECK_EMAIL`, sprawdza też, że to konto wróciło z logowaniem, planem i historią.
   Kopia, która się nie odszyfrowuje lub nie wczytuje, nie jest zapisywana, a workflow kończy się błędem (GitHub wysyła maila).
4. **Zapis** w prywatnym repo `supsub/human-exercise-simulation-backups`, w katalogach `RRRR/MM/`; na koniec CI pobiera
   plik z repo i sprawdza, że to bajt w bajt ten sprawdzony. Kopie są małe (kilkadziesiąt KB), więc trzymamy wszystkie.

Przy okazji codzienne połączenie z bazą nie pozwala Supabase uśpić projektu po tygodniu bez ruchu.
GitHub wyłącza zaplanowane workflowy w publicznym repo po 60 dniach bez commitów – wtedy przyjdzie mail,
a workflow włącza się jednym kliknięciem w zakładce Actions.

## Ustawienie (jednorazowo)

1. **Klucz age** – na swoim komputerze (`brew install age`; klucze postkwantowe `age-keygen -pq` wymagają age ≥ 1.3 – CI używa 1.4):
   ```sh
   age-keygen -o hes-backup-key.txt
   ```
   Całą zawartość pliku (linia `AGE-SECRET-KEY-…`) wpisz w repo `human-exercise-simulation`: Settings → Secrets and
   variables → Actions → **Secrets** → `BACKUP_AGE_KEY`. Plik zachowaj też u siebie (np. w menedżerze haseł) –
   GitHub nie pokaże już sekretu, a bez klucza kopie są bezużyteczne.
2. *(opcjonalnie)* **Drugi klucz tylko poza GitHubem** – jeśli chcesz móc odszyfrować kopie także wtedy, gdy klucz
   z sekretów przepadnie: osobny `age-keygen`, jego klucz publiczny (`age1…`) jako zmienna (**Variables**)
   `BACKUP_AGE_RECIPIENT`. Kopie szyfrują się wtedy dla obu kluczy.
3. **Adres bazy** – w Supabase: Connect → **Session pooler** (adres bezpośredni działa tylko przez IPv6, którego
   GitHub nie ma), z wpisanym hasłem bazy: `postgresql://postgres.<ref>:<hasło>@aws-0-<region>.pooler.supabase.com:5432/postgres`.
   W GitHub: zakładka **Secrets** → `SUPABASE_DB_URL`.
4. **Token do repo z kopiami** – GitHub → Settings → Developer settings → Fine-grained tokens → Generate:
   Repository access: *Only select repositories* → `human-exercise-simulation-backups`;
   Permissions → Repository → **Contents: Read and write**. Sekret `BACKUP_REPO_TOKEN`.
   Token wygasa (najdłużej rok, jeśli nie wybierzesz „No expiration”) – wtedy workflow zgłosi błąd i trzeba go odnowić.
5. *(opcjonalnie)* **Konto kontrolne** – sekret `BACKUP_CHECK_EMAIL` z adresem konta, które po odtworzeniu musi mieć
   logowanie, plan i historię treningów (z choć jedną zrobioną serią). Potwierdza, że wraca prawdziwe konto z produkcji.
   W logach są tylko liczby, adres jest maskowany (repo jest publiczne).
6. Actions → „Kopia zapasowa bazy” → **Run workflow** i sprawdź, czy w repo z kopiami pojawił się plik.

## Odtworzenie

Potrzebne: `age` (dla klucza postkwantowego ≥ 1.3) i `pg_restore`/`psql` w wersji co najmniej takiej jak baza (manifest kopii mówi jakiej).

1. Baza docelowa **bez danych**: nowy projekt Supabase (włącz to samo logowanie, np. Google) albo ten sam po
   wyczyszczeniu. Zastosuj migracje: `supabase link --project-ref <ref> && supabase db push`.
2. Podgląd – co jest w kopii:
   ```sh
   tools/backup/restore.sh hes-backup-key.txt 2026/12/backup-2026-12-15T0323Z.tar.age "<adres Session pooler>"
   ```
3. Wczytanie (konta → logowania → plany, z porównaniem liczby wierszy z kopią):
   ```sh
   tools/backup/restore.sh hes-backup-key.txt 2026/12/backup-2026-12-15T0323Z.tar.age "<adres Session pooler>" --yes
   ```
   Skrypt odmówi, jeśli w bazie są już konta lub plany (nie miesza kopii z bieżącymi danymi).
4. Nowy projekt: podmień `url` i `key` (klucz publishable) w `PROD` w `src/config.js`.

Użytkownicy logują się jak wcześniej (te same identyfikatory kont). `updated_at` w `user_data` ustawia się na czas
odtworzenia – to tylko znacznik synchronizacji między urządzeniami.

Odzyskanie danych jednej osoby (np. przypadkowo usunięty plan) bez ruszania reszty: odszyfruj kopię
(`age -d -i hes-backup-key.txt plik.tar.age | tar -xf -`), wczytaj `data.dump` do lokalnego Postgresa i skopiuj
jej wiersz `user_data`.

## Ćwiczenie awarii na produkcji

Workflow [`.github/workflows/disaster-drill.yml`](../../.github/workflows/disaster-drill.yml) („Ćwiczenie awarii produkcji”,
tylko ręcznie) sprawdza, że kopia naprawdę stawia produkcję z powrotem – nie w pustym Postgresie w CI, tylko na prawdziwym
Supabase, z jego uprawnieniami, rolami, wyzwalaczami i realtime. Robi świeżą kopię (`backup.yml`), pobiera ją z repo
z kopiami i uruchamia [`drill.sh`](drill.sh):

1. Kopia trafia do pustego Postgresa (`verify.sh`) i musi mieć **ten sam odcisk danych co produkcja** (liczba wierszy
   i suma kontrolna całej treści kont, logowań i planów; bez `updated_at`). Inny odcisk (np. zmiana po zrzucie) = nic
   nie jest usuwane.
2. **proba** – usunięcie kont i tabeli `user_data`, migracje, wczytanie kopii i porównanie danych i reguł w jednej
   transakcji zakończonej `ROLLBACK`. Sprawdza, czy rola z `SUPABASE_DB_URL` ma potrzebne uprawnienia. Produkcja bez zmian.
3. **awaria** (trzeba wpisać `USUŃ PRODUKCJĘ`) – naprawdę:
   - **przerwa techniczna**: flaga w `public.app_status` – otwartą aplikację od razu zasłania ekran „Przerwa techniczna”
     (nic się nie klika ani nie loguje), a baza nie pozwala założyć konta (wyzwalacz `signup_guard` na `auth.users`;
     bez niego logowanie w przerwie zakłada nowe, puste konto i odtworzenie odmawia wczytania kopii);
   - blokada zapisu z aplikacji (`revoke insert, update, delete … from authenticated`) – otwarta aplikacja pokaże
     „Brak połączenia” i wyśle zmiany później, zamiast zapisać swoje dane do pustej bazy;
   - `drop table public.user_data; delete from auth.users;` (konta zabierają kaskadowo logowania i sesje);
   - *(opcjonalnie)* **pauza** 3–15 min przed odtworzeniem – żeby obejrzeć aplikację w trakcie przerwy;
   - odtworzenie jak po awarii: migracje z `supabase/migrations`, potem `restore.sh … --yes`;
   - sprawdzenie: odcisk danych przed = po, reguły RLS, uprawnienia, wyzwalacze i realtime jak przed awarią, każde
     konto widzi tylko swój wiersz, konto kontrolne (`BACKUP_CHECK_EMAIL`) ma plan i historię, API z kluczem
     publishable bez logowania nie zwraca danych; zdjęcie blokady i przerwy, czas od awarii do odtworzenia w podsumowaniu.
   - Potem zaloguj się w aplikacji od nowa (sesji nie ma w kopii) i sprawdź plany i historię.

Jeśli coś pójdzie nie tak po usunięciu danych, podsumowanie przebiegu mówi, w jakim stanie jest produkcja, i podaje
polecenia do ręcznego odtworzenia (sekcja „Odtworzenie” wyżej); kopia leży w repo z kopiami.

**Ustawienie (jednorazowo):** Settings → Environments → **New environment** `cwiczenie-awarii` → *Required reviewers*:
właściciel projektu. Bez tego job z dostępem do bazy nie czeka na zatwierdzenie (zostaje tylko wpisane potwierdzenie).
Sekrety są te same co dla kopii. Najpierw zawsze tryb **proba**.

Ćwiczenie nie obejmuje utraty całego projektu Supabase (nowy projekt, konfiguracja logowania Google, adres w `src/config.js`).
