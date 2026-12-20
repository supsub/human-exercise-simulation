import { createClient } from '@supabase/supabase-js';
import { DB } from './config.js';
import { VERSION, BUILT } from './version.js';
import * as planner from './plan/planView.js';
import { getSex, setSex, onSex } from './sex.js';
import { askConfirm, askChoice } from './dialog.js';
import { t, LANG, setLang, dayMonth } from './i18n.js';
const parseIso = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };

// Konto i synchronizacja planów między urządzeniami (Supabase: logowanie Google, tabela user_data;
// link w mailu tylko na lokalnej bazie testowej – maile w podglądzie Mailpit).
// - bez logowania aplikacja działa jak dotąd – wszystko w pamięci przeglądarki,
// - po zalogowaniu: plany i treningi zapisują się na koncie (jeden dokument JSON na użytkownika),
// - zmiany są zawsze najpierw zapisywane lokalnie; bez internetu czekają i wysyłają się po powrocie sieci,
// - pierwsze logowanie na nowym urządzeniu: dane z konta + lokalne plany o nazwach, których na koncie nie ma.

// testy (tools/smoke.html): aplikacja w ramce strony testowej korzysta z jej udawanego serwera (window.__hesFetch rodzica)
const testFetch = (() => { try { return window.parent !== window && window.parent.__hesFetch; } catch { return null; } })();
const sb = createClient(DB.url, DB.key, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true },
  ...(testFetch ? { global: { fetch: (url, opts) => testFetch(url, opts, window) } } : {}) });
const META = `hes.sync.${DB.name}`;   // { uid, at: updated_at ostatnio zgodnej wersji, sent: JSON ostatnio wysłanych danych }
const $ = (id) => document.getElementById(id);
const ui = { btn: $('auth-open'), dlg: $('auth-dialog'), close: $('auth-close'), out: $('auth-out'), inn: $('auth-in'),
  google: $('auth-google'), mailForm: $('auth-mail'), email: $('auth-email'), msg: $('auth-msg'), who: $('auth-who'),
  status: $('auth-status'), logout: $('auth-logout'), pic: $('auth-pic') };

// Start: zapisana sesja (albo powrót z logowania Google) → ekran wczytywania, aż przyjdą plany z konta;
// bez sesji → od razu tryb gościa (przykładowy plan, bez migania pustą kartką)
const AUTH_KEY = `sb-${new URL(DB.url).hostname.split('.')[0]}-auth-token`;
const loading = $('app-loading');
let waiting = true;
if (localStorage.getItem(AUTH_KEY) || /[?&]code=/.test(location.search)) setTimeout(ready, 10000);   // bez sieci nie czekamy w nieskończoność
else { planner.setGuest(true); setTimeout(ready, 50); }   // gość: plan rysuje się synchronicznie przy starcie (main.js) – zaraz po nim
function ready() {
  if (!waiting) return;
  waiting = false;
  loading.classList.add('fade');
  setTimeout(() => (loading.hidden = true), 300);
}

let user = null, state = 'off', timer = null, busy = false, again = false;
let leaving = false, conflicts = 0;   // trwa wylogowanie: żadnej wymiany z kontem (czyszczenie danych w przeglądarce nie może trafić na konto)
const done = () => { busy = false; if (again) { again = false; setTimeout(pull, 0); } };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const meta = () => { try { return JSON.parse(localStorage.getItem(META)) ?? {}; } catch { return {}; } };
const setMeta = (m) => localStorage.setItem(META, JSON.stringify(m));
// Dane konta: plany, treningi i ustawienia (sylwetka) – jedna wersja na wszystkich urządzeniach.
// Porównujemy postać kanoniczną (klucze posortowane): baza (jsonb) zmienia kolejność kluczy, a zwykły JSON.stringify
// widziałby wtedy „zmianę” i urządzenia odsyłałyby sobie dane w kółko.
const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]])) : v));
// v – numer formatu danych: baza odrzuca zapis z niższym numerem (stara wersja aplikacji nie nadpisze nowszych danych,
// supabase/migrations/…_user_data_format_guard.sql). Podbijamy przy każdej zmianie formatu.
const DATA_V = 4;   // 3: zapisy treningów (sessions), 4: okresy realizacji planów (active)
const payload = () => { const { plans, workouts, sessions = [], active = [] } = planner.getData(); return canon({ v: DATA_V, plans, workouts, sessions, active, settings: { sex: getSex() } }); };
// treningi z dwóch stron: każdy osobno, wygrywa nowsza wersja (upd) – zmiana dnia na telefonie nie gubi zmiany innego dnia na komputerze
function mergeSessions(remote = [], local = []) {
  const byId = new Map(remote.map((x) => [x.id, x]));
  for (const x of local) if (!byId.has(x.id) || (x.upd ?? 0) > (byId.get(x.id).upd ?? 0)) byId.set(x.id, x);
  return [...byId.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
const applySettings = (st) => { if (st?.sex) setSex(st.sex); };

// --- scalanie: dane z konta + lokalne plany (po nazwie) i treningi, których na koncie brak ---
function merge(remote, local) {
  const out = { v: DATA_V, plans: [...remote.plans], workouts: [...remote.workouts], sessions: mergeSessions(remote.sessions, local.sessions), active: remote.active?.length ? remote.active : local.active ?? [], settings: remote.settings ?? local.settings };
  const names = new Set(out.plans.map((p) => p.name)), wIds = new Set(out.workouts.map((w) => w.id));
  const wNames = new Set(out.workouts.map((w) => w.name));
  const used = (p) => p.variants.some((id) => local.workouts.find((w) => w.id === id)?.items.length);
  for (const p of local.plans) if (!names.has(p.name) && used(p)) {   // pusty domyślny plan gościa nie trafia na konto
    out.plans.push(p);
    for (const id of p.variants) {
      const w = local.workouts.find((x) => x.id === id);
      if (w && !wIds.has(w.id)) { out.workouts.push(w); wIds.add(w.id); }
    }
  }
  for (const w of local.workouts) if (!wIds.has(w.id) && !wNames.has(w.name) && w.items.length) out.workouts.push(w);
  return out;
}

// Plan ułożony przed zalogowaniem: przy logowaniu na konto, które ma już plany, nie znika po cichu – pytamy, czy dołączyć go do konta.
// Liczy się tylko plan z treścią (ćwiczenia w treningach albo zapisane treningi dnia); pusty domyślny plan gościa pomijamy.
function guestContent(local) {
  const has = (p) => p.variants.some((id) => local.workouts.find((w) => w.id === id)?.items.length);
  const plans = local.plans.filter(has);
  return plans.length ? plans : null;
}
// Dołączenie planu gościa do konta. Nic z konta nie jest nadpisywane po cichu:
//  – zapisany trening z konta wygrywa: trening gościa z dnia, w którym na koncie już jest zapis, jest pomijany,
//  – kalendarz (od kiedy realizowany plan) – tylko gdy calendar = true; zmiany planu konta pokazujemy wcześniej w pytaniu.
function withGuest(remote, local, plans, calendar = true) {
  const taken = new Set((remote.sessions ?? []).map((x) => x.date));
  const guestSes = (local.sessions ?? []).filter((x) => !taken.has(x.date));
  const out = { ...remote, plans: [...remote.plans], workouts: [...remote.workouts], sessions: mergeSessions(remote.sessions, guestSes) };
  const pNames = new Set(out.plans.map((p) => p.name)), wNames = new Set(out.workouts.map((w) => w.name)), wIds = new Set(out.workouts.map((w) => w.id));
  // ta sama nazwa co na koncie → dopisek, żeby się nie myliło („Mój plan (bez logowania)”)
  const name = (n, set) => { let x = n, k = 1; while (set.has(x)) x = t('{name} (bez logowania)', { name: n }) + (k++ > 1 ? ` ${k - 1}` : ''); set.add(x); return x; };
  const added = [], names = {};
  for (const p of plans) {
    const np = { ...p, name: name(p.name, pNames) };
    out.plans.push(np); added.push(np.id); names[np.id] = np.name;
    for (const id of p.variants) {
      const w = local.workouts.find((x) => x.id === id);
      if (w && !wIds.has(w.id)) { out.workouts.push({ ...w, name: name(w.name, wNames) }); wIds.add(w.id); }
    }
  }
  // kalendarz gościa: „realizuję plan X od dnia…” dla dołączonych planów – na wspólną oś czasu z kontem
  // (ten sam dzień startu → wygrywa plan gościa; np. konto: A od 1.11, gość: Mój plan od 25.11 → do 24.11 A, potem Mój plan)
  const mine = (local.active ?? []).filter((x) => added.includes(x.planId));
  const acc = [...(remote.active ?? [])].sort((a, b) => (a.from < b.from ? -1 : 1));
  // co zmieniłoby się w kalendarzu konta: od dnia startu planu gościa zamiast planu, który konto realizowało wtedy
  const changes = mine.map((x) => ({ from: x.from, guest: names[x.planId], was: remote.plans.find((p) => p.id === acc.filter((a) => a.from <= x.from).at(-1)?.planId)?.name }))
    .filter((c) => c.was);
  if (calendar) {
    const byFrom = new Map(acc.map((x) => [x.from, x]));
    for (const x of mine) byFrom.set(x.from, { planId: x.planId, from: x.from });
    out.active = [...byFrom.values()].sort((a, b) => (a.from < b.from ? -1 : 1));
  }
  return { data: out, added, changes, kept: (local.sessions ?? []).length - guestSes.length, calendar: mine.length > 0 };
}
async function offerGuest(local) {
  const plans = guestContent(local);
  if (!plans || !user || leaving) return;
  const exs = plans.reduce((n, p) => n + p.variants.reduce((m, id) => m + (local.workouts.find((w) => w.id === id)?.items.length ?? 0), 0), 0);
  const acc = () => { const c = planner.getData(); return { plans: c.plans, workouts: c.workouts, sessions: c.sessions ?? [], active: c.active ?? [] }; };
  const preview = withGuest(acc(), local, plans);
  const head = t('Na koncie masz już plany. Plan „{name}” ({n} ćw.), ułożony przed zalogowaniem, możesz dodać do konta – inaczej zostanie pominięty.', { name: plans.map((p) => p.name).join('”, „'), n: exs });
  const warn = [
    ...preview.changes.map((c) => t('Uwaga: od {d} kalendarz realizowałby „{a}” zamiast „{b}”.', { d: dayMonth(parseIso(c.from)), a: c.guest, b: c.was })),
    ...(preview.kept ? [t('Dni z zapisanym treningiem na koncie: {n} – zostaje ten z konta.', { n: preview.kept })] : []),
  ];
  let mode;
  if (preview.changes.length) {
    // dołączenie zmieniłoby kalendarz konta – pokazujemy to i dajemy wybór
    mode = await askChoice(t('Dodać plan ułożony bez logowania?'), `${head}\n\n${warn.join('\n')}`,
      { ok: t('Dodaj z kalendarzem'), alt: t('Dodaj bez zmiany kalendarza'), cancel: t('Pomiń') });
  } else {
    const yes = await askConfirm(t('Dodać plan ułożony bez logowania?'), warn.length ? `${head}\n\n${warn.join('\n')}` : head,
      { ok: t('Dodaj do konta'), cancel: t('Pomiń'), danger: false });
    mode = yes ? 'ok' : null;
  }
  if (!mode || !user || leaving) return;
  const { data, added } = withGuest(acc(), local, plans, mode === 'ok');
  planner.setData(data);
  planner.selectPlan(added[0]);
  push(true);
}

async function pull() {
  if (!user || leaving) return;
  if (paused) return setState('pause');   // przerwa techniczna: nic nie pobieramy ani nie wysyłamy
  if (busy) { again = true; return; }   // trwa inna wymiana – sprawdzimy ponownie zaraz po niej
  busy = true; setState('sync');
  let send = false;
  try {
    const { data: row, error } = await sb.from('user_data').select('data, updated_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if ((row?.data?.v ?? 0) > DATA_V) return updateApp();   // dane z nowszej wersji aplikacji – najpierw aktualizacja
    const m = meta(), local = JSON.parse(payload());
    const known = m.uid === user.id;                          // to urządzenie już synchronizowało to konto
    const dirty = known && m.sent !== canon(local);           // lokalne zmiany jeszcze niewysłane
    const remoteChanged = row && (!known || row.updated_at !== m.at);
    if (!row) { setMeta({ uid: user.id, at: null, sent: m.uid === user.id ? m.sent : '' }); send = true; }   // konto puste – pierwszy zapis
    else if (!remoteChanged && dirty) send = true;            // tylko tu są zmiany – wysyłamy
    else if (remoteChanged) {
      // nowe urządzenie / logowanie z trybu gościa: konto z planami wygrywa w całości (plany gościa tylko w kopii hes.backup);
      // do pustego konta trafia to, co ułożono jako gość. Niewysłane zmiany z tego samego konta są scalane.
      const fresh = { ...row.data, v: DATA_V, sessions: row.data.sessions ?? [], active: row.data.active ?? [], settings: row.data.settings ?? local.settings };
      const next = dirty ? merge(row.data, local) : !known && !row.data.plans?.length ? merge(row.data, local) : fresh;
      // logowanie z trybu gościa na konto z planami: plan gościa z treścią – pytanie po wczytaniu konta (nie znika po cichu)
      if (next === fresh && !known && guestContent(local)) setTimeout(() => offerGuest(local), 400);
      // kopia zapasowa planów z tej przeglądarki, zanim zastąpią je dane z konta (hes.backup – do ręcznego odzyskania)
      if (local.plans.length && canon({ plans: next.plans, workouts: next.workouts }) !== canon({ plans: local.plans, workouts: local.workouts })) localStorage.setItem('hes.backup', JSON.stringify({ at: new Date().toISOString(), data: local }));
      setMeta({ uid: user.id, at: row.updated_at, sent: canon(row.data) });
      planner.setData({ plans: next.plans, workouts: next.workouts, sessions: next.sessions ?? [], active: next.active ?? [] });
      applySettings(next.settings);
      send = canon(next) !== canon(row.data);
    }
    if (!send) setState('ok');
  } catch (e) {
    console.warn('sync pull', e); setState('err'); checkStatus();   // może właśnie zaczęła się przerwa techniczna
  } finally { done(); }
  if (send) await push(true);
}

async function push(now = false) {
  if (!user || leaving) return;
  clearTimeout(timer);
  if (paused) return setState('pause');   // zmiany zostają w telefonie; wyślą się po przerwie (pull po jej końcu)
  if (!now) { setState('wait'); timer = setTimeout(() => push(true), 1500); return; }
  if (busy) { timer = setTimeout(() => push(true), 800); return; }
  const body = payload();
  if (meta().uid === user.id && meta().sent === body) { setState('ok'); return; }
  // bezpiecznik: pusty stan nadpisałby plany na koncie – wysyłamy go tylko, gdy użytkownik sam usunął ostatni plan
  const hadPlans = (() => { try { return JSON.parse(meta().sent ?? 'null')?.plans?.length > 0; } catch { return false; } })();
  if (!JSON.parse(body).plans.length && hadPlans && !planner.emptiedByUser()) { console.warn('sync: pomijam wysłanie pustego stanu'); return; }
  // Zapis warunkowy – nigdy „na ślepo”: aktualizujemy tylko wersję konta, którą to urządzenie zna (updated_at),
  // a nowy wiersz wyłącznie wstawiamy. Jeśli na koncie jest coś innego (inne urządzenie, wyścig przy logowaniu),
  // zapis się nie uda – wtedy pobieramy konto i scalamy (pull), zamiast nadpisywać cudze plany.
  busy = true; setState('sync');
  let conflict = false;
  try {
    const m = meta(), data = JSON.parse(body);
    const q = m.uid === user.id && m.at
      ? sb.from('user_data').update({ data }).eq('user_id', user.id).eq('updated_at', m.at).select('updated_at')
      : sb.from('user_data').insert({ user_id: user.id, data }).select('updated_at');
    const { data: rows, error } = await q;
    if (/outdated_client/.test(error?.message ?? '')) return updateApp();   // na koncie dane z nowszej wersji aplikacji
    if (error?.code === '23505' || (!error && !rows?.length)) conflict = true;   // wiersz już jest / zmienił się w międzyczasie
    else if (error) throw error;
    else { setMeta({ uid: user.id, at: rows[0].updated_at, sent: body }); setState('ok'); }
  } catch (e) {
    console.warn('sync push', e); setState('err'); checkStatus();
  } finally { done(); }
  if (conflict && conflicts++ < 3) { console.warn('sync: konto zmieniło się w międzyczasie – pobieram i scalam'); await pull(); }
  else if (conflict) setState('err');
  else conflicts = 0;
}

// --- interfejs ---
const LABEL = { off: '', ok: t('Zapisane na koncie'), wait: t('Zapisuję…'), sync: t('Synchronizuję…'), err: t('Brak połączenia – zmiany są w telefonie, wyślą się później'),
  pause: t('Przerwa techniczna – zmiany są w telefonie, wyślą się po przerwie') };
function setState(s) {
  state = s;
  if (s === 'ok' || s === 'err' || s === 'pause') ready();   // pierwsza wymiana z kontem zakończona
  ui.btn.dataset.state = user ? s : 'off';
  ui.btn.title = user ? `${user.email} – ${LABEL[s]}` : t('Zaloguj się, żeby mieć plany na każdym urządzeniu');
  ui.status.textContent = LABEL[s];
  ui.status.className = `auth-status ${s}`;
}
function renderUser() {
  ui.inn.hidden = !user; ui.out.hidden = !!user;
  const name = user?.user_metadata?.full_name || user?.email || '';
  const first = name.split(/[ @]/)[0], pic = user?.user_metadata?.avatar_url || user?.user_metadata?.picture;
  const av = pic ? `<img class="av" src="${esc(pic)}" alt="" referrerpolicy="no-referrer">` : `<span class="av">${esc(first[0]?.toUpperCase() ?? '?')}</span>`;
  ui.btn.innerHTML = user ? `${av}<span class="lbl">${esc(first)}</span>` : `<span class="lbl">${t('Zaloguj się')}</span>`;
  ui.pic.hidden = !pic; if (pic) ui.pic.src = pic;
  ui.who.textContent = user ? `${name}${user.email && user.email !== name ? ` (${user.email})` : ''}` : '';
  setState(user ? state : 'off');
}

ui.btn.onclick = () => { ui.dlg.hidden = !ui.dlg.hidden; ui.msg.textContent = ''; $('settings-dialog').hidden = true; };
ui.close.onclick = () => (ui.dlg.hidden = true);
// Ustawienia (⚙): funkcje poboczne – twarz na modelu, o projekcie
const set = { btn: $('settings-open'), dlg: $('settings-dialog') };
{ const [d, tm] = BUILT.split(' '), [y, m, dd] = d.split('-');
  $('app-version').textContent = `${t('wersja')} ${VERSION} · ${dd}.${m}.${y} ${tm}${DB.name !== 'prod' ? ` · ${t('baza lokalna')}` : ''}`; }
set.btn.onclick = () => { set.dlg.hidden = !set.dlg.hidden; ui.dlg.hidden = true; };
// sylwetka modelu: mężczyzna / kobieta – zmienia się od razu, okienko zostaje otwarte
const sexBtns = [...$('sex-switch').children];
const showSex = () => sexBtns.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.sex === getSex())));
sexBtns.forEach((b) => (b.onclick = () => { setSex(b.dataset.sex); showSex(); }));
showSex();
// język: zmiana przeładowuje stronę (dane zostają)
for (const b of $('lang-switch').children) {
  b.setAttribute('aria-checked', String(b.dataset.lang === LANG));
  b.onclick = () => { if (b.dataset.lang !== LANG) setLang(b.dataset.lang); };
}
$('face-open').addEventListener('click', () => (set.dlg.hidden = true));   // twarz otwiera własny panel
document.addEventListener('pointerdown', (e) => {                         // klik poza okienkiem je zamyka
  for (const m of [ui, set]) if (!m.dlg.hidden && !m.dlg.contains(e.target) && !m.btn.contains(e.target)) m.dlg.hidden = true;
});
const back = () => location.origin + location.pathname;
ui.google.onclick = async () => {
  await checkStatus(); if (paused) return;   // karta otwarta przed przerwą: nie logujemy w trakcie przerwy
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back() } });
  if (error) ui.msg.textContent = `${t('Nie udało się:')} ${error.message}`;
};
ui.mailForm.onsubmit = async (e) => {
  e.preventDefault();
  ui.msg.textContent = t('Wysyłam…');
  const { error } = await sb.auth.signInWithOtp({ email: ui.email.value.trim(), options: { emailRedirectTo: back() } });
  ui.msg.textContent = error ? `${t('Nie udało się:')} ${error.message}` : t('Sprawdź skrzynkę i kliknij link w mailu.');
};
// Wylogowanie: plany zostają na koncie, a to urządzenie wraca do trybu gościa (nikt po nas ich tu nie zobaczy).
// Nie może się „zawiesić”: wysyłka zmian i wylogowanie na serwerze mają limit czasu, a sesja i dane
// w przeglądarce są czyszczone zawsze – na końcu strona wczytuje się od nowa jako gość.
const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r({ timeout: true }), ms))]);
ui.logout.onclick = async () => {
  ui.logout.disabled = true; ui.logout.textContent = t('Wylogowuję…');
  try {
    await within(push(true), 4000);
    if (state === 'err' && !await askConfirm(t('Wylogować mimo to?'), t('Ostatnie zmiany nie są jeszcze zapisane na koncie (brak połączenia). Te zmiany przepadną.'), { ok: t('Wyloguj') })) {
      ui.logout.disabled = false; ui.logout.textContent = t('Wyloguj');
      return;
    }
    leaving = true; clearTimeout(timer);   // od tej chwili nic nie trafia na konto
    ui.dlg.hidden = true;                   // ekran wylogowania zamiast znikających pól – aż strona wczyta się od nowa
    loading.querySelector('p').textContent = t('Wylogowuję…');
    loading.classList.remove('fade'); loading.hidden = false;
    await within(sb.auth.signOut({ scope: 'local' }), 3000);
  } catch (e) { console.warn('logout', e); }
  leaving = true; clearTimeout(timer); user = null;
  forget();
  location.replace(back());
};
function forget() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(AUTH_KEY)) localStorage.removeItem(k);   // sesja (i ślad logowania PKCE)
  localStorage.removeItem(META);
  planner.setData({ plans: [], workouts: [] });   // dane konta znikają z tej przeglądarki
}

// Na żywo: zmiana zapisana na innym urządzeniu przychodzi od razu (Supabase Realtime) – pobieramy ją.
// Własne zapisy też wracają jako zdarzenia, ale mają znany już znacznik czasu, więc je pomijamy.
let live = null;
function listen() {
  if (live) { sb.removeChannel(live); live = null; }
  if (!user) return;
  live = sb.channel(`user_data:${user.id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_data', filter: `user_id=eq.${user.id}` }, (ev) => {
      if (ev.new?.updated_at && ev.new.updated_at !== meta().at) pull();
    })
    // przerwa techniczna włączona / wyłączona – od razu
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'app_status' }, (ev) => setPaused(!!ev.new?.maintenance))
    .subscribe((status) => { if (status === 'SUBSCRIBED') { checkStatus(); pull(); } });   // po (ponownym) połączeniu nadrabiamy zmiany
}

// Przerwa techniczna (np. ćwiczenie awarii bazy, tools/backup/drill.sh): flaga w tabeli app_status, czytelna dla wszystkich.
// W przerwie ekran „Przerwa techniczna” zasłania całą stronę (nic się nie klika ani nie loguje – logowanie w przerwie
// po usunięciu kont założyłoby nowe, puste konto), a wymiana z kontem stoi; po przerwie ekran znika sam i wracamy do konta.
// Sprawdzamy przy starcie, powrocie do karty, błędzie wymiany z kontem, na żywo (Realtime) i co 20 s w trakcie przerwy.
let paused = false, pauseTimer = null;
async function checkStatus() {
  try {
    const { data, error } = await sb.from('app_status').select('maintenance').eq('id', 1).maybeSingle();
    if (!error) setPaused(!!data?.maintenance);
  } catch { /* bez sieci – sprawdzimy później */ }
}
function setPaused(on) {
  if (on === paused) return;
  paused = on;
  $('maintenance').hidden = !on;
  document.body.classList.toggle('maintenance', on);
  clearInterval(pauseTimer);
  if (on) { clearTimeout(timer); pauseTimer = setInterval(checkStatus, 20000); if (user) setState('pause'); }
  else if (user) pull();   // koniec przerwy: pobieramy konto i wysyłamy zmiany zrobione w trakcie
}
checkStatus();

// Sesja nieważna już przy starcie (wygasła albo serwer jej nie zna – np. po odtworzeniu kopii bazy), a to urządzenie
// synchronizowało konto: plany konta nie mogą zostać w trybie gościa. Czyścimy je jak przy wylogowaniu (są na koncie);
// niewysłane zmiany zostają w kopii hes.backup. Potem prośba o ponowne zalogowanie.
let firstAuth = true;
function sessionExpired() {
  const m = meta(), local = JSON.parse(payload());
  if (m.sent !== canon(local) && local.plans.length) localStorage.setItem('hes.backup', JSON.stringify({ at: new Date().toISOString(), data: local }));
  setTimeout(() => askLogin(t('Sesja wygasła – zaloguj się ponownie, żeby zobaczyć plany z konta.')), 0);
}
sb.auth.onAuthStateChange((event, session) => {
  const was = user?.id;
  user = session?.user ?? null;
  const expired = firstAuth && !user && !!meta().uid && !/[?&]code=/.test(location.search);
  firstAuth = false;
  renderUser();
  if (expired) sessionExpired();
  if (!user && (was || expired)) { localStorage.removeItem(META); planner.setData({ plans: [], workouts: [] }); }   // wylogowano (także na innej karcie)
  if (!user) { planner.setGuest(true); ready(); }
  else planner.setGuest(false);
  if (user?.id !== was) setTimeout(listen, 0);
  if (user && user.id !== was) setTimeout(pull, 0);   // poza callbackiem (zalecenie supabase-js)
  if (user && user.id !== was && /[?&]code=/.test(location.search)) history.replaceState(null, '', back());
});
planner.onSave(() => push());
onSex(() => { showSex(); push(); });   // sylwetka to część danych konta
// gość chce coś utworzyć albo zmienić – zapraszamy do logowania
const askLogin = (text) => { $('settings-dialog').hidden = true; ui.dlg.hidden = false; ui.msg.textContent = text; };
planner.onNeedLogin(() => askLogin(t('Zaloguj się, żeby tworzyć kolejne plany i zapisywać je na koncie.')));
$('guest-login').onclick = () => askLogin(t('Plan zostanie zapisany na Twoim koncie.'));
// Aktualizacja otwartej karty: nowa wersja aplikacji (src/version.js na serwerze) → przeładowanie.
// Przy powrocie do karty od razu; w tle co 10 min tylko, gdy karta jest schowana – nigdy w trakcie zapisu.
let updating = false;
function updateApp() {
  if (updating) return; updating = true;
  // zabezpieczenie przed pętlą: jeśli przed chwilą już się odświeżaliśmy, a dalej jest staro – tylko komunikat
  const last = +sessionStorage.getItem('hes.updatedAt') || 0;
  if (Date.now() - last < 60000) { setState('err'); ui.status.textContent = t('Jest nowsza wersja aplikacji – odśwież stronę.'); return; }
  sessionStorage.setItem('hes.updatedAt', String(Date.now()));
  loading.querySelector('p').textContent = t('Aktualizuję aplikację…');
  loading.classList.remove('fade'); loading.hidden = false;
  location.reload();
}
async function checkVersion(onlyHidden = false) {
  if (updating || leaving || state === 'wait' || state === 'sync') return;
  try {
    const txt = await (await fetch(`src/version.js?t=${Date.now()}`, { cache: 'no-store' })).text();
    const live = txt.match(/VERSION = '([^']+)'/)?.[1];
    if (live && live !== VERSION && (!onlyHidden || document.visibilityState === 'hidden')) updateApp();
  } catch { /* bez sieci – sprawdzimy później */ }
}
setInterval(() => checkVersion(true), 10 * 60 * 1000);

// Kilka kart tej samej przeglądarki: zmiana w jednej od razu w pozostałych (te same plany i sylwetka)
addEventListener('storage', (e) => {
  if (e.key === 'hes.data.v2' && e.newValue) planner.applyExternal(JSON.parse(e.newValue));
  if (e.key === 'hes.sex' && e.newValue) setSex(e.newValue);
});
addEventListener('online', () => pull());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { checkVersion(); checkStatus(); pull(); } else if (state === 'wait') push(true);
});
if (DB.name !== 'prod') { ui.btn.classList.add('dev-db'); ui.mailForm.hidden = false; }
