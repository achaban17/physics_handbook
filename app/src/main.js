import './style.css';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {MindARThree} from 'mind-ar/dist/mindar-image-three.prod.js';
import {App} from '@capacitor/app';
import {MODELS} from './models.gen.js';

const SITE = 'https://achaban17.github.io/physics_handbook/';

/* Сторінки надрукованого посібника в порядку маркерів у targets.mind */
const PAGES = [
 {t: 'Обкладинка', m: ['coil']},
 {t: 'Правила користування', m: []},
 {t: '§17. Котушка зі струмом', m: ['coil']},
 {t: 'Магнітне поле котушки', m: ['circuit', 'lenz']},
 {t: 'Правило свердлика', m: ['electrolysis']},
 {t: 'Електромагніти', m: ['faraday']},
];

const $ = s => document.querySelector(s);
const toastEl = $('#toast');
let toastT;
function toast(msg, ms = 2600) {
 toastEl.textContent = msg; toastEl.classList.add('on');
 clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), ms);
}

/* ---------------- екрани ---------------- */
let screen = 'home';
function show(id) {
 for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id);
 screen = id; hideCard();
}
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', goBack));
function goBack() {
 if (!$('#card').hidden) return hideCard();
 if (screen === 'viewer') return viewer.close();
 if (screen === 'ar') { ar.close(); return show('home'); }
 if (screen === 'web') return show('home');
 App.exitApp().catch(() => {});
}
App.addListener('backButton', goBack).catch(() => {});
App.addListener('pause', () => { if (screen === 'ar') ar.pause(); }).catch(() => {});
App.addListener('resume', () => { if (screen === 'ar') ar.resume(); }).catch(() => {});

/* ---------------- картка деталі ---------------- */
const card = $('#card');
let cardOwner = null;
function showCard(part, owner) {
 card.querySelector('b').textContent = part.t;
 card.querySelector('p').textContent = part.d;
 card.hidden = false; cardOwner = owner;
}
function hideCard() {
 card.hidden = true;
 if (cardOwner) cardOwner.highlight(null);
 cardOwner = null;
}
card.querySelector('.x').addEventListener('click', hideCard);

/* ---------------- онлайн-посібник ---------------- */
const frame = $('#webFrame');
async function online() {
 if (!navigator.onLine) return false;
 try {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 6000);
  await fetch(SITE, {method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: c.signal});
  clearTimeout(t); return true;
 } catch (e) { return false; }
}
async function openWeb(force) {
 show('web');
 $('#webMsg').hidden = true;
 if (frame.dataset.loaded && !force) return;
 $('#webLoad').hidden = false;
 if (!(await online())) { $('#webLoad').hidden = true; $('#webMsg').hidden = false; return; }
 frame.onload = () => { $('#webLoad').hidden = true; frame.dataset.loaded = '1'; };
 frame.src = SITE + (force ? '?r=' + Date.now() : '');
}
$('#goWeb').addEventListener('click', () => openWeb());
$('#webReload').addEventListener('click', () => openWeb(true));
$('#webRetry').addEventListener('click', () => openWeb(true));
$('#webToAR').addEventListener('click', () => { show('ar'); ar.open(); });

/* ---------------- моделі ---------------- */
const bufCache = new Map();
function fetchModel(key) {
 if (!bufCache.has(key)) bufCache.set(key, fetch(MODELS[key].file).then(r => {
  if (!r.ok) throw new Error('model ' + r.status); return r.arrayBuffer();
 }));
 return bufCache.get(key);
}
const loader = new GLTFLoader();
function matchPart(cfg, name) {
 for (const p of cfg.parts) for (const m of p.m) if (m.endsWith('_') ? name.startsWith(m) : name === m) return p;
 return null;
}
const HL = new THREE.Color('#ffb31a');

/* Завантажує модель і готує її: деталі, підсвічування, анімація. Модель стоїть на площині y=0. */
async function buildModel(key) {
 const cfg = MODELS[key];
 const buf = await fetchModel(key);
 const g = await loader.parseAsync(buf, '');
 const root = g.scene;
 root.traverse(o => {
  if (!o.isMesh) return;
  const ms = Array.isArray(o.material) ? o.material : [o.material];
  const out = ms.map(m0 => {
   let m = m0.clone();
   if (m.transmission > 0) { Object.assign(m, {transparent: true, thickness: .15, roughness: Math.max(.04, m.roughness), depthWrite: false}); }
   if (/Water/i.test(m.name)) { m = new THREE.MeshPhysicalMaterial({color: '#3fa2d6', transparent: true, opacity: .35, roughness: .08, clearcoat: 1, depthWrite: false, name: 'Water'}); o.renderOrder = 2; }
   if (/Field_Line/.test(m.name)) m.emissiveIntensity = 1.6;
   if (/Compass_Base/.test(m.name)) { m.color.set('#8f9caa'); m.roughness = .6; }
   if (m.emissive) { m.userData.e0 = m.emissive.clone(); m.userData.ei0 = m.emissiveIntensity; }
   return m;
  });
  o.material = Array.isArray(o.material) ? out : out[0];
 });
 const groups = new Map();
 root.traverse(o => {
  if (!o.isMesh) return;
  let p = null, n = o;
  while (n && !p) { p = matchPart(cfg, n.name); n = n.parent; }
  o.userData.part = p;
  if (p) { if (!groups.has(p)) groups.set(p, []); groups.get(p).push(o); }
 });
 const pickable = []; root.traverse(o => { if (o.isMesh) pickable.push(o); });
 const pass = new Set();
 for (const n of cfg.pick || []) root.traverse(o => { let a = o; while (a) { if (a.name === n) { pass.add(o); break; } a = a.parent; } });

 root.updateMatrixWorld(true);
 const bb = new THREE.Box3().setFromObject(root);
 const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
 root.position.sub(new THREE.Vector3(c.x, bb.min.y, c.z));
 const pivot = new THREE.Group(); pivot.add(root);
 let mixer = null;
 if (g.animations.length) { mixer = new THREE.AnimationMixer(root); for (const a of g.animations) mixer.clipAction(a).play(); }
 return {key, cfg, root: pivot, groups, pickable, pass, mixer, size: sz, R: sz.length() / 2};
}

function pickPart(model, ray) {
 const hits = ray.intersectObjects(model.pickable, false);
 let glass = null;
 for (const h of hits) {
  if (!h.object.visible) continue;
  const p = h.object.userData.part; if (!p) continue;
  if (model.pass.has(h.object)) { glass = glass || p; continue; }
  let s = h.object, ok = true; while (s) { if (s.scale && s.scale.x < 0.05) { ok = false; break; } s = s.parent; }
  if (ok) return p;
 }
 return glass;
}
function setHighlight(model, part) {
 if (!model) return;
 for (const [p, meshes] of model.groups) for (const o of meshes) {
  const ms = Array.isArray(o.material) ? o.material : [o.material];
  for (const m of ms) {
   if (!m.emissive) continue;
   if (p === part) { m.emissive.copy(HL); m.emissiveIntensity = .55; }
   else { m.emissive.copy(m.userData.e0); m.emissiveIntensity = m.userData.ei0; }
  }
 }
}
function lights(scene, renderer) {
 const pm = new THREE.PMREMGenerator(renderer);
 scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
 const key = new THREE.DirectionalLight('#ffffff', 2); key.position.set(1, 2, 1.2); scene.add(key);
 scene.add(new THREE.HemisphereLight('#bfe8ff', '#0a1428', 0.6));
}

/* Жести: дотик, подвійний дотик, перетягування, щипок */
function gestures(el, h) {
 const pts = new Map(); let start = null, lastTap = 0, pinch0 = 0, moved = false;
 el.addEventListener('pointerdown', e => {
  el.setPointerCapture(e.pointerId); pts.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (pts.size === 1) { start = {x: e.clientX, y: e.clientY, t: performance.now()}; moved = false; }
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); moved = true; }
 });
 el.addEventListener('pointermove', e => {
  const p = pts.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) moved = true;
  if (pts.size === 1 && moved) h.drag && h.drag(dx, dy);
  if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) h.pinch && h.pinch(d / pinch0); pinch0 = d; }
 });
 const up = e => {
  if (!pts.has(e.pointerId)) return; pts.delete(e.pointerId);
  if (pts.size === 0 && start && !moved && performance.now() - start.t < 400) {
   const now = performance.now();
   if (now - lastTap < 320) { lastTap = 0; h.dbl && h.dbl(e); } else { lastTap = now; h.tap && h.tap(e); }
  }
  if (pts.size === 0) start = null;
 };
 el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
function ndc(e, el, v) { const b = el.getBoundingClientRect(); return v.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1); }

/* ---------------- AR ---------------- */
const ar = {
 mind: null, running: false, cur: -1, variant: PAGES.map(() => 0), holders: [], models: {}, yaw: 0, zoom: 1, sel: null,
 async open() {
  $('#arErr').hidden = true; $('#arLoad').hidden = false; $('#arTools').hidden = true; $('#arHint').hidden = true;
  $('#scan').hidden = true; $('#arChip').textContent = 'Шукаю сторінку посібника…'; $('#arChip').classList.remove('ok');
  this.cur = -1;
  const stage = $('#arStage'); stage.innerHTML = '';
  const mind = this.mind = new MindARThree({
   container: stage, imageTargetSrc: 'targets.mind', maxTrack: 1,
   uiLoading: 'no', uiScanning: 'no', uiError: 'no',
   filterMinCF: 0.0001, filterBeta: 0.001, warmupTolerance: 3, missTolerance: 8,
  });
  const r = mind.renderer;
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  lights(mind.scene, r);
  this.holders = PAGES.map((pg, i) => {
   const a = mind.addAnchor(i);
   const h = new THREE.Group(); h.rotation.x = Math.PI / 2; h.position.set(0, -0.05, 0); a.group.add(h);
   a.onTargetFound = () => this.found(i);
   a.onTargetLost = () => this.lost(i);
   return h;
  });
  try {
   await mind.start();
  } catch (e) {
   $('#arLoad').hidden = true; $('#arErr').hidden = false;
   $('#arErrText').textContent = navigator.mediaDevices ? 'Дозвольте застосунку доступ до камери (Налаштування → Застосунки → Альтербук → Дозволи) і спробуйте ще раз.' : 'Цей пристрій не надає доступу до камери.';
   try { mind.stop(); } catch (_) {}
   this.mind = null; return;
  }
  if (screen !== 'ar') { this.close(); return; }
  this.running = true;
  $('#arLoad').hidden = true; $('#scan').hidden = false;
  const clock = new THREE.Clock();
  r.setAnimationLoop(() => {
   const dt = Math.min(clock.getDelta(), .05);
   const m = this.curModel(); if (m && m.mixer) m.mixer.update(dt);
   r.render(mind.scene, mind.camera);
  });
  if (!this.gest) {
   this.gest = true;
   const ray = new THREE.Raycaster(), v = new THREE.Vector2();
   gestures(stage, {
    drag: dx => { if (this.cur < 0) return; this.yaw += dx * 0.012; this.apply(); },
    pinch: k => { if (this.cur < 0) return; this.zoom = Math.min(3, Math.max(.35, this.zoom * k)); this.apply(); },
    tap: e => {
     const m = this.curModel(); if (!m || !this.mind) return;
     ray.setFromCamera(ndc(e, stage, v), this.mind.camera);
     const p = pickPart(m, ray);
     if (p) { this.highlight(p); showCard(p, this); } else hideCard();
    },
    dbl: () => { if (this.curModel()) this.open3d(); },
   });
  }
 },
 curModel() { if (this.cur < 0) return null; const k = PAGES[this.cur].m[this.variant[this.cur]]; const m = k ? this.models[this.cur + ':' + k] : null; return m && m !== 'loading' ? m : null; },
 highlight(p) { setHighlight(this.curModel(), p); },
 apply() {
  const m = this.curModel(); if (!m) return;
  const s = 0.62 / Math.max(m.size.x, m.size.z, m.size.y * 0.9) * this.zoom;
  m.root.scale.setScalar(s); m.root.rotation.y = this.yaw;
 },
 async found(i) {
  if (this.cur !== i) { hideCard(); this.yaw = 0; this.zoom = 1; }
  this.cur = i;
  $('#scan').hidden = true;
  const pg = PAGES[i], chip = $('#arChip');
  chip.textContent = pg.t; chip.classList.add('ok');
  if (!pg.m.length) {
   $('#arTools').hidden = true; $('#arHint').hidden = true;
   toast('На цій сторінці немає 3D-моделі. Наведіть камеру на сторінки з §17.', 3200);
   return;
  }
  await this.show(i);
 },
 async show(i) {
  const pg = PAGES[i], key = pg.m[this.variant[i]], id = i + ':' + key, h = this.holders[i];
  const sw = $('#arSwitch');
  sw.hidden = pg.m.length < 2;
  if (pg.m.length > 1) sw.textContent = `Модель ${this.variant[i] + 1} з ${pg.m.length} ›`;
  $('#arTools').hidden = false; $('#arHint').hidden = false;
  if (!this.models[id]) {
   this.models[id] = 'loading';
   $('#arChip').textContent = pg.t + ' · завантаження…';
   try { this.models[id] = await buildModel(key); }
   catch (e) { delete this.models[id]; toast('Не вдалося відкрити модель'); return; }
   $('#arChip').textContent = pg.t;
  }
  if (this.models[id] === 'loading') return;
  h.clear(); h.add(this.models[id].root);
  this.apply();
  $('#arChip').textContent = MODELS[key].title + ' · ' + pg.t;
 },
 lost(i) {
  if (i !== this.cur) return;
  $('#arChip').textContent = 'Сторінку втрачено. Наведіть камеру знову'; $('#arChip').classList.remove('ok');
  $('#scan').hidden = false;
 },
 open3d() {
  const m = this.curModel(); if (!m) return;
  hideCard(); viewer.open(m.key);
 },
 pause() { if (this.mind && this.running) { try { this.mind.controller.stopProcessVideo(); } catch (_) {} this.mind.renderer.setAnimationLoop(null); this.paused = true; } },
 resume() {
  if (!this.mind || !this.paused) return; this.paused = false;
  const mind = this.mind, r = mind.renderer, clock = new THREE.Clock();
  try { mind.controller.processVideo(mind.video); } catch (_) {}
  r.setAnimationLoop(() => { const m = this.curModel(); if (m && m.mixer) m.mixer.update(Math.min(clock.getDelta(), .05)); r.render(mind.scene, mind.camera); });
 },
 close() {
  hideCard();
  const mind = this.mind; this.mind = null; this.running = false; this.paused = false;
  if (mind) {
   mind.renderer.setAnimationLoop(null);
   try { mind.stop(); } catch (_) {}
   mind.renderer.dispose();
  }
  this.models = {}; this.cur = -1;
  $('#arStage').innerHTML = '';
 },
};
$('#goAR').addEventListener('click', () => { show('ar'); ar.open(); });
$('#arRetry').addEventListener('click', () => ar.open());
$('#arReset').addEventListener('click', () => { ar.yaw = 0; ar.zoom = 1; ar.apply(); });
$('#arOpen3d').addEventListener('click', () => ar.open3d());
$('#arSwitch').addEventListener('click', () => {
 const i = ar.cur; if (i < 0) return; hideCard();
 ar.variant[i] = (ar.variant[i] + 1) % PAGES[i].m.length; ar.yaw = 0; ar.zoom = 1; ar.show(i);
});

/* ---------------- 3D на весь екран ---------------- */
const viewer = {
 r: null, model: null,
 init() {
  const st = $('#vStage');
  const r = this.r = new THREE.WebGLRenderer({antialias: true});
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  r.setClearColor(0x000000, 0);
  st.append(r.domElement);
  const sc = this.scene = new THREE.Scene(); lights(sc, r);
  this.cam = new THREE.PerspectiveCamera(38, 1, 0.01, 500);
  this.ctl = new OrbitControls(this.cam, r.domElement); this.ctl.enableDamping = true; this.ctl.enablePan = false;
  this.floor = new THREE.Group(); sc.add(this.floor);
  new ResizeObserver(() => this.resize()).observe(st);
  const ray = new THREE.Raycaster(), v = new THREE.Vector2();
  gestures(r.domElement, {
   tap: e => { if (!this.model) return; ray.setFromCamera(ndc(e, r.domElement, v), this.cam); const p = pickPart(this.model, ray); if (p) { this.highlight(p); showCard(p, this); } else hideCard(); },
  });
  this.clock = new THREE.Clock();
 },
 highlight(p) { setHighlight(this.model, p); },
 resize() { if (!this.r) return; const st = $('#vStage'), w = st.clientWidth, h = st.clientHeight; if (!w || !h) return; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); },
 async open(key) {
  ar.pause();
  show('viewer'); if (!this.r) this.init(); this.resize();
  $('#vTitle').textContent = MODELS[key].title; $('#vLoad').hidden = false;
  if (this.model) { this.scene.remove(this.model.root); this.model = null; }
  let m; try { m = await buildModel(key); } catch (e) { $('#vLoad').hidden = true; toast('Не вдалося відкрити модель'); return; }
  $('#vLoad').hidden = true;
  this.model = m; this.scene.add(m.root);
  const R = m.R; this.floor.clear();
  for (const [rr, op, col] of [[1.1, .9, '#29d3f0'], [1.2, .45, '#9a6bff']]) {
   const ring = new THREE.Mesh(new THREE.RingGeometry(R * rr - R * .006, R * rr + R * .006, 128), new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: op, side: THREE.DoubleSide}));
   ring.rotation.x = -Math.PI / 2; this.floor.add(ring);
  }
  this.target = new THREE.Vector3(0, m.size.y * 0.42, 0);
  const v = new THREE.Vector3(...(m.cfg.view || [1, .6, 1])).normalize();
  this.home = this.target.clone().addScaledVector(v, R / Math.sin(THREE.MathUtils.degToRad(this.cam.fov * Math.min(1, this.cam.aspect)) / 2) * (m.cfg.zoom || .95));
  this.cam.near = R / 100; this.cam.far = R * 40; this.cam.updateProjectionMatrix();
  this.ctl.minDistance = R * .5; this.ctl.maxDistance = R * 6; this.reset();
  this.r.setAnimationLoop(() => { const dt = Math.min(this.clock.getDelta(), .05); if (this.model.mixer) this.model.mixer.update(dt); this.ctl.update(); this.r.render(this.scene, this.cam); });
 },
 reset() { if (!this.home) return; this.cam.position.copy(this.home); this.ctl.target.copy(this.target); this.ctl.update(); },
 close() {
  hideCard(); if (this.r) this.r.setAnimationLoop(null);
  show('ar'); ar.resume();
 },
};
$('#vReset').addEventListener('click', () => viewer.reset());
