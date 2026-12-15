#!/bin/bash
# Testy przed każdym wdrożeniem (commit/push): test fizyki ćwiczeń + testy podstawowych funkcji aplikacji.
# Wszystko równolegle w kilku przeglądarkach bez okna (tools/run_pages.py), cel: około minuty.
# Użycie: tools/test.sh   (wymaga Google Chrome i python3 z websocket-client; PARTS – liczba równoległych części)
# Fizyka liczy się raz: szkielet, ruchy i bryły kolizyjne są wspólne dla obu sylwetek (różni je tylko skóra).
# Kod wyjścia 0 = wszystko OK.
# Twardy limit: cały przebieg najwyżej 100 s (BUDGET) – po nim strony przerywane, a przekroczenie to błąd.
BUDGET=${BUDGET:-100}
T0=$(date +%s)
cd "$(dirname "$0")/.."
python3 -c 'import websocket' 2>/dev/null || python3 -m pip install -q --break-system-packages websocket-client
PORT=8766
python3 tools/serve.py $PORT & SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
for _ in $(seq 50); do curl -s -o /dev/null "http://127.0.0.1:$PORT/index.html" && break; sleep 0.1; done

# słownik angielski: każdy tekst z kodu (t(…), data-i18n) i każda treść ćwiczeń ma tłumaczenie
if ! miss=$(node tools/i18n-keys.mjs --missing en 2>&1) || ! echo "$miss" | grep -q '^0 kluczy'; then
  echo "✘ brakujące tłumaczenia (node tools/i18n-keys.mjs --missing en):"; echo "$miss" | head -20; I18N_FAIL=1
fi

# diagram architektury (docs/architecture.html) zgodny z kodem: workflowy, joby, sekrety, tabele, wersje bibliotek z CDN
node tools/arch-check.mjs || ARCH_FAIL=1

P=${PARTS:-6}
URL="http://127.0.0.1:$PORT"
JOBS=()
for k in $(seq 0 $((P - 1))); do JOBS+=("$URL/tools/sheet.html?check&part=$k/$P#check" "$URL/tools/smoke.html?part=$k/$P&${SMOKE_ARGS:-}#result"); done
# wygląd ćwiczeń (tools/wyglad.py) równolegle – lokalnie tylko informacja: zmianę wyglądu akceptuje właściciel projektu
# w GitHubie (job „Akceptacja wyglądu” w .github/workflows/deploy.yml, tam też jest osobny test). Błąd testu = błąd.
if [ -z "$GITHUB_ACTIONS" ]; then WY=$(mktemp); python3 tools/wyglad.py sprawdz > "$WY" 2>&1 & WYPID=$!; fi
start=$(date +%s)
out=$(DEADLINE=$((T0 + BUDGET - 3)) TIMEOUT=${TIMEOUT:-$BUDGET} python3 tools/run_pages.py "${JOBS[@]}"); status=$?
echo "$out"
# na GitHubie: każdy błąd jako adnotacja (widoczna przy przebiegu, także bez dostępu do logów).
# Błędy to: nieudane scenariusze (✘), podsumowania BŁĘDY / BRAK WYNIKU oraz linie testu fizyki – te zaczynają się od id
# ćwiczenia, po którym jest „[wariant] …” albo „chwyt: …”. Zaliczone scenariusze (✔) nigdy nie są adnotacją,
# nawet gdy w nazwie mają słowo z opisu błędu (np. „uchwyt”).
ANNOTATE='^(✘|BŁĘDY|BRAK)|^[a-z0-9_]+ (\[[^]]+\] |chwyt: )'
[ -n "$GITHUB_ACTIONS" ] && echo "$out" | grep -E "$ANNOTATE" | sed 's/^/::error title=Testy::/'
echo "czas: $(( $(date +%s) - start )) s"
if [ -n "$WYPID" ]; then
  wait $WYPID; wcode=$?
  echo "== wygląd ćwiczeń"; cat "$WY"; rm -f "$WY"
  [ $wcode = 1 ] && echo "⚠ zmiany wyglądu wymagają akceptacji właściciela – pokaż raport: tools/wyglad.py raport <katalog> (README: Zmiany wyglądu ćwiczeń)"
  [ $wcode -gt 1 ] && status=1
fi
[ -n "$I18N_FAIL" ] && status=1
[ -n "$ARCH_FAIL" ] && status=1
TOTAL=$(( $(date +%s) - T0 ))
if [ $TOTAL -gt $BUDGET ]; then echo "✘ testy trwały $TOTAL s – limit to $BUDGET s"; status=1; fi
[ $status = 0 ] && echo "WSZYSTKO OK" || echo "SĄ BŁĘDY – nie wdrażać"
exit $status
