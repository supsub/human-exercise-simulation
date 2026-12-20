#!/usr/bin/env bash
# Konto kontrolne po odtworzeniu: logowanie, plan i historia treningów (używają verify.sh i drill.sh).
#   CHECK_EMAIL=… tools/backup/check-account.sh <adres-bazy>
# Repo jest publiczne: wypisujemy tylko liczby, nigdy adres (w CI to sekret BACKUP_CHECK_EMAIL, maskowany w logach).
set -euo pipefail
[[ $# -eq 1 && ${CHECK_EMAIL:-} ]] || { sed -n 2,3p "$0"; exit 2; }
# konto → logowania, plany, treningi w planach, treningi w historii (dzień z choć jedną zrobioną serią), ostatni trening
r=$(psql "$1" -XqtA -F'|' -v ON_ERROR_STOP=1 -v email="$CHECK_EMAIL" <<'SQL'
select (select string_agg(distinct i.provider, ',') from auth.identities i where i.user_id = u.id),
  coalesce(jsonb_array_length(d.data->'plans'), 0), coalesce(jsonb_array_length(d.data->'workouts'), 0),
  (select count(*) from jsonb_array_elements(coalesce(d.data->'sessions', '[]')) s
    where exists (select from jsonb_array_elements(coalesce(s->'items', '[]')) it, jsonb_array_elements(coalesce(it->'sets', '[]')) x where (x->>'done')::boolean)),
  (select max(s->>'date') from jsonb_array_elements(coalesce(d.data->'sessions', '[]')) s where (s->>'finished')::boolean)
from auth.users u left join public.user_data d on d.user_id = u.id where lower(u.email) = lower(:'email')
SQL
)
IFS='|' read -r prov plans workouts hist last <<<"$r"
[[ $r ]] || { echo "✘ konto kontrolne: brak konta" >&2; exit 1; }
[[ $prov ]] || { echo "✘ konto kontrolne: brak danych logowania (auth.identities)" >&2; exit 1; }
((plans > 0 && workouts > 0)) || { echo "✘ konto kontrolne: brak planu (plany: $plans, treningi w planach: $workouts)" >&2; exit 1; }
((hist > 0)) || { echo "✘ konto kontrolne: pusta historia treningów" >&2; exit 1; }
echo "✔ konto kontrolne: logowanie $prov, plany: $plans, treningi w planach: $workouts, treningi w historii: $hist (ostatni zakończony: ${last:-–})"
