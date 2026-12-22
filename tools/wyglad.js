// Odcisk wyglądu ćwiczeń – wykrywanie zmian wizualnych (tools/wyglad.html, tools/wyglad-raport.html, tools/wyglad.py).
//
// Dla każdego ćwiczenia (i każdego typowego błędu) w 8 chwilach cyklu ustawiamy model (obie sylwetki) i zapisujemy
// położenie każdej widocznej bryły: narożniki jej prostopadłościanu otaczającego w milimetrach (względem miednicy –
// ruch całego ciała to osobna pozycja), kształt bryły, kolor materiału. Do tego sprzęt, kamera i aktywacja mięśni.
// Wartości grupujemy w części ciała (np. „dłoń i palce L”) i skracamy do krótkiego skrótu (hash) – plik wzorca
// tests/wyglad/odcisk.json zostaje mały i czytelny w diffie, a test od razu mówi, CO się zmieniło.
//
// Wszystko to czysta matematyka (bez rysowania), więc wynik jest identyczny na każdym komputerze i w CI.
import * as THREE from 'three';

export const TIMES = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875];
const SEXES = ['m', 'f'];

// część ciała, do której należy obiekt: najbliższy nazwany staw w górę drzewa
const PART = [
  [/^wrist([LR])$/, 'dłoń i palce $1'], [/^elbow([LR])$/, 'przedramię $1'], [/^shoulder([LR])$/, 'ramię $1'],
  [/^hip([LR])$/, 'udo $1'], [/^knee([LR])$/, 'podudzie $1'], [/^ankle([LR])$/, 'stopa $1'],
  [/^neck$/, 'głowa i szyja'], [/^lumbar$/, 'tułów'], [/^root$/, 'miednica'],
];
function partOf(obj, worldProps) {
  for (let o = obj; o; o = o.parent) {
    if (o === worldProps) return 'sprzęt trzymany / przy ciele';
    if (o.name) for (const [re, label] of PART) if (re.test(o.name)) return o.name.replace(re, label);
  }
  return 'inne';
}

// FNV-1a na liczbach całkowitych, dwa niezależne ziarna → 16 znaków szesnastkowych
class Hash {
  constructor() { this.a = 0x811c9dc5; this.b = 0x01000193 ^ 0x5bd1e995; }
  int(v) {
    v |= 0;
    for (let k = 0; k < 4; k++) {
      const byte = (v >>> (8 * k)) & 255;
      this.a = Math.imul(this.a ^ byte, 0x01000193);
      this.b = Math.imul(this.b ^ byte, 0x01000197);
    }
  }
  str(s) { for (let i = 0; i < s.length; i++) this.int(s.charCodeAt(i)); }
  hex() { return (this.a >>> 0).toString(16).padStart(8, '0') + (this.b >>> 0).toString(16).padStart(8, '0'); }
}

const shapeCache = new WeakMap();
function shapeId(geo) {
  let id = shapeCache.get(geo);
  if (id === undefined) {
    const h = new Hash(), p = geo.attributes.position;
    for (let i = 0; i < p.array.length; i++) h.int(Math.round(p.array[i] * 1e4));
    if (geo.index) h.int(geo.index.count);
    id = h.hex();
    shapeCache.set(geo, id);
  }
  return id;
}

const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _v = new THREE.Vector3();
// Wszystkie widoczne bryły sceny → { część: Hash } (dopisuje do przekazanej mapy)
function hashMeshes(scene, body, worldProps, parts, sexTag) {
  scene.updateMatrixWorld(true);
  _inv.copy(body.root.matrixWorld).invert();
  scene.traverseVisible((o) => {
    if (!o.isMesh) return;
    const part = partOf(o, worldProps);
    const h = parts[part] ??= new Hash();
    h.str(sexTag);
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    _m.multiplyMatrices(_inv, o.matrixWorld);   // względem miednicy – także sprzęt (rusza się razem z ciałem)
    for (let c = 0; c < 8; c++) {
      _v.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(_m);
      h.int(Math.round(_v.x * 1000)); h.int(Math.round(_v.y * 1000)); h.int(Math.round(_v.z * 1000));
    }
    h.str(shapeId(o.geometry));
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mt of mats) { if (mt.color) h.int(mt.color.getHex()); h.int(Math.round((mt.opacity ?? 1) * 100)); }
  });
}

// Lista wariantów: [ćwiczenie, wariant ('ok' albo id błędu), parametry błędu, błąd]
export function variantsOf(exercises) {
  return exercises.flatMap((ex) => [[ex, 'ok', {}, null], ...(ex.mistakes ?? []).map((m) => [ex, m.id, m.params ?? {}, m])]);
}

// Ustawia model w danej chwili ćwiczenia (tak jak odtwarzacz w aplikacji, src/player.js)
export function posePose(body, ex, params, t, sampleExercise) {
  const sample = sampleExercise(ex, t, params.rom ?? 0);
  const pose = body.resolvePose(ex.pose(sample.depth, { ...params, cycleT: sample.t ?? t }));
  body.setPose(pose);
  body.setBreath(0.4);
  return sample;
}

/**
 * Odcisk wyglądu wszystkich ćwiczeń.
 * mods: { createBody, exercises, sampleExercise, computeActivations } – z bieżącego kodu albo ze starej wersji (raport)
 * Zwraca { [id ćwiczenia]: { [wariant]: { [część]: skrót } } }
 */
export function fingerprint(mods, only = null) {
  const { createBody, exercises, sampleExercise, computeActivations } = mods;
  const scene = new THREE.Scene();
  const body = createBody({ look: 'organic', sex: 'm' });
  scene.add(body.root);
  const out = {};
  for (const [ex, vid, params, mistake] of variantsOf(exercises)) {
    if (only && !only.includes(ex.id)) continue;
    const parts = {};
    const pos = parts['ułożenie całego ciała'] = new Hash();
    const act = parts['aktywacja mięśni (kolory)'] = new Hash();
    for (const sex of SEXES) {
      body.setSex?.(sex);
      for (const t of TIMES) {
        const sample = posePose(body, ex, params, t, sampleExercise);
        const worldProps = scene.children.find((c) => c !== body.root && c.isGroup) ?? null;
        hashMeshes(scene, body, worldProps, parts, sex);
        if (sex === 'm') {
          body.root.updateMatrixWorld(true);
          for (const e of body.root.matrixWorld.elements) pos.int(Math.round(e * 1000));
          const a = computeActivations(ex, sample, mistake?.muscles);
          for (const k of Object.keys(a).sort()) { act.str(k); act.int(Math.round(a[k] * 50)); }   // co 2%
        }
      }
    }
    if (ex.idleLeg) act.str('idleLeg ' + ex.idleLeg);   // noga uniesiona bez podświetlenia mięśni
    const scn = parts['sprzęt w scenie, kamera'] = new Hash();
    scn.str(JSON.stringify([ex.scenery ?? [], ex.camera ?? null, ex.cameraPosition ?? null, ex.cameraTarget ?? null]));
    (out[ex.id] ??= {})[vid] = Object.fromEntries(Object.entries(parts).sort(([a], [b]) => a.localeCompare(b)).map(([k, h]) => [k, h.hex()]));
  }
  return out;
}

// Różnice dwóch odcisków: [{ id, variant, parts: [część…], kind: 'zmiana' | 'nowe' | 'usunięte' }]
export function diff(base, cur) {
  const out = [];
  for (const id of new Set([...Object.keys(base), ...Object.keys(cur)])) {
    for (const v of new Set([...Object.keys(base[id] ?? {}), ...Object.keys(cur[id] ?? {})])) {
      const a = base[id]?.[v], b = cur[id]?.[v];
      if (!a) out.push({ id, variant: v, parts: [], kind: 'nowe' });
      else if (!b) out.push({ id, variant: v, parts: [], kind: 'usunięte' });
      else {
        const parts = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
        if (parts.length) out.push({ id, variant: v, parts, kind: 'zmiana' });
      }
    }
  }
  return out;
}

export const describe = (d) => `${d.id} [${d.variant}]: ${d.kind === 'zmiana' ? d.parts.join(', ') : d.kind === 'nowe' ? 'nowe (brak we wzorcu)' : 'usunięte'}`;
