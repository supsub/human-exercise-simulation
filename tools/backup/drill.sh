#!/usr/bin/env bash
# Ćwiczenie awarii na produkcji (workflow .github/workflows/disaster-drill.yml; opis: tools/backup/README.md).
#   tools/backup/drill.sh <proba|awaria> <klucz-age.txt> <backup-….tar.age> <adres pustego Postgresa>
#   DB_URL       – produkcja (Session pooler)
#   CONFIRM      – dla trybu awaria musi być dokładnie „USUŃ PRODUKCJĘ”
#   CHECK_EMAIL  – (opcjonalnie) konto kontrolne, które po odtworzeniu musi mieć logowanie, plan i historię
#   API_URL, API_KEY – (opcjonalnie) adres Supabase i klucz publishable: sprawdzenie, że bez logowania nic nie widać
#   PAUSE_MIN    – (awaria, opcjonalnie) ile minut czekać po awarii przed odtworzeniem – na obejrzenie aplikacji w przerwie
#
# proba  – zniszczenie i odtworzenie w JEDNEJ transakcji zakończonej ROLLBACK: sprawdza uprawnienia na produkcji
#          (usunięcie kont, usunięcie tabeli, migracje, wczytanie danych) i zgodność danych; produkcja zostaje bez zmian.
# awaria – naprawdę: przerwa techniczna w aplikacji (app_status) i blokada zapisu → usunięcie kont i tabeli user_data → migracje z supabase/migrations →
#          restore.sh (to samo, co po prawdziwej awarii) → porównanie z produkcją sprzed awarii → zdjęcie blokady i przerwy.
# Kopia musi być dokładnie tym, co jest na produkcji (odcisk danych) – inaczej nic nie jest niszczone.
set -euo pipefail
[[ $# -eq 4 ]] || { sed -n 2,7p "$0"; exit 2; }
mode=$1 key=$2 file=$3 url=$4 here=$(cd "$(dirname "$0")" && pwd)
: "${DB_URL:?brak DB_URL}"
[[ $mode == proba || $mode == awaria ]] || { echo "✘ tryb: proba albo awaria" >&2; exit 2; }
[[ $mode == proba || ${CONFIRM:-} == "USUŃ PRODUKCJĘ" ]] || { echo "✘ tryb awaria wymaga CONFIRM=\"USUŃ PRODUKCJĘ\"" >&2; exit 2; }
export PGTZ=UTC   # odcisk danych zawiera daty – zawsze w tej samej strefie
TABLES=(auth.users auth.identities public.user_data)
MIGRATIONS=("$here"/../../supabase/migrations/*.sql)
work=$(mktemp -d)
q() { psql "$1" -XqtA -v ON_ERROR_STOP=1 -c "$2"; }
say() { echo "$*"; [[ ${GITHUB_STEP_SUMMARY:-} ]] && echo "$*" >> "$GITHUB_STEP_SUMMARY"; return 0; }

# Odcisk danych: liczba wierszy i suma kontrolna całej treści każdej tabeli (user_data bez updated_at – ustawia go
# wyzwalacz przy wczytaniu). Odcisk ustawień: reguły RLS, uprawnienia, wyzwalacze, realtime tabeli user_data.
FP_DATA="select string_agg(x, ' ' order by x) from (
  select 'auth.users:' || count(*) || ':' || coalesce(md5(string_agg(j, '|' order by j)), '-') x from (select to_jsonb(t)::text j from auth.users t) s
  union all select 'auth.identities:' || count(*) || ':' || coalesce(md5(string_agg(j, '|' order by j)), '-') from (select to_jsonb(t)::text j from auth.identities t) s
  union all select 'public.user_data:' || count(*) || ':' || coalesce(md5(string_agg(j, '|' order by j)), '-') from (select (to_jsonb(t) - 'updated_at')::text j from public.user_data t) s) f"
FP_SCHEMA="select string_agg(x, ' ' order by x) from (
  select 'rls:' || relrowsecurity x from pg_class where oid = 'public.user_data'::regclass
  union all select 'polityki:' || md5(string_agg(policyname || cmd || array_to_string(roles, ',') || coalesce(qual, '') || coalesce(with_check, ''), '|' order by policyname)) from pg_policies where schemaname = 'public' and tablename = 'user_data'
  union all select 'uprawnienia:' || md5(string_agg(grantee || ':' || privilege_type, ',' order by grantee, privilege_type)) from information_schema.role_table_grants where table_schema = 'public' and table_name = 'user_data'
  union all select 'wyzwalacze:' || string_agg(tgname, ',' order by tgname) from pg_trigger where tgrelid = 'public.user_data'::regclass and not tgisinternal
  union all select 'realtime:' || count(*) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_data') f"
LOCK="revoke insert, update, delete on table public.user_data from authenticated"
UNLOCK="grant insert, update, delete on table public.user_data to authenticated"
maint() { q "$DB_URL" "update public.app_status set maintenance = $1, updated_at = now() where id = 1" >/dev/null; }   # baner w aplikacji
DESTROY="drop table public.user_data; delete from auth.users;"   # konta kaskadowo zabierają logowania i sesje
counts() { sed -E 's/:[0-9a-f-]+( |$)/\1/g; s/ /, /g' <<<"$1"; }   # do logów tylko liczby wierszy

stage=start
finish() {
  code=$?
  rm -rf "$work"
  ((code == 0)) && return
  case $stage in
    start) say "⚠ Przerwane – produkcja nienaruszona (próba działa w transakcji wycofywanej przy błędzie)." ;;
    locked) q "$DB_URL" "$UNLOCK" >/dev/null && maint false && say "⚠ Przerwane przed awarią – produkcja nienaruszona, blokada zapisu i przerwa techniczna zdjęte." ;;
    destroyed) say "🚨 PRODUKCJA BEZ DANYCH (awaria wykonana, odtworzenie nieudane). Zapis z aplikacji nadal zablokowany.
Odtwórz ręcznie (tools/backup/README.md): migracje, jeśli brak tabeli user_data, potem
  tools/backup/restore.sh <klucz> $(basename "$file") \"<adres Session pooler>\" --yes
i zdejmij blokadę i przerwę techniczną: psql \"<adres>\" -c \"$UNLOCK\" -c \"update public.app_status set maintenance = false\"" ;;
    restored) say "⚠ Dane odtworzone, ale sprawdzenie po odtworzeniu nie przeszło – zobacz log. Blokada zapisu: $(q "$DB_URL" "select case when has_table_privilege('authenticated', 'public.user_data', 'insert') then 'zdjęta' else 'NADAL WŁĄCZONA: $UNLOCK' end" 2>/dev/null || echo '?'). Przerwa techniczna w aplikacji nadal włączona – po sprawdzeniu: update public.app_status set maintenance = false" ;;
  esac
}
trap finish EXIT

# 1. Kopia → pusta baza (tak jak po awarii, verify.sh) i jej odcisk
KEEP_DB=1 "$here/verify.sh" "$key" "$file" "$url"
check=$(sed -E "s#/[^/?]*([?].*)?\$#/restore_check\\1#" <<<"$url")
backup_fp=$(q "$check" "$FP_DATA")
q "$url" "drop database restore_check" >/dev/null
echo "kopia: $(counts "$backup_fp")"

# 2. Produkcja przed awarią
schema0=$(q "$DB_URL" "$FP_SCHEMA")
[[ $(q "$DB_URL" "select count(*) from public.app_status where id = 1") == 1 ]] || { echo "✘ brak public.app_status (migracja …_app_status.sql) – aplikacja nie pokaże przerwy" >&2; exit 1; }
[[ $(q "$DB_URL" "select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'signup_guard'") == 1 ]] || { echo "✘ brak blokady zakładania kont w przerwie (migracja …_signup_guard.sql)" >&2; exit 1; }
if [[ $mode == awaria ]]; then
  stage=locked; maint true; q "$DB_URL" "$LOCK" >/dev/null
  say "🛠 przerwa techniczna włączona, zapis z aplikacji zablokowany ($(date -u +%H:%M:%S) UTC)"
fi
prod0=$(q "$DB_URL" "$FP_DATA")
echo "produkcja: $(counts "$prod0")"
[[ $prod0 == "$backup_fp" ]] || { echo "✘ produkcja różni się od kopii (zmiana po zrzucie? logowanie w trakcie?) – nic nie usuwam, uruchom ponownie" >&2; exit 1; }
echo "✔ kopia = produkcja (odcisk danych)"

age -d -i "$key" "$file" | tar -C "$work" -xf - data.dump
if [[ $mode == proba ]]; then
  # 3a. Wszystko w jednej transakcji, na końcu ROLLBACK. Dane wczytuje ten sam pg_restore co restore.sh (jako SQL).
  {
    echo "\\set ON_ERROR_STOP on"
    echo "begin; set local lock_timeout = '10s'; set local client_min_messages = warning;"
    echo "update public.app_status set maintenance = true where id = 1;"
    echo "$DESTROY"
    echo "do \$\$ begin if exists (select from auth.users) or to_regclass('public.user_data') is not null then raise exception 'awaria nieudana'; end if; end \$\$;"
    for f in "${MIGRATIONS[@]}"; do echo "\\i $f"; done
    for t in "${TABLES[@]}"; do
      pg_restore --data-only --no-owner --schema="${t%%.*}" --table="${t#*.}" -f - "$work/data.dump" | grep -v '^SET transaction_timeout'
    done
    echo "select set_config('drill.want', :'want', true), set_config('drill.got', ($FP_DATA), true),"
    echo "  set_config('drill.schema_want', :'schema_want', true), set_config('drill.schema_got', ($FP_SCHEMA), true) \\g /dev/null"
    echo "do \$\$ begin
  if current_setting('drill.got') <> current_setting('drill.want') then raise exception 'dane po odtworzeniu inne niż przed awarią'; end if;
  if current_setting('drill.schema_got') <> current_setting('drill.schema_want') then raise exception 'reguły RLS / uprawnienia / wyzwalacze / realtime inne niż przed awarią: % ≠ %', current_setting('drill.schema_got'), current_setting('drill.schema_want'); end if;
end \$\$;"
    echo "rollback;"
  } > "$work/proba.sql"
  t0=$(date +%s)
  psql "$DB_URL" -Xq -o /dev/null -v want="$prod0" -v schema_want="$schema0" -f "$work/proba.sql"
  [[ $(q "$DB_URL" "$FP_DATA") == "$prod0" ]] || { echo "✘ produkcja zmieniła się w trakcie próby?!" >&2; exit 1; }
  say "✔ próba (ROLLBACK): usunięcie kont i tabeli, migracje i wczytanie kopii działają na produkcji, dane i reguły zgodne ($(( $(date +%s) - t0 )) s). Produkcja bez zmian."
  exit 0
fi

# 3b. Awaria naprawdę
t0=$(date +%s)
stage=destroyed
psql "$DB_URL" -Xq -1 -v ON_ERROR_STOP=1 -c "set local lock_timeout = '10s'" -c "$DESTROY"
[[ $(q "$DB_URL" "select count(*) from auth.users")/$(q "$DB_URL" "select to_regclass('public.user_data') is null") == 0/t ]] || { echo "✘ awaria nieudana" >&2; exit 1; }
say "💥 awaria: konta i tabela user_data usunięte ($(date -u +%H:%M:%S) UTC)"
if ((${PAUSE_MIN:-0} > 0)); then
  say "⏸ ${PAUSE_MIN} min na obejrzenie aplikacji w przerwie technicznej (do $(date -u -d "+${PAUSE_MIN} min" +%H:%M:%S) UTC), potem odtworzenie"
  sleep $((PAUSE_MIN * 60))
fi
tr=$(date +%s)

# 4. Odtworzenie tak jak po awarii: migracje (z blokadą zapisu w tej samej transakcji), potem restore.sh
PGOPTIONS='-c client_min_messages=warning' psql "$DB_URL" -Xq -1 -v ON_ERROR_STOP=1 $(printf -- '-f %s ' "${MIGRATIONS[@]}") -c "$LOCK"
"$here/restore.sh" "$key" "$file" "$DB_URL" --yes
stage=restored
t1=$(date +%s)

# 5. Sprawdzenie
prod1=$(q "$DB_URL" "$FP_DATA")
[[ $prod1 == "$prod0" ]] || { echo "✘ dane po odtworzeniu inne niż przed awarią: $(counts "$prod1")" >&2; exit 1; }
echo "✔ dane identyczne jak przed awarią ($(counts "$prod1"))"
q "$DB_URL" "$UNLOCK" >/dev/null; echo "✔ blokada zapisu zdjęta"
schema1=$(q "$DB_URL" "$FP_SCHEMA")
[[ $schema1 == "$schema0" ]] || { echo "✘ reguły RLS / uprawnienia / wyzwalacze / realtime: przed $schema0, po $schema1" >&2; exit 1; }
echo "✔ reguły RLS, uprawnienia, wyzwalacze i realtime jak przed awarią"
# RLS z punktu widzenia aplikacji: każde konto widzi dokładnie swój wiersz (rola authenticated z jego tokenem)
bad=$(psql "$DB_URL" -XqtA -v ON_ERROR_STOP=1 <<'SQL'
do $$ declare ids uuid[] := array(select user_id from public.user_data); u uuid; n int; mine bool; bad int := 0; begin
  foreach u in array ids loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*), bool_and(user_id = u) into n, mine from public.user_data;
    reset role;
    if n <> 1 or not mine then bad := bad + 1; end if;
  end loop;
  perform set_config('drill.bad', bad::text, false);
end $$;
select current_setting('drill.bad');
SQL
)
[[ $bad == 0 ]] || { echo "✘ RLS: $bad kont widzi nie tylko swój wiersz" >&2; exit 1; }
echo "✔ RLS: każde konto widzi tylko swój wiersz"
[[ ${CHECK_EMAIL:-} ]] && "$here/check-account.sh" "$DB_URL"
if [[ ${API_URL:-} && ${API_KEY:-} ]]; then   # bez logowania (klucz publishable, rola anon) nie widać żadnych danych
  body=$(curl -sS -w '\n%{http_code}' "$API_URL/rest/v1/user_data?select=user_id&limit=1" -H "apikey: $API_KEY")
  [[ ${body##*$'\n'} == 40[13] || ${body%$'\n'*} == '[]' ]] || { echo "✘ bez logowania API zwraca dane (HTTP ${body##*$'\n'})" >&2; exit 1; }
  echo "✔ API bez logowania: brak dostępu (HTTP ${body##*$'\n'})"
fi
maint false; echo "✔ przerwa techniczna wyłączona – aplikacje wyślą zmiany zrobione w trakcie"
say "✔ ćwiczenie awarii zaliczone: od usunięcia danych do odtworzenia $((t1 - t0)) s (samo odtworzenie $((t1 - tr)) s); dane, reguły i konto kontrolne jak przed awarią.
Zaloguj się ponownie w aplikacji (sesje nie są w kopii) i sprawdź plany i historię."
