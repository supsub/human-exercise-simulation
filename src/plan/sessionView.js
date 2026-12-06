// Trening (zapis dnia): kopia szablonu z planu, potem żyje własnym życiem – w tym dniu można usuwać i dodawać
// ćwiczenia, zmieniać liczbę serii, ilość (powtórzenia / sekundy) i ciężar, odhaczać wykonane serie.
// Plan jest tylko podpowiedzią; zapis to to, co się naprawdę wydarzyło.
// Sesja: { id, date: 'RRRR-MM-DD', planId, workoutId, name, items: [{ exId, sets: [{ reps, kg, done }] }], planned: [{ exId, sets, reps }], finished, upd }
import { parseDate } from './analysis.js';
import { askConfirm } from '../dialog.js';
import { t, plural, LANG, MONTHS_SHORT, weekdayOf, dayMonth } from '../i18n.js';
import { CATALOG_BY_ID, isTime, loadOf, addLoadHint, defaultAmount, amountRange, fmtAmount, kgUnit, kgBasisLabel } from './catalog.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const dateLabel = (iso) => { const d = parseDate(iso); return `${weekdayOf(d)}, ${dayMonth(d)}`; };
const HALF = LANG === 'pl' ? '0,5' : '0.5';

const newId = () => Math.random().toString(36).slice(2, 10);
// poprzednie wykonanie ćwiczenia: najnowszy wcześniejszy trening, w którym miało serie z ciężarem
// (gdy go nie ma – najnowszy wcześniejszy z tym ćwiczeniem w ogóle)
export function lastItem(sessions, exId, beforeIso = '9999') {
  const prev = (sessions ?? []).filter((s) => s.date < beforeIso && !s.skipped).sort((a, b) => (a.date < b.date ? 1 : -1));
  const withEx = prev.map((s) => s.items.find((it) => it.exId === exId)).filter((it) => it?.sets.length);
  return withEx.find((it) => it.sets.some((x) => x.kg > 0)) ?? withEx[0] ?? null;
}
// ciężar podpowiadany serii nr j: ta sama seria z poprzedniego razu, inaczej ostatni użyty
export function lastKg(sessions, exId, beforeIso = '9999', j = Infinity) {
  const kgs = lastItem(sessions, exId, beforeIso)?.sets.map((x) => x.kg) ?? [];
  return (kgs[j] > 0 ? kgs[j] : kgs.filter((k) => k > 0).at(-1)) ?? null;
}
export const newSet = (ex, sessions, iso, reps, j) => ({ reps: reps ?? defaultAmount(ex), kg: loadOf(ex) !== 'none' ? lastKg(sessions, ex.id, iso, j) : null, done: false });
export function sessionFromWorkout(w, plan, iso, sessions) {
  return {
    id: newId(), date: iso, planId: plan?.id ?? null, workoutId: w?.id ?? null, name: w?.name ?? t('Trening'), finished: false, upd: Date.now(),
    // plan treningu z dnia zapisu (do podsumowania „co zmieniono względem planu”) – późniejsze zmiany planu nie zmieniają historii
    planned: (w?.items ?? []).filter((it) => CATALOG_BY_ID[it.exId]).map(({ exId, sets, reps }) => ({ exId, sets, reps })),
    items: (w?.items ?? []).filter((it) => CATALOG_BY_ID[it.exId]).map((it) => ({
      exId: it.exId, sets: Array.from({ length: it.sets }, (_, j) => newSet(CATALOG_BY_ID[it.exId], sessions, iso, it.reps, j)) })),
  };
}
const serie = (n) => `${n} ${plural(n, ['seria', 'serie', 'serii'], ['set', 'sets'])}`;
// ilość z jednostką, żeby same liczby nie zgadywały: „8 powt.”, „45 s”, „20 kroków”
const amt = (ex, n) => (isTime(ex) || ex?.repsLabel ? fmtAmount(ex, n) : `${n} ${t('powt.')}`);
const one = (ex, x) => `${amt(ex, x.reps ?? defaultAmount(ex))}${x.kg ? ` × ${x.kg} ${kgUnit(ex)}` : ''}`;
// skrót zwiniętej karty: „3 serie: 8 powt. × 60 kg” albo serie po kolei, gdy się różnią
export function setsLabel(ex, sets) {
  const parts = sets.map((x) => one(ex, x));
  if (parts.length && parts.every((x) => x === parts[0])) return `${serie(sets.length)}: ${parts[0]}`;
  // ta sama ilość, różne ciężary: „3 serie po 8 powt.: 50 / 55 / 60 kg”
  const a = sets.map((x) => amt(ex, x.reps ?? defaultAmount(ex)));
  if (a.every((x) => x === a[0]) && sets.every((x) => x.kg)) return `${t('{s} po {a}', { s: serie(sets.length), a: a[0] })}: ${sets.map((x) => x.kg).join(' / ')} ${kgUnit(ex)}`;
  return parts.join(' · ');
}
// „Poprzednio (24 lis): 8 powt. × 50 kg · 8 powt. × 55 kg” – co było ostatnim razem przy tym ćwiczeniu
export function lastLabel(ex, sessions, iso) {
  const prev = (sessions ?? []).filter((s) => s.date < iso && !s.skipped).sort((a, b) => (a.date < b.date ? 1 : -1))
    .find((s) => s.items.some((it) => it.exId === ex.id && it.sets.length));
  if (!prev) return '';
  const it = prev.items.find((x) => x.exId === ex.id), done = it.sets.filter((x) => x.done), d = parseDate(prev.date);
  return `${t('Poprzednio')} (${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}): ${setsLabel(ex, done.length ? done : it.sets)}`;
}
export const sessionStats = (s) => { const all = s.items.flatMap((it) => it.sets); return { done: all.filter((x) => x.done).length, total: all.length }; };
// ćwiczenia z planu tamtego dnia, których nie ma w zapisie (usunięte „✕”) – można je przywrócić
const removedPlanned = (s) => (s.planned ?? []).filter((p) => CATALOG_BY_ID[p.exId] && !s.items.some((it) => it.exId === p.exId));
// stan ćwiczenia w treningu: 'done' (wszystkie serie), 'started' (część), 'todo' (żadna)
export const itemState = (it) => { const d = it.sets.filter((x) => x.done).length; return d && d === it.sets.length ? 'done' : d ? 'started' : 'todo'; };
// ćwiczenie z masą ciała ma pola na ciężar tylko po włączeniu „+ Obciążenie” (albo gdy ciężar już wpisano)
export const weighted = (ex, it) => loadOf(ex) === 'kg' || (loadOf(ex) === 'body' && (it.weighted ?? it.sets.some((x) => x.kg > 0)));
const STATE_LABEL = { done: t('zrobione'), started: t('w trakcie'), todo: t('nie zaczęte') };
const firstOpen = (s) => { const i = s.items.findIndex((it) => itemState(it) !== 'done'); return i >= 0 ? i : null; };
// rozwinięte jest najwyżej jedno ćwiczenie (akordeon); pamiętamy je per trening między odświeżeniami widoku
let open = { sid: null, i: null };

// Minutnik serii na czas (deska, farmer…): „▶ Start” – 3 s na przyjęcie pozycji, potem odliczanie ilości serii; na koniec
// sygnał (dźwięk, wibracja) i seria odhaczona. „■ Stop” wcześniej zapisuje faktycznie wytrzymany czas (w przygotowaniu – anuluje).
// Stan poza widokiem (widok przerysowuje się przy każdej zmianie); czas liczony z zegara, więc uśpiona karta nie gubi sekund.
const PREP = 3;
let timer = null;   // { sid, i, j, exId, t0, target, iv, lock }
let last = null;    // ostatni { el, ctx } – minutnik kończy serię w aktualnym widoku
let audio = null;
function beep(n = 1, f = 880) {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    for (let k = 0; k < n; k++) {
      const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + k * 0.25;
      o.frequency.value = f; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.25, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
      o.start(at); o.stop(at + 0.2);
    }
  } catch { /* bez dźwięku */ }
}
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const timerKey = (sid, i, j) => `${sid}|${i}|${j}`;
// etykieta przycisku: w przygotowaniu „3…”, w trakcie pozostały czas
function timerLabel() {
  const el = (Date.now() - timer.t0) / 1000;
  return el < PREP ? `${t('Gotów?')} ${Math.ceil(PREP - el)}` : mmss(Math.max(0, Math.ceil(timer.target - (el - PREP))));
}
function stopTimer() { if (!timer) return; clearInterval(timer.iv); timer.lock?.release?.().catch(() => {}); timer = null; }
// koniec serii: sukces (czas minął) albo „Stop” – zapis wytrzymanego czasu i odhaczenie, jak przycisk ✓
function endTimer(early) {
  const tm = timer; stopTimer();
  if (!last?.el.isConnected || !last.el.querySelector('.ses-back')) return;   // widok treningu już zamknięty
  const s = last?.ctx.s, it = s?.id === tm.sid ? s.items[tm.i] : null, x = it?.exId === tm.exId ? it.sets[tm.j] : null;
  const held = Math.round((Date.now() - tm.t0) / 1000 - PREP);
  if (!x || x.done) { if (last) renderSession(last.el, last.ctx); return; }
  if (early && held < 1) { renderSession(last.el, last.ctx); return; }   // stop w przygotowaniu – anulowane
  if (early) x.reps = held;
  else { beep(3, 1046); navigator.vibrate?.([300, 120, 300]); }
  markDone(last.ctx, tm.i, tm.j);
}
function startTimer(s, i, j) {
  stopTimer();
  const it = s.items[i], x = it.sets[j], ex = CATALOG_BY_ID[it.exId];
  timer = { sid: s.id, i, j, exId: it.exId, t0: Date.now(), target: x.reps ?? defaultAmount(ex) };
  navigator.wakeLock?.request('screen').then((l) => { if (timer) timer.lock = l; else l.release(); }).catch(() => {});   // ekran nie gaśnie w trakcie
  beep(1, 660);
  let started = false;
  timer.iv = setInterval(() => {
    const el = (Date.now() - timer.t0) / 1000;
    if (!started && el >= PREP) { started = true; beep(1, 880); }
    if (el >= PREP + timer.target) return endTimer(false);
    const b = document.querySelector(`.ses-timer[data-k="${timerKey(timer.sid, timer.i, timer.j)}"]`);
    if (b) { b.textContent = `■ ${timerLabel()}`; b.classList.toggle('prep', el < PREP); }
  }, 200);
}
// ✓ serii; gdy to ostatnia seria ćwiczenia – rozwija następne niezrobione
function markDone(ctx, i, j, toggle = false) {
  const { s } = ctx, it = s.items[i], x = it.sets[j], ex = CATALOG_BY_ID[it.exId];
  x.done = toggle ? !x.done : true;
  let next = ex;
  if (x.done && itemState(it) === 'done') { open.i = firstOpen(s); next = open.i !== null ? CATALOG_BY_ID[s.items[open.i].exId] : ex; }
  s.upd = Date.now(); ctx.onChange(); ctx.onOpenExercise(next);
}

// ctx: { s, sessions (wszystkie – do „ostatnio”), badge(workoutId), selectedExId, onChange(), onClose(), onAdd(), onOpenExercise(ex) – pokaż na modelu 3D, onAlternatives(ex) – zamienniki, onDelete() }
export function renderSession(el, ctx) {
  const { s } = ctx, st = sessionStats(s);
  last = { el, ctx };
  if (timer && timer.sid !== s.id) stopTimer();
  if (open.sid !== s.id) open = { sid: s.id, i: firstOpen(s) };
  if (open.i !== null && !s.items[open.i]) open.i = null;
  el.innerHTML = `
    <div class="ses-head"><button class="link ses-back">← ${t('Kalendarz')}</button><span class="muted">${esc(dateLabel(s.date))}</span></div>
    <div class="ses-title">${s.workoutId ? ctx.badge(s.workoutId) : ''} <b>${esc(s.name)}</b>
      <span class="ses-state ${s.finished ? 'done' : ''}">${s.finished ? t('✓ zakończony') : t('w trakcie')} · ${st.done}/${st.total} ${t('serii')}</span></div>
    ${s.items.map((it, i) => {
      const ex = CATALOG_BY_ID[it.exId]; if (!ex) return '';
      const load = loadOf(ex), r = amountRange(ex), d = it.sets.filter((x) => x.done).length, state = itemState(it), isOpen = i === open.i;
      const brief = setsLabel(ex, it.sets);
      return `<div class="ses-ex st-${state}${isOpen ? ' open' : ''}${isOpen && ex.id === ctx.selectedExId ? ' cur' : ''}" data-i="${i}">
        <div class="ses-ex-head" title="${isOpen ? t('Zwiń') : t('Pokaż szczegóły i ćwiczenie na modelu')}">
          <span class="ses-dot" title="${STATE_LABEL[state]}">${state === 'done' ? '✓' : ''}</span>
          <span class="ses-title2"><span class="ses-name">${esc(ex.name)}</span>${isOpen ? '' : `<span class="muted small ses-brief">${esc(brief)}</span>`}</span>
          <span class="ses-count">${d}/${it.sets.length}</span>
          ${isOpen ? `<button class="icon ses-alt" title="${t('Zamienniki – inne ćwiczenia na te same mięśnie')}">⇄</button><button class="icon ses-del" title="${t('Usuń z tego treningu')}">✕</button>` : '<span class="ses-chev">▾</span>'}</div>
        ${isOpen && load === 'body' ? `<div class="ses-load" role="group" aria-label="${t('Obciążenie')}">
          <button class="ses-load-b${weighted(ex, it) ? '' : ' on'}" data-w="0">${t('Masa ciała')}</button>
          <button class="ses-load-b${weighted(ex, it) ? ' on' : ''}" data-w="1">${t('+ Obciążenie')}</button>
          ${weighted(ex, it) ? `<span class="muted small ses-load-hint">${esc(addLoadHint(ex))}</span>` : ''}</div>` : ''}
        ${isOpen && weighted(ex, it) ? `<div class="muted small ses-basis" title="${t('Jak wpisywać ciężar w tym ćwiczeniu')}">${t('Ciężar:')} <b>${esc(kgBasisLabel(ex))}</b></div>` : ''}
        ${isOpen ? `${it.sets.map((x, j) => `<div class="ses-set${x.done ? ' done' : ''}" data-j="${j}">
          <span class="ses-n">${j + 1}</span>
          <span class="ses-amtbox">${x.done ? '' : `<button class="ses-rstep" data-d="-${r.step}" title="−${r.step}">−</button>`}<input class="ses-amt" type="number" inputmode="numeric" min="${r.min}" max="${r.max}" step="${r.step}" value="${x.reps ?? ''}" title="${isTime(ex) ? t('Sekundy') : t('Powtórzenia')}">${x.done ? '' : `<button class="ses-rstep" data-d="${r.step}" title="+${r.step}">+</button>`}</span>
          <span class="ses-u">${isTime(ex) ? 's' : ex.repsLabel ?? t('powt.')}</span>
          <span class="ses-tcell">${isTime(ex) && !x.done ? (() => { const run = timer && timerKey(timer.sid, timer.i, timer.j) === timerKey(s.id, i, j);
            return `<button class="ses-timer${run ? ' run' : ''}" data-k="${timerKey(s.id, i, j)}" title="${run ? t('Zatrzymaj – zapisze, ile wytrzymano') : t('Odliczaj czas serii (3 s na przygotowanie)')}">${run ? `■ ${timerLabel()}` : t('▶ Start')}</button>`; })() : ''}</span>
          <button class="ses-done" title="${x.done ? t('Zrobione – kliknij, aby cofnąć') : t('Oznacz serię jako zrobioną')}" aria-pressed="${x.done}">✓</button>
          ${!weighted(ex, it) ? '' : `<div class="ses-kgrow${x.done ? ' done' : ''}">
            ${x.done ? '' : `<button class="ses-step" data-d="-1">−1</button><button class="ses-step" data-d="-0.5">−${HALF}</button>`}
            <label class="ses-kgbox"><input class="ses-kg" type="number" inputmode="decimal" min="0" max="500" step="0.5" value="${x.kg ?? ''}" placeholder="0" title="${load === 'body' ? t('Dodatkowy ciężar (opcjonalnie)') : t('Ciężar')} – ${esc(kgBasisLabel(ex))}"><span class="ses-u">kg</span></label>
            ${x.done ? '' : `<button class="ses-step" data-d="0.5">+${HALF}</button><button class="ses-step" data-d="1">+1</button>`}
          </div>`}
        </div>`).join('')}
        <div class="ses-ex-foot"><button class="link small ses-addset">${t('+ seria')}</button>${it.sets.length > 1 ? `<button class="link small ses-rmset">${t('− seria')}</button>` : ''}</div>
        ${(() => { const l = lastLabel(ex, ctx.sessions, s.date); return l ? `<div class="muted small ses-last" title="${t('Co było przy tym ćwiczeniu na poprzednim treningu')}">${esc(l)}</div>` : ''; })()}` : ''}
      </div>`;
    }).join('') || `<div class="muted">${t('Brak ćwiczeń – dodaj, co dziś robisz.')}</div>`}
    ${(() => { const rm = removedPlanned(s); return rm.length ? `<div class="ses-removed"><div class="muted small">${t('Pominięte w tym treningu:')}</div>
      ${rm.map((p) => `<div class="ses-rm-row" data-ex="${p.exId}"><s>${esc(CATALOG_BY_ID[p.exId].name)}</s><span class="muted small">${serie(p.sets)}</span>
        <button class="chip ses-restore" title="${t('Przywróć to ćwiczenie do treningu')}">${t('↺ Przywróć')}</button></div>`).join('')}</div>` : ''; })()}
    <button class="add-ex ses-add">${t('+ Dodaj ćwiczenie')}</button>
    <div class="ses-foot"><button class="primary ses-finish">${s.finished ? t('Wznów trening') : t('Zakończ trening')}</button>
      <button class="link ses-remove">${t('Usuń zapis')}</button></div>`;

  const change = () => { s.upd = Date.now(); ctx.onChange(); };
  const show = (i) => { open.i = i; renderSession(el, ctx); const ex = i !== null && CATALOG_BY_ID[s.items[i]?.exId]; if (ex) ctx.onOpenExercise(ex); };
  el.querySelector('.ses-back').onclick = () => { stopTimer(); ctx.onClose(); };
  el.querySelector('.ses-add').onclick = () => { open.i = s.items.length; ctx.onAdd(); };
  el.querySelectorAll('.ses-restore').forEach((b) => { b.onclick = () => {
    const p = s.planned.find((x) => x.exId === b.closest('.ses-rm-row').dataset.ex), ex = CATALOG_BY_ID[p.exId];
    // wraca na swoje miejsce z planu: przed pierwsze ćwiczenie, które w planie było po nim
    const order = s.planned.map((x) => x.exId), mine = order.indexOf(p.exId);
    let at = s.items.findIndex((it) => order.indexOf(it.exId) > mine);
    if (at < 0) at = s.items.length;
    s.items.splice(at, 0, { exId: p.exId, sets: Array.from({ length: p.sets }, (_, j) => newSet(ex, ctx.sessions, s.date, p.reps, j)) });
    open.i = at; change(); ctx.onOpenExercise(ex);
  }; });
  // „Zakończ trening” – powrót do kalendarza, kafelek dnia z animacją „wykonany” (planView); „Wznów” – zostajemy w treningu
  el.querySelector('.ses-finish').onclick = () => { stopTimer(); s.finished = !s.finished; s.upd = Date.now(); if (s.finished && ctx.onFinished) ctx.onFinished(); else change(); };
  el.querySelector('.ses-remove').onclick = async () => { if (await askConfirm(t('Usunąć zapis treningu?'), t('Z dnia: {d}. Serie i ciężary z tego dnia przepadną.', { d: dateLabel(s.date) }))) ctx.onDelete(); };
  el.querySelectorAll('.ses-ex').forEach((box) => {
    const i = +box.dataset.i, it = s.items[i], ex = CATALOG_BY_ID[it.exId];
    // nagłówek: rozwiń to ćwiczenie (poprzednie się zwija) albo zwiń rozwinięte
    box.querySelector('.ses-ex-head').onclick = (e) => { if (!e.target.closest('.ses-del, .ses-alt')) show(open.i === i ? null : i); };
    if (open.i !== i) return;
    // stuknięcie rozwiniętej karty (poza polami i przyciskami) – model pokazuje to ćwiczenie
    box.onclick = (e) => { if (!e.target.closest('input, button, .ses-ex-head')) ctx.onOpenExercise(ex); };
    box.querySelector('.ses-alt').onclick = () => ctx.onAlternatives?.(ex);
    box.querySelector('.ses-del').onclick = () => { s.items.splice(i, 1); open.i = firstOpen(s); change(); };
    box.querySelectorAll('.ses-load-b').forEach((b) => { b.onclick = () => {
      const on = b.dataset.w === '1'; if (on === weighted(ex, it)) return;
      it.weighted = on; if (!on) it.sets.forEach((x) => { x.kg = null; });
      change(); ctx.onOpenExercise(ex);   // model: wariant z obciążeniem / bez
    }; });
    box.querySelector('.ses-addset').onclick = () => { const last = it.sets.at(-1); it.sets.push({ reps: last?.reps ?? defaultAmount(ex), kg: last?.kg ?? null, done: false }); change(); };
    box.querySelector('.ses-rmset')?.addEventListener('click', () => { it.sets.pop(); change(); });
    box.querySelectorAll('.ses-set').forEach((row) => {
      const x = it.sets[+row.dataset.j], r = amountRange(ex);
      // ilość: nowa wartość przechodzi też na kolejne niezrobione serie, które miały tę samą ilość
      const setAmt = (v) => {
        const prev = x.reps, n = v ? Math.min(r.max, Math.max(r.min, Math.round(v))) : null;
        x.reps = n;
        for (const y of it.sets.slice(+row.dataset.j + 1)) if (!y.done && y.reps === prev) y.reps = n;
        change();
      };
      row.querySelector('.ses-amt').onchange = (e) => setAmt(+e.target.value);
      row.querySelectorAll('.ses-rstep').forEach((b) => { b.onclick = () => setAmt((x.reps ?? defaultAmount(ex)) + +b.dataset.d); });
      // nowy ciężar przechodzi też na kolejne niezrobione serie, które miały ten sam ciężar co ta
      const setKg = (v) => {
        const prev = x.kg, kg = v > 0 ? Math.min(500, Math.round(v * 2) / 2) : null;
        x.kg = kg;
        for (const y of it.sets.slice(+row.dataset.j + 1)) if (!y.done && y.kg === prev) y.kg = kg;
        change();
      };
      row.querySelector('.ses-kg')?.addEventListener('change', (e) => setKg(+e.target.value));
      row.querySelectorAll('.ses-step').forEach((b) => { b.onclick = () => setKg((x.kg ?? 0) + +b.dataset.d); });
      row.querySelector('.ses-done').onclick = () => {
        if (timer && timerKey(timer.sid, timer.i, timer.j) === timerKey(s.id, i, +row.dataset.j)) stopTimer();
        markDone(ctx, i, +row.dataset.j, true);
      };
      row.querySelector('.ses-timer')?.addEventListener('click', () => {
        if (timer && timerKey(timer.sid, timer.i, timer.j) === timerKey(s.id, i, +row.dataset.j)) endTimer(true);
        else { startTimer(s, i, +row.dataset.j); renderSession(el, ctx); }
      });
    });
  });
}
