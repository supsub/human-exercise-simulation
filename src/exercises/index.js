import pushup from './pushup.js';
import squat from './squat.js';
import curl from './curl.js';
import { LIBRARY } from './library.js';
import { GRIPS } from './grips.js';
import { CATALOG_BY_ID } from '../plan/catalog.js';

// Rejestr ćwiczeń z animacją. Pompka, przysiad i uginanie mają własne pliki (z typowymi błędami),
// pozostałe są zdefiniowane w library.js. Każde ćwiczenie katalogu ma animację o tym samym id.
export const EXERCISES = [pushup, squat, curl, ...LIBRARY];
// Chwyt z grips.js (obrót przedramion, zaciśnięcie dłoni) – jeśli poza go sama nie ustawia
for (const e of EXERCISES) {
  const g = GRIPS[e.id];
  if (!g || (g.pron === undefined && g.grip === undefined)) continue;
  const base = e.pose;
  e.pose = (d, params) => {
    const p = base(d, params);
    return { ...p, pron: p.pron ?? g.pron, grip: p.grip ?? g.grip };
  };
}
export const EXERCISE_BY_ID = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));
for (const e of EXERCISES) if (CATALOG_BY_ID[e.id]) CATALOG_BY_ID[e.id].animated = e.id;

// Warianty „z obciążeniem” ćwiczeń z masą ciała (przełącznik „Masa ciała / + Obciążenie”): jak dociążyć – pokazane na modelu.
// Pompki: talerz leżący na górnej części pleców. Przysiad: hantel trzymany oburącz przy klatce (ruch jak w goblet squat).
const pushupW = { ...pushup, id: 'pushup_weighted', name: 'Pompka z obciążeniem',
  pose: (d, params) => { const p = pushup.pose(d, params); return { ...p, props: { ...p.props, backPlate: true } }; } };
export const WEIGHTED = { pushup: pushupW, squat: EXERCISE_BY_ID.goblet_squat };
// lista do testu fizyki (tools/sheet.html): warianty, które nie są osobnymi ćwiczeniami
export const EXTRA_CHECKED = [pushupW];
