#!/usr/bin/env python3
"""Wygląd ćwiczeń: porównanie z zaakceptowanym wzorcem, raport „przed / po”, akceptacja.

Każda zmiana wyglądu ćwiczenia (ruch, dłonie, sprzęt, kształt i kolor brył, aktywacja mięśni) wymaga akceptacji
właściciela projektu. Wzorzec: tests/wyglad/odcisk.json (odcisk z tools/wyglad.js) – nie edytujemy go ręcznie.
Zmienia go tylko akceptacja: w czacie z Claude (`akceptuj`, po wyraźnym „akceptuję” właściciela, osobny commit)
albo w GitHubie (job „Akceptacja wyglądu” w workflow „Testy i wdrożenie”, wymaga zatwierdzenia w środowisku).

Użycie:
  tools/wyglad.py sprawdz [--zapisz PLIK]    porównanie z wzorcem; kod 0 = bez zmian, 1 = są zmiany, 2 = błąd
  tools/wyglad.py raport KATALOG [--url URL] obrazy przed/po każdej zmiany (stara wersja = commit, który ustawił wzorzec)
                                             + index.html i podsumowanie.md (obrazy z adresu URL, jeśli podany);
                                             STARE=<commit> – porównanie z innym commitem
  tools/wyglad.py akceptuj --tylko ID,ID --czat "słowa właściciela"
                                             akceptacja w czacie: zapisuje nowy wzorzec i robi osobny commit
                                             „Akceptacja wyglądu: …” (tylko ten plik). Odmawia, gdy zmienione są inne
                                             ćwiczenia niż --tylko (akceptujemy dokładnie to, co pokazał raport).
  tools/wyglad.py akceptuj --ci              zapis wzorca bez commita – dla joba „Akceptacja wyglądu” w GitHubie
Wymaga Google Chrome / Chromium i python3 z websocket-client (jak tools/test.sh). CHROME – ścieżka przeglądarki.
"""
import base64, json, os, shutil, socket, subprocess, sys, tempfile, time, urllib.request

import websocket  # pip install websocket-client

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WZORZEC = os.path.join(ROOT, 'tests', 'wyglad', 'odcisk.json')
STARE = '.wyglad-stare'
CHROME = os.environ.get('CHROME') or shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
SANDBOX = ['--no-sandbox'] if os.environ.get('CI') or os.environ.get('GITHUB_ACTIONS') or os.geteuid() == 0 else []
OPIS = ('Zaakceptowany wygląd ćwiczeń (tools/wyglad.js). NIE EDYTOWAĆ RĘCZNIE – zmienia go tylko akceptacja zmiany '
        'wyglądu przez właściciela projektu: w czacie (tools/wyglad.py akceptuj) albo w GitHubie (README: Zmiany wyglądu ćwiczeń).')


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


class Page:
    """Strona w Chrome bez okna, sterowana przez protokół DevTools (jak tools/run_pages.py)."""

    def __init__(self, url):
        self.prof = tempfile.mkdtemp(prefix='hes-wyglad-')
        self.proc = subprocess.Popen([CHROME, '--headless=new', f'--user-data-dir={self.prof}', '--remote-debugging-port=0',
                                      '--remote-allow-origins=*', '--disable-gpu', '--enable-unsafe-swiftshader', '--no-first-run',
                                      '--no-default-browser-check', '--lang=pl', '--accept-lang=pl', *SANDBOX, 'about:blank'],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        pf, t0 = os.path.join(self.prof, 'DevToolsActivePort'), time.time()
        while not (os.path.exists(pf) and open(pf).read().strip()):
            if time.time() - t0 > 20 or self.proc.poll() is not None: raise RuntimeError('Chrome nie wystartował')
            time.sleep(0.05)
        port = open(pf).read().split()[0]
        tg = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list'))
        self.ws = websocket.create_connection(next(t for t in tg if t['type'] == 'page')['webSocketDebuggerUrl'], timeout=300)
        self.n = 0
        self.call('Page.navigate', url=url)

    def call(self, method, **params):
        self.n += 1
        self.ws.send(json.dumps({'id': self.n, 'method': method, 'params': params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get('id') == self.n: return msg.get('result', {})

    def eval(self, expr):
        return self.call('Runtime.evaluate', expression=expr, returnByValue=True, awaitPromise=True).get('result', {}).get('value')

    def wait_text(self, elem, timeout=240):
        t0 = time.time()
        while time.time() - t0 < timeout:
            v = self.eval(f"(() => {{ const e = document.getElementById('{elem}'); return e && !/^trwa/.test(e.textContent) ? e.textContent : null; }})()")
            if v: return v.strip()
            time.sleep(0.25)
        return f'BŁĄD – brak wyniku po {timeout} s'

    def close(self):
        try: self.ws.close()
        except Exception: pass
        self.proc.kill(); self.proc.wait(); shutil.rmtree(self.prof, ignore_errors=True)


def with_server(fn):
    port = free_port()
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, 'tools', 'serve.py'), str(port)], cwd=ROOT)
    try:
        for _ in range(100):
            try: urllib.request.urlopen(f'http://127.0.0.1:{port}/index.html'); break
            except Exception: time.sleep(0.1)
        return fn(f'http://127.0.0.1:{port}')
    finally:
        srv.kill(); srv.wait()


def check():
    def run(base):
        p = Page(f'{base}/tools/wyglad.html')
        try:
            text = p.wait_text('wyglad')
            return text, p.eval('JSON.stringify(window.__odcisk ?? null)'), p.eval('JSON.stringify(window.__zmiany ?? [])')
        finally: p.close()
    text, odcisk, zmiany = with_server(run)
    return text, json.loads(odcisk) if odcisk else None, json.loads(zmiany or '[]')


def write_fingerprint(path, odcisk):
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump({'_opis': OPIS, **odcisk}, f, ensure_ascii=False, indent=1)
        f.write('\n')


def git(*a):
    return subprocess.run(['git', *a], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


def report(outdir, url=None):
    # stara wersja: commit, który ustawił wzorzec (albo dowolny: STARE=<commit>)
    sha = os.environ.get('STARE') or git('log', '-1', '--format=%H', '--', 'tests/wyglad/odcisk.json')
    sha = git('rev-parse', sha)
    if not sha: raise SystemExit('brak zaakceptowanego wzorca w historii (tests/wyglad/odcisk.json)')
    stare = os.path.join(ROOT, STARE)
    shutil.rmtree(stare, ignore_errors=True); os.makedirs(stare)
    arch = subprocess.run(['git', 'archive', sha, 'src'], cwd=ROOT, check=True, capture_output=True).stdout
    subprocess.run(['tar', '-x', '-C', stare], input=arch, check=True)

    def run(base):
        p = Page(f'{base}/tools/wyglad-raport.html?stare=/{STARE}/')
        try:
            text = p.wait_text('raport', timeout=540)
            return text, json.loads(p.eval('JSON.stringify(window.__raport ?? [])') or '[]')
        finally: p.close()
    try:
        text, items = with_server(run)
    finally:
        shutil.rmtree(stare, ignore_errors=True)
    if not text.startswith('OK'): raise SystemExit(text)
    os.makedirs(outdir, exist_ok=True)
    md = [f'Porównanie z zaakceptowanym wyglądem (commit `{sha[:7]}`): **{len(items)}** zmian(y).', '']
    html = ['<!doctype html><meta charset="utf-8"><title>Zmiany wyglądu ćwiczeń</title>',
            '<body style="background:#0f141c;color:#e6ebf2;font:14px system-ui;padding:14px">',
            f'<h2>Zmiany wyglądu ćwiczeń ({len(items)})</h2><p>Stara wersja: commit {sha[:7]} (zaakceptowany wzorzec).</p>']
    for it in items:
        what = ', '.join(it['parts']) if it['kind'] == 'zmiana' else it['kind']
        if not it['png']:   # kolejny wariant tego samego ćwiczenia – tylko tekstem
            md += [f"- `{it['id']} [{it['variant']}]`: {what}", '']
            html.append(f"<p>{it['id']} [{it['variant']}]: {what}</p>")
            continue
        name = f"{it['id']}--{it['variant']}.jpg"
        with open(os.path.join(outdir, name), 'wb') as f: f.write(base64.b64decode(it['png'].split(',', 1)[1]))
        move = f" – przesunięcie do {it['maxCm']} cm (t={it['t']:.2f})" if it['maxCm'] else ''
        md += [f"### {it['name']}", f"`{it['id']} [{it['variant']}]`: {what}{move}", '']
        if url: md += [f"![{it['id']} {it['variant']}]({url.rstrip('/')}/{name})", '']
        html.append(f"<h3>{it['name']}</h3><p>{what}{move}</p><img src='{name}' style='max-width:100%'>")
    open(os.path.join(outdir, 'podsumowanie.md'), 'w', encoding='utf-8').write('\n'.join(md) + '\n')
    open(os.path.join(outdir, 'index.html'), 'w', encoding='utf-8').write('\n'.join(html) + '\n')
    print(f'{text}\nraport: {os.path.join(outdir, "index.html")}')


if __name__ == '__main__':
    a = sys.argv[1:] or ['sprawdz']
    if a[0] == 'sprawdz':
        text, odcisk, zmiany = check()
        print(text)
        if '--zapisz' in a and odcisk: write_fingerprint(a[a.index('--zapisz') + 1], odcisk)
        sys.exit(0 if text.startswith('OK') else 1 if text.startswith('ZMIANY') else 2)
    elif a[0] == 'raport' and len(a) > 1:
        report(a[1], a[a.index('--url') + 1] if '--url' in a else None)
    elif a[0] == 'akceptuj':
        ci = '--ci' in a
        tylko = a[a.index('--tylko') + 1].split(',') if '--tylko' in a else None
        czat = a[a.index('--czat') + 1] if '--czat' in a else None
        if not ci and not (tylko and czat):
            raise SystemExit('akceptacja w czacie wymaga --tylko ID,ID (zaakceptowane ćwiczenia) i --czat "słowa właściciela"')
        text, odcisk, zmiany = check()
        if not odcisk: raise SystemExit(text)
        if not zmiany: raise SystemExit(text + '\nnic do akceptacji')
        if tylko:
            inne = sorted({z['id'] for z in zmiany} - set(tylko))
            if inne: raise SystemExit(f'{text}\nODMOWA – zmienione są też ćwiczenia spoza akceptacji: {", ".join(inne)}')
        write_fingerprint(WZORZEC, odcisk)
        print(f'{text}\nwzorzec zapisany: tests/wyglad/odcisk.json')
        if not ci:
            ids = sorted({z['id'] for z in zmiany})
            body = f'Zaakceptował właściciel projektu w czacie z Claude: „{czat}”\n\n' + text
            subprocess.run(['git', 'commit', '-q', '-m', f'Akceptacja wyglądu: {", ".join(ids)}', '-m', body, '--', 'tests/wyglad/odcisk.json'], cwd=ROOT, check=True)
            print('commit: ' + git('log', '-1', '--format=%h %s'))
    else:
        print(__doc__); sys.exit(2)
