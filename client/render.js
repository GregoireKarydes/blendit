// Rendu Three.js de la ville, de la foule, des voitures et des effets, à partir des données partagées.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CFG } from '/shared/config.js';
import { Kf, npcPos, lights, BANDS } from '/shared/city.js';
import { makeRng } from '/shared/rng.js';

const { N, B, R, S } = CFG;
const CC = (N * S - R) / 2;
const UP = new THREE.Vector3(0, 1, 0);
const T = 0.3;
const clamp = THREE.MathUtils.clamp;
const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

const grad = new THREE.DataTexture(new Uint8Array([105, 105, 105, 255, 180, 180, 180, 255, 255, 255, 255, 255]), 3, 1);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const tc = {};
const toon = (c) => tc[c] || (tc[c] = new THREE.MeshToonMaterial({ color: c, gradientMap: grad }));
const INK = new THREE.MeshBasicMaterial({ color: '#241b3a', side: THREE.BackSide });
const basic = (c, o) => new THREE.MeshBasicMaterial({ color: c, ...(o || {}) });
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const Tm = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

let rnd, pick, rr, G, batches, inks, anims;
function mx(x, y, z, ry = 0, rz = 0) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)); }
function put(geo, color, m, ink) {
  const g = nonIdx(geo); g.applyMatrix4(m); g.computeVertexNormals(); (batches[color] || (batches[color] = [])).push(g);
  if (ink) { const o = nonIdx(ink); o.applyMatrix4(m); inks.push(o); }
}
function bx(w, h, d, c, x, y, z, ry = 0, ink = true, rz = 0) { put(new THREE.BoxGeometry(w, h, d), c, mx(x, y, z, ry, rz), ink ? new THREE.BoxGeometry(w + T, h + T, d + T) : null); }
function cy(rt, rb, h, seg, c, x, y, z, ink = true) { put(new THREE.CylinderGeometry(rt, rb, h, seg), c, mx(x, y, z), ink ? new THREE.CylinderGeometry(rt + T / 2, rb + T / 2, h + T, seg) : null); }
function ic(r, c, x, y, z, ink = true) { const m = mx(x, y, z, rnd() * 6); put(new THREE.IcosahedronGeometry(r, 0), c, m, ink ? new THREE.IcosahedronGeometry(r + T / 2, 0) : null); }
function roof(len, width, c, x, yTop, z, ry) {
  const r = width / Math.sqrt(3);
  const g = new THREE.CylinderGeometry(r, r, len, 3, 1, false, Math.PI / 2).rotateZ(Math.PI / 2);
  const gi = new THREE.CylinderGeometry(r + T / 2, r + T / 2, len + T, 3, 1, false, Math.PI / 2).rotateZ(Math.PI / 2);
  put(g, c, mx(x, yTop + r / 2, z, ry), gi);
}
const rot = (dx, dz, a) => [dx * Math.cos(a) + dz * Math.sin(a), -dx * Math.sin(a) + dz * Math.cos(a)];
function tree(x, z, s = 1) { cy(0.3 * s, 0.4 * s, 2 * s, 6, '#8B5E3C', x, 0.3 + s, z); ic(1.7 * s, pick(['#3BB273', '#56C271', '#2E9E5B', '#7BD389']), x, 0.3 + 3.3 * s, z); }
function dmesh(geo, inkGeo, c, parent, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, typeof c === 'string' ? toon(c) : c); m.castShadow = true; m.receiveShadow = true; m.position.set(x, y, z);
  if (inkGeo) m.add(new THREE.Mesh(inkGeo, INK)); parent.add(m); return m;
}
const dbox = (w, h, d, c, p, x, y, z) => dmesh(new THREE.BoxGeometry(w, h, d), new THREE.BoxGeometry(w + T, h + T, d + T), c, p, x, y, z);

// ---------- véhicules ----------
const wheelCache = {};
export function carModel(type, color, opt = {}) {
  const g = new THREE.Group(); let len = 4.5, wr = 0.48, wx = [1.45, -1.45], wz = 1.05, ly = 1.1; const glass = '#BDE7FF';
  if (type === 'compact') { len = 3.5; dbox(3.5, 1.1, 2.0, color, g, 0, 0.95, 0); dbox(2.0, 1.0, 1.85, glass, g, -0.1, 1.95, 0); dbox(2.1, 0.22, 1.95, color, g, -0.1, 2.5, 0); wx = [1.1, -1.1]; wz = 0.95; }
  else if (type === 'van' || type === 'icecream') {
    len = 5.2; dbox(5.2, 2.5, 2.3, color, g, 0, 1.75, 0); dbox(0.2, 0.95, 2.05, glass, g, 2.55, 2.35, 0); dbox(1.3, 0.9, 2.36, glass, g, 1.7, 2.35, 0); wx = [1.8, -1.8]; wz = 1.1;
    if (type === 'icecream') { dmesh(new THREE.CylinderGeometry(0.75, 0.08, 1.7, 8), new THREE.CylinderGeometry(0.9, 0.2, 1.95, 8), '#E9C46A', g, -0.6, 4.0, 0); dmesh(new THREE.IcosahedronGeometry(0.85, 1), new THREE.IcosahedronGeometry(1.0, 1), '#FFFFFF', g, -0.6, 5.0, 0); }
  }
  else if (type === 'pickup') { len = 5; dbox(2.0, 1.1, 2.2, color, g, 1.5, 0.95, 0); dbox(1.6, 1.1, 2.1, color, g, 0.3, 2.0, 0); dbox(0.12, 0.7, 1.9, glass, g, 1.12, 2.05, 0); dbox(2.4, 0.5, 2.2, '#3D405B', g, -1.3, 0.8, 0); for (const z of [1.02, -1.02]) dbox(2.4, 0.6, 0.16, color, g, -1.3, 1.35, z); wx = [1.6, -1.6]; }
  else if (type === 'bus') { len = 11; dbox(11, 3.1, 2.6, color, g, 0, 2.05, 0); dbox(10.4, 0.95, 2.68, glass, g, 0.2, 2.65, 0); dbox(11.05, 0.35, 2.66, '#F4F1E8', g, 0, 3.55, 0); wr = 0.62; wx = [3.8, -3.6]; wz = 1.2; ly = 1.2; }
  else if (type === 'truck') { len = 7.6; dbox(2.2, 2.4, 2.3, color, g, 2.7, 1.75, 0); dbox(0.12, 0.9, 2.1, glass, g, 3.8, 2.35, 0); dbox(5.2, 3.2, 2.5, '#F4F1E8', g, -1.0, 2.25, 0); dbox(5.25, 0.55, 2.56, color, g, -1.0, 1.4, 0); wr = 0.58; wx = [2.7, -2.4]; wz = 1.15; }
  else if (type === 'sport') { len = 4.6; dbox(4.6, 0.75, 2.1, color, g, 0, 0.75, 0); dbox(1.9, 0.6, 1.8, '#2B2D42', g, -0.4, 1.4, 0); dbox(0.45, 0.12, 2.0, '#1E1B33', g, -2.15, 1.55, 0); wr = 0.42; wx = [1.5, -1.4]; wz = 1.0; ly = 0.85; }
  else {
    dbox(4.5, 1.1, 2.2, color, g, 0, 0.95, 0); dbox(2.3, 0.9, 2.0, glass, g, -0.25, 1.9, 0); dbox(2.45, 0.22, 2.12, color, g, -0.25, 2.42, 0);
    if (type === 'taxi') { dbox(0.9, 0.45, 0.45, '#FFF7AE', g, -0.25, 2.78, 0); dbox(4.52, 0.25, 2.22, '#241b3a', g, 0, 1.3, 0); }
    const piv = new THREE.Group(); piv.position.set(-1.25, 1.52, 0); g.add(piv); dbox(1.0, 0.22, 2.18, color, piv, -0.5, 0, 0); g.userData.lid = piv;
  }
  const wg = wheelCache[wr] || (wheelCache[wr] = new THREE.CylinderGeometry(wr, wr, 0.42, 10));
  for (const x of wx) for (const z of [wz, -wz]) { const w = new THREE.Mesh(wg, toon('#1E1B33')); w.rotation.x = Math.PI / 2; w.position.set(x, wr, z); g.add(w); }
  for (const z of [0.65, -0.65]) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.5), basic('#FFF7AE')); h.position.set(len / 2 + 0.03, ly, z); g.add(h);
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.5), basic('#E63946')); r.position.set(-len / 2 - 0.03, ly, z); g.add(r);
  }
  if (opt.police) {
    dbox(4.52, 0.35, 2.22, '#1D4ED8', g, 0, 1.15, 0);
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.7), basic('#FF3B3B')); a.position.set(-0.25, 2.7, 0.4);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.7), basic('#3B82F6')); b.position.set(-0.25, 2.7, -0.4);
    g.add(a, b); g.userData.siren = [a, b];
  }
  g.userData.len = len; return g;
}

// ---------- foule ----------
const LOC = {
  body: Tm(0, 1.55, 0), bodyK: Tm(0, 1.55, 0), belt: Tm(0, 1.42, 0), skirt: Tm(0, 1.0, 0), skirtK: Tm(0, 1.0, 0), hood: Tm(-0.36, 2.42, 0), tie: Tm(0.6, 1.8, 0), shirt: Tm(0.56, 2.05, 0),
  head: Tm(0, 2.62, 0), headK: Tm(0, 2.62, 0), glass: Tm(0.47, 2.68, 0),
  hairCap: Tm(-0.06, 2.64, 0), hairLong: Tm(-0.42, 2.28, 0), hairBun: Tm(-0.4, 3.12, 0),
  brim: Tm(0, 3.02, 0), brimK: Tm(0, 3.02, 0), crown: Tm(0, 3.3, 0), crownK: Tm(0, 3.3, 0), band: Tm(0, 3.13, 0),
  capDome: Tm(0, 2.8, 0), visor: Tm(0.58, 2.84, 0), beanie: Tm(0, 2.72, 0), pom: Tm(0, 3.42, 0),
  canopy: Tm(0.1, 4.25, 0.5), canopyK: Tm(0.1, 4.25, 0.5), handle: Tm(0.1, 3.3, 0.55), bag: Tm(0, 1.05, 0.8), pack: Tm(-0.8, 1.8, 0), shop: Tm(0.1, 1.0, 0.84),
};
const DLOC = { dogBody: Tm(0, 0.75, 0), dogK: Tm(0, 0.75, 0), dogHead: Tm(0.7, 1.15, 0), dogTail: Tm(-0.66, 1.05, 0) };
const DOG = Object.keys(DLOC);
function partsFor(l) {
  const k = ['body', 'bodyK', 'head', 'headK'];
  if (l.out === 'trench') k.push('belt'); if (l.out === 'dress') k.push('skirt', 'skirtK'); if (l.out === 'hoodie') k.push('hood'); if (l.out === 'suit') k.push('tie', 'shirt');
  if (l.glasses) k.push('glass');
  if (l.hat !== 'beanie') { if (l.hair !== 'bald') k.push('hairCap'); if (l.hair === 'long') k.push('hairLong'); if (l.hair === 'bun' && l.hat === 'none') k.push('hairBun'); }
  if (l.hat === 'fedora') k.push('brim', 'brimK', 'crown', 'crownK', 'band'); if (l.hat === 'cap') k.push('capDome', 'visor'); if (l.hat === 'beanie') k.push('beanie', 'pom');
  if (l.acc === 1) k.push('canopy', 'canopyK', 'handle'); if (l.acc === 2) k.push('bag'); if (l.acc === 3) k.push('pack'); if (l.acc === 4) k.push('shop');
  return k;
}

export class World {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: !!window.__BL_CAPTURE });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.prepend(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.SKY = new THREE.Color('#8ED6FF'); this.scene.background = this.SKY;
    this.fog = new THREE.Fog(this.SKY, 200, 700);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 3500);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#9a8fc0', 1.7));
    this.sun = new THREE.DirectionalLight('#fff4dc', 2.3);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);
    this.labelsEl = document.createElement('div'); this.labelsEl.className = 'labels'; container.appendChild(this.labelsEl);
    this.pool = []; this.fx = []; this.rings = []; this.carMeshes = new Map(); this.toolKey = '';
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = this.renderer.domElement.parentElement.clientWidth || innerWidth, h = this.renderer.domElement.parentElement.clientHeight || innerHeight;
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.w = w; this.h = h;
  }

  build(city) {
    this.city = city;
    const g = makeRng(city.seed ^ 0x2545f491); rnd = g.r; pick = g.pick; rr = g.range;
    if (G) { this.scene.remove(G); G.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    G = new THREE.Group(); this.scene.add(G); this.G = G;
    batches = {}; inks = []; anims = []; this.anims = anims;
    const { type, land } = city;
    const asph = new THREE.Mesh(new THREE.PlaneGeometry(278, 316), toon('#4A4E69')); asph.rotation.x = -Math.PI / 2; asph.position.set(127, 0, 146); asph.receiveShadow = true; G.add(asph);
    this.clouds = [];
    this.scenery();
    const wg = new THREE.PlaneGeometry(1700, 1700, 90, 90);
    this.water = new THREE.Mesh(wg, toon('#3FA9F5')); this.water.rotation.x = -Math.PI / 2; this.water.position.set(266 + 850, -0.9, 146); this.water.receiveShadow = true; G.add(this.water);
    this.waterBase = wg.attributes.position.array.slice();
    bx(2, 3.4, 316, '#8E9AAF', 267, -1.3, 146, 0, true);
    for (let z = -4; z < 300; z += 9) cy(0.32, 0.38, 0.8, 6, '#3D3A55', 265.2, 0.4, z);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const t = type[i][j]; if (t === 'eau') continue;
      const x0 = i * S, z0 = j * S, cx = x0 + B / 2, cz = z0 + B / 2, lm = land[i + ',' + j];
      bx(B, 0.3, B, t === 'vieux' ? '#EBC9A4' : t === 'port' ? '#C8CDD6' : '#EDE3CF', cx, 0.15, cz, 0, false);
      if (lm === 'banque') this.banque(cx, cz); else if (lm === 'commissariat') this.commissariat(cx, cz); else if (lm === 'fete') this.fete(cx, cz);
      else if (lm === 'stade') this.stade(x0, z0, cx, cz); else if (lm === 'parc') this.parc(x0, z0, cx, cz);
      else if (t === 'centre') this.centre(x0, z0); else if (t === 'residentiel') this.residentiel(x0, z0, cx, cz); else if (t === 'vieux') this.vieux(x0, z0); else this.port(x0, z0, cx, cz);
    }
    const nearX = (a) => { const d = ((a - Kf(0)) % S + S) % S; return d < 8.5 || d > S - 8.5; };
    for (let k = 0; k <= 8; k++) { const z = Kf(k); for (let a = -6; a < 260; a += 6) if (!nearX(a)) bx(2.6, 0.06, 0.32, '#F4F1E8', a, 0.03, z, 0, false); }
    for (let k = 0; k <= 7; k++) { const x = Kf(k); for (let a = -6; a < 298; a += 6) if (!nearX(a)) bx(0.32, 0.06, 2.6, '#F4F1E8', x, 0.03, a, 0, false); }
    const lampPos = [];
    for (let a = 0; a <= 7; a++) for (let b = 0; b <= 8; b++) {
      const X = Kf(a), Z = Kf(b);
      for (let q = -4.2; q <= 4.3; q += 1.4) {
        if (b > 0) bx(0.75, 0.06, 2.4, '#F4F1E8', X + q, 0.035, Z - 7.6, 0, false);
        if (b < 8) bx(0.75, 0.06, 2.4, '#F4F1E8', X + q, 0.035, Z + 7.6, 0, false);
        if (a > 0) bx(2.4, 0.06, 0.75, '#F4F1E8', X - 7.6, 0.035, Z + q, 0, false);
        if (a < 7) bx(2.4, 0.06, 0.75, '#F4F1E8', X + 7.6, 0.035, Z + q, 0, false);
      }
      for (const [sx, sz, ok] of [[7.1, 7.1, a <= 6 && b <= 7], [-7.1, -7.1, a >= 1 && b >= 1]]) {
        if (!ok) continue; const px = X + sx, pz = Z + sz;
        cy(0.18, 0.18, 5.2, 6, '#2D2A4A', px, 2.9, pz); bx(0.9, 1.7, 0.9, '#1E1B33', px, 5.7, pz);
        lampPos.push([px - Math.sign(sx) * 0.5, pz - Math.sign(sz) * 0.5]);
      }
    }
    const lg = new THREE.SphereGeometry(0.34, 8, 6), m4 = new THREE.Matrix4();
    this.lampEW = new THREE.InstancedMesh(lg, basic('#38E54D'), lampPos.length); this.lampNS = new THREE.InstancedMesh(lg, basic('#FF3B3B'), lampPos.length);
    lampPos.forEach(([x, z], k) => { this.lampEW.setMatrixAt(k, m4.makeTranslation(x, 6.15, z)); this.lampNS.setMatrixAt(k, m4.makeTranslation(x, 5.3, z)); });
    G.add(this.lampEW, this.lampNS);
    for (const c in batches) { const m = new THREE.Mesh(mergeGeometries(batches[c]), toon(c)); m.castShadow = m.receiveShadow = true; G.add(m); }
    G.add(new THREE.Mesh(mergeGeometries(inks), INK));
    batches = null; inks = null;
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Group(); b.position.set(rr(285, 330), -0.6, rr(10, 290)); b.rotation.y = rnd() * 6; G.add(b);
      dbox(9, 1.6, 3.4, '#FFFFFF', b, 0, 0.4, 0); dbox(9.2, 0.45, 3.6, pick(['#E63946', '#3A86FF', '#FFBE0B']), b, 0, 0.9, 0); dbox(3, 2, 2.6, '#1D3557', b, -1.5, 2.2, 0);
      const ph = rnd() * 6; anims.push((t) => { b.position.y = -0.6 + 0.3 * Math.sin(t * 1.1 + ph); b.rotation.z = 0.06 * Math.sin(t * 1.3 + ph); });
    }
    for (let k = 0; k < 8; k++) {
      const c = new THREE.Group(); const n = 3 + Math.floor(rnd() * 3);
      for (let q = 0; q < n; q++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(rr(5, 9), 0), toon('#FFFFFF')); m.position.set(q * 7 - n * 3.5, rr(-1, 2), rr(-3, 3)); m.castShadow = true; c.add(m); }
      c.position.set(rr(-250, 550), rr(75, 95), rr(-200, 500)); c.userData.v = rr(3, 6); G.add(c); this.clouds.push(c);
    }
    this.traffic();
    this.makeCrowd();
    this.carMeshes.clear();
    this.toolsGroup = new THREE.Group(); G.add(this.toolsGroup); this.toolKey = '';
  }

  centre(x0, z0) {
    const glass = ['#5DA9E9', '#7FD1C7', '#9AA7FF', '#4FC1E9', '#8EC5FF', '#B794F6'];
    const lay = pick([1, 2, 2, 4]); let lots;
    if (lay === 1) lots = [[x0 + 3, z0 + 3, 20, 20]];
    else if (lay === 2) lots = rnd() < 0.5 ? [[x0 + 3, z0 + 3, 9.6, 20], [x0 + 13.4, z0 + 3, 9.6, 20]] : [[x0 + 3, z0 + 3, 20, 9.6], [x0 + 3, z0 + 13.4, 20, 9.6]];
    else lots = [[x0 + 3, z0 + 3, 9.6, 9.6], [x0 + 13.4, z0 + 3, 9.6, 9.6], [x0 + 3, z0 + 13.4, 9.6, 9.6], [x0 + 13.4, z0 + 13.4, 9.6, 9.6]];
    for (const [lx, lz, w, d] of lots) {
      const h = rr(16, 40) * (lay === 1 ? 1.15 : 1), c = pick(glass), tx = lx + w / 2, tz = lz + d / 2;
      bx(w - 0.8, h, d - 0.8, c, tx, 0.3 + h / 2, tz);
      for (let y = 2.8; y < h - 1; y += 3.1) bx(w - 0.45, 0.5, d - 0.45, '#EAF7FF', tx, 0.3 + y, tz, 0, false);
      if (rnd() < 0.5) { cy(0.15, 0.15, 6, 5, '#5B5F7A', tx, 0.3 + h + 3, tz, false); ic(0.5, '#FF5A5F', tx, 0.3 + h + 6.2, tz, false); }
      else bx(w - 3.5, 1.6, d - 3.5, '#C9CEE6', tx, 0.3 + h + 0.8, tz);
    }
  }
  residentiel(x0, z0, cx, cz) {
    bx(B - 4, 0.25, B - 4, '#8BD27A', cx, 0.42, cz, 0, false);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const lx = x0 + 8 + a * 10, lz = z0 + 8 + b * 10;
      if (rnd() < 0.15) { tree(lx, lz, 1.1); continue; }
      const w = rr(5.5, 7.5), d = rr(5, 6.3), h = rr(3.4, 5.2), ry = pick([0, Math.PI / 2]);
      bx(w, h, d, pick(['#FFE8A3', '#FFC2B4', '#BDE0FE', '#CDB4DB', '#FFFFFF', '#B9FBC0', '#FFD6A5']), lx, 0.55 + h / 2, lz, ry);
      roof(w + 0.9, d + 0.9, pick(['#E4572E', '#B5523B', '#6B4F9E', '#3F88C5', '#2A9D8F']), lx, 0.55 + h, lz, ry);
      const [dx, dz] = rot(0, d / 2 + 0.06, ry); bx(1, 1.9, 0.15, '#7A4E2D', lx + dx, 1.5, lz + dz, ry, false);
      if (rnd() < 0.6) { const [ex, ez] = rot(w / 4, 0, ry); bx(0.8, 2, 0.8, '#8D6E63', lx + ex, 0.55 + h + 1.4, lz + ez); }
      if (rnd() < 0.5) tree(lx + (a ? 4 : -4), lz + (b ? 4 : -4), 0.7);
    }
  }
  vieux(x0, z0) {
    const cols = ['#FF8C61', '#FFD166', '#EF476F', '#06D6A0', '#F78FB3', '#7B9EFF', '#FFB4A2', '#9B5DE5'], awn = ['#E63946', '#2A9D8F', '#F4A261', '#3D5A80'];
    for (const side of [0, 1]) {
      let x = x0 + 3; const zc = side ? z0 + B - 6 : z0 + 6, az = side ? z0 + B - 2.3 : z0 + 2.3;
      while (x < x0 + B - 5) { const w = Math.min(rr(3.6, 5.4), x0 + B - 3 - x); const h = rr(6, 12.5);
        bx(w - 0.15, h, 6, pick(cols), x + w / 2, 0.3 + h / 2, zc); bx(w + 0.05, 0.5, 6.4, '#5C4B51', x + w / 2, 0.3 + h + 0.25, zc, 0, false);
        bx(w - 0.6, 0.25, 1.5, pick(awn), x + w / 2, 4.0, az); x += w; }
    }
    for (const side of [0, 1]) {
      let z = z0 + 9; const xc = side ? x0 + B - 6 : x0 + 6, ax = side ? x0 + B - 2.3 : x0 + 2.3;
      while (z < z0 + B - 11) { const d = Math.min(rr(3.6, 4.5), z0 + B - 9 - z); const h = rr(6, 11);
        bx(6, h, d - 0.15, pick(cols), xc, 0.3 + h / 2, z + d / 2); bx(6.4, 0.5, d + 0.05, '#5C4B51', xc, 0.3 + h + 0.25, z + d / 2, 0, false);
        bx(1.5, 0.25, d - 0.6, pick(awn), ax, 4.0, z + d / 2); z += d; }
    }
    for (let k = 0; k < 3; k++) { const px = x0 + 10.5 + rnd() * 5, pz = z0 + 10.5 + rnd() * 5;
      bx(2.2, 1, 1.2, '#8D6E63', px, 0.8, pz); cy(0.08, 0.08, 2.3, 4, '#555', px, 1.45, pz, false); cy(0.05, 1.7, 0.8, 8, pick(awn), px, 2.9, pz); }
  }
  port(x0, z0, cx, cz) {
    const ctn = ['#E63946', '#1D3557', '#F4A261', '#2A9D8F', '#E9C46A', '#457B9D'];
    const wh = rnd() < 0.55; let zs = z0 + 4.5;
    if (wh) { const h = rr(6, 9), c = pick(['#B0BEC5', '#E07A5F', '#81B29A', '#F2CC8F']);
      bx(20, h, 9, c, cx, 0.3 + h / 2, z0 + 7.5); bx(20.4, 0.6, 9.4, '#6B7A8F', cx, 0.3 + h + 0.3, z0 + 7.5, 0, false); zs = z0 + 15; }
    for (let z = zs; z < z0 + B - 4; z += 2.9) for (let x = x0 + 4; x < x0 + B - 8; x += 6.5) {
      const n = 1 + Math.floor(rnd() * 3); for (let s = 0; s < n; s++) bx(6, 2.5, 2.4, pick(ctn), x + 3, 0.3 + 1.25 + s * 2.55, z);
    }
    if (rnd() < 0.7) {
      const px = x0 + B - 4.5, pz = cz;
      bx(1.6, 20, 1.6, '#FFC300', px, 10.3, pz);
      const arm = new THREE.Group(); arm.position.set(px, 20.6, pz); G.add(arm);
      dbox(17, 1, 1.1, '#FFC300', arm, 5, 0, 0); dbox(3, 2, 2, '#5C5880', arm, -3.5, -0.3, 0);
      dbox(5.5, 2.4, 2.3, pick(ctn), arm, 12, -9.2, 0);
      const ph = rnd() * 6; anims.push((t) => { arm.rotation.y = Math.sin(t * 0.22 + ph) * 1.4; });
    }
  }
  parc(x0, z0, cx, cz) {
    bx(B - 4, 0.25, B - 4, '#7CCB6B', cx, 0.42, cz, 0, false);
    bx(B - 4, 0.27, 2.4, '#E9D8A6', cx, 0.44, cz, 0, false); bx(2.4, 0.27, B - 4, '#E9D8A6', cx, 0.44, cz, 0, false);
    const q = Math.floor(rnd() * 4);
    for (let k = 0; k < 4; k++) {
      const qx = x0 + (k % 2 ? 19 : 7), qz = z0 + (k < 2 ? 7 : 19);
      if (k === q) { cy(4, 4, 0.3, 14, '#5FC9F8', qx, 0.5, qz); }
      else { tree(qx - 2, qz - 1.5, rr(0.8, 1.1)); tree(qx + 2.2, qz + 2, rr(0.7, 1)); if (rnd() < 0.6) bx(2.4, 0.5, 0.8, '#8D6E63', qx + 2, 0.8, qz - 3); }
    }
  }
  banque(cx, cz) {
    bx(21, 0.8, 21, '#E7E2D5', cx, 0.7, cz); bx(17, 8, 13, '#F6E7C1', cx, 5.1, cz - 2);
    for (let k = 0; k < 6; k++) cy(0.6, 0.6, 7, 8, '#FFFFFF', cx - 7 + k * 2.8, 4.6, cz + 6.5);
    bx(18, 1.1, 16, '#E9B949', cx, 9.6, cz); roof(18, 16, '#E9B949', cx, 10.15, cz, 0);
  }
  commissariat(cx, cz) {
    bx(18, 7, 13, '#3D5A98', cx, 3.8, cz - 2); bx(18.3, 1.2, 13.3, '#FFFFFF', cx, 5.6, cz - 2, 0, false); bx(18.4, 0.6, 13.4, '#22335C', cx, 7.6, cz - 2, 0, false);
    const g = new THREE.Group(); g.position.set(cx, 8.6, cz - 2); G.add(g);
    const a = dmesh(new THREE.IcosahedronGeometry(0.8, 0), null, basic('#FF3B3B'), g, -1.2, 0, 0), b = dmesh(new THREE.IcosahedronGeometry(0.8, 0), null, basic('#3B82F6'), g, 1.2, 0, 0);
    anims.push((t) => { const on = Math.floor(t * 3) % 2; a.visible = !!on; b.visible = !on; });
    const p = carModel('sedan', '#F4F1E8', { police: true }); p.position.set(cx - 4, 0.3, cz + 8.3); G.add(p);
  }
  fete(cx, cz) {
    bx(B - 4, 0.25, B - 4, '#F4E1C1', cx, 0.42, cz, 0, false);
    const wx = cx - 3.5, wz = cz - 2;
    for (const s of [1, -1]) { bx(0.7, 13.5, 0.7, '#3D3A55', wx - 2.2, 6.9, wz + s * 1.6, 0, true, 0.22); bx(0.7, 13.5, 0.7, '#3D3A55', wx + 2.2, 6.9, wz + s * 1.6, 0, true, -0.22); }
    const wheel = new THREE.Group(); wheel.position.set(wx, 13, wz); G.add(wheel);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(7, 0.35, 6, 28), toon('#FF5A5F')); rim.castShadow = true; wheel.add(rim);
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(7, 0.5, 6, 28), INK));
    const cabs = [];
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4; const sp = new THREE.Mesh(new THREE.BoxGeometry(14, 0.25, 0.25), toon('#FFFFFF')); sp.rotation.z = a; wheel.add(sp);
      const cg = new THREE.Group(); cg.position.set(Math.cos(a) * 7, Math.sin(a) * 7, 0); wheel.add(cg);
      dbox(1.6, 1.4, 1.4, ['#FFD23F', '#3DDC97', '#3A86FF', '#F15BB5'][k % 4], cg, 0, -1.1, 0); cabs.push(cg);
    }
    anims.push((t) => { wheel.rotation.z = t * 0.3; cabs.forEach((c) => (c.rotation.z = -t * 0.3)); });
    const car = new THREE.Group(); car.position.set(cx + 6, 0.55, cz + 6); G.add(car);
    dmesh(new THREE.CylinderGeometry(3.6, 3.6, 0.5, 12), new THREE.CylinderGeometry(3.75, 3.75, 0.7, 12), '#FFFFFF', car, 0, 0, 0);
    dmesh(new THREE.CylinderGeometry(0.1, 4, 2.2, 12), new THREE.CylinderGeometry(0.25, 4.15, 2.5, 12), '#F15BB5', car, 0, 4.3, 0);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; dbox(0.15, 3, 0.15, '#FFD23F', car, Math.cos(a) * 2.8, 1.8, Math.sin(a) * 2.8); dbox(1.4, 0.8, 0.5, pick(['#FFFFFF', '#3DDC97', '#9B5DE5']), car, Math.cos(a) * 2.8, 1.3, Math.sin(a) * 2.8); }
    anims.push((t) => { car.rotation.y = t * 0.8; });
    cy(0.1, 3.2, 4.2, 8, '#00BBF9', cx + 6, 2.4, cz - 7);
  }
  stade(x0, z0, cx, cz) {
    bx(B - 6, 0.3, B - 8, '#5DBB63', cx, 0.45, cz, 0, false); bx(0.3, 0.32, B - 8, '#FFFFFF', cx, 0.47, cz, 0, false);
    bx(B - 4, 3, 3, '#E63946', cx, 1.8, z0 + 3.5); bx(B - 4, 3, 3, '#E63946', cx, 1.8, z0 + B - 3.5); bx(3, 3, B - 10, '#FFFFFF', x0 + 3.5, 1.8, cz); bx(3, 3, B - 10, '#FFFFFF', x0 + B - 3.5, 1.8, cz);
    for (const [a, b] of [[3, 3], [B - 3, 3], [3, B - 3], [B - 3, B - 3]]) { cy(0.25, 0.25, 14, 6, '#5C5880', x0 + a, 7.3, z0 + b); bx(2.2, 1.1, 0.5, '#FFF7AE', x0 + a, 14.6, z0 + b); }
  }

  // ---------- campagne ----------
  scenery() {
    const TS = rnd() * 10;
    const noise2 = (x, z, s) => ((Math.sin(x + s) * Math.sin(z * 1.3 + s * 1.7) + 0.5 * Math.sin(x * 2.1 + z * 0.7 + s * 2.3) + 0.25 * Math.sin(x * 4.3 - z * 3.1 + s * 0.9)) / 1.75) * 0.5 + 0.5;
    const outside = (x, z) => Math.hypot(Math.max(-12 - x, x - 266, 0), Math.max(-12 - z, z - 304, 0));
    const H = (x, z) => {
      if (x > 268) return -7;
      const d = outside(x, z); if (d <= 0) return -0.06;
      let h = sm((d - 10) / 120) * (8 + 28 * noise2(x * 0.02, z * 0.02, TS)) + sm((d - 170) / 260) * (45 + 125 * noise2(x * 0.007, z * 0.007, TS + 4));
      h *= sm((268 - x) / 45); if (x < -12) h *= sm((Math.abs(z - Kf(6)) - 9) / 28);
      return h - 0.06;
    };
    const FIELD = ['#EAD36B', '#B7D35B', '#8BC34A', '#D9B26F'];
    const colorAt = (x, h, z) => {
      if (h < -1) return '#E8D39A'; const d = outside(x, z); if (d < 1) return '#9BD770';
      if (x > 236 && h < 2.6) return '#F2DDA4'; if (h > 95) return '#FFFFFF'; if (h > 62) return '#A7A3B5'; if (h > 40) return '#6FAF5B';
      if (d > 18 && d < 200 && h < 16 && noise2(x * 0.012, z * 0.012, TS + 9) > 0.52) return FIELD[(Math.floor(x / 24) + Math.floor(z / 18) * 3) & 3];
      return h > 18 ? '#86C766' : '#9BD770';
    };
    const tg = new THREE.PlaneGeometry(1700, 1700, 150, 150).rotateX(-Math.PI / 2); tg.translate(CC, 0, CC);
    const tp = tg.attributes.position; for (let i = 0; i < tp.count; i++) tp.setY(i, H(tp.getX(i), tp.getZ(i)));
    const tn = tg.toNonIndexed(); tn.computeVertexNormals();
    const P = tn.attributes.position, col = new Float32Array(P.count * 3), cc = new THREE.Color();
    for (let f = 0; f < P.count; f += 3) {
      const x = (P.getX(f) + P.getX(f + 1) + P.getX(f + 2)) / 3, y = (P.getY(f) + P.getY(f + 1) + P.getY(f + 2)) / 3, z = (P.getZ(f) + P.getZ(f + 1) + P.getZ(f + 2)) / 3;
      cc.set(colorAt(x, y, z)); for (let k = 0; k < 3; k++) { col[(f + k) * 3] = cc.r; col[(f + k) * 3 + 1] = cc.g; col[(f + k) * 3 + 2] = cc.b; }
    }
    tn.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const terr = new THREE.Mesh(tn, new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: grad })); terr.receiveShadow = true; G.add(terr);
    const tr = [];
    for (let k = 0; k < 4000 && tr.length < 600; k++) {
      const x = CC + rr(-830, 830), z = CC + rr(-830, 830); if (x > 255) continue;
      const d = outside(x, z); if (d < 16 || (x < -12 && Math.abs(z - Kf(6)) < 15)) continue;
      const h = H(x, z); if (h > 58 || (noise2(x * 0.015, z * 0.015, TS + 2) < 0.55 && rnd() > 0.05) || FIELD.includes(colorAt(x, h, z))) continue;
      tr.push([x, h, z, h > 20 || rnd() < 0.35, rr(0.9, 1.7)]);
    }
    const W = toon('#ffffff'), n = tr.length, IMt = (geo, mat, sh = true) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = sh; G.add(m); return m; };
    const trunk = IMt(new THREE.CylinderGeometry(0.4, 0.55, 2.4, 6), toon('#8B5E3C')), round = IMt(new THREE.IcosahedronGeometry(2.1, 0), W), roundK = IMt(new THREE.IcosahedronGeometry(2.35, 0), INK, false);
    const pine = IMt(new THREE.ConeGeometry(2.3, 5.6, 7), W), pineK = IMt(new THREE.ConeGeometry(2.55, 6.1, 7), INK, false);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    tr.forEach(([x, h, z, isPine, s], i) => {
      trunk.setMatrixAt(i, m.compose(new THREE.Vector3(x, h + 1.2 * s, z), q.identity(), new THREE.Vector3(s, s, s)));
      const top = m.compose(new THREE.Vector3(x, h + (isPine ? 5 : 4) * s, z), q.setFromAxisAngle(UP, rnd() * 6), new THREE.Vector3(s, s, s)).clone();
      for (const [a, b] of [[round, roundK], [pine, pineK]]) { const on = (a === pine) === !!isPine; a.setMatrixAt(i, on ? top : ZERO); b.setMatrixAt(i, on ? top : ZERO); }
      round.setColorAt(i, c.set(pick(['#3BB273', '#56C271', '#7BD389', '#2E9E5B']))); pine.setColorAt(i, c.set(pick(['#2E7D4F', '#24734A', '#3A8F5C'])));
    });
    for (let k = 0, made = 0; k < 400 && made < 5; k++) {
      const x = CC + rr(-500, 230), z = CC + rr(-500, 500), d = outside(x, z), h = H(x, z);
      if (d < 35 || d > 170 || h > 12 || x > 220 || Math.abs(z - Kf(6)) < 25) continue;
      const ry = rnd() * 3; bx(9, 5, 6, '#C1121F', x, h + 2.5, z, ry); roof(10, 6.8, '#5C4033', x, h + 5, z, ry);
      const [sx, sz] = rot(6.5, 0, ry); cy(1.7, 1.7, 9, 10, '#D9D9D9', x + sx, h + 4.5, z + sz); ic(1.8, '#B0B0B0', x + sx, h + 9, z + sz);
      made++;
    }
    for (let k = 0, made = 0; k < 400 && made < 7; k++) {
      const x = CC + rr(-700, 220), z = CC + rr(-700, 700), d = outside(x, z), h = H(x, z);
      if (d < 60 || d > 300 || h < 6 || h > 40) continue;
      cy(0.6, 1.2, 18, 8, '#FFFFFF', x, h + 9, z);
      const hub = new THREE.Group(); hub.position.set(x, h + 18.5, z); hub.rotation.y = rnd() * 6; G.add(hub);
      dbox(2.4, 1.2, 1.2, '#FFFFFF', hub, 0, 0, 0);
      const bl = new THREE.Group(); bl.position.x = 1.4; hub.add(bl);
      for (let b = 0; b < 3; b++) { const p = new THREE.Group(); p.rotation.x = b * 2.094; bl.add(p); dbox(0.3, 8, 0.8, '#FFFFFF', p, 0, 4, 0); }
      const sp = rr(1, 1.8); anims.push((t) => { bl.rotation.x = t * sp; }); made++;
    }
    const hw = new THREE.Mesh(new THREE.PlaneGeometry(720, 13), toon('#4A4E69')); hw.rotation.x = -Math.PI / 2; hw.position.set(-372, 0.02, Kf(6)); hw.receiveShadow = true; G.add(hw);
    for (let a = -726; a < -16; a += 7) bx(2.6, 0.06, 0.32, '#F4F1E8', a, 0.05, Kf(6), 0, false);
    const lx = 330, lz = -40;
    put(new THREE.IcosahedronGeometry(16, 1).scale(1, 0.22, 1), '#F2DDA4', mx(lx, -0.6, lz), null); put(new THREE.IcosahedronGeometry(10, 1).scale(1, 0.3, 1), '#9BD770', mx(lx, 0.8, lz), null);
    cy(1.7, 2.3, 4, 10, '#FFFFFF', lx, 4.4, lz); cy(1.5, 1.7, 4, 10, '#E63946', lx, 8.4, lz); cy(1.3, 1.5, 4, 10, '#FFFFFF', lx, 12.4, lz); cy(1.3, 1.3, 1.6, 8, '#FFF7AE', lx, 15.2, lz, false); cy(0.1, 1.8, 1.7, 8, '#E63946', lx, 16.8, lz);
    const beam = new THREE.Group(); beam.position.set(lx, 15.2, lz); G.add(beam);
    const bm = new THREE.Mesh(new THREE.ConeGeometry(4, 46, 12, 1, true), basic('#FFF7AE', { transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })); bm.rotation.z = Math.PI / 2; bm.position.x = 23; beam.add(bm);
    anims.push((t) => { beam.rotation.y = t * 0.9; });
    for (let k = 0; k < 3; k++) {
      const b = new THREE.Group(); G.add(b);
      dmesh(new THREE.IcosahedronGeometry(5, 1), new THREE.IcosahedronGeometry(5.4, 1), pick(['#FF5A5F', '#FFD23F', '#9B5DE5', '#3DDC97']), b, 0, 0, 0);
      dbox(2, 1.5, 2, '#8B5E3C', b, 0, -8, 0);
      const r0 = rr(200, 340), a0 = rnd() * 6, y0 = rr(55, 85), sp = rr(0.02, 0.04);
      anims.push((t) => { const a = a0 + t * sp; b.position.set(CC + Math.cos(a) * r0, y0 + Math.sin(t * 0.5 + a0) * 3, CC + Math.sin(a) * r0); });
    }
  }

  // ---------- circulation décorative (PNJ) ----------
  traffic() {
    this.npcCars = [];
    const hL = [...Array(9).keys()].map(Kf), vL = [...Array(8).keys()].map(Kf);
    const TY = ['sedan', 'sedan', 'compact', 'compact', 'taxi', 'van', 'pickup', 'bus', 'truck', 'sport'];
    const COLS = ['#FF5A5F', '#3DDC97', '#3A86FF', '#FFD23F', '#F4F1E8', '#B39DDB', '#FF9F1C', '#F15BB5', '#2B2D42', '#06D6A0'];
    const free = (axis, line, dir, pos) => !this.npcCars.some((c) => c.axis === axis && c.line === line && c.dir === dir && Math.abs(c.pos - pos) < 14);
    for (let n = 0; n < 46; n++) {
      const axis = rnd() < 0.5 ? 'x' : 'z', line = pick(axis === 'x' ? hL : vL), dir = rnd() < 0.5 ? 1 : -1;
      const lo = axis === 'x' && line === Kf(6) ? -700 : -6, hi = axis === 'x' ? 260 : 298;
      let pos = rr(lo, hi), k = 0; while (k++ < 20 && !free(axis, line, dir, pos)) pos = rr(lo, hi);
      if (!free(axis, line, dir, pos)) continue;
      const type = pick(TY), police = n < 2;
      const g = carModel(police ? 'sedan' : type, police ? '#F4F1E8' : type === 'taxi' ? '#FFD23F' : type === 'bus' ? pick(['#E63946', '#3A86FF', '#FFD23F']) : pick(COLS), { police });
      G.add(g);
      this.npcCars.push({ g, len: g.userData.len, axis, line, dir, pos, lo, hi, v: 5, vmax: type === 'bus' || type === 'truck' ? rr(6.5, 8.5) : rr(8.5, 12) });
    }
  }
  updateTraffic(dt, t) {
    const L = lights(t); const lanes = new Map();
    for (const c of this.npcCars) { const k = c.axis + c.line + c.dir; if (!lanes.has(k)) lanes.set(k, []); lanes.get(k).push(c); }
    for (const arr of lanes.values()) {
      arr.sort((a, b) => a.pos * a.dir - b.pos * b.dir);
      arr.forEach((c, i) => { const n = arr[(i + 1) % arr.length]; let gap = (n.pos - c.pos) * c.dir; if (gap <= 0) gap += c.hi - c.lo; c.gap = arr.length > 1 ? gap - ((c.len + n.len) / 2 + 2.4) : 999; });
    }
    for (const c of this.npcCars) {
      let target = c.vmax; const go = c.axis === 'x' ? L.ew : L.ns;
      if (!go) for (let m = 0; m <= 8; m++) { const dd = (Kf(m) - c.pos) * c.dir - (8.8 + c.len / 2); if (dd > 1.5 && dd < 16) target = Math.min(target, Math.max(0, dd - 0.5) * 1.1); }
      for (const cp of this.cps || []) { const along = c.axis === 'x' ? cp.x : cp.z, perp = c.axis === 'x' ? cp.z : cp.x; if (Math.abs(perp - c.line) < 7) { const dd = (along - c.pos) * c.dir - (4 + c.len / 2); if (dd > -0.5 && dd < 14) { c.cpWait = (c.cpWait || 0) + (c.v < 0.5 ? dt : 0); if (c.cpWait < 2) target = Math.min(target, Math.max(0, dd) * 1.2); } else if (dd < -3) c.cpWait = 0; } }
      target = Math.min(target, Math.max(0, c.gap) * 1.5);
      c.v += clamp(target - c.v, -22 * dt, 7 * dt); c.pos += c.v * dt * c.dir;
      if (c.pos > c.hi) c.pos -= c.hi - c.lo; if (c.pos < c.lo) c.pos += c.hi - c.lo;
      if (c.axis === 'x') { c.g.position.set(c.pos, 0, c.line + c.dir * 2.6); c.g.rotation.y = c.dir > 0 ? 0 : Math.PI; }
      else { c.g.position.set(c.line - c.dir * 2.6, 0, c.pos); c.g.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2; }
      if (c.g.userData.siren) { const on = Math.floor(t * 4) % 2; c.g.userData.siren[0].visible = !!on; c.g.userData.siren[1].visible = !on; }
    }
    this.lampEW.material.color.set(L.ew ? '#38E54D' : L.ewAmber ? '#FFB703' : '#FF3B3B');
    this.lampNS.material.color.set(L.ns ? '#38E54D' : L.nsAmber ? '#FFB703' : '#FF3B3B');
  }

  // ---------- foule (passants + joueurs) ----------
  makeCrowd() {
    const NPC = this.city.people.length, NP = NPC + 16; this.NP = NP; this.NPC = NPC;
    const IM = (geo, mat, shadow = true) => { const m = new THREE.InstancedMesh(geo, mat, NP); m.castShadow = shadow; m.frustumCulled = false; for (let i = 0; i < NP; i++) m.setMatrixAt(i, ZERO); G.add(m); return m; };
    const W = toon('#ffffff'), half = (r, a = 0.5) => new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI * a);
    this.inst = {
      body: IM(new THREE.CapsuleGeometry(0.62, 0.85, 3, 10), W), bodyK: IM(new THREE.CapsuleGeometry(0.76, 0.85, 3, 10), INK, false),
      belt: IM(new THREE.CylinderGeometry(0.66, 0.66, 0.14, 10), toon('#5B3A29'), false),
      skirt: IM(new THREE.CylinderGeometry(0.6, 1.0, 1.0, 10), W), skirtK: IM(new THREE.CylinderGeometry(0.72, 1.13, 1.2, 10), INK, false),
      hood: IM(new THREE.IcosahedronGeometry(0.55, 1), W, false), tie: IM(new THREE.BoxGeometry(0.12, 0.7, 0.18), toon('#E63946'), false), shirt: IM(new THREE.BoxGeometry(0.1, 0.35, 0.42), toon('#FFFFFF'), false),
      head: IM(new THREE.IcosahedronGeometry(0.56, 1), W), headK: IM(new THREE.IcosahedronGeometry(0.69, 1), INK, false),
      glass: IM(new THREE.BoxGeometry(0.2, 0.24, 1.0), toon('#15132B'), false),
      hairCap: IM(half(0.61), W, false), hairLong: IM(new THREE.BoxGeometry(0.34, 0.95, 1.0), W, false), hairBun: IM(new THREE.IcosahedronGeometry(0.28, 1), W, false),
      brim: IM(new THREE.CylinderGeometry(0.9, 0.9, 0.09, 14), W), brimK: IM(new THREE.CylinderGeometry(1.03, 1.03, 0.24, 14), INK, false),
      crown: IM(new THREE.CylinderGeometry(0.44, 0.52, 0.52, 12), W), crownK: IM(new THREE.CylinderGeometry(0.57, 0.65, 0.7, 12), INK, false),
      band: IM(new THREE.CylinderGeometry(0.535, 0.535, 0.16, 12), W, false),
      capDome: IM(half(0.62), W), visor: IM(new THREE.BoxGeometry(0.75, 0.08, 0.95), W, false), beanie: IM(half(0.64, 0.6), W), pom: IM(new THREE.IcosahedronGeometry(0.22, 1), toon('#FFFFFF'), false),
      legL: IM(new THREE.CapsuleGeometry(0.19, 0.4, 2, 6), W), legR: IM(new THREE.CapsuleGeometry(0.19, 0.4, 2, 6), W),
      canopy: IM(new THREE.CylinderGeometry(0.05, 1.35, 0.55, 8), W), canopyK: IM(new THREE.CylinderGeometry(0.15, 1.5, 0.72, 8), INK, false),
      handle: IM(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 4), toon('#3E2C23'), false),
      bag: IM(new THREE.BoxGeometry(0.75, 0.52, 0.22), toon('#6D4C41')), pack: IM(new THREE.BoxGeometry(0.5, 0.95, 0.85), W), shop: IM(new THREE.BoxGeometry(0.75, 0.8, 0.25), toon('#E9C46A')),
      dogBody: IM(new THREE.BoxGeometry(1.15, 0.55, 0.5), W), dogK: IM(new THREE.BoxGeometry(1.4, 0.8, 0.75), INK, false), dogHead: IM(new THREE.BoxGeometry(0.55, 0.5, 0.48), W), dogTail: IM(new THREE.BoxGeometry(0.42, 0.12, 0.12), W, false),
    };
    this.mk = new THREE.InstancedMesh(new THREE.ConeGeometry(1.4, 2.6, 4).rotateX(Math.PI), basic('#FFD23F'), NP); this.mk.frustumCulled = false; this.mk.count = 0; G.add(this.mk);
    this.slots = []; // état d'affichage par instance
    for (let i = 0; i < NP; i++) this.slots.push({ look: null, parts: [], hidden: true, wasHidden: true, x: 0, z: 0, yaw: 0, ph: Math.random() * 6 });
    this.city.people.forEach((p, i) => this.setLook(i, p.look));
    this.playerSlots = new Map(); this.freeSlots = [...Array(16).keys()].map((k) => NPC + k);
    this.charPos = [];
  }
  setLook(i, l) {
    const s = this.slots[i], c = new THREE.Color(), I = this.inst;
    for (const k of [...s.parts, 'legL', 'legR', ...DOG]) I[k].setMatrixAt(i, ZERO);
    s.look = l; s.parts = partsFor(l); s.wasHidden = true;
    const sc = (k, v) => I[k].setColorAt(i, c.set(v));
    sc('body', l.cOut); sc('skirt', l.cOut); sc('hood', l.cOut); sc('head', l.skin); sc('hairCap', l.cHair); sc('hairLong', l.cHair); sc('hairBun', l.cHair);
    sc('brim', l.cHat); sc('crown', l.cHat); sc('band', BANDS[l.band] || '#FFFFFF'); sc('capDome', l.cHat); sc('visor', l.cHat); sc('beanie', l.cHat);
    sc('legL', l.legs); sc('legR', l.legs); sc('canopy', l.ucol); sc('pack', l.cPack); sc('dogBody', l.cDog); sc('dogHead', l.cDog); sc('dogTail', l.cDog);
    for (const k in I) if (I[k].instanceColor) I[k].instanceColor.needsUpdate = true;
  }
  playerSlot(aid, look) {
    if (this.playerSlots.has(aid)) return this.playerSlots.get(aid);
    const i = this.freeSlots.shift(); if (i == null) return null;
    this.playerSlots.set(aid, i); this.setLook(i, look); return i;
  }
  // chars : [{aid, x, z, yaw, moving, running, hidden}] ; dead : Set d'ids de passants ; markers : fonction(look) -> bool
  updateCrowd(t, dt, dead, chars, markerFn, highlight) {
    const I = this.inst, mB = new THREE.Matrix4(), m2 = new THREE.Matrix4(), m3 = new THREE.Matrix4(), m4 = new THREE.Matrix4(), mL = new THREE.Matrix4(), mR = new THREE.Matrix4(), mT = new THREE.Matrix4();
    const q = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
    const legM = (z, sw) => mL.makeTranslation(0, 0.95, z).multiply(mR.makeRotationZ(sw)).multiply(mT.makeTranslation(0, -0.42, 0));
    this.charPos.length = 0; let mkc = 0;
    const write = (i, x, z, yaw, moving, speed, hidden, extraY = 0, roll = 0) => {
      const s = this.slots[i];
      if (hidden) { if (!s.wasHidden) { for (const k of [...s.parts, 'legL', 'legR', ...DOG]) I[k].setMatrixAt(i, ZERO); s.wasHidden = true; } return; }
      s.wasHidden = false; s.x = x; s.z = z;
      const l = s.look;
      if (moving) s.ph += dt * speed * 4.4; const bob = moving ? Math.abs(Math.sin(s.ph)) * 0.16 : 0, sw = moving ? Math.sin(s.ph) * 0.65 : 0, sq = moving ? Math.sin(s.ph * 2) * 0.035 : Math.sin(t * 2 + i) * 0.02;
      q.setFromAxisAngle(UP, yaw); pv.set(x, 0.3 + bob + extraY, z); sv.set(l.sc * l.sx, l.sc * l.sy * (1 + sq), l.sc * l.sx);
      mB.compose(pv, q, sv); if (roll) mB.multiply(m2.makeRotationZ(roll));
      for (const k of s.parts) I[k].setMatrixAt(i, m2.multiplyMatrices(mB, LOC[k]));
      I.legL.setMatrixAt(i, m2.multiplyMatrices(mB, legM(0.26, sw)));
      I.legR.setMatrixAt(i, m2.multiplyMatrices(mB, legM(-0.26, -sw)));
      if (l.acc === 5) {
        pv.set(x, 0.3 + Math.abs(Math.sin(s.ph * 1.3)) * 0.22, z); sv.set(1, 1, 1); m3.compose(pv, q, sv).multiply(m2.makeTranslation(0.4, 0, 1.6));
        for (const k of DOG) { m4.multiplyMatrices(m3, DLOC[k]); if (k === 'dogTail') m4.multiply(m2.makeRotationY(Math.sin(t * 12 + i) * 0.7)); I[k].setMatrixAt(i, m4); }
      }
      if (markerFn && markerFn(l, i)) this.mk.setMatrixAt(mkc++, m2.makeTranslation(x, 6 + Math.sin(t * 4 + i) * 0.3, z));
    };
    const people = this.city.people;
    for (let i = 0; i < people.length; i++) {
      const p = people[i], hidden = dead.has(p.id);
      const pos = npcPos(p, Math.max(0, t));
      write(i, pos.x, pos.z, pos.yaw, pos.moving && t > 0, p.sp, hidden);
      if (!hidden) this.charPos.push({ kind: 'npc', id: p.id, x: pos.x, z: pos.z, look: p.look });
    }
    const seen = new Set();
    for (const c of chars) {
      const i = this.playerSlot(c.aid, c.look); if (i == null) continue; seen.add(c.aid);
      write(i, c.x, c.z, c.yaw, c.moving, c.running ? 3.6 : 1.7, c.hidden, c.y || 0, c.roll || 0);
      if (!c.hidden && !c.self) this.charPos.push({ kind: 'aid', id: c.aid, x: c.x, z: c.z, look: c.look });
    }
    for (const [aid, i] of this.playerSlots) if (!seen.has(aid)) write(i, 0, 0, 0, false, 0, true);
    for (const k in I) I[k].instanceMatrix.needsUpdate = true;
    if (highlight) for (const h of highlight) this.mk.setMatrixAt(mkc++, m2.compose(new THREE.Vector3(h.x, 7.5 + Math.sin(t * 6) * 0.5, h.z), new THREE.Quaternion(), new THREE.Vector3(1.6, 1.6, 1.6)));
    this.mk.count = mkc; this.mk.instanceMatrix.needsUpdate = true;
  }
  // ---------- voitures du jeu ----------
  syncCars(list, t) {
    for (const c of list) {
      let g = this.carMeshes.get(c.id);
      if (!g) { const base = this.city.parked[c.id]; g = carModel(base.type, base.color); G.add(g); this.carMeshes.set(c.id, g); }
      g.position.set(c.x, 0, c.z); g.rotation.set(0, c.yaw, 0);
      if (c.sinkT >= 0) { const k = t - c.sinkT; g.position.y = -0.9 - Math.min(4.5, k * 1.1) + Math.sin(k * 5) * 0.15 * Math.max(0, 1 - k / 3); g.rotation.z = -0.5; if (k > 6) g.visible = false; }
      else if (c.flyY) { g.position.y = c.flyY; g.rotation.z = c.flyPitch || 0; }
      if (g.userData.lid) g.userData.lid.rotation.z = c.lidOpen ? -1.15 : 0;
    }
  }
  // ---------- outils du Chasseur ----------
  setTools(cams, cps, showCones) {
    this.cps = cps;
    const key = JSON.stringify([cams, cps, showCones]); if (key === this.toolKey) return; this.toolKey = key;
    const g = this.toolsGroup; while (g.children.length) g.remove(g.children[0]);
    for (const c of cams) {
      dmesh(new THREE.CylinderGeometry(0.16, 0.16, 7, 6), null, '#2D2A4A', g, c.x, 3.8, c.z);
      dbox(1.3, 0.7, 0.7, '#F4F1E8', g, c.x, 7.4, c.z);
      if (showCones) { const d = new THREE.Mesh(new THREE.CircleGeometry(CFG.CAMERA_RADIUS, 40), basic('#3DDC97', { transparent: true, opacity: 0.18, depthWrite: false })); d.rotation.x = -Math.PI / 2; d.position.set(c.x, 0.5, c.z); g.add(d);
        const r = new THREE.Mesh(new THREE.RingGeometry(CFG.CAMERA_RADIUS - 0.8, CFG.CAMERA_RADIUS, 48), basic('#3DDC97', { transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.set(c.x, 0.55, c.z); g.add(r); }
    }
    for (const c of cps) {
      dbox(5.2, 1.1, 0.6, '#FFFFFF', g, c.x, 0.75, c.z).rotation.y = 0; dbox(0.6, 1.1, 5.2, '#E63946', g, c.x, 0.75, c.z);
      if (showCones) { const r = new THREE.Mesh(new THREE.RingGeometry(CFG.CHECKPOINT_RADIUS + 1, CFG.CHECKPOINT_RADIUS + 2, 32), basic('#3A86FF', { transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.set(c.x, 0.55, c.z); g.add(r); }
    }
  }
  addRing(x, z, r, color, ttl, fill = 0.16) {
    const g = new THREE.Group(); g.position.set(x, 0.6, z); G.add(g);
    const ring = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.5, r - Math.max(0.8, r * 0.05)), r, 48), basic(color, { transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; g.add(ring);
    const d = new THREE.Mesh(new THREE.CircleGeometry(r, 48), basic(color, { transparent: true, opacity: fill, depthWrite: false })); d.rotation.x = -Math.PI / 2; g.add(d);
    this.rings.push({ g, until: performance.now() + ttl * 1000 });
    return g;
  }
  poof(x, z) {
    for (let k = 0; k < 14; k++) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), toon(k % 2 ? '#FFD23F' : '#FFFFFF')); m.position.set(x, 2, z); G.add(m);
      const a = Math.random() * 6.28; this.fx.push({ m, vx: Math.cos(a) * 4, vz: Math.sin(a) * 4, vy: 6 + Math.random() * 5, life: 1.1 });
    }
  }
  splash(x, z) {
    for (let k = 0; k < 26; k++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4 + Math.random() * 0.5, 0), toon(k % 3 ? '#FFFFFF' : '#BDE7FF')); m.position.set(x, 0, z); G.add(m);
      const a = Math.random() * 6.28, v = 3 + Math.random() * 4; this.fx.push({ m, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 8 + Math.random() * 7, life: 1.6 });
    }
  }
  // ---------- étiquettes ----------
  setLabels(list) {
    while (this.pool.length < list.length) { const d = document.createElement('div'); d.className = 'lbl'; this.labelsEl.appendChild(d); this.pool.push(d); }
    const v = new THREE.Vector3();
    this.pool.forEach((d, i) => {
      const L = list[i]; if (!L) { d.style.display = 'none'; return; }
      v.set(L.x, L.y, L.z).project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) { d.style.display = 'none'; return; }
      d.style.display = 'block'; d.style.left = ((v.x + 1) / 2 * this.w) + 'px'; d.style.top = ((1 - v.y) / 2 * this.h) + 'px';
      d.style.background = L.bg; d.style.color = L.fg || '#241b3a'; d.className = 'lbl' + (L.big ? ' pop' : '');
      if (d.textContent !== L.text) d.textContent = L.text;
    });
  }
  // ---------- sélection au clic ----------
  groundAt(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    const p = new THREE.Vector3(); return ray.ray.intersectPlane(new THREE.Plane(UP, -1.5), p) ? p : null;
  }
  pick(clientX, clientY) {
    const p = this.groundAt(clientX, clientY); if (!p) return null;
    let best = null, bd = 3.5;
    for (const c of this.charPos) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  // ---------- image ----------
  frame(t, dt, focus, shadowSize) {
    this.updateTraffic(dt, t);
    this.anims.forEach((f) => f(t, dt));
    const pos = this.water.geometry.attributes.position, base = this.waterBase;
    for (let i = 0; i < pos.count; i++) { const x = base[i * 3], y = base[i * 3 + 1]; pos.array[i * 3 + 2] = 0.28 * Math.sin(x * 0.12 + t * 1.3) + 0.2 * Math.sin(y * 0.17 + t * 0.9); }
    pos.needsUpdate = true;
    this.clouds.forEach((c) => { c.position.x += c.userData.v * dt; if (c.position.x > 600) c.position.x = -300; });
    this.fx = this.fx.filter((f) => { f.life -= dt; f.vy -= 22 * dt; f.m.position.x += f.vx * dt; f.m.position.z += f.vz * dt; f.m.position.y += f.vy * dt; f.m.rotation.x += dt * 5; if (f.life <= 0) { G.remove(f.m); f.m.geometry.dispose(); return false; } return true; });
    const now = performance.now();
    this.rings = this.rings.filter((r) => { if (now > r.until) { G.remove(r.g); return false; } r.g.scale.setScalar(1 + 0.04 * Math.sin(now / 150)); return true; });
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -shadowSize; sc.right = sc.top = shadowSize; sc.updateProjectionMatrix();
    this.sun.target.position.set(focus.x, 0, focus.z); this.sun.position.set(focus.x + 70, 150, focus.z + 50);
    this.renderer.render(this.scene, this.camera);
  }
}
