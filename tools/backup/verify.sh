#!/usr/bin/env bash
# Próba odtworzenia zapisanej kopii – tak jak po awarii (workflow .github/workflows/backup.yml; opis: tools/backup/README.md).
#   tools/backup/verify.sh <klucz-age.txt> <backup-….tar.age> <adres pustego Postgresa>
# Odszyfrowuje kopię, w świeżej bazie stawia tabele kont z kopii (w Supabase są gotowe) i migracje z supabase/migrations
# (z wyzwalaczami i strażnikiem formatu, jak na produkcji), potem wczytuje dane skryptem restore.sh – tym samym, którego
# używa się po awarii – i porównuje liczby wierszy z manifestem kopii.
# CHECK_EMAIL (opcjonalnie; w CI sekret BACKUP_CHECK_EMAIL – repo jest publiczne): konto kontrolne, które po odtworzeniu
# musi mieć logowanie, plan i historię treningów. Wypisujemy tylko liczby, nigdy adres.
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
if [[ ${CHECK_EMAIL:-} ]]; then
  # konto → logowania, plany, treningi w planach, treningi w historii (dzień z choć jedną zrobioną serią), ostatni trening
  r=$(psql "$check" -XqtA -F'|' -v ON_ERROR_STOP=1 -v email="$CHECK_EMAIL" <<'SQL'
select (select string_agg(distinct i.provider, ',') from auth.identities i where i.user_id = u.id),
  coalesce(jsonb_array_length(d.data->'plans'), 0), coalesce(jsonb_array_length(d.data->'workouts'), 0),
  (select count(*) from jsonb_array_elements(coalesce(d.data->'sessions', '[]')) s
    where exists (select from jsonb_array_elements(coalesce(s->'items', '[]')) it, jsonb_array_elements(coalesce(it->'sets', '[]')) x where (x->>'done')::boolean)),
  (select max(s->>'date') from jsonb_array_elements(coalesce(d.data->'sessions', '[]')) s where (s->>'finished')::boolean)
from auth.users u left join public.user_data d on d.user_id = u.id where lower(u.email) = lower(:'email')
SQL
)
  IFS='|' read -r prov plans workouts hist last <<<"$r"
  [[ $r ]] || { echo "✘ konto kontrolne: brak konta w kopii" >&2; exit 1; }
  [[ $prov ]] || { echo "✘ konto kontrolne: brak danych logowania (auth.identities)" >&2; exit 1; }
  ((plans > 0 && workouts > 0)) || { echo "✘ konto kontrolne: brak planu (plany: $plans, treningi w planach: $workouts)" >&2; exit 1; }
  ((hist > 0)) || { echo "✘ konto kontrolne: pusta historia treningów" >&2; exit 1; }
  echo "✔ konto kontrolne: logowanie $prov, plany: $plans, treningi w planach: $workouts, treningi w historii: $hist (ostatni zakończony: ${last:-–})"
fi
psql "$url" -XqtA -v ON_ERROR_STOP=1 -c "drop database $db"
echo "✔ kopia odszyfrowana i odtworzona: $(basename "$file")"
