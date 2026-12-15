# Zasady pracy w tym repozytorium

Pełny opis: `README.md` i `docs/index.html`. Najważniejsze:

- **Wygląd ćwiczeń zmienia się tylko za akceptacją właściciela.** Po każdej zmianie w `src/` uruchom
  `tools/wyglad.py sprawdz` (robi to też `tools/test.sh`). Jeśli wypisze zmiany:
  - zmiany niezamierzone (inne ćwiczenia niż te, które poprawiasz) – napraw przed commitem;
  - zmiany zamierzone – zrób raport `tools/wyglad.py raport <katalog w scratchpadzie>`, pokaż obrazy właścicielowi
    (SendUserFile) i wypisz wszystkie zmienione ćwiczenia, potem zapytaj o akceptację i poczekaj na odpowiedź.
  - Dopiero po wyraźnej akceptacji w czacie („akceptuję” itp.) dla tych konkretnych ćwiczeń:
    `tools/wyglad.py akceptuj --tylko id1,id2 --czat "dosłowne słowa właściciela"` (sam robi osobny commit).
    Akceptacja dotyczy tylko pokazanych zmian – po każdej kolejnej zmianie wyglądu pytasz od nowa.
  - Nigdy nie edytuj `tests/wyglad/odcisk.json` ręcznie, nie akceptuj bez zgody właściciela, nie zatwierdzaj
    przebiegów w GitHubie i nie zmieniaj ustawień środowiska `akceptacja-wygladu`.
- Zmiana architektury (hosting, baza, workflow, job, sekret, tabela, biblioteka z CDN) = aktualizacja
  `docs/architecture.html`; pilnuje tego `tools/arch-check.mjs` w `tools/test.sh`.
- Przed commitem: `tools/test.sh` (fizyka, funkcje aplikacji, wygląd).
- Przy commicie zmieniającym aplikację: `src/version.js` (BUILT, VERSION) i wpis w dzienniku zmian `docs/index.html`.
