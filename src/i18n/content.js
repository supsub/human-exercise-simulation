// Lista polskich tekstów treści (do sprawdzania kompletności tłumaczeń: tools/i18n-keys.mjs).
// Treści tłumaczą się same przy wczytaniu modułów (catalog.js, muscles.js, exercises/index.js, exercises/common.js).
import { CATALOG, CATEGORIES } from '../plan/catalog.js';
import { MUSCLES } from '../muscles.js';
import { EXERCISES } from '../exercises/index.js';
import { PHASE_KIND, BREATH, ROLES } from '../exercises/common.js';
import { DAYS } from '../plan/analysis.js';

export function contentStrings() {
  const s = [];
  for (const e of CATALOG) s.push(e.name, e.how, e.tip, e.category, e.equipment, e.repsLabel);
  s.push('Wszystkie', 'talerz na plecach', 'pas z obciążeniem', 'talerz trzymany przy klatce', 'hantel trzymany oburącz przy klatce', 'hantle w dłoniach', 'dodatkowy ciężar');
  s.push(...CATEGORIES);
  for (const m of MUSCLES) s.push(m.name, m.group);
  for (const e of EXERCISES) {
    s.push(e.name, e.description, e.breathingTip, ...(e.cues ?? []), ...e.phases.map((p) => p.name));
    for (const m of e.mistakes) s.push(m.name, m.what, m.why, m.fix, ...(m.stress ?? []).map((x) => x.label));
  }
  s.push(...DAYS.map((d) => d.short));   // skróty dni (Pn, Wt…) – tłumaczone przy wyświetlaniu
  for (const k of Object.values(PHASE_KIND)) s.push(k.label, k.hint);
  for (const b of Object.values(BREATH)) s.push(b.label);
  for (const r of ROLES) s.push(r.label, r.one);
  return [...new Set(s.filter((x) => typeof x === 'string' && x))];
}
