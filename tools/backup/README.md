# Kopie zapasowe bazy

Darmowy plan Supabase nie robi kopii, więc robi je workflow [`.github/workflows/backup.yml`](../../.github/workflows/backup.yml):
codziennie o 3:23 UTC (i na żądanie: Actions → „Kopia zapasowa bazy” → Run workflow).

1. **Zrzut** (`pg_dump`) tabel `auth.users`, `auth.identities` (konta i logowania – bez nich planów nie da się
   przypisać do użytkowników) i `public.user_data` (plany, treningi, historia), plus schemat `public` dla porządku.
2. **Próba odtworzenia**: zrzut wczytuje się do pustego Postgresa w CI, liczby wierszy muszą się zgadzać z bazą.
   Kopia, która się nie wczytuje, nie jest zapisywana, a workflow kończy się błędem (GitHub wysyła maila).
3. **Szyfrowanie** kluczem publicznym [age](https://age-encryption.org). Klucz prywatny ma tylko właściciel –
   ani GitHub, ani ktoś z dostępem do repo z kopiami ich nie odczyta. Główne repo jest publiczne, więc kopie
   nigdy nie trafiają do niego ani do artefaktów workflowu.
4. **Zapis** w prywatnym repo `supsub/human-exercise-simulation-backups`, w katalogach `RRRR/MM/`.
   Kopie są małe (kilkadziesiąt KB), więc trzymamy wszystkie.

Przy okazji codzienne połączenie z bazą nie pozwala Supabase uśpić projektu po tygodniu bez ruchu.
GitHub wyłącza zaplanowane workflowy w publicznym repo po 60 dniach bez commitów – wtedy przyjdzie mail,
a workflow włącza się jednym kliknięciem w zakładce Actions.

## Ustawienie (jednorazowo)

1. **Klucz age** – na swoim komputerze (`brew install age` / `apt install age`):
   ```sh
   age-keygen -o hes-backup-key.txt
   ```
   Plik `hes-backup-key.txt` to klucz prywatny: schowaj go w menedżerze haseł (bez niego kopie są bezużyteczne).
   Linia `Public key: age1…` to klucz publiczny.
2. **Klucz publiczny** – w repo `human-exercise-simulation`: Settings → Secrets and variables → Actions →
   zakładka **Variables** → `BACKUP_AGE_RECIPIENT` = `age1…`.
3. **Adres bazy** – w Supabase: Connect → **Session pooler** (adres bezpośredni działa tylko przez IPv6, którego
   GitHub nie ma), z wpisanym hasłem bazy: `postgresql://postgres.<ref>:<hasło>@aws-0-<region>.pooler.supabase.com:5432/postgres`.
   W GitHub: zakładka **Secrets** → `SUPABASE_DB_URL`.
4. **Token do repo z kopiami** – GitHub → Settings → Developer settings → Fine-grained tokens → Generate:
   Repository access: *Only select repositories* → `human-exercise-simulation-backups`;
   Permissions → Repository → **Contents: Read and write**. Sekret `BACKUP_REPO_TOKEN`.
   Token wygasa (najdłużej rok, jeśli nie wybierzesz „No expiration”) – wtedy workflow zgłosi błąd i trzeba go odnowić.
5. Actions → „Kopia zapasowa bazy” → **Run workflow** i sprawdź, czy w repo z kopiami pojawił się plik.

## Odtworzenie

Potrzebne: `age` i `pg_restore`/`psql` w wersji co najmniej takiej jak baza (manifest kopii mówi jakiej).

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
