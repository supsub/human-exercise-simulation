#!/usr/bin/env node
// Podgląd funkcji: krótki filmik (MP4, ekran telefonu) nagrywany automatycznie – skrypt klika po aplikacji,
// stuknięcia widać jako kółko. Wynik: docs/video/<nazwa>.mp4 + klatka-plakat docs/video/<nazwa>.jpg.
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

const SCENES = {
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

async function record(name, browser) {
  const sc = SCENES[name]; if (!sc) throw new Error(`nieznany scenariusz: ${name}`);
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'preview-'));
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'pl-PL' });
  if (process.env.LIBS) await ctx.route('https://cdn.jsdelivr.net/**', (r) => {
    const u = r.request().url();
    const f = u.includes('supabase') ? path.join(process.env.LIBS, 'sb.bundle.js') : path.join(process.env.LIBS, 'node_modules/three', u.split(/three@[^/]+\//)[1]);
    r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(f) });
  });
  await ctx.addInitScript(([data]) => { if (!sessionStorage.getItem('preview')) { sessionStorage.setItem('preview', 1); localStorage.clear(); localStorage.setItem('hes.data.v2', data); } }, [JSON.stringify(sc.data)]);
  await ctx.addInitScript(TAPS);
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${PORT}/index.html?db=prod`);
  await p.waitForFunction(() => { const l = document.getElementById('app-loading'); return !l || l.hidden || getComputedStyle(l).display === 'none'; }, null, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(1500);                       // ekran wczytywania nie trafia do filmu
  // klatki z przeglądarki (screencast CDP) w rozdzielczości urządzenia – wbudowane nagrywanie Playwrighta zapisuje piksele CSS
  const cdp = await ctx.newCDPSession(p), frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const f = path.join(dir, `f${String(frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(f, Buffer.from(data, 'base64')); frames.push({ f, t: metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1200, maxHeight: 2600 });
  await sc.run(p);
  await cdp.send('Page.stopScreencast'); await ctx.close();
  // klatka trwa do następnej (screencast wysyła klatki tylko przy zmianach)
  const list = frames.map((x, k) => `file '${x.f}'\nduration ${((frames[k + 1]?.t ?? x.t + 1) - x.t).toFixed(3)}`).join('\n') + `\nfile '${frames.at(-1).f}'\n`;
  fs.writeFileSync(path.join(dir, 'list.txt'), list);
  const mp4 = path.join(OUT, `${name}.mp4`), jpg = path.join(OUT, `${name}.jpg`);
  fs.mkdirSync(OUT, { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', 'scale=720:-2,fps=30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', mp4]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-sseof', '-0.5', '-i', mp4, '-frames:v', '1', '-q:v', '5', jpg]);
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
