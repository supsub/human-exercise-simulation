#!/usr/bin/env bash
# Kopia zapasowa bazy Supabase (workflow .github/workflows/backup.yml; opis i odtwarzanie: tools/backup/README.md).
#   DB_URL        – adres bazy (Supabase: Connect → Session pooler; GitHub nie ma IPv6, adres bezpośredni nie działa)
#   AGE_RECIPIENTS – klucze publiczne age (age1…, oddzielone spacjami); kopię odszyfruje każdy z pasujących kluczy prywatnych
#   VERIFY_URL    – pusty Postgres do szybkiej próby wczytania zrzutu przed szyfrowaniem (pełną próbę z zaszyfrowanej
#                   kopii robi potem verify.sh); bez niego kopia nie powstaje
# Wynik: <katalog>/backup-<data>.tar.age (data.dump – pg_dump -Fc, public-schema.sql, manifest.json)
set -euo pipefail
: "${DB_URL:?brak DB_URL}" "${AGE_RECIPIENTS:?brak AGE_RECIPIENTS}" "${VERIFY_URL:?brak VERIFY_URL}"
[[ -n ${AGE_RECIPIENTS// } ]] || { echo "✘ AGE_RECIPIENTS: brak kluczy" >&2; exit 1; }
for r in $AGE_RECIPIENTS; do [[ $r == age1* ]] || { echo "✘ AGE_RECIPIENTS: „${r:0:20}…” to nie klucz publiczny age (age1…)" >&2; exit 1; }; done
out=${1:-backup}; mkdir -p "$out"
# konta (bez nich user_data nie wróci – klucz obcy do auth.users; identities: logowanie przez Google) i plany
TABLES=(auth.users auth.identities public.user_data)
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
stamp=$(date -u +%Y-%m-%dT%H%MZ)
q() { psql "$1" -XqtA -v ON_ERROR_STOP=1 -c "$2"; }
counts() { for t in "${TABLES[@]}"; do q "$1" "select count(*) from $t"; done; }

before=($(counts "$DB_URL"))
pg_dump "$DB_URL" -Fc --no-owner --no-privileges "${TABLES[@]/#/--table=}" -f "$work/data.dump"
after=($(counts "$DB_URL"))
pg_dump "$DB_URL" --schema-only --schema=public --no-owner --no-privileges -f "$work/public-schema.sql"

# próba odtworzenia: tabele i dane do świeżej bazy (bez indeksów, polityk i wyzwalaczy – zależą od reszty Supabase)
db=backup_check
psql "$VERIFY_URL" -XqtA -v ON_ERROR_STOP=1 -c "set client_min_messages = warning" -c "drop database if exists $db"; q "$VERIFY_URL" "create database $db" >/dev/null
check=$(sed -E "s#/[^/?]*([?].*)?\$#/$db\\1#" <<<"$VERIFY_URL")
psql "$check" -Xq -v ON_ERROR_STOP=1 <<'SQL'
create schema auth;
do $$ begin
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
end $$;
create function auth.uid() returns uuid language sql stable as 'select null::uuid';
SQL
pg_restore --no-owner --no-privileges --exit-on-error --section=pre-data --section=data -d "$check" "$work/data.dump"
rows=(); i=0
for t in "${TABLES[@]}"; do
  n=$(q "$check" "select count(*) from $t"); lo=${before[i]} hi=${after[i]}; ((lo > hi)) && { lo=${after[i]}; hi=${before[i]}; }
  ((n >= lo && n <= hi)) || { echo "✘ $t: w kopii $n wierszy, w bazie $lo–$hi" >&2; exit 1; }
  ((n > 0)) || [[ $t == auth.identities ]] || [[ ${ALLOW_EMPTY:-} ]] || { echo "✘ $t: pusta tabela – to nie wygląda na prawdziwą bazę" >&2; exit 1; }
  rows+=("\"$t\":$n"); echo "✔ $t: $n"; i=$((i + 1))
done
q "$VERIFY_URL" "drop database $db" >/dev/null

server=$(q "$DB_URL" "show server_version")
printf '{"created":"%s","server":"%s","pg_dump":"%s","rows":{%s}}\n' "$stamp" "$server" "$(pg_dump --version | awk '{print $3}')" "$(IFS=,; echo "${rows[*]}")" > "$work/manifest.json"
tar -C "$work" -cf - data.dump public-schema.sql manifest.json | age $(printf -- "-r %s " $AGE_RECIPIENTS) -o "$out/backup-$stamp.tar.age"
echo "✔ $out/backup-$stamp.tar.age ($(du -h "$out/backup-$stamp.tar.age" | cut -f1))"
