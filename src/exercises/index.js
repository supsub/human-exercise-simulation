import { tr, t } from '../i18n.js';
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
// wersja językowa: nazwy, opisy, wskazówki, fazy ruchu i typowe błędy
for (const e of EXERCISES) {
  tr(e, 'name', 'description', 'breathingTip', 'cues');
  for (const p of e.phases) tr(p, 'name');
  for (const m of e.mistakes) { tr(m, 'name', 'what', 'why', 'fix'); for (const x of m.stress ?? []) tr(x, 'label'); }
}
export const EXERCISE_BY_ID = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));
for (const e of EXERCISES) if (CATALOG_BY_ID[e.id]) CATALOG_BY_ID[e.id].animated = e.id;

// Warianty „z obciążeniem” ćwiczeń z masą ciała (przełącznik „Masa ciała / + Obciążenie”): ten sam ruch + jak dociążyć, na modelu.
const R = Math.PI / 180;
const withLoad = (ex, f) => ({ ...ex, id: ex.id + '_weighted', name: t('{name} z obciążeniem', { name: ex.name }),
  pose: (d, params, m) => { const p = ex.pose(d, params, m); return f({ ...p, joints: { ...p.joints }, props: { ...p.props } }); } });
// ręce trzymają brzegi talerza przy klatce (kąty dobrane tak, by dłonie trafiały w brzeg talerza, łokcie poza tułowiem)
const hugPlate = (p) => {
  p.joints.shoulderL = [20 * R, -30 * R, 5 * R]; p.joints.shoulderR = [20 * R, 30 * R, -5 * R];
  p.joints.elbowL = p.joints.elbowR = -125 * R; p.joints.wristL = p.joints.wristR = 0;
  p.grip = 0.35; p.props.chestPlate = true; delete p.ik; return p;
};
const V = {
  pushup: withLoad(pushup, (p) => { p.props.backPlate = true; return p; }),             // talerz na plecach
  plank: withLoad(EXERCISE_BY_ID.plank, (p) => { p.props.backPlate = true; return p; }),
  calf_raise: withLoad(EXERCISE_BY_ID.calf_raise, (p) => {                              // hantle w dłoniach wzdłuż boków (jak spacer farmera)
    p.joints.shoulderL = [0, 0, 9 * R]; p.joints.shoulderR = [0, 0, -9 * R]; p.pron = 90; p.props.dumbbells = true; return p; }),
  dips: withLoad(EXERCISE_BY_ID.dips, (p) => { p.props.beltPlate = true; return p; }),   // pas z talerzem
  pullup: withLoad(EXERCISE_BY_ID.pullup, (p) => { p.props.beltPlate = true; return p; }),
  chinup: withLoad(EXERCISE_BY_ID.chinup, (p) => { p.props.beltPlate = true; return p; }),
  crunch: withLoad(EXERCISE_BY_ID.crunch, hugPlate),                                    // talerz przy klatce
  back_ext: withLoad(EXERCISE_BY_ID.back_ext, hugPlate),
};
// przysiad z obciążeniem: hantel oburącz przy klatce – ruch jak w goblet squat
export const WEIGHTED = { ...V, squat: EXERCISE_BY_ID.goblet_squat };
// lista do testu fizyki (tools/sheet.html): warianty, które nie są osobnymi ćwiczeniami
export const EXTRA_CHECKED = Object.values(V);
