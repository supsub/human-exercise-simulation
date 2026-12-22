import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBody } from './body.js';
import { onSex } from './sex.js';
import { applyFace } from './face.js';
import { MUSCLES, MUSCLE_BY_ID, LEG_MUSCLES } from './muscles.js';
import { IDLE } from './exercises/common.js';
import { smoothstep } from './kinematics.js';
import { guardContext } from './glGuard.js';
import { t } from './i18n.js';

// Wspólna scena 3D: renderer, kamera, światła, manekin, kolorowanie mięśni,
// znaczniki przeciążeń i "obłoczki" wydechu. Widoki (symulacja / plan) tylko nią sterują.

const canvas = document.getElementById('scene');
guardContext(canvas);
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x5b6b82);   // średni szaroniebieski: kontrast i z jasnym ciałem, i z ciemnymi obciążnikami
scene.fog = new THREE.Fog(0x5b6b82, 7, 16);

export const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 50);
camera.position.set(2.4, 1.5, 2.6);
export const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.85, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 1;
controls.maxDistance = 8;
controls.autoRotateSpeed = 1.2;

scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a1f28, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(2.5, 4.5, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 12 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.008;
scene.add(sun);
const rim = new THREE.DirectionalLight(0x7fa8ff, 0.8);
rim.position.set(-3, 2, -3);
scene.add(rim);

const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshStandardMaterial({ color: 0x4b5a70, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(8, 32, 0x63738b, 0x56657c);
grid.position.y = 0.001;
scene.add(grid);

export const body = createBody();
onSex((s) => body.setSex(s));   // przełącznik sylwetki w ustawieniach (⚙)
scene.add(body.root);
// podgląd twarzy (narzędzie): ?faceimg=local/x.jpg&lm=px,py,lx,ly,mx,my (oko prawe, lewe, usta w px zdjęcia)&facetone=photo|model
{
  const q = new URLSearchParams(location.search);
  if (q.get('faceimg')) {
    const img = new Image();
    img.onload = () => { const v = q.get('lm').split(',').map(Number); applyFace(body, img, [v.slice(0, 2), v.slice(2, 4), v.slice(4, 6), ...(v.length > 6 ? [v.slice(6, 8)] : [])], q.get('facetone') ?? 'photo'); };
    img.src = q.get('faceimg');
  }
}

// ---------- Kolory aktywacji ----------
// Wygląd organiczny (domyślny; ?look=classic – dawny ludzik): mięśnie w spoczynku w jasnym, stonowanym kolorze bliskim skórze
const ORGANIC = new URLSearchParams(location.search).get('look') !== 'classic';
const STOPS = [
  [0.0, new THREE.Color(ORGANIC ? 0xa9b3c4 : 0x4a5a78)],
  [0.2, new THREE.Color(0x3fa7d6)],
  [0.4, new THREE.Color(0xf2c94c)],
  [0.65, new THREE.Color(0xf2994a)],
  [1.0, new THREE.Color(0xeb3b3b)],
];
const tmpColor = new THREE.Color();
export function activationColor(a, target = tmpColor) {
  for (let i = 1; i < STOPS.length; i++) {
    if (a <= STOPS[i][0]) {
      const [a0, c0] = STOPS[i - 1], [a1, c1] = STOPS[i];
      return target.copy(c0).lerp(c1, (a - a0) / (a1 - a0));
    }
  }
  return target.copy(STOPS[STOPS.length - 1][1]);
}
export const cssColor = (a) => '#' + activationColor(a, new THREE.Color()).getHexString();

// Skala objętości treningowej (plan): szary = brak, żółty = minimum, zielony = optymalnie, pomarańczowy = za dużo.
// v – serie, th – progi [minimum, optimum, maks., przesada]
const VSTOPS = [new THREE.Color(ORGANIC ? 0xa9b3c4 : 0x3a4459), new THREE.Color(0xe0b83c), new THREE.Color(0x4fcf7a), new THREE.Color(0x2fae5e), new THREE.Color(0xf2994a)];
export const WEEK_THRESHOLDS = [3, 8, 20, 28];
export const DAY_THRESHOLDS = [1, 3, 8, 12];
export function volumeColor(v, th = WEEK_THRESHOLDS, target = tmpColor) {
  const xs = [0, ...th];
  for (let i = 1; i < xs.length; i++) {
    if (v <= xs[i]) return target.copy(VSTOPS[i - 1]).lerp(VSTOPS[i], (v - xs[i - 1]) / (xs[i] - xs[i - 1]));
  }
  return target.copy(VSTOPS[VSTOPS.length - 1]);
}
export const cssVolumeColor = (v, th) => '#' + volumeColor(v, th, new THREE.Color()).getHexString();

// values: { muscleId: wartość }, highlight: id podświetlonego mięśnia
// colorFn: (wartość, kolorDocelowy) → kolor; glow: jasność świecenia 0..1
// ---------- Mięśnie głębokie (pod innymi mięśniami): widok „przez skórę” ----------
// Nie mają bryły na powierzchni modelu; gdy są wskazane (same albo w partii), pokazujemy ich przebieg jako jasny,
// półprzezroczysty kształt rysowany na wierzchu – jak na zdjęciu rentgenowskim.
//  – biodrowo-lędźwiowy: od trzonów kręgów lędźwiowych, przez wnętrze miednicy, przed stawem biodrowym, do krętarza mniejszego
//    (wewnętrzna strona kości udowej) – łączy tułów z udem, więc kształt liczymy co klatkę z położenia stawów,
//  – obszerny pośredni: wzdłuż przodu kości udowej, pod mięśniem prostym uda (sztywno przy udzie).
// Rysowanie w osobnym przebiegu (renderDeep): zasłaniają je tylko rekwizyty i otoczenie (drążek, ławka, sztanga, podłoga),
// a ciało nie – widać je „przez skórę”, ale drążek przed człowiekiem zakrywa je jak każdy inny mięsień.
const DEEP_LAYER = 2;
const xrayMat = new THREE.MeshBasicMaterial({ color: 0xdff0ff, transparent: true, opacity: 0.82, depthTest: true, depthWrite: false });
// w trakcie ćwiczenia: osobny materiał na mięsień – kolor pracy jak u mięśni powierzchniowych, bardziej przezroczysty
const deepMat = { iliopsoas: xrayMat.clone(), vastus_intermedius: xrayMat.clone() };
const DEEP_MIN = 0.15;   // poniżej – mięsień prawie nie pracuje, nie pokazujemy go
const deepViz = (() => {
  const L = (side) => (side === 'L' ? 1 : -1);
  const psoas = ['L', 'R'].map((S) => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), deepMat.iliopsoas);
    m.visible = false; m.frustumCulled = false; m.layers.set(DEEP_LAYER); scene.add(m);
    return { S, mesh: m };
  });
  const vint = ['L', 'R'].map((S) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.24, 6, 14), deepMat.vastus_intermedius);
    m.position.set(0, -0.23, 0.028);   // w układzie uda: przód kości udowej, środek uda
    m.visible = false; m.layers.set(DEEP_LAYER); body.joints['hip' + S].add(m);
    return m;
  });
  const v = () => new THREE.Vector3();
  function updatePsoas() {
    body.root.updateWorldMatrix(true, true);
    for (const { S, mesh } of psoas) {
      if (!mesh.visible) continue;
      const sx = L(S);
      const pts = [
        v().set(sx * 0.03, 0.13, -0.015).applyMatrix4(body.joints.lumbar.matrixWorld),   // trzony kręgów lędźwiowych
        v().set(sx * 0.055, 0.07, 0.01).applyMatrix4(body.root.matrixWorld),              // brzusiec we wnętrzu miednicy
        v().set(sx * 0.08, -0.02, 0.065).applyMatrix4(body.root.matrixWorld),             // przed stawem biodrowym
        v().set(-sx * 0.025, -0.08, 0.005).applyMatrix4(body.joints['hip' + S].matrixWorld), // krętarz mniejszy
      ];
      mesh.geometry.dispose();
      mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.022, 10, false);
    }
  }
  return {
    // wskazany (analiza, panel) – biały; w trakcie ćwiczenia (active) – kolor pracy, gdy pracuje co najmniej lekko
    set(hl, values, colorFn, active) {
      for (const [id, meshes] of [['iliopsoas', psoas.map((p) => p.mesh)], ['vastus_intermedius', vint]]) {
        const a = values?.[id] ?? 0, mat = deepMat[id];
        const on = !!hl?.has(id) || (active && a >= DEEP_MIN);
        if (hl?.has(id)) { mat.color.set(0xdff0ff); mat.opacity = 0.82; }
        else if (on) { colorFn(a, mat.color); mat.opacity = 0.35 + 0.4 * Math.min(1, a); }
        for (const m of meshes) m.visible = on;
      }
    },
    update: updatePsoas,
    any: () => psoas.some((p) => p.mesh.visible) || vint.some((m) => m.visible),
  };
})();
// drugi przebieg: głębia tylko rekwizytów i otoczenia (bez ciała), potem mięśnie głębokie z testem głębi
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
function renderDeep() {
  const hidden = [];
  const keep = new Set();   // hantle trzymane w dłoniach zasłaniają jak rekwizyt
  for (const d of body.dumbbells ?? []) d.traverse((o) => keep.add(o));
  body.root.traverse((o) => { if (o.isMesh && o.visible && !keep.has(o) && !o.layers.isEnabled(DEEP_LAYER)) { o.visible = false; hidden.push(o); } });
  const bg = scene.background, auto = renderer.autoClear, sh = renderer.shadowMap.autoUpdate;
  scene.background = null; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
  renderer.clearDepth();
  scene.overrideMaterial = depthOnly;
  renderer.render(scene, camera);
  scene.overrideMaterial = null;
  for (const o of hidden) o.visible = true;
  camera.layers.set(DEEP_LAYER);
  renderer.render(scene, camera);
  camera.layers.set(0);
  scene.background = bg; renderer.autoClear = auto; renderer.shadowMap.autoUpdate = sh;
}
// (testy) czy mięsień głęboki jest teraz widoczny na modelu i jakiego koloru
export const deepVisible = (id) => scene.children.concat(body.joints.hipL.children, body.joints.hipR.children).some((c) => c.visible && c.material === deepMat[id]);
export const deepColor = (id) => deepMat[id].color.getHexString();

// highlight: id mięśnia albo zbiór id (cała partia, np. „Plecy” wskazane w analizie planu)
// dim: reszta przygaszona (domyślnie przy partii; przy wskazaniu z panelu / analizy – także przy jednym mięśniu)
// idleLeg: 'L' | 'R' – noga uniesiona w ćwiczeniu na jednej nodze: jej mięśnie zostają w kolorze spoczynku
// deepActive: w trakcie ćwiczenia pracujące mięśnie głębokie widoczne „przez skórę” w kolorze pracy
export function paintMuscles(values, highlight = null, colorFn = activationColor, glowFn = (a) => a, dim = null, deepActive = false, idleLeg = null) {
  const hl = highlight instanceof Set ? highlight : highlight ? new Set([highlight]) : null;
  deepViz.set(hl, values, colorFn, deepActive);
  deepViz.update();
  for (const m of MUSCLES) {
    for (const [S, mats] of [['L', body.materials], ['R', body.materialsR]]) {
      const a = S === idleLeg && LEG_MUSCLES.has(m.id) ? IDLE : values[m.id] ?? 0;
      const mat = mats[m.id];
      colorFn(a, mat.color);
      mat.emissive.copy(mat.color).multiplyScalar(Math.min(1, glowFn(a)) * 0.45);
      if (hl?.has(m.id)) mat.emissive.setRGB(0.5, 0.5, 0.55);
      else if (hl && (dim ?? hl.size > 1)) mat.color.multiplyScalar(0.55);   // reszta przygaszona, żeby było widać, które to mięśnie
    }
  }
}

// ---------- Znaczniki przeciążeń (błędy techniki) ----------
const markerLayer = document.getElementById('markers');
const markerGeo = new THREE.SphereGeometry(1, 24, 16);
const markers = {}; // key -> { meshes, label }
const JOINT_SIDES = { shoulder: ['shoulderL', 'shoulderR'], knee: ['kneeL', 'kneeR'], hip: ['hipL', 'hipR'],
  elbow: ['elbowL', 'elbowR'], ankle: ['ankleL', 'ankleR'], wrist: ['wristL', 'wristR'] };

function getMarker(key, label) {
  if (markers[key]) return markers[key];
  const names = JOINT_SIDES[key] ?? [key];
  const meshes = names.map((n) => {
    const mesh = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.4, depthTest: false }));
    mesh.renderOrder = 10;
    mesh.scale.setScalar(0.07);
    if (key === 'lumbar') mesh.position.set(0, 0.04, -0.06);
    body.joints[n].add(mesh);
    return mesh;
  });
  const el = document.createElement('div');
  el.className = 'stress-label';
  markerLayer.appendChild(el);
  markers[key] = { meshes, el };
  return markers[key];
}

// list: [{ joint, label }], strength 0..1, showLabels: czy pokazywać podpisy (można je wyłączyć)
const _p = new THREE.Vector3();
export function updateStressMarkers(list, strength, time, showLabels = true) {
  const active = new Set(list.map((s) => s.joint));
  for (const s of list) {
    const m = getMarker(s.joint, s.label);
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    for (const mesh of m.meshes) {
      mesh.visible = strength > 0.02;
      mesh.scale.setScalar((0.06 + 0.025 * pulse) * Math.max(strength, 0.01));
      mesh.material.opacity = 0.25 + 0.35 * pulse * strength;
    }
    // etykieta przy pierwszym znaczniku
    m.meshes[0].getWorldPosition(_p).project(camera);
    const r = canvas.getBoundingClientRect();
    m.el.style.left = r.left + ((_p.x + 1) / 2) * r.width + 'px';
    m.el.style.top = r.top + ((1 - _p.y) / 2) * r.height + 'px';
    m.el.textContent = '⚠ ' + s.label;
    m.el.style.opacity = strength;
    m.el.hidden = !showLabels || strength < 0.05 || _p.z > 1;
  }
  for (const [key, m] of Object.entries(markers)) {
    if (active.has(key)) continue;
    m.meshes.forEach((mesh) => (mesh.visible = false));
    m.el.hidden = true;
  }
}

// ---------- Oddech: obłoczki przy wydechu ----------
// obłoczek wydechu: miękka biała plamka z lekko ciemniejszym brzegiem – widoczna i na jasnym, i na ciemnym tle
const puffTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.55, 'rgba(235,244,255,0.6)');
  gr.addColorStop(0.8, 'rgba(120,140,170,0.25)'); gr.addColorStop(1, 'rgba(120,140,170,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const puffs = Array.from({ length: 30 }, () => {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, opacity: 0, depthWrite: false }));
  m.visible = false;
  m.userData = { life: 0, vel: new THREE.Vector3() };
  scene.add(m);
  return m;
});
let puffTimer = 0;
const _dir = new THREE.Vector3(), _q = new THREE.Quaternion();
// exhaling: czy trwa wydech (0..1 – intensywność)
export function updateBreathPuffs(dt, exhaling) {
  puffTimer -= dt;
  if (exhaling > 0.05 && puffTimer <= 0) {
    puffTimer = 0.06;
    const p = puffs.find((x) => !x.visible);
    if (p) {
      body.mouthWorld(p.position);
      body.nose.parent.getWorldQuaternion(_q);
      _dir.set((Math.random() - 0.5) * 0.25, -0.15 + (Math.random() - 0.5) * 0.2, 1).normalize().applyQuaternion(_q);
      p.userData.vel.copy(_dir).multiplyScalar(0.5 * exhaling);
      p.userData.life = 1;
      p.visible = true;
    }
  }
  for (const p of puffs) {
    if (!p.visible) continue;
    p.userData.life -= dt / 1.1;
    if (p.userData.life <= 0) { p.visible = false; continue; }
    p.position.addScaledVector(p.userData.vel, dt);
    p.userData.vel.multiplyScalar(1 - 1.2 * dt);            // powietrze hamuje, obłoczek rozpływa się
    const l = p.userData.life;
    p.scale.setScalar(0.02 + 0.07 * (1 - l));
    p.material.opacity = 0.55 * Math.min(1, l * 1.6) * (0.4 + 0.6 * l);
  }
}

// ---------- Scenografia ćwiczenia (ławki, drążki, maszyny) ----------
// defs: [{ box: [x,y,z], size: [w,h,d], rx?, color? } | { cyl: [[x,y,z],[x,y,z]], r, color? }]
const sceneryGroup = new THREE.Group();
scene.add(sceneryGroup);
const SCENERY_COLORS = { pad: 0x343b48, frame: 0x5d6572, metal: 0x9aa1ab, wall: 0x232a36 };
const sceneryBox = new THREE.BoxGeometry(1, 1, 1);
const sceneryCyl = new THREE.CylinderGeometry(1, 1, 1, 16);
export function setScenery(defs = []) {
  sceneryGroup.clear();
  for (const d of defs) {
    const mat = new THREE.MeshStandardMaterial({ color: SCENERY_COLORS[d.color ?? (d.box ? 'pad' : 'metal')], roughness: d.box ? 0.8 : 0.35, metalness: d.box ? 0.05 : 0.7 });
    let m;
    if (d.box) {
      m = new THREE.Mesh(sceneryBox, mat);
      m.position.set(...d.box);
      m.scale.set(...d.size);
      m.rotation.x = d.rx ?? 0;
    } else {
      const a = new THREE.Vector3(...d.cyl[0]), b = new THREE.Vector3(...d.cyl[1]);
      m = new THREE.Mesh(sceneryCyl, mat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.scale.set(d.r ?? 0.02, a.distanceTo(b), d.r ?? 0.02);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    }
    m.castShadow = m.receiveShadow = true;
    sceneryGroup.add(m);
  }
}

// ---------- Kamera ----------
export const cameraGoal = new THREE.Vector3(0, 0.85, 0);
let camFly = null;
// arc: przelot po łuku wokół celu (np. obrót z przodu na tył modelu) – zamiast po prostej, przez model
export function flyCamera(pos, target, { arc = false } = {}) {
  if (target) cameraGoal.set(...target);
  if (pos) camFly = { from: camera.position.clone(), to: new THREE.Vector3(...pos), t: 0, arc };
}
export function jumpCamera(pos, target) {
  camera.position.set(...pos);
  cameraGoal.set(...target);
  controls.target.set(...target);
  camFly = null;
}
controls.addEventListener('start', () => (camFly = null));

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- Najechanie na mięsień ----------
// Mięśnie nachodzą na siebie (np. głowy czworogłowego), więc nie bierzemy po prostu pierwszego trafienia.
// Zbieramy wszystkie mięśnie, przez które przechodzi promień (w warstwie ~6 cm pod powierzchnią),
// plus kilka promieni wokół kursora, i wybieramy ten, przez którego ŚRODEK promień przechodzi najbliżej
// (odległość liczona w lokalnym układzie bryły, więc mały mięsień ma takie same szanse jak duży).
const raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _ray = new THREE.Ray();
const _inv = new THREE.Matrix4();
const _origin = new THREE.Vector3();
const RING = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * 9, Math.sin((i * Math.PI) / 4) * 9])];
export function pickMuscleAt(clientX, clientY, canvasEl, cam, meshes) {
  const r = canvasEl.getBoundingClientRect();
  if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
  let best = null, side = null, bestScore = Infinity;
  RING.forEach(([dx, dy], ri) => {
    _ndc.set(((clientX + dx - r.left) / r.width) * 2 - 1, -((clientY + dy - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(_ndc, cam);
    const hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return;
    const near = hits[0].distance;
    for (const h of hits) {
      if (h.distance > near + 0.06) break;
      _inv.copy(h.object.matrixWorld).invert();
      _ray.copy(raycaster.ray).applyMatrix4(_inv);
      // 0 = promień przez środek bryły, 1 = po jej brzegu; promienie z pierścienia mają karę
      const score = Math.sqrt(_ray.distanceSqToPoint(_origin.set(0, 0, 0))) + (ri ? 0.6 : 0);
      if (score < bestScore) { bestScore = score; best = h.object.userData.muscleId; side = h.object.userData.side; }
    }
  });
  return best ? { id: best, side, x: clientX, y: clientY } : null;
}

// Mysz: mięsień pod kursorem. Dotyk: stuknięty mięsień zostaje wskazany po zdjęciu palca (opis przypięty u góry
// ekranu, żeby palec go nie zasłaniał); przeciągnięcie (obrót kamery) albo stuknięcie obok – opis znika.
let pointerEvent = null, downAt = null, touch = false;
canvas.addEventListener('pointerdown', (e) => {
  touch = e.pointerType !== 'mouse';
  downAt = [e.clientX, e.clientY];
  if (touch) pointerEvent = e;
});
canvas.addEventListener('pointermove', (e) => { touch = e.pointerType !== 'mouse'; pointerEvent = e; });
const tapListeners = [];
// Kliknięcie / stuknięcie mięśnia (bez przeciągania) – np. lista najlepszych ćwiczeń na ten mięsień
export const onMuscleTap = (fn) => tapListeners.push(fn);
canvas.addEventListener('pointerup', (e) => {
  const moved = downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > (touch ? 10 : 5);
  if (touch && moved) pointerEvent = null;
  if (!moved && downAt && e.button === 0) {
    const hit = pickMuscleAt(e.clientX, e.clientY, canvas, camera, body.muscleMeshes);
    if (hit) for (const fn of tapListeners) fn(hit.id);
  }
  downAt = null;
});
canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') pointerEvent = null; });
// Zwraca { id, x, y } mięśnia pod kursorem na głównej scenie albo null
export function pickMuscle() {
  if (!pointerEvent) return null;
  return pickMuscleAt(pointerEvent.clientX, pointerEvent.clientY, canvas, camera, body.muscleMeshes);
}

const tooltip = document.getElementById('tooltip');
export function showTooltip(hit, extraHtml) {
  if (!hit) { tooltip.hidden = true; return; }
  const m = MUSCLE_BY_ID[hit.id];
  tooltip.hidden = false;
  tooltip.classList.toggle('docked', touch);
  tooltip.innerHTML = `<b>${m.name}</b>${m.deep ? ` <i>(${t('mięsień głęboki')})</i>` : ''}<br><i>${m.latin}</i>${extraHtml ? '<br>' + extraHtml : ''}`;
  if (touch) { tooltip.style.left = tooltip.style.top = ''; return; }
  // obok kursora, ale w całości na ekranie: przy prawej / dolnej krawędzi – po drugiej stronie kursora
  const w = tooltip.offsetWidth, h = tooltip.offsetHeight, M = 8;
  let x = hit.x + 14, y = hit.y + 14;
  if (x + w > innerWidth - M) x = hit.x - 14 - w;
  if (y + h > innerHeight - M) y = hit.y - 14 - h;
  tooltip.style.left = Math.max(M, Math.min(x, innerWidth - w - M)) + 'px';
  tooltip.style.top = Math.max(M, Math.min(y, innerHeight - h - M)) + 'px';
}

// ---------- Pętla ----------
const clock = new THREE.Clock();
let onFrame = () => {};
export function setFrameHandler(fn) { onFrame = fn; }

// Tryb testów (tools/smoke.html): sprawdzamy logikę i interfejs, nie obraz – bez rysowania 3D (oszczędza procesor)
export const TEST_MODE = (() => { try { return window.parent !== window && !!window.parent.__hesTest; } catch { return false; } })();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  onFrame(dt, clock.elapsedTime);
  if (camFly) {
    camFly.t = Math.min(1, camFly.t + dt / 1.4);
    const k = smoothstep(camFly.t);
    if (camFly.arc) {
      // kąt i odległość w poziomie wokół celu interpolowane osobno – kamera okrąża model
      const c = cameraGoal, a0 = Math.atan2(camFly.from.x - c.x, camFly.from.z - c.z), a1 = Math.atan2(camFly.to.x - c.x, camFly.to.z - c.z);
      let da = a1 - a0; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      if (Math.abs(Math.abs(da) - Math.PI) < 1e-3) da = Math.PI;   // dokładnie na wprost → zawsze przez tę samą stronę
      const r0 = Math.hypot(camFly.from.x - c.x, camFly.from.z - c.z), r1 = Math.hypot(camFly.to.x - c.x, camFly.to.z - c.z);
      const a = a0 + da * k, r = r0 + (r1 - r0) * k;
      camera.position.set(c.x + Math.sin(a) * r, camFly.from.y + (camFly.to.y - camFly.from.y) * k, c.z + Math.cos(a) * r);
    } else camera.position.lerpVectors(camFly.from, camFly.to, k);
    if (camFly.t >= 1) camFly = null;
  }
  controls.target.lerp(cameraGoal, 1 - Math.exp(-dt * 3));
  controls.update();
  if (TEST_MODE) { camera.updateMatrixWorld(); setTimeout(frame, 100); return; }
  renderer.render(scene, camera);
  if (deepViz.any()) renderDeep();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
