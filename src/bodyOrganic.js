import * as THREE from 'three';
import { Loft, loftZ, musclePatch, softEdges } from './anatomy.js';

// Wygląd „organiczny” (DEMO): gładka skóra z przekrojów, wyraźne stawy (rzepka, łokieć, kostki),
// dłonie z palcami, stopy z piętą i palcami, mięśnie jako płaty przylegające do skóry.
// Szkielet, kotwice, punkty pomocnicze i bryły kolizyjne są wspólne z wyglądem klasycznym (body.js).

// ---------- Kształty (metry, lokalne układy stawów; dla lewej strony, x > 0 = na zewnątrz) ----------
const TORSO = [
  { y: -0.04, w: 0.118, d: 0.072, db: 0.08 }, { y: 0.03, w: 0.128, d: 0.082, db: 0.086 },
  { y: 0.10, w: 0.132, d: 0.09, db: 0.09 }, { y: 0.17, w: 0.146, d: 0.097, db: 0.095 },
  { y: 0.24, w: 0.166, d: 0.106, db: 0.102 }, { y: 0.31, w: 0.182, d: 0.113, db: 0.106 },
  { y: 0.37, w: 0.189, d: 0.11, db: 0.106 }, { y: 0.42, w: 0.184, d: 0.094, db: 0.102 },
  { y: 0.465, w: 0.14, d: 0.07, db: 0.08 }, { y: 0.5, w: 0.07, d: 0.05, db: 0.06 }, { y: 0.53, w: 0.055, d: 0.045, db: 0.05 },
];
const PELVIS = [
  { y: -0.156, w: 0.004, d: 0.004, db: 0.005 }, { y: -0.15, w: 0.04, d: 0.03, db: 0.045 }, { y: -0.138, w: 0.075, d: 0.05, db: 0.075 }, { y: -0.12, w: 0.105, d: 0.066, db: 0.095 }, { y: -0.09, w: 0.138, d: 0.08, db: 0.115 },
  { y: -0.04, w: 0.156, d: 0.09, db: 0.122 }, { y: 0.01, w: 0.16, d: 0.092, db: 0.114 }, { y: 0.06, w: 0.148, d: 0.088, db: 0.098 },
  { y: 0.12, w: 0.124, d: 0.08, db: 0.082 },
];
const NECK = [{ y: -0.02, w: 0.06, d: 0.055 }, { y: 0.05, w: 0.052, d: 0.05 }, { y: 0.11, w: 0.05, d: 0.048 }];
export const HEAD = [
  { y: 0.06, w: 0.02, d: 0.02, z0: 0.03 }, { y: 0.075, w: 0.045, d: 0.05, z0: 0.035 }, { y: 0.1, w: 0.065, d: 0.07, z0: 0.025 },
  { y: 0.14, w: 0.078, d: 0.09, z0: 0.01 }, { y: 0.19, w: 0.087, d: 0.098, z0: 0.005 }, { y: 0.24, w: 0.085, d: 0.095 },
  { y: 0.272, w: 0.07, d: 0.078 }, { y: 0.288, w: 0.053, d: 0.059 }, { y: 0.298, w: 0.031, d: 0.035 }, { y: 0.3035, w: 0.008, d: 0.009 },
];
const UPPER_ARM = [
  { y: 0.078, w: 0.006, d: 0.006 }, { y: 0.07, w: 0.03, d: 0.03 }, { y: 0.05, w: 0.05, d: 0.048 }, { y: 0.0, w: 0.06, d: 0.057 }, { y: -0.05, w: 0.056, d: 0.052 }, { y: -0.12, w: 0.05, d: 0.048 },
  { y: -0.2, w: 0.045, d: 0.044 }, { y: -0.27, w: 0.042, d: 0.04 }, { y: -0.31, w: 0.036, d: 0.034 }, { y: -0.33, w: 0.008, d: 0.008 },
];
const FOREARM = [
  { y: 0.03, w: 0.03, d: 0.03 }, { y: 0.0, w: 0.042, d: 0.04 }, { y: -0.06, w: 0.045, d: 0.042 }, { y: -0.14, w: 0.037, d: 0.033 },
  { y: -0.22, w: 0.029, d: 0.022 }, { y: -0.27, w: 0.027, d: 0.019 }, { y: -0.285, w: 0.012, d: 0.01 },
];
// palce: x – położenie knykcia (+ = strona małego palca, kciuk po przeciwnej), długości i promienie 3 członów (wskazujący, środkowy, serdeczny, mały)
const HAND_FINGERS = [
  { x: -0.027, y: -0.073, len: [0.027, 0.018, 0.015], r: [0.0088, 0.0081, 0.0074] },
  { x: -0.009, y: -0.076, len: [0.03, 0.02, 0.016], r: [0.009, 0.0083, 0.0075] },
  { x: 0.009, y: -0.074, len: [0.028, 0.019, 0.015], r: [0.0086, 0.0079, 0.0072] },
  { x: 0.026, y: -0.069, len: [0.022, 0.015, 0.013], r: [0.0076, 0.007, 0.0064] },
];
const PALM = [{ y: 0.005, w: 0.026, d: 0.015, z0: -0.012 }, { y: -0.02, w: 0.036, d: 0.016, z0: -0.012 }, { y: -0.055, w: 0.04, d: 0.014, z0: -0.012 }, { y: -0.074, w: 0.039, d: 0.011, z0: -0.012 }, { y: -0.08, w: 0.028, d: 0.008, z0: -0.012 }];
const THIGH = [
  { y: 0.06, w: 0.008, d: 0.008 }, { y: 0.05, w: 0.036, d: 0.036 }, { y: 0.028, w: 0.064, d: 0.064 }, { y: -0.01, w: 0.084, d: 0.082, db: 0.086 }, { y: -0.08, w: 0.085, d: 0.082 }, { y: -0.2, w: 0.074, d: 0.07 },
  { y: -0.32, w: 0.062, d: 0.058 }, { y: -0.41, w: 0.055, d: 0.05 }, { y: -0.455, w: 0.054, d: 0.046, db: 0.05 },
  { y: -0.485, w: 0.044, d: 0.036, db: 0.04 }, { y: -0.505, w: 0.012, d: 0.01, db: 0.012 },
];
// goleń: wąski przód (piszczel tuż pod skórą), szeroka łydka z tyłu – przekrój nie jest okrągły
const SHIN = [
  { y: 0.035, w: 0.03, d: 0.03 }, { y: 0.015, w: 0.05, d: 0.044 }, { y: -0.03, w: 0.054, d: 0.042, db: 0.056 },
  { y: -0.1, w: 0.05, d: 0.036, db: 0.072 }, { y: -0.2, w: 0.044, d: 0.032, db: 0.058 }, { y: -0.3, w: 0.034, d: 0.028, db: 0.038 },
  { y: -0.39, w: 0.027, d: 0.026 },
  { y: -0.43, w: 0.026, d: 0.026 }, { y: -0.45, w: 0.008, d: 0.008 },
];
const FOOT = [
  { z: -0.066, y: -0.05, w: 0.012, h: 0.012 }, { z: -0.05, y: -0.05, w: 0.03, h: 0.03 }, { z: -0.02, y: -0.045, w: 0.035, h: 0.036 },
  { z: 0.03, y: -0.05, w: 0.04, h: 0.03 }, { z: 0.08, y: -0.06, w: 0.046, h: 0.02 }, { z: 0.13, y: -0.068, w: 0.047, h: 0.012 },
  { z: 0.165, y: -0.071, w: 0.038, h: 0.0085 }, { z: 0.176, y: -0.072, w: 0.014, h: 0.004 },
];

// ---------- Sylwetka kobieca: te same przekroje przeskalowane (szkielet i bryły kolizyjne bez zmian) ----------
// k(y) → { w, d, db } – mnożniki szerokości, głębokości przodu i tyłu przekroju na wysokości y
const scaled = (rows, k) => rows.map((r) => {
  const f = { w: 1, d: 1, db: 1, ...k(r.y) };
  return { ...r, w: r.w * f.w, d: r.d * f.d, db: (r.db ?? r.d) * f.db };
});
const lerpK = (pts) => (y) => {   // pts: [[y, w, d, db], …] rosnąco po y – mnożniki interpolowane liniowo
  if (y <= pts[0][0]) return { w: pts[0][1], d: pts[0][2], db: pts[0][3] };
  for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) {
    const a = pts[i - 1], b = pts[i], t = (y - a[0]) / (b[0] - a[0]), l = (j) => a[j] + (b[j] - a[j]) * t;
    return { w: l(1), d: l(2), db: l(3) };
  }
  const z = pts.at(-1); return { w: z[1], d: z[2], db: z[3] };
};
const FEMALE = {
  // talia wyraźnie węższa, klatka i barki nieco węższe, biodra i pośladki szersze
  torso: scaled(TORSO, lerpK([[-0.04, 0.98, 0.97, 1], [0.03, 0.9, 0.92, 0.96], [0.1, 0.85, 0.89, 0.93], [0.17, 0.88, 0.92, 0.94],
    [0.24, 0.92, 0.95, 0.95], [0.31, 0.93, 0.95, 0.95], [0.42, 0.93, 0.95, 0.95], [0.53, 0.9, 0.92, 0.92]])),
  pelvis: scaled(PELVIS, lerpK([[-0.15, 1.05, 1, 1.05], [-0.09, 1.09, 1.02, 1.1], [-0.04, 1.09, 1.02, 1.08], [0.06, 1.05, 1, 1.02], [0.12, 0.95, 0.96, 0.96]])),
  upperArm: scaled(UPPER_ARM, () => ({ w: 0.87, d: 0.87, db: 0.87 })),
  forearm: scaled(FOREARM, () => ({ w: 0.89, d: 0.89, db: 0.89 })),
  thigh: scaled(THIGH, lerpK([[-0.3, 0.98, 0.98, 0.98], [-0.08, 1.04, 1.01, 1.03]])),
  shin: scaled(SHIN, () => ({ w: 0.94, d: 0.95, db: 0.94 })),
  definition: 1.1,
  // mięsień piersiowy leży nad piersią i pod nią – widoczna jest jego górna część (od obojczyka do piersi)
  muscles: { pec_stern: { y: [0.39, 0.325], T: 0.016, peak: 0.45 } },
};
const MALE = { torso: TORSO, pelvis: PELVIS, upperArm: UPPER_ARM, forearm: FOREARM, thigh: THIGH, shin: SHIN, definition: 1.6 };

function makeShapes(v) {
  return {
    torso: new Loft(v.torso, { exp: 2.4 }), pelvis: new Loft(v.pelvis, { exp: 2.2, caps: 'bottom' }),   // zamknięta od spodu (krocze), otwarta u góry pod tułowiem
    upperArm: new Loft(v.upperArm), forearm: new Loft(v.forearm), thigh: new Loft(v.thigh), shin: new Loft(v.shin),
  };
}

// Jak mocno mięśnie odcinają się od skóry (1 = gładko, ~1.6 = wysportowana sylwetka z wyraźnym zarysem) – w wariantach: definition

// ---------- Mięśnie: płaty na powierzchni (a = kąty, y = zakres wzdłuż segmentu, T = grubość, peak = najgrubsze miejsce) ----------
export const ORGANIC_MUSCLES = {
  pec_clav: [{ seg: 'torso', a: { top: [42, 87], bottom: [36, 87] }, y: [0.44, 0.385], T: 0.012, peak: 0.5 }],
  pec_stern: [{ seg: 'torso', a: { top: [30, 87.5], bottom: [50, 87.5] }, y: [0.39, 0.265], T: 0.024, peak: 0.7, round: 0.4, spindle: 0.35 }],
  serratus: [
    { seg: 'torso', a: [6, 28], y: [0.315, 0.285], T: 0.008 }, { seg: 'torso', a: [4, 30], y: [0.275, 0.245], T: 0.008 },
    { seg: 'torso', a: [4, 32], y: [0.235, 0.205], T: 0.008 },
  ],
  delt_ant: [{ seg: 'upperArm', a: { top: [58, 115], bottom: [78, 98] }, y: [0.035, -0.14], T: 0.02, peak: 0.3 }],
  delt_lat: [{ seg: 'upperArm', a: { top: [-22, 62], bottom: [8, 38] }, y: [0.045, -0.15], T: 0.022, peak: 0.3 }],
  delt_post: [{ seg: 'upperArm', a: { top: [-115, -20], bottom: [-85, -48] }, y: [0.035, -0.14], T: 0.018, peak: 0.3 }],
  trap_upper: [{ seg: 'torso', a: { top: [-80, 5], bottom: [-75, 25] }, y: [0.51, 0.44], T: 0.018, peak: 0.45 }],
  trap_mid: [{ seg: 'torso', a: { top: [-89, -38], bottom: [-89, -55] }, y: [0.435, 0.33], T: 0.011, peak: 0.4 }],
  trap_low: [{ seg: 'torso', a: { top: [-89, -56], bottom: [-89, -82] }, y: [0.33, 0.2], T: 0.01, peak: 0.3 }],
  latissimus: [{ seg: 'torso', a: { top: [-38, -4], bottom: [-82, -40] }, y: [0.36, 0.08], T: 0.016, peak: 0.3 }],
  biceps: [{ seg: 'upperArm', a: [66, 122], y: [-0.08, -0.275], T: 0.021, peak: 0.55 }],
  brachialis: [{ seg: 'upperArm', a: [18, 62], y: [-0.17, -0.285], T: 0.009, peak: 0.5 }],
  triceps_long: [{ seg: 'upperArm', a: [-150, -98], y: [-0.06, -0.275], T: 0.016, peak: 0.45 }],
  triceps_lat: [{ seg: 'upperArm', a: [-98, -38], y: [-0.06, -0.225], T: 0.016, peak: 0.45 }],
  brachioradialis: [{ seg: 'forearm', a: [18, 76], y: [0.02, -0.17], T: 0.013, peak: 0.3 }],
  forearm_flex: [{ seg: 'forearm', a: [92, 168], y: [-0.01, -0.19], T: 0.011, peak: 0.3 }],
  forearm_ext: [{ seg: 'forearm', a: [-112, -8], y: [-0.01, -0.19], T: 0.01, peak: 0.3 }],
  rectus_abdominis: [
    { seg: 'torso', a: [73, 88.5], y: [0.272, 0.212], T: 0.011, spindle: 0.1, round: 0.35 }, { seg: 'torso', a: [73, 88.5], y: [0.204, 0.146], T: 0.012, spindle: 0.1, round: 0.35 },
    { seg: 'torso', a: [73.5, 88.5], y: [0.138, 0.08], T: 0.012, spindle: 0.1, round: 0.35 }, { seg: 'torso', a: [75, 88.5], y: [0.072, -0.01], T: 0.01, spindle: 0.2, round: 0.4 },
  ],
  obliques: [{ seg: 'torso', a: { top: [8, 52], bottom: [14, 72] }, y: [0.23, 0.0], T: 0.012, peak: 0.45 }],
  erector_spinae: [{ seg: 'torso', a: [-87, -70], y: [0.3, -0.03], T: 0.016, peak: 0.72 }],
  glute_max: [{ seg: 'pelvis', a: { top: [-88, -28], bottom: [-89, -18] }, y: [0.075, -0.12], T: 0.017, peak: 0.6, round: 0.45, spindle: 0.25 }],
  glute_med: [{ seg: 'pelvis', a: [-40, 8], y: [0.1, -0.02], T: 0.009, peak: 0.4, spindle: 0.3 }],
  rectus_femoris: [{ seg: 'thigh', a: [74, 108], y: [-0.05, -0.41], T: 0.016, peak: 0.5 }],
  vastus_lateralis: [{ seg: 'thigh', a: [4, 74], y: [-0.06, -0.43], T: 0.019, peak: 0.55 }],
  vastus_medialis: [{ seg: 'thigh', a: [106, 162], y: [-0.25, -0.44], T: 0.021, peak: 0.68 }],
  biceps_femoris: [{ seg: 'thigh', a: [-82, -18], y: [-0.08, -0.41], T: 0.014, peak: 0.5 }],
  semitendinosus: [{ seg: 'thigh', a: [-152, -86], y: [-0.08, -0.41], T: 0.014, peak: 0.5 }],
  adductors: [{ seg: 'thigh', a: { top: [140, 205], bottom: [160, 186] }, y: [-0.01, -0.26], T: 0.016, peak: 0.3 }],
  gastroc_med: [{ seg: 'shin', a: [-152, -90], y: [-0.03, -0.2], T: 0.018, peak: 0.35 }],
  gastroc_lat: [{ seg: 'shin', a: [-96, -40], y: [-0.03, -0.18], T: 0.015, peak: 0.35 }],
  soleus: [{ seg: 'shin', a: [-152, -30], y: [-0.17, -0.33], T: 0.009, peak: 0.3 }],
  tibialis_ant: [{ seg: 'shin', a: [38, 84], y: [-0.03, -0.3], T: 0.009, peak: 0.3 }],
};

// ctx: grupy szkieletu z body.js; zwraca { variants: { m, f }, fingers, nose, faceParts, mouth }
// Wspólne dla obu sylwetek: głowa z twarzą, dłonie, stopy, stawy. Każdy wariant (m – mężczyzna, f – kobieta) ma własną
// skórę tułowia i kończyn, płaty mięśni (te same materiały – świecą razem) i dodatki (kobieta: piersi, włosy);
// widoczny jest jeden wariant naraz (body.setSex).
export function buildOrganic(ctx) {
  const { root, ribcage, belly, RIB_PIVOT, BELLY_PIVOT, neck, sides, skinMat, jointMat, faceMat, materials, materialsR, MUSCLES, shadowed } = ctx;
  const mesh = (geo, mat) => shadowed(new THREE.Mesh(geo, mat));
  const ell = (r, pos, mat = jointMat) => { const m = mesh(new THREE.SphereGeometry(1, 20, 14), mat); m.scale.set(...r); m.position.set(...pos); return m; };

  // obojczyki – delikatny zarys
  for (const sx of [1, -1]) {
    const c = mesh(new THREE.CapsuleGeometry(0.0055, 0.11, 4, 8), skinMat);
    c.rotation.z = Math.PI / 2 - sx * 0.12; c.position.set(sx * 0.1, 0.442 - RIB_PIVOT, 0.068);
    ribcage.add(c);
  }
  // Szyja i głowa
  neck.add(mesh(new Loft(NECK).geometry(), skinMat));
  neck.add(mesh(new Loft(HEAD, { seg: 40, steps: 40 }).geometry(), skinMat));
  const nose = ell([0.014, 0.024, 0.018], [0, 0.155, 0.103], skinMat);
  neck.add(nose);
  const faceParts = [nose];   // rysy twarzy – chowane, gdy na głowę nałożona jest twarz ze zdjęcia (src/face.js)
  for (const sx of [1, -1]) {
    neck.add(ell([0.01, 0.028, 0.018], [sx * 0.087, 0.17, -0.005], skinMat));            // uszy
    faceParts.push(neck.add(ell([0.016, 0.006, 0.006], [sx * 0.03, 0.188, 0.094], faceMat)).children.at(-1));   // brwi
    faceParts.push(neck.add(ell([0.011, 0.007, 0.004], [sx * 0.031, 0.172, 0.094], faceMat)).children.at(-1));  // oczy
  }
  // usta – własny materiał: przy wydechu otwierają się i ciemnieją (body.setMouth)
  const mouth = ell([0.022, 0.004, 0.004], [0, 0.118, 0.098], faceMat.clone());
  neck.add(mouth);
  faceParts.push(mouth);

  const fingers = [];
  for (const S of ['L', 'R']) {
    const { el, wr, hip, kn, an, sx } = sides[S];
    el.add(ell([0.016, 0.02, 0.014], [0, 0.0, -0.036], skinMat));                         // wyrostek łokciowy – kierunek łokcia
    // dłoń: śródręcze z kłębem kciuka + 4 palce (3 człony, różne długości) + kciuk (2 człony); zginanie: setGrip w body.js
    wr.add(mesh(new Loft(PALM).geometry(sx), skinMat));
    wr.add(ell([0.014, 0.024, 0.011], [sx * 0.024, -0.032, -0.006], skinMat));             // kłąb kciuka
    wr.add(ell([0.011, 0.022, 0.009], [-sx * 0.027, -0.04, -0.008], skinMat));             // kłąb palca małego
    const chains = [];
    for (const F of HAND_FINGERS) {
      let parent = wr;
      const chain = [];
      F.len.forEach((len, k) => {
        const g = new THREE.Group();
        if (k === 0) g.position.set(-F.x * sx, F.y, -0.012); else g.position.y = -F.len[k - 1];
        parent.add(g);
        const r = F.r[k], seg = mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 0.6), 4, 10), skinMat);
        seg.position.y = -len / 2; seg.scale.set(1.08, 1, 0.92);
        g.add(seg);
        chain.push(g); parent = g;
      });
      chains.push(chain);
    }
    const thumb = new THREE.Group(); thumb.position.set(sx * 0.03, -0.02, -0.004); wr.add(thumb);
    const t1 = mesh(new THREE.CapsuleGeometry(0.0105, 0.022, 4, 10), skinMat); t1.position.y = -0.016; thumb.add(t1);
    const tj = new THREE.Group(); tj.position.y = -0.03; thumb.add(tj);
    const t2 = mesh(new THREE.CapsuleGeometry(0.0092, 0.012, 4, 10), skinMat); t2.position.y = -0.011; tj.add(t2);
    const f1 = chains[1][0], f2 = chains[1][1];   // zgodność z klasycznym wyglądem
    fingers.push({ f1, f2, thumb, tj, chains, sx });

    hip.add(ell([0.025, 0.028, 0.016], [0, -0.458, 0.034], skinMat));                       // rzepka – kierunek kolana
    // staw kolanowy: kłykcie – zaokrąglenie zgiętego kolana
    kn.add(ell([0.054, 0.046, 0.048], [0, -0.005, -0.004], skinMat));
    for (const mx of [0.03, -0.028]) an.add(ell([0.011, 0.014, 0.012], [mx * sx, 0, 0], skinMat)); // kostki
    an.add(mesh(loftZ(FOOT, sx), skinMat));
  }

  for (const m of MUSCLES) {
    if (!ORGANIC_MUSCLES[m.id] || m.deep) continue;
    const mat = materials[m.id];
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    softEdges(mat);
  }
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x5c5650, roughness: 0.85 });
  const variants = { m: buildVariant(MALE, false), f: buildVariant(FEMALE, true) };

  function buildVariant(V, female) {
    const SHAPES = makeShapes(V);
    const skin = [];   // wszystkie bryły wariantu – do przełączania widoczności
    const add = (parent, m) => { parent.add(m); skin.push(m); return m; };
    // Tułów: dolna część oddycha z brzuchem, górna z klatką
    // zakładka 0.17–0.24: końce obu części chowają się pod drugą (bez migotania nakładających się powierzchni)
    const tuck = (r, k) => ({ ...r, w: r.w * k, d: r.d * k, db: (r.db ?? r.d) * k });
    const lower = new Loft(V.torso.filter((r) => r.y <= 0.24).map((r) => (r.y === 0.24 ? tuck(r, 0.95) : r)), { exp: 2.4, caps: false });
    const upper = new Loft(V.torso.filter((r) => r.y >= 0.17).map((r) => (r.y === 0.17 ? tuck(r, 0.95) : r)), { exp: 2.4, caps: false });
    const lg = lower.geometry(); lg.translate(0, -BELLY_PIVOT, 0); add(belly, mesh(lg, skinMat));
    const ug = upper.geometry(); ug.translate(0, -RIB_PIVOT, 0); add(ribcage, mesh(ug, skinMat));
    add(root, mesh(SHAPES.pelvis.geometry(), skinMat));
    for (const S of ['L', 'R']) {
      const { sh, el, hip, kn, sx } = sides[S];
      add(sh, mesh(SHAPES.upperArm.geometry(sx), skinMat));
      add(el, mesh(SHAPES.forearm.geometry(sx), skinMat));
      add(hip, mesh(SHAPES.thigh.geometry(sx), skinMat));
      add(kn, mesh(SHAPES.shin.geometry(sx), skinMat));
      // piersi: nie wystają przed zarys męskich mięśni piersiowych – sztanga i podłoga mają tyle samo miejsca
      if (female) {
        const b = mesh(new THREE.SphereGeometry(1, 32, 22), skinMat);
        b.scale.set(0.058, 0.054, 0.05); b.position.set(sx * 0.066, 0.296 - RIB_PIVOT, 0.09);
        b.rotation.set(0.15, sx * 0.3, 0);
        add(ribcage, b);
      }
    }
    // włosy: czepek na czubku i z tyłu głowy (z przodu chowa się w głowie – nie zasłania twarzy) i kok na czubku
    if (female) {
      const cap = mesh(new THREE.SphereGeometry(1, 48, 32), hairMat);
      cap.scale.set(0.1, 0.095, 0.11); cap.position.set(0, 0.23, -0.025);   // z przodu chowa się w głowie: linia włosów nad czołem
      add(neck, cap);
      const bun = mesh(new THREE.SphereGeometry(1, 24, 16), hairMat);
      bun.scale.set(0.036, 0.031, 0.035); bun.position.set(0, 0.298, -0.06);
      add(neck, bun);
    }
    // Mięśnie
    const muscleMeshes = [];
    for (const m of MUSCLES) {
      const patches = ORGANIC_MUSCLES[m.id];
      if (!patches || m.deep) continue;
      for (const S of ['L', 'R']) {
        const sx = S === 'L' ? 1 : -1;
        for (const p of patches) {
          const q = { ...p, ...V.muscles?.[m.id] };
          const geo = musclePatch(SHAPES[p.seg], { ...q, T: (q.T ?? 0.015) * V.definition }, sx);
          let parent;
          if (p.seg === 'torso') {
            const yc = (p.y[0] + p.y[1]) / 2;
            if (yc >= 0.2) { parent = ribcage; geo.translate(0, -RIB_PIVOT, 0); } else { parent = belly; geo.translate(0, -BELLY_PIVOT, 0); }
          } else if (p.seg === 'pelvis') parent = root;
          else parent = { upperArm: sides[S].sh, forearm: sides[S].el, thigh: sides[S].hip, shin: sides[S].kn }[p.seg];
          const me = add(parent, mesh(geo, (S === 'L' ? materials : materialsR)[m.id]));
          me.userData.muscleId = m.id;
          me.userData.side = S;
          muscleMeshes.push(me);
        }
      }
    }
    return { skin, muscleMeshes };
  }
  return { variants, fingers, nose, faceParts, mouth };
}
