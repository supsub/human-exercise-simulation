import { paintMuscles, flyCamera, jumpCamera, controls, body, pickMuscle, showTooltip, cssColor, volumeColor, cssVolumeColor,
  updateBreathPuffs, updateStressMarkers, onMuscleTap, setScenery, WEEK_THRESHOLDS, DAY_THRESHOLDS } from '../scene.js';
import { MUSCLES, MUSCLE_BY_ID, LEG_MUSCLES } from '../muscles.js';
import { roleOf } from '../exercises/common.js';
import { EXERCISE_BY_ID, WEIGHTED } from '../exercises/index.js';
import { createPlayer } from '../player.js';
import { createFigure } from '../figure.js';
import { CATALOG, CATALOG_BY_ID, CATEGORIES, isTime, defaultAmount, amountRange, fmtSets, alternatives, measureOf, loadOf, addLoadHint, kgBasisLabel } from './catalog.js';
import { renderCalendar, celebrateDay } from './calendarView.js';
import { sortable } from './reorder.js';
import { askText, askConfirm } from '../dialog.js';
import { t as T, plural as P } from '../i18n.js';
import { renderSession, sessionFromWorkout, newSet, lastKg, dateLabel, weighted } from './sessionView.js';
import { DAYS, isoDate, parseDate, mondayOf, plannedOn, buildSchedule, worse, analyzePlan, emptyPlan, emptyWorkout, exampleData, migrateV1, volumeStatus, OPTIMAL_WEEKLY, LETTERS, WORKOUT_COLORS } from './analysis.js';

// Jedyny widok aplikacji: plan treningowy z modelem 3D.
// - treningi (warianty, np. „FBW A”) to bloki ćwiczeń niezależne od dni tygodnia,
// - plan: ile treningów w tygodniu i które warianty – harmonogram układa się sam (każdy wariant tyle samo razy),
// - bez wybranego ćwiczenia model pokazuje mapę obciążenia tygodnia albo jednego treningu,
// - wybrane ćwiczenie otwiera szczegóły po prawej: animacja, typowe błędy, figura, dodanie do wybranego treningu.

const STORAGE_KEY = 'hes.data.v2';       // plany i treningi (wspólne dla kart tej przeglądarki)
const CURRENT_KEY = 'hes.currentId';     // wybrany plan – osobno, żeby zmiana wyboru nie była „zmianą danych”
const STORAGE_V1 = 'hes.plans.v1';
const PLAN_CAMERA = [[0, 1.25, 3.4], [0, 0.95, 0]];
const $ = (id) => document.getElementById(id);
const ui = {
  select: $('plan-select'), days: $('plan-days'), schedule: $('plan-schedule'), workoutNew: $('workout-new'),
  newBtn: $('plan-new'), renameBtn: $('plan-rename'), deleteBtn: $('plan-delete'), createBtn: $('plan-create'),
  calendar: $('calendar-view'), leftSwitch: $('left-switch'),
  focus: $('plan-focus'), legend: $('plan-legend'), score: $('plan-score'), groups: $('plan-groups'), warnings: $('plan-warnings'), recs: $('plan-recs'),
  panel: $('picker'), panelTitle: $('picker-title'), panelClose: $('picker-close'),
  browse: $('picker-browse'), search: $('picker-search'), cats: $('picker-cats'), list: $('picker-list'),
  detail: $('picker-detail'), dTop: $('d-top'), dAlts: $('d-alts'), loadSwitch: $('load-switch'), dInfo: $('d-info'), dTech: $('d-technique'), dMuscles: $('d-muscles'),
  exAction: $('ex-action'), bar: $('player-bar'), play: $('play'), speed: $('speed'), pbName: $('pb-name'), pbClose: $('pb-close'),
};
// Telefon: wybór ćwiczenia z planu nie zasłania planu – model ćwiczy, a opis / błędy / mięśnie
// otwierają się przyciskami na pasku pod modelem (arkusz z jedną sekcją, bez długiego przewijania)
const phone = () => matchMedia('(max-width: 760px)').matches;

const player = createPlayer(body.resolvePose);
const figure = createFigure($('figure'));

let store = load();
let analysis = null;
let focusId = null;         // wybrany trening (mapa jego mięśni na modelu, cel przycisku "Dodaj do")
let selected = null;        // { ex: pozycja katalogu, anim: definicja animacji | null, from: 'plan' | 'list' }
let browseId = null;        // trening, dla którego otwarto listę ćwiczeń (cel szybkiego dodawania)
let browseMuscle = null;    // lista „ćwiczenia na mięsień” (kliknięty mięsień na modelu)
let browseGroup = null;     // lista „ćwiczenia na partię” (z analizy planu): { name, ids }
let browseCat = null;
let browseSession = null;   // lista ćwiczeń otwarta z zapisu treningu (dodawanie do tego dnia, nie do planu)
let openSessionId = null;   // otwarty zapis treningu (w widoku kalendarza)
// wariant „z obciążeniem” ćwiczenia z masą ciała: w otwartym treningu dnia – ustawienie karty ćwiczenia,
// poza nim – przełącznik w widoku ćwiczenia (pamiętany do końca wizyty)
const weightView = new Set();
const sessionItem = (ex) => (view === 'calendar' ? openSession()?.items.find((it) => it.exId === ex.id) : null) ?? null;
const isWeighted = (ex) => loadOf(ex) === 'body' && (sessionItem(ex) ? weighted(ex, sessionItem(ex)) : weightView.has(ex.id));
const animFor = (ex) => (ex.animated ? (isWeighted(ex) && WEIGHTED[ex.id]) || EXERCISE_BY_ID[ex.animated] : null);
function setWeighted(ex, on) {
  const it = sessionItem(ex);
  if (it) { it.weighted = on; if (!on) it.sets.forEach((x) => { x.kg = null; }); openSession().upd = Date.now(); }
  else if (on) weightView.add(ex.id); else weightView.delete(ex.id);
  selectExercise(ex, selected?.from ?? 'plan', { wid: selected?.wid, keepPanel: true });
}
let editKey = null;         // rozwinięte ćwiczenie w planie (`${treningId}:${ćwiczenieId}`) – panel serii / powtórzeń
let altsOpen = false;       // rozwinięta lista zamienników
let altBase = null;         // ćwiczenie, dla którego szukamy zamienników (zostaje, gdy podglądamy zamiennik)
// ---------- Okresy realizacji planów (kalendarz): store.active = [{ planId, from: 'RRRR-MM-DD' }] ----------
function periods() {
  const list = [...(store.active ?? [])].sort((a, b) => (a.from < b.from ? -1 : 1));
  return list.map((x, i) => {
    const nxt = list[i + 1], to = nxt ? isoDate(new Date(parseDate(nxt.from).getTime() - 864e5)) : null;
    return { plan: store.plans.find((p) => p.id === x.planId), from: x.from, to };
  }).filter((x) => x.plan);
}
// kolor planu w kalendarzu (inna paleta niż kolory treningów, żeby okres planu nie mylił się z wariantem)
const PLAN_COLORS = ['#8b7cff', '#ff9f5a', '#3fd0a0', '#ff6fb0', '#e8c547', '#5ec3f2', '#b7d65a', '#c98a6b'];
const planColor = (id) => PLAN_COLORS[Math.max(0, store.plans.findIndex((p) => p.id === id)) % PLAN_COLORS.length];
const activeOn = (iso) => periods().filter((x) => x.from <= iso).at(-1) ?? null;
// przeniesienie treningu: wpis w zapisach dnia źródłowego { date: skąd, movedTo: dokąd, workoutId, items: [] }
const moveInto = (iso) => (store.sessions ?? []).find((x) => x.movedTo === iso) ?? null;
function plannedFor(date) {
  const mv = moveInto(isoDate(date));
  if (mv) return mv.workoutId;
  const act = activeOn(isoDate(date));
  if (!act) return null;
  return plannedOn(act.plan, buildSchedule(act.plan, store.workouts), date, isoDate(mondayOf(parseDate(act.from))));   // cykl od tygodnia startu okresu
}
// od dnia `from` realizuj plan `planId` (późniejsze ustalenia zastępuje to nowe)
function setActive(planId, from) {
  const keep = (store.active ?? []).filter((x) => x.from < from);
  if (keep.at(-1)?.planId !== planId) keep.push({ planId, from });
  store.active = keep;
  render();
}
// dawniej (wersje 0.17–0.18) cykl liczył się od plan.start – taki plan staje się pierwszym okresem
function migrateActive() {
  if (store.active?.length) return;
  const started = store.plans.filter((p) => p.start).sort((a, b) => (a.start < b.start ? -1 : 1))[0];
  if (started) store.active = [{ planId: started.id, from: started.start }];
}
// trening dnia: model 3D pokazuje bieżące ćwiczenie (pierwsze z niezrobionymi seriami, inaczej pierwsze)
function showCurrentExercise(ses) {
  const it = ses?.items.find((x) => x.sets.some((y) => !y.done)) ?? ses?.items[0];
  const ex = it && CATALOG_BY_ID[it.exId];
  if (ex) selectExercise(ex, 'plan');
}
// wejście do treningu („Wróć do treningu”, „Zacznij trening”): lista przewija się do bieżącego (rozwiniętego) ćwiczenia –
// inaczej zostaje przewinięta tam, gdzie był przycisk w kalendarzu (często na końcu). Nad nim widać skrawek poprzedniego.
function revealCurrent() {
  requestAnimationFrame(() => {
    let sc = ui.calendar;
    while (sc && !(sc.scrollHeight > sc.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    if (!sc || sc === document.documentElement) sc = document.scrollingElement;
    const card = ui.calendar.querySelector('.ses-ex.open');
    const first = !card || card === ui.calendar.querySelector('.ses-ex');
    const top = sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top;
    sc.scrollTop = first ? 0 : Math.max(0, sc.scrollTop + card.getBoundingClientRect().top - top - 36);
  });
}
const openSession = () => (openSessionId && store.sessions?.find((x) => x.id === openSessionId)) || null;
let listHover = null;       // ćwiczenie wskazane na liście (podgląd mięśni)
let muscleHover = null;     // mięsień wskazany w panelu
let groupHover = null;      // partia wskazana w analizie planu: { group, ids: Set } – podświetlona na modelu
let groupOpen = null;       // partia rozwinięta w analizie (szczegóły: każdy jej mięsień)
let muscleSel = null;       // mięsień wybrany w szczegółach partii – na modelu tylko on (zamiast całej partii)
// partie z tyłu ciała: przy wskazaniu model obraca się tyłem (od przodu nie byłoby ich widać)
const BACK_GROUPS = new Set(['Plecy', 'Tył ramienia', 'Dolny grzbiet', 'Pośladki', 'Tył uda']);
const BACK_CAMERA = [[0, 1.25, -3.4], [0, 0.95, 0]];
function hoverGroup(g, members) {
  const was = groupHover && BACK_GROUPS.has(groupHover.group);
  groupHover = g ? { group: g, ids: new Set(members) } : null;
  const back = groupHover && BACK_GROUPS.has(g);
  if (!selected && back !== was) flyCamera(...(back ? BACK_CAMERA : PLAN_CAMERA), { arc: true });
  ui.groups.querySelectorAll('.g-row').forEach((r) => r.classList.toggle('hl', r.dataset.group === g));
}
let showNotes = localStorage.getItem('hes.mistakeNotes') !== '0';
let display = Object.fromEntries(MUSCLES.map((m) => [m.id, 0]));

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
    const cur = localStorage.getItem(CURRENT_KEY) ?? s?.currentId;
    if (s && s.plans?.length) return { plans: s.plans, workouts: s.workouts, sessions: s.sessions ?? [], active: s.active ?? [], currentId: s.plans.some((p) => p.id === cur) ? cur : s.plans[0].id };
  } catch {}
  // dane w starym formacie (ćwiczenia przypisane do dni) – przenosimy jako treningi
  try {
    const old = JSON.parse(localStorage.getItem(STORAGE_V1));
    if (old?.plans?.length) {
      const m = migrateV1(old);
      if (m.workouts.length) return { ...m, currentId: m.plans[0].id };
    }
  } catch {}
  // czysty start: bez planów i treningów (przykładowe tylko do testów: ?examples)
  if (new URLSearchParams(location.search).has('examples')) { const d = exampleData(); return { ...d, currentId: d.plans[0].id }; }
  return { plans: [], workouts: [], sessions: [], active: [], currentId: null };
}
const saveListeners = [];
// Tryb gościa (niezalogowany): domyślny plan „Mój plan” z pustym treningiem – można go od razu wypełniać
// (zapis w tej przeglądarce, po zalogowaniu trafia na konto). Kolejne plany i usuwanie planu – po zalogowaniu (onNeedLogin, src/sync.js).
let guest = false;
const needLogin = [];
export const onNeedLogin = (fn) => needLogin.push(fn);
export const isGuest = () => guest;
// Tryb gościa: bez przykładowego planu – nowa osoba może swobodnie oglądać model i ćwiczenia; własny plan wymaga logowania.
// Dawniej gość dostawał pusty „Mój plan” z „Trening A” – nietknięty taki plan usuwamy (to, co ktoś już ułożył, zostaje).
const pristineGuest = (s) => s.plans.length === 1 && s.workouts.length <= 1 && s.workouts.every((w) => !w.items.length) && !(s.sessions ?? []).length
  && ['Mój plan', 'My plan'].includes(s.plans[0].name);
export function setGuest(on) {
  if (guest === on) return;
  guest = on;
  // jednorazowo (znacznik w przeglądarce): tylko dawny automatyczny plan – plan, który gość sam później utworzy
  // z tymi samymi domyślnymi nazwami, nie może zniknąć po odświeżeniu
  if (on && !localStorage.getItem('hes.noSeed')) {
    if (pristineGuest(store)) { store = { plans: [], workouts: [], sessions: [], active: [], currentId: null }; focusId = null; }
    localStorage.setItem('hes.noSeed', '1');
  }
  if (started) render();
}
const contentJSON = () => JSON.stringify({ plans: store.plans, workouts: store.workouts, sessions: store.sessions ?? [], active: store.active ?? [] });
function save() {
  if (store.currentId) localStorage.setItem(CURRENT_KEY, store.currentId);
  const json = contentJSON();
  if (json === localStorage.getItem(STORAGE_KEY)) return;
  localStorage.setItem(STORAGE_KEY, json);
  for (const fn of saveListeners) fn(store);
}
// Zmiana z innej karty tej przeglądarki (zdarzenie storage): przejmujemy plany bez ponownego zapisu –
// inaczej karta ze starym stanem uznałaby go za „niewysłane zmiany” i nadpisała nowszą zmianę na koncie.
export function applyExternal(data) {
  if (!data?.plans) return;
  const cur = store.currentId;
  store = { plans: data.plans, workouts: data.workouts, sessions: data.sessions ?? [], active: data.active ?? [], currentId: data.plans.some((p) => p.id === cur) ? cur : data.plans[0]?.id ?? null };
  if (focusId && !workout(focusId)) focusId = null;
  if (started) render();
}
// Synchronizacja z kontem (src/sync.js): odczyt, podmiana danych i powiadomienie o każdej zmianie
export const getData = () => store;
// Czy użytkownik sam usunął ostatni plan (src/sync.js nie wysyła na konto pustego stanu w żadnym innym przypadku)
let userEmptied = false;
export const emptiedByUser = () => userEmptied;
export function setData(data) {
  userEmptied = false;
  const cur = store.currentId;
  store = { plans: data.plans, workouts: data.workouts, sessions: data.sessions ?? [], active: data.active ?? [], currentId: data.plans.some((p) => p.id === cur) ? cur : data.plans[0]?.id ?? null };
  localStorage.setItem(STORAGE_KEY, contentJSON());
  if (focusId && !workout(focusId)) focusId = null;
  render();
}
export function selectPlan(id) { if (store.plans.some((p) => p.id === id)) { store.currentId = id; focusId = null; render(); } }
export const onSave = (fn) => saveListeners.push(fn);
const plan = () => store.plans.find((p) => p.id === store.currentId) ?? store.plans[0];
const workout = (id) => store.workouts.find((w) => w.id === id);
const wIndex = (id) => store.workouts.findIndex((w) => w.id === id);
const letter = (id) => LETTERS[wIndex(id)] ?? '?';
const color = (id) => WORKOUT_COLORS[wIndex(id) % WORKOUT_COLORS.length];
const badge = (id) => `<i class="wbadge" style="--c:${color(id)}">${letter(id)}</i>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clampInt = (v, a, b) => Math.min(b, Math.max(a, parseInt(v, 10) || a));
const setsOf = (w) => w.items.reduce((s, it) => s + (it.sets || 0), 0);
// mięśnie, które ćwiczenie mocno angażuje, a w planie dostają za mało pracy
const helpsOf = (ex) => Object.entries(ex.muscles).filter(([id, w]) => w >= 0.5 && analysis.weekly[id] < 3).map(([id]) => id);

// Telefon: zakładki Plan/Analiza tylko wtedy, gdy plan jest widoczny. Panel (lista ćwiczeń, ćwiczenie z listy,
// rozwinięta sekcja Opis/Błędy/Mięśnie) zasłania plan – wtedy zakładki nic by nie zmieniły, więc znikają
// (przy ćwiczeniu z listy ich miejsce zajmuje pasek „Dodaj do”).
function syncTabs() {
  document.body.classList.toggle('ex-open', !ui.panel.hidden);
  document.body.classList.toggle('ex-add', selected?.from === 'list' && !!addTarget());
}

// ---------- Render ----------
function render() {
  const p = plan();
  document.body.classList.toggle('no-plan', !p);
  document.body.classList.toggle('guest', guest);
  if (!p) {                       // brak planu: tylko zachęta „Utwórz plan”, model bez mapy obciążenia
    focusId = null;
    ui.select.innerHTML = '';
    analysis = analyzePlan(emptyPlan(), []);
    // bez planu można przeglądać ćwiczenia (np. gość): lista i szczegóły ćwiczenia działają, tylko bez dodawania
    if (selected) renderDetailTop();
    syncTabs();
    if (!ui.browse.hidden && !ui.panel.hidden) renderList();
    save();
    return;
  }
  ui.select.innerHTML = store.plans.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  if (focusId && !workout(focusId)) focusId = null;
  analysis = analyzePlan(p, store.workouts);
  renderSchedule(p);
  renderWorkouts(p);
  if (view === 'calendar') {
    migrateActive();
    const ses = openSession();
    if (ses) renderSession(ui.calendar, { s: ses, badge, sessions: store.sessions,
      onChange: render,
      onClose: () => { openSessionId = null; render(); },
      onFinished: () => { openSessionId = null; celebrateDay(ses.date); render(); if (phone()) setTimeout(() => ui.calendar.querySelector('.cal-d.just-done')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 0); },
      onAdd: () => openBrowseSession(ses),
      selectedExId: selected?.ex.id ?? null,
      onOpenExercise: (ex) => { if (selected?.ex !== ex || selected.anim !== animFor(ex)) selectExercise(ex, 'plan', { keepPanel: selected?.ex === ex }); },
      onAlternatives: (ex) => { selectExercise(ex, 'plan', { alts: true }); if (phone()) { showSection('info'); syncTabs(); } },
      onDelete: () => { store.sessions = store.sessions.filter((x) => x !== ses); openSessionId = null; render(); } });
    else renderCalendar(ui.calendar, { plannedFor, activeOn, periods: periods(), plans: store.plans, workout, allWorkouts: store.workouts, color, letter, planColor,
      onSetActive: setActive,
      selectedExId: selected?.ex.id ?? null,
      onShowExercise: (id) => { const ex = CATALOG_BY_ID[id]; if (ex) selectExercise(ex, 'plan'); },
      sessionOn: (iso) => (store.sessions ?? []).find((x) => x.date === iso),
      onPick: (iso, wid) => {
        // model pokazuje trening dnia: przełączamy edytor na plan z tego okresu (to tylko wybór widoku, nie zmiana danych)
        const act = activeOn(iso);
        if (act && act.plan.id !== store.currentId) store.currentId = act.plan.id;
        focusId = wid && (act?.plan ?? plan()).variants.includes(wid) ? wid : null; render();
        if (phone()) setTimeout(() => ui.calendar.querySelector('.cal-detail')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 0);   // szczegóły dnia pod kalendarzem
      },
      onStart: (iso, wid) => {   // trening dnia: kopia szablonu z planu (z ostatnio użytymi ciężarami)
        const sesNew = sessionFromWorkout(workout(wid), activeOn(iso)?.plan ?? p, iso, store.sessions ?? []);
        (store.sessions ??= []).push(sesNew);
        openSessionId = sesNew.id; focusId = wid ?? null; render(); showCurrentExercise(sesNew); revealCurrent();
      },
      onQuickDone: (iso, wid) => {   // szybkie „wykonany”: trening z planu, wszystkie serie odhaczone, bez otwierania
        const q = sessionFromWorkout(workout(wid), activeOn(iso)?.plan ?? p, iso, store.sessions ?? []);
        for (const it of q.items) for (const x of it.sets) x.done = true;
        q.finished = true;
        (store.sessions ??= []).push(q);
        render();
      },
      onSkip: (iso, wid) => {   // „nie trenowałem”: wpis w historii bez ćwiczeń (synchronizuje się jak trening)
        const q = sessionFromWorkout(workout(wid), activeOn(iso)?.plan ?? p, iso, []);
        q.items = []; q.skipped = true; q.finished = false;
        (store.sessions ??= []).push(q);
        render();
      },
      moveInto,
      onMove: (from, wid, to) => {   // trening przeniesiony na inny dzień: tam jest do zrobienia, tu – spokojna adnotacja (nie „pominięty”)
        const q = sessionFromWorkout(workout(wid), activeOn(from)?.plan ?? p, from, []);
        q.items = []; q.finished = false; q.movedTo = to;
        (store.sessions ??= []).push(q);
        render();
      },
      onUndo: (id) => { store.sessions = store.sessions.filter((x) => x.id !== id); render(); },
      onOpen: (id) => {
        const ses = store.sessions.find((x) => x.id === id);
        openSessionId = id; focusId = ses?.workoutId ?? null; if (focusId && !workout(focusId)) focusId = null; render(); showCurrentExercise(ses); revealCurrent();
      } });
  }
  renderAnalysis(p);
  if (selected) renderDetailTop();
  // telefon: przy otwartym ćwiczeniu zakładki Plan/Analiza znikają (pasek dodawania albo nic)
  syncTabs();
  if (!ui.browse.hidden && !ui.panel.hidden) renderList();
  save();
}

// ---------- Harmonogram: treningów w tygodniu, warianty, kalendarz cyklu ----------
function renderSchedule(p) {
  const sch = analysis.schedule;
  const inPlan = p.variants.filter((id) => workout(id));
  const cell = (id) => id
    ? `<button class="cal-cell on${focusId === id ? ' focused' : ''}" data-id="${id}" style="--c:${color(id)}" title="${esc(workout(id).name)} – ${T('kliknij, aby zmienić na następny trening')}">${letter(id)}</button>`
    : '<span class="cal-cell"></span>';
  // informacja o kolejności: przy ręcznej – ile razy który wariant w cyklu
  const order = sch.custom
    ? `${T('kolejność ustawiona ręcznie')} (${inPlan.map((id, i) => `${letter(id)} ${sch.counts[i]}×`).join(', ')}${sch.weeks > 1 ? ` ${T('w cyklu')}` : ` ${T('w tygodniu')}`}) <button class="link small" id="sch-order-auto">${T('↺ kolejność automatyczna')}</button>`
    : `${T('każdy wariant')} ${sch.perVariant}× ${sch.weeks > 1 ? T('w cyklu') : T('w tygodniu')}`;
  ui.schedule.innerHTML = `
    <div class="sch-row">
      <span>${T('Treningów w tygodniu')}</span>
      <div class="stepper"><button data-d="-1" title="${T('Mniej')}">−</button><b>${sch.n}</b><button data-d="1" title="${T('Więcej')}">+</button></div>
    </div>
    <div class="cal">
      <span></span>${DAYS.map((d, i) => `<button class="cal-day${sch.dayIdx.includes(i) ? ' train' : ''}" data-day="${d.id}" title="${T('Kliknij, aby ręcznie włączyć/wyłączyć ten dzień')}">${T(d.short)}</button>`).join('')}
      ${sch.calendar.map((week, w) => `<span class="cal-week">${sch.weeks > 1 ? `${T('Tydz.')} ${w + 1}` : T('Tydzień')}</span>${week.map((id, d) => cell(id).replace('<button ', `<button data-w="${w}" data-d="${d}" `)).join('')}`).join('')}
    </div>
    <div class="sch-info">${inPlan.length
      ? `${sch.weeks > 1 ? `${T('Cykl {n} tyg.', { n: sch.weeks })} – ` : ''}${order} · ${sch.auto ? T('dni dobrane automatycznie') : `${T('dni wybrane ręcznie')} <button class="link small" id="sch-auto">${T('↺ dobierz automatycznie')}</button>`}`
      : T('Zaznacz poniżej treningi, które mają wejść do planu.')}</div>`;
  ui.schedule.querySelectorAll('.stepper button').forEach((b) => (b.onclick = () => {
    p.sessions = Math.min(7, Math.max(1, sch.n + +b.dataset.d));
    p.days = null; p.order = null;  // zmiana liczby treningów = nowy dobór dni i kolejności
    render();
  }));
  ui.schedule.querySelectorAll('.cal-day').forEach((b) => (b.onclick = () => {
    const days = new Set(p.days ?? sch.dayIdx.map((i) => DAYS[i].id));
    if (days.has(b.dataset.day)) { if (days.size > 1) days.delete(b.dataset.day); } else days.add(b.dataset.day);
    p.days = DAYS.map((d) => d.id).filter((id) => days.has(id));
    p.sessions = p.days.length;
    p.order = null;                // inne dni = kolejność dobierana od nowa
    render();
  }));
  ui.schedule.querySelector('#sch-auto')?.addEventListener('click', () => { p.days = null; p.order = null; render(); });
  ui.schedule.querySelector('#sch-order-auto')?.addEventListener('click', () => { p.order = null; render(); });
  // kafelek: następny wariant (A → B → C → A…) – dowolny wzór, np. ABBB albo BABA
  ui.schedule.querySelectorAll('.cal-cell.on').forEach((b) => (b.onclick = () => {
    const cal = sch.calendar.map((wk) => [...wk]), w = +b.dataset.w, d = +b.dataset.d;
    cal[w][d] = inPlan[(inPlan.indexOf(cal[w][d]) + 1) % inPlan.length];
    p.order = { cal };
    render();
  }));
}

function toggleFocus(id) {
  focusId = selected ? id : focusId === id ? null : id;
  if (!selected && !ui.panel.hidden && !ui.browse.hidden) closePanel(); else render();
}

// ---------- Treningi (warianty) ----------
function renderWorkouts(p) {
  ui.days.innerHTML = '';
  for (const w of store.workouts) {
    const on = p.variants.includes(w.id);
    const card = document.createElement('div');
    card.className = 'day-card' + (on ? ' active' : '') + (focusId === w.id ? ' focused' : '');
    const total = setsOf(w);
    card.innerHTML = `
      <div class="day-head">
        <label class="switch" title="${on ? T('W planie – kliknij, aby wyłączyć') : T('Poza planem – kliknij, aby dodać do planu')}"><input type="checkbox" ${on ? 'checked' : ''}><span></span></label>
        ${badge(w.id)}
        <button class="day-name">${esc(w.name)}</button>
        <span class="day-meta">${w.items.length ? `${w.items.length} ${T('ćw.')} · ${total} ${P(total, ['seria', 'serie', 'serii'], ['set', 'sets'])}` : T('pusty')}</span>
        <button class="icon w-rename" title="${T('Zmień nazwę')}">✎</button>
        <button class="icon w-del" title="${T('Usuń trening')}">🗑</button>
      </div>
      <div class="day-items"></div>`;
    card.querySelector('input').onchange = (e) => {
      p.variants = e.target.checked ? [...p.variants, w.id] : p.variants.filter((id) => id !== w.id);
      p.order = null;   // inne warianty = kolejność dobierana od nowa
      render();
    };
    card.querySelector('.switch').addEventListener('click', (e) => e.stopPropagation());
    card.querySelector('.w-rename').onclick = async (e) => {
      e.stopPropagation();
      const name = await askText(T('Nazwa treningu'), w.name);
      if (name) { w.name = name; render(); }
    };
    card.querySelector('.w-del').onclick = async (e) => {
      e.stopPropagation();
      if (!await askConfirm(T('Usunąć trening „{name}”?', { name: w.name }), T('Zniknie ze wszystkich planów. Zapisane treningi w kalendarzu zostaną.'))) return;
      store.workouts = store.workouts.filter((x) => x !== w);
      for (const pl of store.plans) { if (pl.variants.includes(w.id)) pl.order = null; pl.variants = pl.variants.filter((id) => id !== w.id); }
      render();
    };
    card.title = selected ? T('Wybierz „{name}” – potem „Dodaj do”', { name: w.name }) : T('Pokaż na modelu mięśnie z treningu „{name}”', { name: w.name });
    card.onclick = () => toggleFocus(w.id);
    const list = card.querySelector('.day-items');
    w.items.forEach((it, idx) => {
      const ex = CATALOG_BY_ID[it.exId];
      if (!ex) return;
      const key = `${w.id}:${ex.id}`, open = editKey === key, r = amountRange(ex);
      const unit = isTime(ex) ? 's' : T(ex.repsLabel ?? 'powt.');
      const row = document.createElement('div');
      row.className = 'item' + (selected?.ex === ex ? ' selected' : '') + (open ? ' open' : '');
      row.dataset.ex = ex.id;
      // szybkie wartości ilości na serię (sekundy / kroki / powtórzenia)
      const quick = (isTime(ex) ? [20, 30, 45, 60, 90] : ex.repsLabel ? [10, 15, 20, 30] : [5, 8, 10, 12, 15, 20]).filter((v) => v >= r.min && v <= r.max);
      row.innerHTML = `
        <div class="item-row" title="${open ? T('Zwiń') : T('Pokaż ćwiczenie i ustaw serie')}">
          <span class="drag" title="${T('Przeciągnij, aby zmienić kolejność')}" aria-label="${T('Zmień kolejność')}">⋮⋮</span>
          <span class="item-name">${esc(ex.name)}</span>
          <span class="item-sum">${it.sets} × ${it.reps} ${unit}</span>
          <span class="item-chev">${open ? '▴' : '▾'}</span>
        </div>
        ${open ? `<div class="item-edit">
          <div class="ie-row"><span class="ie-lbl">${T('Serie')}</span>
            <button class="ie-step" data-f="sets" data-d="-1" ${it.sets <= 1 ? 'disabled' : ''} aria-label="${T('Mniej serii')}">−</button>
            <b class="ie-val" data-f="sets">${it.sets}</b>
            <button class="ie-step" data-f="sets" data-d="1" ${it.sets >= 10 ? 'disabled' : ''} aria-label="${T('Więcej serii')}">+</button></div>
          <div class="ie-row"><span class="ie-lbl">${isTime(ex) ? T('Sekundy') : ex.repsLabel ? ex.repsLabel[0].toUpperCase() + ex.repsLabel.slice(1) : T('Powtórzenia')}</span>
            <button class="ie-step" data-f="reps" data-d="-${r.step}" ${it.reps <= r.min ? 'disabled' : ''} aria-label="${T('Mniej')}">−</button>
            <b class="ie-val" data-f="reps">${it.reps}</b>
            <button class="ie-step" data-f="reps" data-d="${r.step}" ${it.reps >= r.max ? 'disabled' : ''} aria-label="${T('Więcej')}">+</button></div>
          <div class="ie-chips">${quick.map((v) => `<button class="chip ie-q${v === it.reps ? ' on' : ''}" data-v="${v}">${v}${isTime(ex) ? ' s' : ''}</button>`).join('')}</div>
          <div class="ie-foot"><button class="link small ie-del">${T('Usuń z treningu')}</button></div>
        </div>` : ''}`;
      row.querySelector('.item-row').onclick = (e) => {
        e.stopPropagation();
        if (open) { editKey = null; closePanel(); render(); return; }
        editKey = key; selectExercise(ex, 'plan', { wid: w.id });
      };
      const ed = row.querySelector('.item-edit');
      if (ed) {
        ed.addEventListener('click', (e) => e.stopPropagation());
        ed.querySelectorAll('.ie-step').forEach((b) => { b.onclick = () => {
          const f = b.dataset.f, d = +b.dataset.d;
          it[f] = f === 'sets' ? Math.min(10, Math.max(1, it.sets + d)) : Math.min(r.max, Math.max(r.min, it.reps + d));
          render();
        }; });
        ed.querySelectorAll('.ie-q').forEach((b) => { b.onclick = () => { it.reps = +b.dataset.v; render(); }; });
        ed.querySelector('.ie-del').onclick = () => { w.items.splice(idx, 1); editKey = null; if (selected?.ex === ex) closePanel(); render(); };
      }
      list.appendChild(row);
    });
    // kolejność ćwiczeń: przeciąganie za uchwyt ⋮⋮
    sortable(list, { item: '.item', handle: '.drag', onMove: (from, to) => { const [m] = w.items.splice(from, 1); w.items.splice(to, 0, m); render(); } });
    const add = document.createElement('button');
    add.className = 'add-ex';
    add.textContent = T('+ Dodaj ćwiczenie');
    add.onclick = (e) => { e.stopPropagation(); openBrowse(w.id); };
    list.appendChild(add);
    ui.days.appendChild(card);
  }
  if (!store.workouts.length) ui.days.innerHTML = `<div class="muted small">${T('Brak treningów. Utwórz pierwszy: „+ Nowy trening”.')}</div>`;
}

function renderAnalysis(p) {
  const a = analysis;
  ui.focus.innerHTML = focusId
    ? `${T('Pokazuję:')} ${badge(focusId)} <b>${esc(workout(focusId).name)}</b> <button id="focus-week" class="link">${T('pokaż cały tydzień')}</button>`
    : `${T('Pokazuję:')} <b>${T('cały tydzień')}</b>${analysis.schedule.weeks > 1 ? ` ${T('(średnio w cyklu)')}` : ''} <span class="muted">– ${T('kliknij trening, aby zobaczyć jego mięśnie')}</span>`;
  ui.focus.querySelector('#focus-week')?.addEventListener('click', () => { focusId = null; if (!ui.panel.hidden) closePanel(); else render(); });

  // Wybrany trening: liczymy tylko ten jeden trening (serie w jednej sesji), a nie cały tydzień
  const per = focusId ? a.perWorkout[focusId] : null;
  const worked = per ? MUSCLES.filter((m) => per[m.id] >= 1).length : a.trained;
  const pct = Math.round((worked / MUSCLES.length) * 100);
  ui.score.innerHTML = per
    ? `<div class="score-ring" style="--p:${pct}"><span>${pct}%</span></div>
    <div><b>${worked} ${T('z')} ${MUSCLES.length}</b> ${T('mięśni pracuje w tym treningu')}<br>
    <span class="muted">${MUSCLES.filter((m) => per[m.id] >= 3).length} ${T('dostaje solidną dawkę (≥ 3 serie)')}</span></div>`
    : `<div class="score-ring" style="--p:${pct}"><span>${pct}%</span></div>
    <div><b>${a.trained} ${T('z')} ${MUSCLES.length}</b> ${T('mięśni dostaje bodziec (≥ 3 serie/tydz.)')}<br>
    <span class="muted">${a.optimal} ${T('w zakresie optymalnym (8–20 serii)')}</span></div>`;

  // partie: tydzień (strefa 8–20 serii) albo jeden trening (strefa 2–6 serii w sesji)
  const SESSION_MAX = 8;
  const sessionStatus = (x) => (x < 1 ? { id: 'low', label: T('prawie nic') } : x < 2 ? { id: 'min', label: T('lekko') }
    : x <= 6 ? { id: 'ok', label: T('solidnie') } : { id: 'high', label: T('bardzo dużo') });
  const vals = per ?? a.weekly;   // efektywne serie każdego mięśnia: wybrany trening albo cały tydzień
  const groups = per
    ? a.groups.map((g) => {
        const sets = g.members.reduce((t, id) => t + per[id], 0) / g.members.length;
        const weakId = g.members.reduce((x, y) => (per[y] < per[x] ? y : x));
        const avg = sessionStatus(sets);
        return { ...g, sets, avg, status: worse(sessionStatus(per[weakId]), avg), weak: { id: weakId, sets: per[weakId] } };
      })
    : a.groups;
  document.getElementById('groups-title').innerHTML = per
    ? `${T('Partie w tym treningu')} <span class="muted small">${T('(efektywne serie)')}</span>`
    : `${T('Tygodniowa objętość wg partii')} <span class="muted small">${T('(efektywne serie)')}</span>`;
  ui.groups.innerHTML = groups.map((g) => {
    const w = Math.min(100, (g.sets / (per ? SESSION_MAX : OPTIMAL_WEEKLY)) * 100);
    return `<div class="g-row" data-group="${esc(g.group)}" data-members="${g.members.join(',')}" title="${T('Pokaż tę partię na modelu')}">
      <span class="g-name">${T(g.group)}</span>
      <div class="g-bar"><div class="g-zone"${per ? ' style="left:25%;width:50%"' : ''}></div><div class="g-fill" style="width:${w}%;background:${cssVolumeColor(per ? g.sets * 2.5 : g.sets)}"></div></div>
      <span class="g-val">${g.sets.toFixed(1)}</span>
      <span class="g-status ${g.status.id}">${g.status.label}</span>
      ${g.status.id !== g.avg.id
        ? `<span class="g-weak">${T('najsłabiej:')} ${MUSCLE_BY_ID[g.weak.id].name} – ${g.weak.sets.toFixed(1)}</span>` : ''}
    </div>${g.group === groupOpen ? `<div class="g-detail">${[...g.members].sort((x, y) => vals[y] - vals[x]).map((id) => {
      // każdy mięsień partii: efektywne serie (tydzień albo wybrany trening), pasek i ocena – jak dla partii
      const v = vals[id], st = per ? sessionStatus(v) : volumeStatus(v);
      return `<div class="g-m${id === muscleSel ? ' sel' : ''}${MUSCLE_BY_ID[id].deep ? ' deep' : ''}" data-id="${id}" title="${T('Pokaż na modelu tylko ten mięsień')}"><span class="g-m-name">${MUSCLE_BY_ID[id].name}${MUSCLE_BY_ID[id].deep ? ` <span class="g-deep" title="${T('Leży pod innymi mięśniami – na modelu widać go przez skórę')}">${T('głęboki')}</span>` : ''}</span>
        <div class="g-bar"><div class="g-fill" style="width:${Math.min(100, (v / (per ? SESSION_MAX : OPTIMAL_WEEKLY)) * 100)}%;background:${cssVolumeColor(per ? v * 2.5 : v)}"></div></div>
        <span class="g-val">${v.toFixed(1)}</span><span class="g-status ${st.id}">${st.label}</span></div>${id === muscleSel
        ? `<button class="chip g-add" data-muscle="${id}">${T('+ Ćwiczenia na ten mięsień')}</button>` : ''}`;
    }).join('')}<button class="chip g-add" data-group="${esc(g.group)}">${T('+ Ćwiczenia na tę partię')}</button></div>` : ''}`;
  }).join('');
  // partia na modelu: najechanie myszą (komputer); kliknięcie / stuknięcie rozwija szczegóły (każdy mięsień partii)
  // i zostawia partię podświetloną, ponowne – zwija; najechanie na mięsień w szczegółach – tylko ten mięsień na modelu
  const membersOf = (g) => ui.groups.querySelector(`.g-row[data-group="${g}"]`)?.dataset.members.split(',') ?? [];
  ui.groups.querySelectorAll('.g-row').forEach((r) => {
    const g = r.dataset.group;
    r.onpointerenter = (e) => { if (e.pointerType === 'mouse') hoverGroup(g, membersOf(g)); };
    r.onpointerleave = (e) => { if (e.pointerType === 'mouse') hoverGroup(groupOpen, groupOpen ? membersOf(groupOpen) : []); };
    r.onclick = () => {
      groupOpen = groupOpen === g ? null : g; muscleSel = null;
      hoverGroup(groupOpen, groupOpen ? membersOf(groupOpen) : []);
      render();
    };
    r.classList.toggle('hl', groupHover?.group === g);
    r.classList.toggle('open', groupOpen === g);
  });
  ui.groups.querySelectorAll('.g-m').forEach((m) => {
    m.onpointerenter = (e) => { if (e.pointerType === 'mouse') muscleHover = m.dataset.id; };
    m.onpointerleave = () => (muscleHover = null);
    // stuknięcie / kliknięcie: na modelu tylko ten mięsień (ponowne – znów cała partia)
    m.onclick = () => { muscleSel = muscleSel === m.dataset.id ? null : m.dataset.id; render(); };
  });
  // „+ Ćwiczenia na tę partię / ten mięsień” – lista ćwiczeń, które je najmocniej angażują (z szybkim dodawaniem do treningu)
  ui.groups.querySelectorAll('.g-add').forEach((b) => { b.onclick = (e) => {
    e.stopPropagation();
    if (b.dataset.muscle) openMuscle(b.dataset.muscle);
    else openMuscle(null, { name: b.dataset.group, ids: membersOf(b.dataset.group) });
  }; });

  ui.warnings.innerHTML = a.warnings.length ? a.warnings.map((w, i) => `<div class="warn ${w.level}">${w.level === 'warn' ? '⚠' : w.level === 'ok' ? '✓' : 'ℹ'} ${w.text}
      ${w.fix?.length ? `<div class="fixes">${w.fix.map((f, j) => `<button class="fix" data-w="${i}" data-f="${j}">${fixLabel(f)}</button>`).join('')}</div>` : ''}</div>`).join('')
    : `<div class="warn info">${T('ℹ Brak poważnych uwag. Sprawdź partie oznaczone jako „za mało” i rekomendacje poniżej.')}</div>`;
  ui.warnings.querySelectorAll('.fix').forEach((b) => (b.onclick = () => applyFix(a.warnings[+b.dataset.w].fix[+b.dataset.f], p)));

  ui.recs.innerHTML = a.recommendations.length
    ? a.recommendations.map((r, i) => {
        const ex = CATALOG_BY_ID[r.exId];
        return `<div class="rec">
          <div><button class="link rec-name" data-i="${i}" title="${T('Zobacz ćwiczenie')}">${ex.name}</button> <span class="muted">· ${T(ex.equipment)}</span><br>
          <small>${r.tier === 'opt' ? T('Do optimum (8+ serii/tydz.)') : T('Uzupełnia')}: ${r.fixes.map((id) => MUSCLE_BY_ID[id].name).join(', ')}</small></div>
          ${r.workout ? `<button class="rec-add" data-i="${i}" title="${T('Dodaj do:')} ${esc(workout(r.workout).name)}">+ ${badge(r.workout)}</button>` : ''}
        </div>`;
      }).join('')
    : `<div class="muted">${T('Brak – wszystkie mięśnie są w zakresie optymalnym (8+ serii tygodniowo).')}</div>`;
  ui.recs.querySelectorAll('.rec-name').forEach((b) => (b.onclick = () => {
    const r = a.recommendations[+b.dataset.i];
    if (r.workout) focusId = r.workout;
    selectExercise(CATALOG_BY_ID[r.exId], 'plan');
  }));
  ui.recs.querySelectorAll('.rec-add').forEach((b) => (b.onclick = () => {
    const r = a.recommendations[+b.dataset.i];
    addToWorkout(CATALOG_BY_ID[r.exId], r.workout);
  }));
}

// ---------- Propozycje do uwag (analysis.js: fix) – jedno kliknięcie naprawia uwagę ----------
function fixLabel(f) {
  if (f.kind === 'add') return `+ ${esc(CATALOG_BY_ID[f.exId].name)} → ${badge(f.workout)}`;
  if (f.kind === 'sessions') return T('Ustaw {n} {w} w tygodniu', { n: f.value, w: P(f.value, ['trening', 'treningi', 'treningów'], ['workout', 'workouts']) });
  if (f.kind === 'autoDays') return T('↺ Dobierz dni z przerwami');
  if (f.kind === 'sets') return `− ${esc(f.label)}`;
  if (f.kind === 'browse') return T('+ Dodaj ćwiczenia');
  if (f.kind === 'newWorkout') return T('+ Nowy trening');
  return '';
}
function applyFix(f, p) {
  if (f.kind === 'add') return addToWorkout(CATALOG_BY_ID[f.exId], f.workout);
  if (f.kind === 'sessions') { p.sessions = f.value; p.days = null; }
  else if (f.kind === 'autoDays') p.days = null;
  else if (f.kind === 'sets') {
    for (const [wId, exId] of f.items) { const it = workout(wId)?.items.find((x) => x.exId === exId); if (it && it.sets > 2) it.sets -= 1; }
  } else if (f.kind === 'browse') return openBrowse(f.workout);
  else if (f.kind === 'newWorkout') return ui.workoutNew.onclick();
  render();
}

// ---------- Panel: lista ćwiczeń ----------
const listTitle = () => (browseGroup ? `${T('Ćwiczenia na:')} ${T(browseGroup.name)}` : browseMuscle ? `${T('Ćwiczenia na:')} ${MUSCLE_BY_ID[browseMuscle].name}` : browseSession ? `${T('Dodaj do treningu')} – ${dateLabel(browseSession.date)}`
  : browseId && workout(browseId) ? `${T('Dodaj ćwiczenie')} – ${workout(browseId).name}` : T('Ćwiczenia'));
// przeglądanie katalogu bez dodawania (np. gość albo brak planu)
function openCatalog() {
  browseMuscle = null; browseGroup = null; browseSession = null; browseId = null; focusId = null;
  deselect();
  ui.search.value = '';
  ui.panel.hidden = false; ui.browse.hidden = false; ui.detail.hidden = true;
  ui.panelTitle.textContent = listTitle();
  flyCamera(...PLAN_CAMERA);
  render();
}
function openBrowseSession(ses) {
  browseMuscle = null; browseGroup = null; browseId = null; browseSession = ses;
  deselect();
  ui.search.value = '';
  ui.panel.hidden = false; ui.browse.hidden = false; ui.detail.hidden = true;
  ui.panelTitle.textContent = listTitle();
  render();
  ui.search.focus();
}
function addToSession(ex) {
  const ses = browseSession;
  if (!ses || ses.items.some((it) => it.exId === ex.id)) return;
  ses.items.push({ exId: ex.id, sets: Array.from({ length: 3 }, (_, j) => newSet(ex, store.sessions, ses.date, undefined, j)) });
  ses.upd = Date.now();
  closePanel();   // z powrotem do treningu
}
// Kliknięty mięsień: ćwiczenia od najmocniej go angażujących; szybkie dodawanie do wybranego treningu (albo pierwszego w planie)
function openMuscle(id, group = null) {
  browseMuscle = group ? null : id; browseGroup = group; browseSession = null;
  browseId = (focusId && workout(focusId) ? focusId : plan()?.variants.find((w) => workout(w))) ?? null;
  deselect();
  ui.search.value = '';
  browseCat = null;
  ui.panel.hidden = false;
  ui.browse.hidden = false;
  ui.detail.hidden = true;
  ui.panelTitle.textContent = listTitle();
  render();
}
onMuscleTap((id) => { if (!selected) openMuscle(id); });
function openBrowse(id) {
  browseMuscle = null; browseGroup = null; browseSession = null;
  browseId = id;
  focusId = id;
  deselect();
  ui.search.value = '';
  ui.panel.hidden = false;
  ui.browse.hidden = false;
  ui.detail.hidden = true;
  ui.panelTitle.textContent = `${T('Dodaj ćwiczenie')} – ${workout(id).name}`;
  flyCamera(...PLAN_CAMERA);
  render();
  ui.search.focus();
}
function backToList() {
  deselect();
  ui.browse.hidden = false;
  ui.detail.hidden = true;
  ui.panelTitle.textContent = listTitle();
  flyCamera(...PLAN_CAMERA);
  render();
}
function closePanel() {
  ui.panel.hidden = true;
  browseSession = null;
  listHover = null;
  deselect();
  flyCamera(...PLAN_CAMERA);
  render();
}

ui.cats.innerHTML = ['Wszystkie', ...CATEGORIES].map((c) => `<button class="chip" data-c="${c}">${T(c)}</button>`).join('');
ui.cats.querySelectorAll('button').forEach((b) => (b.onclick = () => { browseCat = b.dataset.c === 'Wszystkie' ? null : b.dataset.c; renderList(); }));
ui.search.oninput = renderList;
ui.panelClose.onclick = () => (phone() && selected?.from === 'plan' ? closeSheet() : closePanel());

function renderList() {
  const q = ui.search.value.toLowerCase().trim();
  ui.cats.querySelectorAll('button').forEach((b) => b.classList.toggle('active', (b.dataset.c === 'Wszystkie' && !browseCat) || b.dataset.c === browseCat));
  // udział: wskazany mięsień albo najmocniej zaangażowany mięsień partii
  const mw = (ex) => (browseGroup ? Math.max(...browseGroup.ids.map((id) => ex.muscles[id] ?? 0)) : browseMuscle ? ex.muscles[browseMuscle] ?? 0 : 0);
  const items = CATALOG.filter((ex) => (!(browseMuscle || browseGroup) || mw(ex) >= 0.25) && (!browseCat || ex.category === browseCat) &&
    (!q || ex.name.toLowerCase().includes(q) || ex.tags?.includes(q) || Object.keys(ex.muscles).some((id) => MUSCLE_BY_ID[id].name.toLowerCase().includes(q))));
  // uzupełniające braki na górze, ćwiczenia już obecne w tym dniu na końcu (bez możliwości dodania)
  // lista na mięsień: od najmocniej go angażujących; zwykła: uzupełniające braki na górze, obecne w treningu na końcu
  items.sort((a, b) => mw(b) - mw(a) || !!inWorkout(a.id, browseId) - !!inWorkout(b.id, browseId) || helpsOf(b).length - helpsOf(a).length);
  ui.list.innerHTML = items.map((ex) => {
    const helps = helpsOf(ex).length;
    const tags = Object.entries(ex.muscles).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([id, w]) => `<span class="mtag" style="border-color:${cssColor(w * 0.9)}">${MUSCLE_BY_ID[id].name}</span>`).join('');
    const here = browseSession ? browseSession.items.find((it) => it.exId === ex.id) : inWorkout(ex.id, browseId);
    return `<div class="pick${here ? ' present' : ''}" data-id="${ex.id}" tabindex="0">
      <div class="pick-body">
        <div class="pick-head"><b>${ex.name}</b></div>
        <div class="pick-meta">${browseMuscle || browseGroup ? `<span class="mrole" style="--c:${cssColor(mw(ex) * 0.9)}">${mw(ex) >= 0.75 ? T('główny') : mw(ex) >= 0.5 ? T('pomocniczy') : T('lekko')}</span> ` : ''}${T(ex.category)} · ${T(ex.equipment)}${helps ? ` <span class="helps">${T('uzupełnia')} ${helps} ${P(helps, ['brak', 'braki', 'braków'], ['gap', 'gaps'])}</span>` : ''}</div><div class="mtags">${tags}</div>
      </div>
      ${here ? `<span class="present-tag">${T('już w tym treningu')}${browseSession ? '' : `<br>${fmtSets(ex, here)}`}</span>`
        : browseSession ? `<button class="quick-add" title="${T('Dodaj do treningu z dnia {d} (3 serie)', { d: dateLabel(browseSession.date) })}">+</button>`
        : !browseId ? ''
        : `<button class="quick-add" title="${T('Dodaj od razu do:')} ${esc(workout(browseId).name)} (${fmtSets(ex, { sets: 3, reps: defaultAmount(ex) })})">+</button>`}
    </div>`;
  }).join('') || `<div class="muted">${T('Brak ćwiczeń pasujących do wyszukiwania.')}</div>`;
  ui.list.querySelectorAll('.pick').forEach((el) => {
    const ex = CATALOG_BY_ID[el.dataset.id];
    el.onclick = () => selectExercise(ex, 'list');
    el.onkeydown = (e) => { if (e.key === 'Enter') selectExercise(ex, 'list'); };
    el.querySelector('.quick-add')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (browseSession) addToSession(ex); else addToWorkout(ex, browseId);
    });
    el.onmouseenter = () => (listHover = ex);
    el.onmouseleave = () => (listHover = null);
  });
}

// Jedno ćwiczenie raz w danym treningu – więcej pracy = więcej serii, nie drugi wpis
const inWorkout = (exId, id) => workout(id)?.items.find((it) => it.exId === exId);
function addToWorkout(ex, id) {
  const w = workout(id);
  if (!w || inWorkout(ex.id, id)) return;
  w.items.push({ exId: ex.id, sets: 3, reps: defaultAmount(ex) });
  const p = plan();
  if (!p.variants.includes(id)) { p.variants.push(id); p.order = null; }
  render();
}

// ---------- Panel: szczegóły wybranego ćwiczenia ----------
// Panele planu są szerokie – kamera trochę dalej od celu niż w definicji ćwiczenia
function cameraFor(anim, pos = anim.cameraPosition) {
  const tg = anim.cameraTarget ?? [0, 0.85, 0];
  return [pos.map((v, i) => tg[i] + (v - tg[i]) * 1.3), tg];
}

function selectExercise(ex, from, { t = null, mistake = null, alts = false, wid = null, keepPanel = false, keepSec = false } = {}) {
  // alts: true – zamienniki tego ćwiczenia; ćwiczenie – podgląd zamiennika, lista zostaje przy oryginale
  if (groupHover) { groupHover = null; ui.groups.querySelectorAll('.g-row.hl').forEach((r) => r.classList.remove('hl')); }
  muscleSel = null;   // wskazana partia z analizy – nie zostaje na modelu ćwiczenia
  if (editKey && !editKey.endsWith(':' + ex.id)) editKey = null;   // rozwinięty panel w planie należy do innego ćwiczenia
  if (alts || selected?.ex !== ex) { altsOpen = !!alts; altBase = alts === true ? ex : alts || null; }
  const anim = animFor(ex);
  updateStressMarkers([], 0, 0);
  // wid: trening planu, z którego kliknięto ćwiczenie (cel „Zamień”); przy podglądzie zamiennika zostaje
  selected = { ex, anim, from, wid: wid ?? (alts && alts !== true ? selected?.wid : alts === true && selected?.ex === ex ? selected.wid : null) ?? null };
  listHover = null;
  muscleHover = null;
  player.state.frozen = t !== null;
  player.setExercise(anim, t);
  // telefon + plan: plan zostaje na ekranie, szczegóły dopiero po kliknięciu przycisku na pasku
  // (przy przeglądaniu zamienników arkusz zostaje otwarty – lista i „Zamień” pod ręką)
  ui.panel.hidden = keepPanel ? ui.panel.hidden : phone() && from === 'plan' && !alts;
  ui.browse.hidden = true;
  ui.detail.hidden = false;
  ui.detail.classList.toggle('from-plan', from === 'plan');
  ui.detail.dataset.anim = anim?.id ?? '';   // który ruch pokazuje model (np. wariant z obciążeniem) – też dla testów
  // przeglądanie zamienników: zostajemy w tej samej sekcji (np. „Mięśnie”) i w tym samym miejscu przewinięcia
  // (np. przy nogach na figurze) – przyklejony pasek zamienników + figura = porównywanie bez przewijania
  const browsing = (alts && alts !== true) || keepSec, keepScroll = browsing ? ui.detail.scrollTop : null;
  showSection(browsing ? ui.detail.dataset.sec || 'info' : 'info');
  ui.panelTitle.textContent = from === 'list' ? listTitle() : phone() ? ex.name : T('Ćwiczenie');
  ui.pbName.textContent = ex.name;
  controls.autoRotate = !anim; // bez animacji model się obraca, żeby było widać też mięśnie z tyłu
  if (anim) (t !== null ? jumpCamera : flyCamera)(...cameraFor(anim));
  else flyCamera(...PLAN_CAMERA);
  ui.bar.hidden = !anim && !phone();
  ui.bar.classList.toggle('static', !anim);
  setScenery(anim?.scenery);
  renderTechnique();
  if (mistake && anim) {
    const m = anim.mistakes.find((x) => x.id === mistake);
    if (m) setMistake(m, true);
  }
  render();
  if (keepScroll !== null) ui.detail.scrollTop = keepScroll;
}
function deselect() {
  editKey = null;
  if (!selected) return;
  selected = null;
  player.state.frozen = false;
  player.setExercise(null);
  ui.bar.hidden = true;
  ui.loadSwitch.hidden = true;
  ui.detail.hidden = true;
  setScenery([]);
  updateStressMarkers([], 0, 0);
}

const addTarget = () => (browseSession ? null : focusId ?? (selected?.from === 'list' ? browseId : null));   // przy treningu dnia: tylko „+” na liście
function renderDetailTop() {
  const { ex, from } = selected;
  const p = plan();
  // trening docelowy: wybrany w planie, a przy liście „ćwiczenia na mięsień” – ten, do którego dodaje lista
  const focusId = addTarget();
  const inPlan = store.workouts.flatMap((w) => w.items.filter((it) => it.exId === ex.id).map((it) => `${badge(w.id)} ${esc(w.name)} ${fmtSets(ex, it)}`));
  let impact = '';
  if (focusId) {
    const trialW = store.workouts.map((w) => (w.id === focusId ? { ...w, items: [...w.items, { exId: ex.id, sets: 3, reps: defaultAmount(ex) }] } : w));
    const trialP = p.variants.includes(focusId) ? p : { ...p, variants: [...p.variants, focusId] };
    const after = analyzePlan(trialP, trialW);
    impact = after.trained > analysis.trained
      ? `${T('Po dodaniu:')} <b>${analysis.trained} → ${after.trained}</b> ${T('mięśni z wystarczającym bodźcem.')}`
      : helpsOf(ex).length ? T('Wzmocni słabiej trenowane partie.') : T('Te mięśnie już są trenowane w planie.');
  }
  ui.dTop.innerHTML = `
    ${from === 'list' ? `<button class="link back">${T('← wróć do listy')}</button>` : ''}
    <div class="d-title"><h2>${esc(ex.name)}</h2>
      <div class="muted small">${T(ex.category)} · ${T(ex.equipment)}${loadOf(ex) === 'kg' ? ` · ${T('ciężar:')} ${esc(kgBasisLabel(ex))}` : ''}${selected.anim ? '' : ` · ${T('bez animacji – model pokazuje mapę mięśni')}`}</div></div>
    <button class="alt-toggle${altsOpen ? ' on' : ''}" aria-expanded="${altsOpen}">⇄ ${T('Zamienniki')} <span class="muted">– ${T('te same mięśnie')}</span></button>
    <div class="d-add">
      ${focusId
        ? inWorkout(ex.id, focusId)
          ? `<div class="d-impact">✓ ${T('Już jest w:')} <b>${esc(workout(focusId).name)}</b> (${fmtSets(ex, inWorkout(ex.id, focusId))}). ${T('Chcesz więcej pracy? Zwiększ liczbę serii.')}</div>`
          : `<button class="d-add-btn">+ ${T('Dodaj do:')} ${esc(workout(focusId).name)}</button><div class="d-impact">${impact}</div>`
        : `<div class="d-impact">${plan() ? T('Aby dodać, kliknij trening w planie.') : T('Aby dodać ćwiczenie do planu, utwórz plan.')}</div>`}
      ${inPlan.length ? `<div class="d-impact muted">${T('Już w treningach:')} ${inPlan.join(', ')}</div>` : ''}
    </div>`;
  // telefon: dodawanie na stałym pasku na dole (zamiast powtarzać je nad każdą sekcją)
  const here = focusId && inWorkout(ex.id, focusId);
  ui.exAction.innerHTML = !focusId ? ''
    : here ? `<div class="ex-done">✓ ${T('W treningu')} <b>${esc(workout(focusId).name)}</b> · ${fmtSets(ex, here)}</div>`
    : `<div class="ex-impact">${impact}</div><button class="d-add-btn">+ ${T('Dodaj do:')} ${esc(workout(focusId).name)}</button>`;
  ui.dInfo.innerHTML = `<p class="d-text">${ex.how}</p><p class="d-tip">💡 ${ex.tip}</p>`;
  renderAlternatives();
  ui.dTop.querySelector('.back')?.addEventListener('click', backToList);
  renderLoadSwitch();
  ui.dTop.querySelector('.alt-toggle').onclick = () => { altsOpen = !altsOpen; altBase = ex; renderDetailTop(); if (altsOpen) ui.dAlts.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  for (const b of [ui.dTop, ui.exAction]) b.querySelector('.d-add-btn')?.addEventListener('click', () => addToWorkout(ex, focusId));
  renderMuscleSummary();
}

// Zamienniki ćwiczenia: te same mięśnie, inny sprzęt / inny ruch (nuda, brak maszyny na siłowni).
// „Zamień” podmienia ćwiczenie tam, skąd je oglądamy: w otwartym treningu dnia, inaczej w wybranym treningu planu.
function replaceTarget(ex) {
  const ses = view === 'calendar' ? openSession() : null;
  const sit = ses?.items.find((it) => it.exId === ex.id);
  if (sit) return { kind: 'session', ses, it: sit, label: T('ten trening'), has: (id) => ses.items.some((x) => x.exId === id) };
  const fid = [selected?.wid, view === 'plan' ? addTarget() : null].find((id) => id && inWorkout(ex.id, id)), wit = fid && inWorkout(ex.id, fid);
  if (wit) return { kind: 'workout', it: wit, label: workout(fid).name, has: (id) => !!inWorkout(id, fid) };
  return null;
}
function replaceExercise(ex, alt) {
  const t = replaceTarget(ex); if (!t || t.has(alt.id)) return;
  const sameUnit = measureOf(ex) === measureOf(alt);
  if (t.kind === 'workout') { t.it.exId = alt.id; if (!sameUnit) t.it.reps = defaultAmount(alt); }
  else {
    t.it.exId = alt.id; delete t.it.weighted;
    t.it.sets.forEach((x, j) => { if (!sameUnit) x.reps = defaultAmount(alt); x.kg = loadOf(alt) === 'none' ? null : lastKg(store.sessions, alt.id, t.ses.date, j); });
    t.ses.upd = Date.now();
  }
  selectExercise(alt, selected.from, { wid: selected.wid });
}
// różnice w pracy mięśni między ćwiczeniami – po grupach (dla laika): { more: [grupy], less: [grupy] }
function muscleDiff(a, b) {
  const byGroup = (ex) => { const g = {}; for (const [id, v] of Object.entries(ex.muscles)) { const k = MUSCLE_BY_ID[id]?.group; if (k) g[k] = Math.max(g[k] ?? 0, v); } return g; };
  const A = byGroup(a), B = byGroup(b), d = [...new Set([...Object.keys(A), ...Object.keys(B)])].map((k) => [k, (B[k] ?? 0) - (A[k] ?? 0)]);
  const pick = (f) => d.filter(([, v]) => f(v)).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 3).map(([k]) => k);
  return { more: pick((v) => v >= 0.25), less: pick((v) => v <= -0.25) };
}
// Zamienniki: pasek do przesuwania palcem (obecne ćwiczenie + zamienniki) i strzałki ‹ ›. Stuknięcie pokazuje zamiennik
// na modelu, a widok zostaje w tej samej sekcji (np. „Mięśnie”) – łatwo porównać. Pod spodem różnice względem obecnego i „Zamień”.
let altKey = '';   // co pokazuje pasek zamienników – bez zmian nie przebudowujemy go (przebudowa zrywa płynne przewijanie)
function renderAlternatives() {
  ui.dAlts.hidden = !altsOpen;
  if (!altsOpen) { ui.dAlts.innerHTML = ''; altKey = ''; return; }
  const base = altBase ?? selected.ex, cur = selected.ex, tg = replaceTarget(base);
  const key = [base.id, cur.id, tg?.kind, tg?.label, tg?.has(cur.id)].join('|');
  if (key === altKey && ui.dAlts.querySelector('.alt-strip')) return;
  altKey = key;
  const prevScroll = ui.dAlts.querySelector('.alt-strip')?.scrollLeft ?? null;   // pozycja paska przed przebudową
  const alts = alternatives(base), list = [{ ex: base, sim: 1 }, ...alts], at = Math.max(0, list.findIndex((x) => x.ex === cur));
  const curAlt = list[at];
  const diff = cur !== base ? muscleDiff(base, cur) : null;
  ui.dAlts.innerHTML = alts.length ? `
    <div class="alt-nav">
      <button class="alt-arrow" data-d="-1" ${at === 0 ? 'disabled' : ''} aria-label="${T('Poprzednie')}">‹</button>
      <div class="alt-strip">${list.map(({ ex: a }, k) => `<button class="alt-chip${a === cur ? ' cur' : ''}${k === 0 ? ' base' : ''}" data-id="${a.id}">
        <b>${esc(a.name)}</b><span>${k === 0 ? T('obecne') : esc(T(a.equipment))}</span></button>`).join('')}</div>
      <button class="alt-arrow" data-d="1" ${at === list.length - 1 ? 'disabled' : ''} aria-label="${T('Następne')}">›</button>
    </div>
    <div class="alt-cmp">${(() => {
      // zawsze trzy linie o stałej wysokości (podobieństwo · więcej · mniej) – ramka nie przeskakuje między ćwiczeniami
      const line = (cls, html, title = '') => `<span class="alt-line ${cls}"${title ? ` title="${esc(title)}"` : ''}>${html}</span>`;
      if (cur === base) return `<div class="alt-cmp-txt">${line('muted small alt-hint', T('Przesuń pasek albo stuknij ›, żeby zobaczyć zamienniki na modelu ({n}).', { n: alts.length }))}</div>`;
      const more = diff.more.map(T).join(', '), less = diff.less.map(T).join(', ');
      const same = !more && !less;
      return `<div class="alt-cmp-txt">
          ${line('muted small', `${curAlt.sim >= 0.85 ? T('Prawie te same mięśnie') : T('Podobne mięśnie')}${cur.equipment !== base.equipment ? ` · <span class="alt-eq" title="${T('inny sprzęt:')} ${esc(T(cur.equipment))}">⇄ ${esc(T(cur.equipment))}</span>` : ''}`)}
          ${same ? line('small alt-same', T('praktycznie te same proporcje pracy mięśni')) + line('', '&nbsp;')
            : line(`alt-more${more ? '' : ' none'}`, `▲ ${T('więcej:')} ${more || '—'}`, more) + line(`alt-less${less ? '' : ' none'}`, `▼ ${T('mniej:')} ${less || '—'}`, less)}</div>
        ${tg ? tg.has(cur.id) ? `<span class="muted small">${T('już jest w treningu')}</span>` : `<button class="alt-swap" title="${tg.kind === 'session' ? T('Podmień {a} na to ćwiczenie (tylko w tym dniu)', { a: esc(base.name) }) : T('Podmień {a} na to ćwiczenie w treningu {w}', { a: esc(base.name), w: esc(tg.label) })}">${T('Zamień')}</button>` : ''}`;
    })()}
    </div>`
    : `<div class="muted small">${T('Brak ćwiczeń o podobnym działaniu w katalogu.')}</div>`;
  const go = (a) => selectExercise(a, selected.from, a === base ? { alts: true, keepSec: true } : { alts: base });
  ui.dAlts.querySelectorAll('.alt-chip').forEach((b) => { b.onclick = () => go(CATALOG_BY_ID[b.dataset.id]); });
  ui.dAlts.querySelectorAll('.alt-arrow').forEach((b) => { b.onclick = () => { const k = at + +b.dataset.d; if (list[k]) go(list[k].ex); }; });
  ui.dAlts.querySelector('.alt-swap')?.addEventListener('click', () => replaceExercise(base, cur));
  // aktywne ćwiczenie na środku paska: nowy pasek startuje od poprzedniej pozycji (bez animacji),
  // a dopiero stamtąd płynnie dojeżdża do wybranego – zamiast przewijać od pierwszego ćwiczenia
  const c = ui.dAlts.querySelector('.alt-chip.cur'), strip = ui.dAlts.querySelector('.alt-strip');
  if (c && strip) {
    const target = c.offsetLeft - (strip.clientWidth - c.offsetWidth) / 2;
    strip.style.scrollBehavior = 'auto';
    strip.scrollLeft = prevScroll ?? target;
    strip.style.scrollBehavior = '';
    if (prevScroll !== null) strip.scrollTo({ left: target, behavior: 'smooth' });
  }
}

// Przełącznik „Masa ciała / + Obciążenie” na modelu – widoczny od razu (także na telefonie, gdy arkusz z opisem jest zamknięty)
function renderLoadSwitch() {
  const ex = selected?.ex, el = ui.loadSwitch;
  el.hidden = !ex || loadOf(ex) !== 'body';
  if (el.hidden) { el.innerHTML = ''; return; }
  const on = isWeighted(ex);
  el.innerHTML = `<div class="ls-row"><button class="ses-load-b${on ? '' : ' on'}" data-w="0">${T('Masa ciała')}</button><button class="ses-load-b${on ? ' on' : ''}" data-w="1">${T('+ Obciążenie')}</button></div>
    ${on ? `<div class="ls-hint">${esc(addLoadHint(ex))}</div>` : ''}`;
  el.querySelectorAll('.ses-load-b').forEach((b) => { b.onclick = () => { const w = b.dataset.w === '1'; if (w !== isWeighted(ex)) setWeighted(ex, w); }; });
}

// Krótkie podsumowanie pod figurą zamiast długiej listy wszystkich mięśni
function renderMuscleSummary() {
  const { ex, anim } = selected;
  const peak = anim ? (player.state.peakBad ?? player.state.peakGood) : null;
  const level = (id) => (anim ? peak[id] : (ex.muscles[id] ?? 0) * 0.6);
  const main = MUSCLES.filter((m) => roleOf(level(m.id))?.id === 'main').sort((a, b) => level(b.id) - level(a.id));
  const fixes = helpsOf(ex);
  const chip = (m, cls = '') => `<span class="role-item ${cls}" data-id="${m.id}"><i style="background:${cssColor(anim ? level(m.id) : (ex.muscles[m.id] ?? 0) * 0.9)}"></i>${m.name}</span>`;
  ui.dMuscles.innerHTML = `
    <div class="label">${T('Pracują najmocniej')}</div><div class="role-items">${main.map((m) => chip(m)).join('')}</div>
    ${fixes.length ? `<div class="label" style="margin-top:10px">${T('Uzupełnia braki w Twoim planie')}</div>
      <div class="role-items">${fixes.map((id) => chip(MUSCLE_BY_ID[id], 'fix')).join('')}</div>` : ''}`;
  ui.dMuscles.querySelectorAll('.role-item').forEach((el) => {
    el.onmouseenter = () => (muscleHover = el.dataset.id);
    el.onmouseleave = () => (muscleHover = null);
  });
}

// Typowe błędy techniki (tylko ćwiczenia z animacją): klik przełącza animację na błędną technikę
function renderTechnique() {
  const anim = selected.anim;
  const cur = anim ? player.state.pending : null;
  // przyciski „Błędy”: ukryte bez animacji/błędów, czerwone, gdy model pokazuje błędną technikę
  document.querySelectorAll('[data-sec="tech"]').forEach((b) => {
    if (b.tagName === 'BUTTON') { b.hidden = !anim?.mistakes.length; b.classList.toggle('bad-on', !!cur); }
  });
  if (!anim) { ui.dTech.innerHTML = ''; return; }
  const hasMistakes = anim.mistakes.length > 0;
  ui.dTech.innerHTML = !hasMistakes ? '' : `
    <div class="mistakes-head">
      <h3>${T('Technika – porównaj')}</h3>
      <label class="mini-toggle" title="${T('Pokazuj opis błędu i etykiety przeciążeń na modelu')}"><input type="checkbox" ${showNotes ? 'checked' : ''}> ${T('opisy')}</label>
    </div>
    <div class="mistakes">
      <button class="mistake-btn good ${cur ? '' : 'active'}" data-id="">✓ ${T('Poprawna technika')}</button>
      ${anim.mistakes.map((m) => `<button class="mistake-btn bad ${cur === m ? 'active' : ''}" data-id="${m.id}">✗ ${m.name}</button>`).join('')}
    </div>
    ${cur && showNotes ? `<div class="mistake-info"><p>${cur.what}</p><p><b>${T('Dlaczego to problem:')}</b> ${cur.why}</p><p class="fix"><b>${T('Jak poprawić:')}</b> ${cur.fix}</p></div>` : ''}`;
  ui.dTech.querySelectorAll('.mistake-btn').forEach((b) => (b.onclick = () => setMistake(anim.mistakes.find((m) => m.id === b.dataset.id) ?? null)));
  ui.dTech.querySelector('.mini-toggle input')?.addEventListener('change', (e) => {
    showNotes = e.target.checked;
    localStorage.setItem('hes.mistakeNotes', showNotes ? '1' : '0');
    renderTechnique();
  });
}
function setMistake(m, instant = false) {
  player.setMistake(m, instant);
  // kamera zostaje tam, gdzie była – poprawną i błędną technikę porównujemy z tego samego ujęcia
  renderTechnique();
  renderMuscleSummary();
}

// ---------- Telefon: zakładki Plan / Analiza ----------
// Widok lewego panelu: plan albo kalendarz (komputer – przełącznik w panelu, telefon – zakładki na dole)
let view = 'plan';
function setView(v) {
  if (v === view) return;
  view = v;
  document.body.classList.toggle('view-calendar', v === 'calendar');
  ui.leftSwitch.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.view === v)));
  render();
}
ui.leftSwitch.querySelectorAll('button').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
document.querySelectorAll('#mobile-tabs button').forEach((b) => (b.onclick = () => {
  if (b.dataset.tab !== 'analysis') setView(b.dataset.tab);
  document.body.classList.toggle('tab-analysis', b.dataset.tab === 'analysis');
  document.querySelectorAll('#mobile-tabs button').forEach((x) => x.classList.toggle('active', x === b));
}));

// ---------- Sekcje szczegółów (telefon: jedna naraz) ----------
function showSection(sec) {
  ui.detail.dataset.sec = sec;
  ui.detail.scrollTop = 0;
  document.querySelectorAll('#pb-chips button').forEach((b) =>
    b.classList.toggle('active', b.dataset.sec === sec && !ui.panel.hidden));
}
// Przycisk na pasku: otwiera arkusz z tą sekcją; drugi klik w ten sam – zamyka arkusz (ćwiczenie dalej trwa)
function toggleSheet(sec) {
  if (!ui.panel.hidden && ui.detail.dataset.sec === sec && !ui.detail.hidden) { closeSheet(); return; }
  ui.panel.hidden = false;
  ui.browse.hidden = true;
  ui.detail.hidden = false;
  showSection(sec);
  syncTabs();
}
function closeSheet() {
  ui.panel.hidden = true;
  showSection(ui.detail.dataset.sec);
  syncTabs();
}
document.querySelectorAll('#pb-chips button').forEach((b) => (b.onclick = () => toggleSheet(b.dataset.sec)));
ui.pbClose.onclick = closePanel;

// ---------- Pasek odtwarzania: pauza i tempo ----------
ui.play.onclick = () => { player.state.frozen = false; player.state.playing = !player.state.playing; };
ui.speed.onchange = () => (player.state.speed = parseFloat(ui.speed.value));

window.addEventListener('keydown', (e) => {
  const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName);
  if (e.key === 'Escape') {
    if (selected?.from === 'list') backToList();
    else if (phone() && selected && !ui.panel.hidden) closeSheet();
    else if (!ui.panel.hidden || selected) closePanel();
  } else if (e.code === 'Space' && selected?.anim && !typing) {
    e.preventDefault();
    ui.play.click();
  }
});

// ---------- Zarządzanie planami i treningami ----------
ui.select.onchange = () => { store.currentId = ui.select.value; focusId = null; render(); };
ui.newBtn.onclick = async () => {
  const name = await askText(T('Nowy plan'), T('Mój plan'), { ok: T('Utwórz'), text: T('Jak nazwać plan?') });
  if (!name) return;
  const p = emptyPlan(name);
  store.plans.push(p);
  store.currentId = p.id;
  focusId = null;
  render();
};
ui.renameBtn.onclick = async () => {
  const name = await askText(T('Nazwa planu'), plan().name);
  if (name) { plan().name = name; render(); }
};
ui.deleteBtn.onclick = async () => {
  if (!await askConfirm(T('Usunąć plan „{name}”?', { name: plan().name }), T('Treningi zostaną – można ich użyć w innych planach.'))) return;
  store.plans = store.plans.filter((p) => p.id !== store.currentId);
  store.currentId = store.plans[0]?.id ?? null;
  if (!store.plans.length) userEmptied = true;   // świadome usunięcie ostatniego planu – wolno to wysłać na konto
  render();
};
ui.createBtn.onclick = () => ui.newBtn.onclick();
document.getElementById('plan-browse').onclick = openCatalog;
ui.workoutNew.onclick = async () => {
  const name = await askText(T('Nowy trening'), `${T('Trening')} ${LETTERS[store.workouts.length] ?? ''}`.trim(), { ok: T('Utwórz'), text: T('Np. „FBW A”, „Push”, „Nogi”.') });
  if (!name) return;
  const w = emptyWorkout(name);
  store.workouts.push(w);
  plan().variants.push(w.id);
  plan().order = null;
  focusId = w.id;
  render();
};

// ---------- Klatka animacji ----------
let mode = null, lastMode = null, mouthOpen = 0;
export function frame(dt, time) {
  if (!analysis) return;
  const out = player.frame(dt, false);
  body.setPose(out.pose);
  body.setBreath(out.sample ? out.sample.breath : 0.4);
  const exhale = out.sample?.phase.breath === 'out' && player.state.playing ? 1 : 0;
  updateBreathPuffs(dt, exhale);
  mouthOpen += (exhale - mouthOpen) * (1 - Math.exp(-dt / 0.12));   // usta otwierają się i zamykają płynnie
  body.setMouth(mouthOpen);
  updateStressMarkers(out.mistake ? out.mistake.stress : [], out.mix, time, showNotes);

  // Co pokazuje model: animację, udział mięśni w ćwiczeniu, jeden dzień albo cały tydzień
  let target, colorFn, glowFn;
  const staticEx = listHover ?? (selected && !selected.anim ? selected.ex : null);
  if (selected?.anim && !listHover) {
    target = out.activations ?? display;
    mode = 'anim';
  } else if (staticEx) {
    target = Object.fromEntries(MUSCLES.map((m) => [m.id, (staticEx.muscles[m.id] ?? 0) * 0.9]));
    mode = 'preview';
  } else if (focusId) {
    target = analysis.perWorkout[focusId];
    colorFn = (v, c) => volumeColor(v, DAY_THRESHOLDS, c); glowFn = (v) => v / 8;
    mode = 'day';
  } else {
    target = analysis.weekly;
    colorFn = (v, c) => volumeColor(v, WEEK_THRESHOLDS, c); glowFn = (v) => v / 20;
    mode = 'week';
  }
  if (mode !== lastMode) { lastMode = mode; renderLegend(mode); }
  const k = mode === 'anim' ? 1 : 1 - Math.exp(-dt / 0.15);
  for (const id in display) display[id] += (target[id] - display[id]) * k;

  // Najechanie: model, figura w panelu albo nazwa mięśnia w panelu
  const hit = pickMuscle() ?? (selected ? figure.pick() : null);
  const hovered = hit?.id ?? muscleHover ?? muscleSel ?? groupHover?.ids ?? null;
  if (hit && selected && !listHover) {
    const lvl = selected.anim ? player.peakMap()[hit.id] : (selected.ex.muscles[hit.id] ?? 0) * 0.6;
    const r = roleOf(lvl);
    const idle = r && selected.anim?.idleLeg && hit.side === selected.anim.idleLeg && LEG_MUSCLES.has(hit.id);   // noga uniesiona
    showTooltip(hit, `${T('W tym ćwiczeniu')} ${idle ? T('pracuje w nodze, na której stoisz – uniesiona odpoczywa') : r ? r.one : T('prawie nie pracuje')}`);
  } else if (hit && listHover) {
    const r = roleOf((listHover.muscles[hit.id] ?? 0) * 0.6);
    showTooltip(hit, `${esc(listHover.name)}: ${r ? r.one : T('prawie nie pracuje')}`);
  } else if (hit) {
    const w = analysis.weekly[hit.id];
    const dayTxt = focusId ? `<br>${esc(workout(focusId).name)}: ${analysis.perWorkout[focusId][hit.id].toFixed(1)} ${T('serii')}` : '';
    showTooltip(hit, `${T('Tydzień:')} <b>${w.toFixed(1)}</b> ${T('efektywnych serii')} – ${volumeStatus(w).label}${dayTxt}`);
  } else showTooltip(null);
  paintMuscles(display, hovered, colorFn, glowFn, hovered != null && !hit, mode === 'anim' || mode === 'preview',
    mode === 'anim' ? selected.anim.idleLeg : null);   // wskazanie z panelu / analizy – reszta przygaszona; ćwiczenie – też mięśnie głębokie
  highlightPlan(typeof hovered === 'string' ? hovered : null);

  // Figura w panelu szczegółów i pasek odtwarzania
  if (selected) {
    const map = selected.anim ? player.peakMap()
      : Object.fromEntries(MUSCLES.map((m) => [m.id, (selected.ex.muscles[m.id] ?? 0) * 0.7]));
    figure.set(map, hovered);
    figure.render();
    ui.dMuscles.querySelectorAll('.role-item').forEach((el) => el.classList.toggle('hover', el.dataset.id === hovered));
  }
  if (out.sample) ui.play.textContent = player.state.playing ? '❚❚' : '▶';
}

// Wskazany mięsień (model / panel) → ćwiczenia w planie podświetlone wg tego, jak mocno go angażują:
// kolor paska i tła jak na modelu (główny – ciepły, pomocniczy – chłodny), ćwiczenia bez udziału przygaszone.
let lastHi;
function highlightPlan(id) {
  const rows = ui.days.querySelectorAll('.item');
  const key = `${id}|${rows.length}|${rows[0]?.isConnected}`;
  if (key === lastHi) return;
  lastHi = key;
  ui.days.classList.toggle('hl-on', !!id);
  rows.forEach((el) => {
    const w = id ? CATALOG_BY_ID[el.dataset.ex]?.muscles[id] ?? 0 : 0;
    el.classList.toggle('hl', w > 0);
    el.style.setProperty('--hl', w > 0 ? cssColor(w * 0.9) : 'transparent');
    el.style.setProperty('--hla', String(0.08 + 0.22 * w));
  });
}

function renderLegend(m) {
  if (m === 'anim') {
    ui.legend.innerHTML = `<span>${T('praca mięśni teraz:')}</span><div class="legend-bar"></div><span>${T('mocno')}</span>`;
    return;
  }
  if (m === 'preview') {
    ui.legend.innerHTML = `<span>${T('udział mięśnia:')}</span><div class="legend-bar"></div><span>${T('główny')}</span>`;
    return;
  }
  const th = m === 'day' ? DAY_THRESHOLDS : WEEK_THRESHOLDS;
  const box = (v, t) => `<span class="lg"><i style="background:${cssVolumeColor(v, th)}"></i>${t}</span>`;
  ui.legend.innerHTML = (m === 'day' ? `<b>${T('Serie w tym treningu:')}</b> ` : `<b>${T('Serie tygodniowo:')}</b> `) +
    box(0, '0') + box(th[0] * 0.8, `&lt; ${th[0]}`) + box((th[0] + th[1]) / 2, `${th[0]}–${th[1]}`) + box(th[2] * 0.75, `${th[1]}–${th[2]}`) + box(th[3] + 2, `&gt; ${th[2]}`);
}

// Start. Parametry do demo/testów:
//   ?focus=A – wybrany trening (litera), ?picker=B – lista ćwiczeń dla treningu, &preview=row – podgląd z listy,
//   ?ex=squat – szczegóły ćwiczenia, &t=0.5 – zatrzymanie animacji, &mistake=valgus – typowy błąd,
//   &sec=info|tech|muscles – otwarta sekcja (telefon: arkusz pod modelem)
let started = false;
export function start() {
  started = true;
  flyCamera(...PLAN_CAMERA);
  controls.autoRotate = true;
  const q = new URLSearchParams(location.search);
  const byLetter = (l) => store.workouts[LETTERS.indexOf(l ?? '-')]?.id;
  if (byLetter(q.get('focus'))) focusId = byLetter(q.get('focus'));
  render();
  if (byLetter(q.get('picker'))) {
    openBrowse(byLetter(q.get('picker')));
    if (CATALOG_BY_ID[q.get('preview')]) listHover = CATALOG_BY_ID[q.get('preview')];
  }
  const ex = CATALOG_BY_ID[q.get('ex')];
  if (ex) {
    if (byLetter(q.get('focus'))) focusId = byLetter(q.get('focus'));
    selectExercise(ex, q.get('picker') ? 'list' : 'plan', { t: q.has('t') ? parseFloat(q.get('t')) : null, mistake: q.get('mistake') });
    if (q.get('sec')) toggleSheet(q.get('sec'));
  }
}
controls.addEventListener('start', () => (controls.autoRotate = false));
