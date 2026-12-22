#!/usr/bin/env node
// Filmiki nagrywane automatycznie – skrypt klika po aplikacji. Wynik: docs/video/<nazwa>.mp4 + plakat docs/video/<nazwa>.jpg.
//  – podgląd funkcji (screen: 'phone'): ekran telefonu, stuknięcia widać jako kółko,
//  – demo (screen: 'desktop'): prezentacja na spotkanie, 1920×1080 – plansze tytułowe, podpisy rozdziałów, płynny kursor.
// Użycie: node tools/preview.cjs <nazwa> [<nazwa>…]   (bez nazwy – lista scenariuszy)
//   LIBS=<katalog> – biblioteki z lokalnego node_modules zamiast CDN (gdy sieć blokuje cdn.jsdelivr.net):
//   w katalogu: npm i three@0.170.0 @supabase/supabase-js@2.49.4 esbuild, potem
//   echo "export * from '@supabase/supabase-js';" > sb.js && npx esbuild sb.js --bundle --format=esm --outfile=sb.bundle.js
// Wymaga: Playwright z Chromium (require('playwright')) i ffmpeg.
// Nowa funkcja = nowy scenariusz w SCENES poniżej + wpis w docs/index.html (sekcja „Nowości – podgląd” i dziennik zmian).
const { chromium, devices } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'docs/video'), PORT = 8767;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ALL = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
// plan z jednym treningiem codziennie i dzisiejszy zapis treningu (żeby od razu wejść w trening dnia)
const today = (items) => {
  const d = iso(new Date());
  return { plans: [{ id: 'g1', name: 'Mój plan', sessions: 7, variants: ['gw'], days: ALL }], currentId: 'g1',
    active: [{ planId: 'g1', from: iso(new Date(Date.now() - 14 * 864e5)) }],
    workouts: [{ id: 'gw', name: 'Trening A', items: items.map(({ exId, sets }) => ({ exId, sets: sets.length, reps: sets[0].reps })) }],
    sessions: [{ id: 's1', date: d, planId: 'g1', workoutId: 'gw', name: 'Trening A', finished: false, upd: Date.now(),
      planned: items.map(({ exId, sets }) => ({ exId, sets: sets.length, reps: sets[0].reps })),
      items: items.map(({ exId, sets }) => ({ exId, sets: sets.map((x) => ({ kg: null, done: false, ...x })) })) }] };
};
// wejście w trening dnia z kalendarza
async function openToday(p) {
  await p.click('#mobile-tabs [data-tab="calendar"]'); await p.waitForTimeout(600);
  await p.click(`.cal-d[data-iso="${iso(new Date())}"]`); await p.waitForTimeout(700);
  await p.locator('.cal-open').click(); await p.waitForTimeout(1200);
  await p.evaluate(() => document.querySelector('.ses-ex')?.scrollIntoView({ block: 'start' }));
}

// Demo: plan FBW A/B/C z historią treningów; dziś dzień treningowy (dni dobrane tak, żeby dziś był trening),
// każdy trening zaczyna się ćwiczeniem z ciężarem, a kończy ćwiczeniem na czas (minutnik)
function demoData() {
  const ago = (n) => iso(new Date(Date.now() - n * 864e5)), wd = (new Date().getDay() + 6) % 7;
  const W = {
    wa: ['Trening A', [['bench', 3, 8], ['squat', 3, 10], ['row', 3, 10], ['ohp', 3, 8], ['plank', 3, 30]]],
    wb: ['Trening B', [['deadlift', 3, 6], ['db_bench', 3, 10], ['lat_pulldown', 3, 10], ['lateral_raise', 3, 12], ['curl', 3, 10], ['farmer', 3, 40]]],
    wc: ['Trening C', [['lunge', 3, 10], ['pullup', 3, 6], ['incline_db', 3, 10], ['hip_thrust', 3, 10], ['triceps_oh', 3, 12], ['side_plank', 2, 30]]],
  };
  const KG = { bench: 55, row: 50, ohp: 35, deadlift: 90, db_bench: 22, lat_pulldown: 50, lateral_raise: 8, curl: 12, lunge: 14, incline_db: 20, hip_thrust: 70, triceps_oh: 16 };
  const its = (wid) => W[wid][1].map(([exId, sets, reps]) => ({ exId, sets, reps }));
  const ses = (n, wid, k) => ({ id: 'd' + n, date: ago(n), planId: 'g1', workoutId: wid, name: W[wid][0], finished: true, upd: Date.now(), planned: its(wid),
    items: W[wid][1].map(([exId, sets, reps]) => ({ exId, sets: Array.from({ length: sets }, () => ({ reps, kg: KG[exId] ? KG[exId] - k * 2.5 : null, done: true })) })) });
  return { plans: [{ id: 'g1', name: 'FBW 3× w tygodniu', sessions: 3, variants: ['wa', 'wb', 'wc'], days: [wd, (wd + 2) % 7, (wd + 4) % 7].map((d) => ALL[d]) }],
    currentId: 'g1', active: [{ planId: 'g1', from: ago(21) }],
    workouts: Object.entries(W).map(([id, [name]]) => ({ id, name, items: its(id) })),
    sessions: [[19, 'wa', 2], [17, 'wb', 2], [15, 'wc', 2], [12, 'wa', 1], [10, 'wb', 1], [8, 'wc', 1], [5, 'wa', 0], [3, 'wb', 0], [1, 'wc', 0]].map(([n, w, k]) => ses(n, w, k)) };
}
// czekanie w scenariuszu: zwykle w czasie rzeczywistym; w trybie klatka po klatce (frames: true) – przesuwa zegar strony i zapisuje klatki
let hold = (p, ms) => p.waitForTimeout(ms);
// kliknięcie z dojazdem kursora (demo) albo zwykłe stuknięcie (telefon)
async function tap(p, sel, wait = 350) {
  const loc = typeof sel === 'string' ? p.locator(sel).first() : sel;
  await loc.evaluate((e) => e.scrollIntoView({ block: 'nearest' })).catch(() => {});   // bez czekania na klatki (zegar może stać)
  const b = await loc.boundingBox();
  if (b && await p.evaluate(() => !!window.__demo)) { await p.evaluate(([x, y]) => window.__demo.cursorTo(x, y), [b.x + b.width / 2, b.y + b.height / 2]); await hold(p, 700); }
  // klik myszą w środek elementu (bez czekania Playwrighta na „stabilność” – przy wolnym renderowaniu 3D to sekundy)
  if (b) await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); else await loc.click();
  await hold(p, wait);
}
const say = (p, ...a) => p.evaluate((a) => window.__demo.caption(...a), a);
const card = async (p, o) => { await p.evaluate((o) => window.__demo.card(o), o); await hold(p, o.ms ?? 3500); };
const DEMO_CHAPTERS = 7;

// 0.37.0 – 14 nowych ćwiczeń: plan z dwoma treningami (klasyki, prehab i core), każde ćwiczenie po kolei na modelu
const NEW_037 = [
  ['back_squat', 'Przysiad ze sztangą na plecach', 'Sztanga na czworobocznych, dłonie trzymają ją przez cały ruch'],
  ['bb_curl', 'Uginanie ramion ze sztangą', 'Podchwyt, łokcie przy bokach'],
  ['chinup', 'Podciąganie podchwytem', 'Także w wersji z obciążeniem na pasie'],
  ['skull_crusher', 'Wyciskanie francuskie leżąc', 'Ruch tylko w łokciach – sztanga do czoła'],
  ['cg_bench', 'Wyciskanie wąskim chwytem', 'Dłonie pod barkami, łokcie przy tułowiu'],
  ['bulgarian', 'Przysiad bułgarski', 'Tylna stopa na ławce, biodra pionowo w dół'],
  ['inverted_row', 'Wiosłowanie odwrotne', 'Ciało proste jak deska, klatka do drążka'],
  ['scap_pushup', 'Pompki łopatkowe', 'Ręce proste – pracują tylko łopatki'],
  ['y_raise', 'Unoszenie „Y” na ławce skośnej', 'Dolna część czworobocznego, zdrowe barki'],
  ['pallof', 'Pallof press', 'Antyrotacja – tułów nie daje się skręcić wyciągowi'],
  ['woodchop', 'Drwal na wyciągu', 'Skręt tułowia i bioder po skosie'],
  ['copenhagen', 'Deska kopenhaska', 'Przywodziciele i skośne – ćwiczenie na czas'],
  ['sl_calf', 'Wspięcia jednonóż z hantlem', 'Hantel w ręce po stronie ćwiczącej nogi'],
  ['glute_bridge', 'Mostek biodrowy', 'Pośladki bez sprzętu'],
];
const MISTAKE_037 = new Set(['back_squat', 'bulgarian', 'pallof']);   // przy tych pokazujemy też typowy błąd
function data037() {
  const W = { wn1: ['Klasyki', NEW_037.slice(0, 7)], wn2: ['Prehab i core', NEW_037.slice(7)] };
  const its = (wid) => W[wid][1].map(([exId]) => ({ exId, sets: 3, reps: exId === 'copenhagen' ? 20 : 10 }));
  const wd = (new Date().getDay() + 6) % 7;
  return { plans: [{ id: 'g1', name: 'Nowe ćwiczenia', sessions: 2, variants: ['wn1', 'wn2'], days: [wd, (wd + 3) % 7].map((d) => ALL[d]) }],
    currentId: 'g1', active: [{ planId: 'g1', from: iso(new Date()) }],
    workouts: Object.entries(W).map(([id, [name]]) => ({ id, name, items: its(id) })), sessions: [] };
}

const SCENES = {
  'new-exercises': {
    screen: 'desktop', frames: true, data: data037(), poster: 9,
    async run(p) {
      await card(p, { kicker: 'Nowość · wersja 0.37', title: '14 nowych ćwiczeń', sub: 'Klasyki ze sztangą oraz prehab i core – każde z animacją 3D i typowymi błędami', ms: 4200 });
      for (const [k, [id, name, sub]] of NEW_037.entries()) {
        if (k === 7) await card(p, { kicker: 'Część 2', title: 'Prehab i core', sub: 'Łopatki, barki, antyrotacja, przywodziciele', ms: 3000 });
        await say(p, k + 1, NEW_037.length, name, sub);
        await tap(p, `#plan-days [data-ex="${id}"] .item-row`, 4300);
        if (MISTAKE_037.has(id)) { await tap(p, '.mistake-btn.bad', 3400); await tap(p, '.mistake-btn.good', 900); }
      }
      await card(p, { kicker: 'Human Exercise Simulation', title: 'Katalog: 63 ćwiczenia', sub: 'supsub.github.io/human-exercise-simulation', ms: 3800 });
    },
  },
  // prezentacja aplikacji na spotkanie (16:9)
  demo: {
    screen: 'desktop', frames: true, data: demoData(), poster: 24,
    async run(p) {
      await card(p, { kicker: 'Demo', title: 'Human Exercise Simulation', sub: 'Planer treningu z interaktywnym modelem 3D', ms: 4200 });
      await say(p, 1, DEMO_CHAPTERS, 'Plan treningowy', 'Model pokazuje, które mięśnie pracują – kolor = tygodniowa liczba serii');
      await hold(p, 3200);
      await tap(p, '#plan-days .day-card:nth-child(2) .day-name', 2200);   // trening B na modelu
      await tap(p, '#plan-days .day-card:nth-child(1) .day-name', 1800);
      await say(p, 2, DEMO_CHAPTERS, 'Każde ćwiczenie z animacją 3D', 'Fazy ruchu, oddech i pracujące mięśnie w czasie rzeczywistym');
      await tap(p, '#plan-days [data-ex="squat"] .item-row', 5200);
      await say(p, 3, DEMO_CHAPTERS, 'Typowe błędy techniki', 'Przeciążone stawy i więzadła zaznaczone na czerwono');
      await tap(p, '.mistake-btn.bad', 5200);
      await tap(p, '.mistake-btn.bad >> nth=1', 4000);
      await tap(p, '.mistake-btn.good', 1500);
      await say(p, 4, DEMO_CHAPTERS, 'Analiza planu', 'Objętość na partie, braki i rekomendowane ćwiczenia');
      await tap(p, '#picker-close', 1200);
      await p.evaluate(() => document.querySelector('.plan-right')?.scrollTo({ top: 0, behavior: 'smooth' }));
      await hold(p, 2200);
      await p.evaluate(() => { const r = document.querySelector('.plan-right'); r?.scrollTo({ top: document.getElementById('plan-warnings').offsetTop - 80, behavior: 'smooth' }); });
      await hold(p, 3800);
      await say(p, 5, DEMO_CHAPTERS, 'Kalendarz i trening dnia', 'Serie, powtórzenia i ciężary – podpowiedzi z poprzedniego treningu');
      await tap(p, '#left-switch [data-view="calendar"]', 1800);
      await tap(p, '.cal-start', 1800);
      await tap(p, '.ses-ex.open .ses-step[data-d="1"]', 500);
      await tap(p, '.ses-ex.open .ses-step[data-d="0.5"]', 900);
      await tap(p, '.ses-ex.open .ses-done', 1200);
      await tap(p, '.ses-ex.open .ses-done >> nth=1', 1500);
      await say(p, 6, DEMO_CHAPTERS, 'Minutnik serii na czas', '3 s na przygotowanie, odliczanie, sygnał – seria sama się odhacza');
      await tap(p, p.locator('.ses-ex').last().locator('.ses-ex-head'), 1500);
      await tap(p, p.locator('.ses-ex.open .ses-set').first().locator('.ses-amt'), 200);   // krótka seria na potrzeby filmu: 5 s
      await p.keyboard.press('Control+A'); await hold(p, 150); await p.keyboard.type('5'); await hold(p, 400); await p.keyboard.press('Tab'); await hold(p, 700);
      await tap(p, '.ses-ex.open .ses-timer', 9200);
      await say(p, 7, DEMO_CHAPTERS, 'Na telefonie i komputerze', 'Plany i treningi zapisane na koncie, po polsku i angielsku');
      await hold(p, 3000);
      await card(p, { kicker: 'Human Exercise Simulation', title: 'Dziękujemy!', sub: 'supsub.github.io/human-exercise-simulation', ms: 4000 });
    },
  },
  // 0.39.0 – unoszenie palców stopy na jednej nodze: poprawny ruch, potem błąd „uginanie kolana”
  'single-leg-tib': {
    frames: true, poster: 1.4,
    data: today([{ exId: 'sl_tib', sets: [{ reps: 12 }, { reps: 12 }, { reps: 12 }] }]),
    async run(p) {
      await tap(p, '#plan-days [data-ex="sl_tib"] .item-row', 5600);
      await tap(p, 'button[data-sec="tech"]', 900);
      await tap(p, '.mistake-btn.bad[data-id="knee"]', 4200);
      await tap(p, '.mistake-btn.good', 1800);
    },
  },
  // 0.36.0 – minutnik serii na czas
  timer: {
    data: today([{ exId: 'plank', sets: [{ reps: 30, done: true }, { reps: 5 }, { reps: 30 }] }, { exId: 'bench', sets: [{ reps: 8, kg: 60 }] }]),
    async run(p) {
      await openToday(p); await p.waitForTimeout(1200);
      await p.locator('.ses-timer').first().click();             // seria 2: 3 s przygotowania + 5 s
      await p.waitForTimeout(9500);                                // odliczanie, seria sama się odhacza
      await p.locator('.ses-timer').first().click();             // seria 3: stop po kilku sekundach
      await p.waitForTimeout(7000);
      await p.locator('.ses-timer.run').click(); await p.waitForTimeout(2000);
    },
  },
  // 0.35.0 – ciężar na hantel czy łącznie
  'weight-basis': {
    data: today([{ exId: 'curl', sets: [{ reps: 10, kg: 12 }, { reps: 10, kg: 12 }] }, { exId: 'bench', sets: [{ reps: 8, kg: 60 }, { reps: 8, kg: 60 }] }]),
    async run(p) {
      await openToday(p); await p.waitForTimeout(1800);
      await p.locator('.ses-set .ses-step[data-d="1"]').first().click(); await p.waitForTimeout(700);
      await p.locator('.ses-set .ses-step[data-d="1"]').first().click(); await p.waitForTimeout(1200);
      await p.locator('.ses-ex').nth(1).locator('.ses-ex-head').click(); await p.waitForTimeout(2500);   // sztanga: łącznie; hantle zwinięte: kg/hantel
      await p.locator('.ses-ex').nth(0).locator('.ses-ex-head').click(); await p.waitForTimeout(2000);
    },
  },
};

// stuknięcie widoczne na filmie: kółko w miejscu kliknięcia
const TAPS = () => addEventListener('pointerdown', (e) => {
  const d = document.createElement('div');
  d.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,.45);border:2px solid #fff;pointer-events:none;z-index:99999;transition:transform .45s,opacity .45s`;
  document.body.append(d); requestAnimationFrame(() => { d.style.transform = 'scale(1.6)'; d.style.opacity = '0'; });
  setTimeout(() => d.remove(), 600);
}, true);

// demo: plansze, podpisy rozdziałów i kursor – rysowane w stronie, więc trafiają do nagrania
const STUDIO = () => {
  const css = `
  #dm-cur{position:fixed;left:0;top:0;width:26px;height:26px;z-index:100001;pointer-events:none;transition:transform .65s cubic-bezier(.45,.05,.25,1);filter:drop-shadow(0 2px 4px rgba(0,0,0,.6))}
  #dm-cap{position:fixed;left:50%;top:66px;transform:translate(-50%,-30px);opacity:0;z-index:100000;pointer-events:none;display:flex;align-items:center;gap:14px;
    padding:12px 22px 12px 12px;border-radius:999px;background:rgba(10,16,30,.82);border:1px solid rgba(79,179,255,.45);backdrop-filter:blur(8px);box-shadow:0 10px 30px rgba(0,0,0,.45);
    transition:transform .5s cubic-bezier(.2,.8,.2,1),opacity .4s;font:15px/1.3 Inter,system-ui,sans-serif;color:#e8eef9;white-space:nowrap}
  #dm-cap.on{transform:translate(-50%,0);opacity:1}
  #dm-cap .n{width:38px;height:38px;border-radius:50%;background:#4fb3ff;color:#06121f;font-weight:800;font-size:17px;display:grid;place-items:center;flex:none}
  #dm-cap b{display:block;font-size:19px;font-weight:700;letter-spacing:.2px}
  #dm-cap span{color:#9fb0c8}
  #dm-cap .bar{position:absolute;left:62px;right:22px;bottom:6px;height:2px;border-radius:2px;background:rgba(255,255,255,.1);overflow:hidden}
  #dm-cap .bar i{display:block;height:100%;background:#4fb3ff;transition:width .6s}
  #dm-card{position:fixed;inset:0;z-index:100002;display:grid;place-items:center;pointer-events:none;opacity:0;transition:opacity .6s;
    background:radial-gradient(1200px 600px at 30% 20%,#1d3b66 0%,#0b1220 55%,#070b14 100%);font-family:Inter,system-ui,sans-serif;color:#fff;text-align:center}
  #dm-card.on{opacity:1}
  #dm-card .k{color:#4fb3ff;font-weight:700;letter-spacing:4px;text-transform:uppercase;font-size:15px;opacity:0;transform:translateY(14px);transition:all .6s .2s}
  #dm-card h1{font-size:64px;margin:14px 0 10px;font-weight:800;letter-spacing:-1px;opacity:0;transform:translateY(24px);transition:all .7s .35s}
  #dm-card .line{height:4px;width:0;margin:0 auto 18px;border-radius:4px;background:linear-gradient(90deg,#4fb3ff,#3fd0a0);transition:width .9s .6s}
  #dm-card p{font-size:24px;color:#b9c7dc;margin:0;opacity:0;transform:translateY(14px);transition:all .6s .8s}
  #dm-card.on .k,#dm-card.on h1,#dm-card.on p{opacity:1;transform:none}
  #dm-card.on .line{width:160px}`;
  const ready = (f) => (document.body ? f() : addEventListener('DOMContentLoaded', f));
  ready(() => {
    document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
    document.body.insertAdjacentHTML('beforeend', `<div id="dm-cap"></div><div id="dm-card"></div>
      <svg id="dm-cur" viewBox="0 0 24 24" style="transform:translate(640px,420px)"><path d="M3 2l7.5 19 2.6-7.4L20.5 11z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>`);
  });
  window.__demo = {
    cursorTo(x, y) { document.getElementById('dm-cur').style.transform = `translate(${x - 4}px,${y - 3}px)`; },
    caption(n, total, title, sub) {
      const c = document.getElementById('dm-cap'); c.classList.remove('on');
      setTimeout(() => { c.innerHTML = `<div class="n">${n}</div><div><b>${title}</b><span>${sub ?? ''}</span></div><div class="bar"><i style="width:${((n - 1) / total) * 100}%"></i></div>`;
        c.offsetWidth; c.classList.add('on'); requestAnimationFrame(() => { c.querySelector('.bar i').style.width = `${(n / total) * 100}%`; }); }, 350);
    },
    card({ kicker = '', title, sub = '', ms = 3500 }) {
      const c = document.getElementById('dm-card');
      c.innerHTML = `<div><div class="k">${kicker}</div><h1>${title}</h1><div class="line"></div><p>${sub}</p></div>`;
      document.getElementById('dm-cap').classList.remove('on');
      c.offsetWidth; c.classList.add('on'); setTimeout(() => c.classList.remove('on'), ms - 700);
    },
  };
};

async function record(name, browser) {
  const sc = SCENES[name]; if (!sc) throw new Error(`nieznany scenariusz: ${name}`);
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'preview-'));
  const desk = sc.screen === 'desktop';
  const ctx = await browser.newContext(desk ? { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, locale: 'pl-PL' } : { ...devices['Pixel 7'], locale: 'pl-PL' });
  if (process.env.LIBS) await ctx.route('https://cdn.jsdelivr.net/**', (r) => {
    const u = r.request().url();
    const f = u.includes('supabase') ? path.join(process.env.LIBS, 'sb.bundle.js') : path.join(process.env.LIBS, 'node_modules/three', u.split(/three@[^/]+\//)[1]);
    r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(f) });
  });
  await ctx.addInitScript(([data]) => { if (!sessionStorage.getItem('preview')) { sessionStorage.setItem('preview', 1); localStorage.clear(); localStorage.setItem('hes.data.v2', data); } }, [JSON.stringify(sc.data)]);
  await ctx.addInitScript(desk ? STUDIO : TAPS);
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${PORT}/index.html?db=prod`);
  await p.waitForFunction(() => { const l = document.getElementById('app-loading'); return !l || l.hidden || getComputedStyle(l).display === 'none'; }, null, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(1500);                       // ekran wczytywania nie trafia do filmu
  // klatki z przeglądarki (screencast CDP) w rozdzielczości urządzenia – wbudowane nagrywanie Playwrighta zapisuje piksele CSS
  const cdp = await ctx.newCDPSession(p), frames = [], FPS = 30;
  if (sc.frames) {
    // zegar strony stoi; każda klatka: +1/30 s (timery, requestAnimationFrame, animacje CSS), potem zrzut ekranu
    await p.clock.install(); await p.clock.pauseAt(new Date(Date.now() + 1000));
    const sync = () => { const t = performance.now();
      for (const a of document.getAnimations()) {
        if (a.__t0 === undefined) { a.__t0 = t; a.pause(); }
        const lt = t - a.__t0, end = a.effect?.getComputedTiming().endTime ?? 0;
        if (Number.isFinite(end) && lt >= end) a.finish(); else a.currentTime = lt;
      } };
    hold = async (pg, ms) => {
      for (let k = 0; k < Math.round(ms * FPS / 1000); k++) {
        await pg.clock.runFor(1000 / FPS); await pg.evaluate(sync);
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
        const f = path.join(dir, `f${String(frames.length).padStart(5, '0')}.jpg`); fs.writeFileSync(f, Buffer.from(data, 'base64'));
        frames.push({ f, t: frames.length / FPS });
        if (frames.length % 300 === 0) process.stdout.write(`  ${name}: ${frames.length / FPS} s\n`);
      }
    };
  } else hold = (pg, ms) => pg.waitForTimeout(ms);
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const f = path.join(dir, `f${String(frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(f, Buffer.from(data, 'base64')); frames.push({ f, t: metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  if (!sc.frames) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: desk ? 1920 : 1200, maxHeight: desk ? 1080 : 2600 });
  if (desk) await p.evaluate(() => { const c = document.getElementById('dm-card'); c.style.transition = 'none'; c.innerHTML = ''; c.classList.add('on'); c.offsetWidth; c.style.transition = ''; });   // start od ciemnej planszy
  await sc.run(p);
  if (!sc.frames) await cdp.send('Page.stopScreencast');
  await ctx.close();
  // klatka trwa do następnej (screencast wysyła klatki tylko przy zmianach)
  const list = frames.map((x, k) => `file '${x.f}'\nduration ${((frames[k + 1]?.t ?? x.t + 1) - x.t).toFixed(3)}`).join('\n') + `\nfile '${frames.at(-1).f}'\n`;
  fs.writeFileSync(path.join(dir, 'list.txt'), list);
  const mp4 = path.join(OUT, `${name}.mp4`), jpg = path.join(OUT, `${name}.jpg`);
  fs.mkdirSync(OUT, { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', desk ? 'scale=1920:1080,fps=30' : 'scale=720:-2,fps=30', '-c:v', 'libx264', '-preset', 'slow', '-crf', desk ? '25' : '28', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', mp4]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...(sc.poster ? ['-ss', String(sc.poster)] : ['-sseof', '-0.5']), '-i', mp4, '-frames:v', '1', '-q:v', '5', jpg]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`✔ ${path.relative(ROOT, mp4)} (${(fs.statSync(mp4).size / 1024).toFixed(0)} KB)`);
}

(async () => {
  const names = process.argv.slice(2);
  if (!names.length) { console.log('Scenariusze:', Object.keys(SCENES).join(', ')); return; }
  const server = spawn('python3', [path.join(ROOT, 'tools/serve.py'), String(PORT)], { cwd: ROOT, stdio: 'ignore' });
  try {
    await new Promise((r) => setTimeout(r, 800));
    const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
    for (const n of names) await record(n, browser);
    await browser.close();
  } finally { server.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
