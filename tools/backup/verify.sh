#!/usr/bin/env bash
# Próba odtworzenia zapisanej kopii – tak jak po awarii (workflow .github/workflows/backup.yml; opis: tools/backup/README.md).
#   tools/backup/verify.sh <klucz-age.txt> <backup-….tar.age> <adres pustego Postgresa>
# Odszyfrowuje kopię, w świeżej bazie stawia tabele kont z kopii (w Supabase są gotowe) i migracje z supabase/migrations
# (z wyzwalaczami i strażnikiem formatu, jak na produkcji), potem wczytuje dane skryptem restore.sh – tym samym, którego
# używa się po awarii – i porównuje liczby wierszy z manifestem kopii.
# CHECK_EMAIL (opcjonalnie; w CI sekret BACKUP_CHECK_EMAIL – repo jest publiczne): konto kontrolne, które po odtworzeniu
# musi mieć logowanie, plan i historię treningów (check-account.sh). Wypisujemy tylko liczby, nigdy adres.
set -euo pipefail
[[ $# -eq 3 ]] || { sed -n 2,3p "$0"; exit 2; }
key=$1 file=$2 url=$3 here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
age -d -i "$key" "$file" | tar -C "$work" -xf - data.dump
db=restore_check
psql "$url" -XqtA -v ON_ERROR_STOP=1 -c "set client_min_messages = warning" -c "drop database if exists $db" -c "create database $db"
check=$(sed -E "s#/[^/?]*([?].*)?\$#/$db\\1#" <<<"$url")
# to, co w Supabase daje platforma: role, schemat auth z auth.uid(), publikacja realtime
psql "$check" -Xq -v ON_ERROR_STOP=1 <<'SQL'
set client_min_messages = error;
do $$ begin
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as 'select null::uuid';
create publication supabase_realtime;
SQL
pg_restore --no-owner --no-privileges --exit-on-error --section=pre-data --schema=auth -d "$check" "$work/data.dump"
# z części post-data tylko klucze główne/unikalne i obce tabel kont (migracje się do nich odwołują); bez wyzwalaczy Supabase
pg_restore -l "$work/data.dump" | grep -E '^[0-9]+; [0-9]+ [0-9]+ (FK )?CONSTRAINT auth ' > "$work/auth-keys.list"
pg_restore --no-owner --no-privileges --exit-on-error -L "$work/auth-keys.list" -d "$check" "$work/data.dump"
for f in "$here"/../../supabase/migrations/*.sql; do PGOPTIONS='-c client_min_messages=error' psql "$check" -Xq -v ON_ERROR_STOP=1 -f "$f"; done
"$here/restore.sh" "$key" "$file" "$check" --yes
[[ ${CHECK_EMAIL:-} ]] && "$here/check-account.sh" "$check"
# KEEP_DB (ćwiczenie awarii, drill.sh): zostaw odtworzoną bazę restore_check do porównania z produkcją
[[ ${KEEP_DB:-} ]] || psql "$url" -XqtA -v ON_ERROR_STOP=1 -c "drop database $db"
echo "✔ kopia odszyfrowana i odtworzona: $(basename "$file")"
