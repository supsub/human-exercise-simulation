#!/usr/bin/env bash
# Odtworzenie kopii zapasowej (opis: tools/backup/README.md).
#   tools/backup/restore.sh <klucz-age.txt> <backup-….tar.age> <adres-bazy>
# Baza docelowa: projekt Supabase z zastosowanymi migracjami (supabase/migrations), BEZ kont i danych – np. nowy projekt
# albo ten sam po wyczyszczeniu. Wczytuje konta, logowania i plany w kolejności kluczy obcych i porównuje liczby wierszy
# z manifestem kopii. Bez --yes tylko odszyfrowuje i pokazuje, co jest w kopii.
set -euo pipefail
[[ $# -ge 3 ]] || { sed -n 2,6p "$0"; exit 2; }
key=$1 file=$2 url=$3 yes=${4:-}
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
age -d -i "$key" "$file" | tar -C "$work" -xf -
echo "kopia: $(cat "$work/manifest.json")"
[[ $yes == --yes ]] || { echo "(podgląd – dopisz --yes, żeby wczytać do bazy)"; exit 0; }
q() { psql "$url" -XqtA -v ON_ERROR_STOP=1 -c "$1"; }
for t in auth.users auth.identities public.user_data; do
  n=$(q "select count(*) from $t"); ((n == 0)) || { echo "✘ $t ma już $n wierszy – baza docelowa ma być bez danych" >&2; exit 1; }
done
for t in auth.users auth.identities public.user_data; do   # kolejność: klucze obce (identities i user_data → users)
  pg_restore --data-only --no-owner --exit-on-error --schema="${t%%.*}" --table="${t#*.}" -d "$url" "$work/data.dump"
  n=$(q "select count(*) from $t") want=$(sed -E "s/.*\"$t\":([0-9]+).*/\1/" "$work/manifest.json")
  [[ $n == "$want" ]] || { echo "✘ $t: wczytano $n wierszy, w kopii $want" >&2; exit 1; }
  echo "✔ $t: $n"
done
echo "Gotowe. Uwaga: updated_at w user_data ustawia wyzwalacz na czas odtworzenia (to tylko znacznik synchronizacji)."
