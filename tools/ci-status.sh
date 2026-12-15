#!/bin/bash
# Stan wdrożenia po pushu: czy CI na GitHubie przeszło i nowa wersja jest na stronie.
# Oszczędnie z API GitHuba (bez logowania: 60 zapytań na godzinę z jednego IP):
#  – główny sygnał: wersja na stronie (GitHub Pages bez limitu) – wdrożenie rusza tylko po zielonych testach,
#  – API najwyżej raz na minutę, tylko żeby wcześnie wyłapać czerwony przebieg; przy błędzie – jego adnotacje.
# Użycie: tools/ci-status.sh   (kod wyjścia 0 = wdrożone, 3 = zmiany wyglądu czekają na akceptację)
cd "$(dirname "$0")/.."
REPO=supsub/human-exercise-simulation
SHA=$(git rev-parse HEAD); VER=$(grep -o "VERSION = '[^']*'" src/version.js)
api() { curl -s "https://api.github.com/repos/$REPO/$1"; }
for i in $(seq 1 40); do                      # do 10 min (co 15 s)
  live=$(curl -s "https://supsub.github.io/human-exercise-simulation/src/version.js?$RANDOM" | grep -o "VERSION = '[^']*'")
  if [ "$live" = "$VER" ]; then echo "OK – wdrożone ($live), testy na GitHubie przeszły"; exit 0; fi
  if [ $((i % 4)) = 0 ]; then                 # raz na minutę: czy przebieg dla tego commita już się nie skończył porażką
    run=$(api "actions/runs?head_sha=$SHA&per_page=1" | python3 -c "import json,sys
d=json.load(sys.stdin); r=d.get('workflow_runs') or []
print(f\"{r[0]['status']} {r[0]['conclusion']} {r[0]['id']}\" if r else ('LIMIT' if 'message' in d else 'czeka'))" 2>/dev/null)
    case "$run" in
      "waiting"*)
        echo "CZEKA – zmiany wyglądu ćwiczeń czekają na akceptację właściciela: https://github.com/$REPO/actions/runs/${run##* }"
        exit 3;;
      "completed failure"*|"completed cancelled"*|"completed timed_out"*)
        echo "BŁĄD – przebieg CI: $run"
        api "actions/runs/${run##* }/jobs" | python3 -c "import json,sys,urllib.request
for j in json.load(sys.stdin).get('jobs', []):
    a = json.load(urllib.request.urlopen(f\"https://api.github.com/repos/$REPO/check-runs/{j['id']}/annotations\"))
    print(' ', j['name'], j['conclusion'], *[' – ' + x['message'][:300] for x in a], sep='\n  ')" 2>/dev/null
        exit 1;;
    esac
  fi
  sleep 15
done
echo "BRAK – po 10 min na stronie jest $live, oczekiwana $VER"; exit 1
