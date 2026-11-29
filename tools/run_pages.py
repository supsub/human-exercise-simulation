#!/usr/bin/env python3
"""Uruchamia strony testowe równolegle w Chrome bez okna i czeka na ich wynik (tools/test.sh).

Każde zadanie: osobny Chrome z własnym profilem (osobna pamięć przeglądarki), sterowany przez protokół DevTools.
Czekamy w prawdziwym czasie, aż w elemencie <pre id="…"> pojawi się wynik (nie „trwa…”), i go wypisujemy.

Użycie: run_pages.py URL#id_elementu [URL#id_elementu …]   (zmienne: CHROME, TIMEOUT – sekundy na stronę)
Kod wyjścia 0, gdy każdy wynik zaczyna się od „OK”.

Błąd sieci przy pobieraniu bibliotek z CDN (np. net::ERR_CERT_VERIFIER_CHANGED – zdarza się w świeżo uruchomionym
Chrome, także na GitHubie) to nie błąd aplikacji: wykrywamy go od razu i uruchamiamy stronę ponownie w nowej
przeglądarce (do 3 prób). SIMULATE_NET_FAIL=1 – pierwsza próba każdej strony z zablokowanym three.js (sprawdzenie ponawiania).
"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

import websocket  # pip install websocket-client

CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
TIMEOUT = float(os.environ.get('TIMEOUT', '90'))
# twardy limit całego przebiegu (tools/test.sh: 100 s od startu testów) – strony i ponowienia mieszczą się w nim
DEADLINE = float(os.environ.get('DEADLINE', '0')) or None
NET_RETRY = 'NET_RETRY'
# serwery CI (GitHub Actions, Ubuntu 24.04 z ograniczonymi przestrzeniami nazw): piaskownica Chrome nie startuje – bez niej;
# lokalnie zostaje (testy otwierają tylko naszą stronę i CDN)
SANDBOX = ['--no-sandbox'] if os.environ.get('CI') or os.environ.get('GITHUB_ACTIONS') else []
ATTEMPTS = 3


def run(job, attempt=0):
    url, elem = job.rsplit('#', 1)
    prof = tempfile.mkdtemp(prefix='hes-test-')
    err = open(os.path.join(prof, 'chrome.log'), 'w+')   # komunikaty Chrome – do opisu, gdy nie wystartuje
    proc = subprocess.Popen([CHROME, '--headless=new', f'--user-data-dir={prof}', '--remote-debugging-port=0', '--remote-allow-origins=*',
                             '--disable-gpu', '--enable-unsafe-swiftshader', '--no-first-run', '--no-default-browser-check',
                             *SANDBOX, '--window-size=420,1400', 'about:blank'], stdout=subprocess.DEVNULL, stderr=err)
    t0 = time.time()
    try:
        port_file = os.path.join(prof, 'DevToolsActivePort')
        while not os.path.exists(port_file) or not open(port_file).read().strip():
            if time.time() - t0 > 20 or proc.poll() is not None:
                err.flush(); err.seek(0); tail = ' | '.join(l.strip() for l in err.read().splitlines()[-4:] if l.strip())[:400]
                return url, f'BRAK WYNIKU – Chrome nie wystartował (kod {proc.poll()}; {tail or "brak komunikatów"})'
            time.sleep(0.05)
        port = open(port_file).read().split()[0]
        targets = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list'))
        ws = websocket.create_connection(next(t for t in targets if t['type'] == 'page')['webSocketDebuggerUrl'], timeout=60)   # strona liczy synchronicznie – odpowiedź może chwilę poczekać
        n = 0
        logs, reqs = [], {}   # wyjątki i błędy z konsoli strony – do opisu, gdy wynik nie nadejdzie
        net_fail = []         # nieudane pobranie biblioteki z CDN (błąd sieci, nie aplikacji)

        def call(method, **params):
            nonlocal n
            n += 1
            ws.send(json.dumps({'id': n, 'method': method, 'params': params}))
            while True:
                msg = json.loads(ws.recv())
                if msg.get('id') == n: return msg.get('result', {})
                if msg.get('method') == 'Runtime.exceptionThrown':
                    d = msg['params']['exceptionDetails']; logs.append(d.get('exception', {}).get('description', d.get('text', ''))[:200])
                elif msg.get('method') == 'Network.requestWillBeSent':
                    reqs[msg['params']['requestId']] = msg['params']['request']['url']
                elif msg.get('method') == 'Network.loadingFailed':
                    u, err = reqs.get(msg['params']['requestId'], '?'), msg['params'].get('errorText') or ''
                    logs.append(f"pobranie nieudane: {u[-70:]} ({err})")
                    blocked = msg['params'].get('blockedReason')
                    if 'cdn.jsdelivr.net' in u and err != 'net::ERR_ABORTED' and (err.startswith('net::') or blocked): net_fail.append(f'{u[-60:]} ({err or blocked})')
                elif msg.get('method') == 'Log.entryAdded' and msg['params']['entry']['level'] == 'error':
                    logs.append(msg['params']['entry']['text'][:200] + ' ' + msg['params']['entry'].get('url', '')[-60:])

        call('Runtime.enable'); call('Log.enable'); call('Network.enable')
        if os.environ.get('SIMULATE_NET_FAIL') and attempt == 0: call('Network.setBlockedURLs', urls=['*three.module.js'])
        call('Page.navigate', url=url)
        expr = f"(() => {{ const e = document.getElementById({json.dumps(elem)}); return e && !/^trwa/.test(e.textContent) ? e.textContent : null; }})()"
        limit = min(t0 + TIMEOUT, DEADLINE or float('inf'))
        while time.time() < limit:
            val = call('Runtime.evaluate', expression=expr, returnByValue=True).get('result', {}).get('value')
            if val: return url, val.strip()
            if net_fail: return url, f'{NET_RETRY} {net_fail[0]}'
            time.sleep(0.25)
        state = call('Runtime.evaluate', expression='document.readyState', returnByValue=True).get('result', {}).get('value')
        why = 'limit czasu całych testów' if DEADLINE and limit == DEADLINE else f'{TIMEOUT:.0f} s'
        return url, f'BRAK WYNIKU – przekroczono {why} (strona: {state}; błędy: {" | ".join(logs[-5:]) or "brak"})'
    except Exception as e:  # noqa: BLE001 – każdy problem z przeglądarką to błąd testu
        return url, f'BRAK WYNIKU – {e}'
    finally:
        proc.kill(); proc.wait(); err.close()
        shutil.rmtree(prof, ignore_errors=True)


def run_retry(job):
    notes = []
    for attempt in range(ATTEMPTS):
        url, out = run(job, attempt)
        if not out.startswith(NET_RETRY): break
        notes.append(out[len(NET_RETRY):].strip())
        if DEADLINE and time.time() > DEADLINE - 10: break   # nie ma już czasu na kolejną próbę
    if out.startswith(NET_RETRY):
        out = f'BRAK WYNIKU – błąd sieci przy pobieraniu bibliotek ({len(notes)} próby): {notes[-1]}'
    if notes and not out.startswith('BRAK'):
        out = f'{out}\n(ponowiono po błędzie sieci: {notes[0]})'
    return url, out


if __name__ == '__main__':
    jobs = sys.argv[1:]
    ok = True
    with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
        for url, out in pool.map(run_retry, jobs):
            print(f'== {url.split("/")[-1]}')
            print(out)
            ok &= out.startswith('OK')
    sys.exit(0 if ok else 1)
