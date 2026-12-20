// Rendu Three.js de la ville, de la foule, des voitures et des effets, à partir des données partagées.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CFG } from '/shared/config.js';
import { Kf, npcPos, lights, BANDS, rectPos, clearOrbit, occluded, busPos, wcNpcBusy } from '/shared/city.js';
import { makeRng } from '/shared/rng.js';
import { kit, kitMaterial } from './assets.js';

const { B, R, S } = CFG;
let N = 8, WX = 266, ZMAX = 304, CC = (N * S - R) / 2, TH = null;
// Palettes selon la saison et l'heure : la même ville ne se ressemble jamais deux fois
const SEASON = {
  printemps: { foli: ['#7BD389', '#F7A8C8', '#56C271', '#FFC6E0', '#3BB273'], pine: ['#2E7D4F', '#3A8F5C'], grass: '#8EDB7A', lawn: '#7FD36E', fields: ['#EAD36B', '#B7D35B', '#8BC34A', '#F7C6D9'], hill: '#86C766', ground: '#9BD770' },
  ete: { foli: ['#3BB273', '#56C271', '#2E9E5B', '#7BD389'], pine: ['#2E7D4F', '#24734A', '#3A8F5C'], grass: '#8BD27A', lawn: '#7CCB6B', fields: ['#EAD36B', '#B7D35B', '#8BC34A', '#D9B26F'], hill: '#86C766', ground: '#9BD770' },
  automne: { foli: ['#E76F51', '#F4A261', '#E9C46A', '#C1440E', '#D08C3A'], pine: ['#2E6B4A', '#3A7A55'], grass: '#B5C46A', lawn: '#A9BB5F', fields: ['#D9A45B', '#C98F4A', '#B9A35B', '#E3B76B'], hill: '#A7B25E', ground: '#B3BE68' },
  hiver: { foli: ['#E8F1F5', '#D6E6EE', '#F4F8FB'], pine: ['#2E6B4A', '#E8F1F5'], grass: '#E9F1F4', lawn: '#E3EEF2', fields: ['#F1F6F8', '#E4EEF2', '#EDF3F6', '#DDE9EE'], hill: '#EAF2F5', ground: '#E6EFF3' },
};
const TIME = {
  matin: { sky: '#FFD9C4', sun: '#FFD4A3', sunI: 1.9, hemi: '#FFF1E6', hemiG: '#A99BC4', hemiI: 1.55, off: [120, 70, 40] },
  midi: { sky: '#8ED6FF', sun: '#FFF4DC', sunI: 2.3, hemi: '#FFFFFF', hemiG: '#9A8FC0', hemiI: 1.7, off: [70, 150, 50] },
  soir: { sky: '#FF9F7F', sun: '#FFAE6B', sunI: 2.0, hemi: '#FFD8C0', hemiG: '#7E6BA8', hemiI: 1.35, off: [-130, 55, 30] },
  nuit: { sky: '#17203F', sun: '#9DB2FF', sunI: 0.55, hemi: '#7D8CD0', hemiG: '#2A2350', hemiI: 0.8, off: [-60, 140, -40] },
};
const WEATHER = { clair: { mix: 0, fog: [1.8, 5] }, pluie: { mix: 0.55, to: '#8C97AE', dim: 0.55, fog: [0.9, 2.8] }, brouillard: { mix: 0.45, to: '#CBD3DB', dim: 0.8, fog: [1.15, 3.4] }, neige: { mix: 0.5, to: '#DCE5EE', dim: 0.75, fog: [0.8, 2.4] }, canicule: { mix: 0.25, to: '#79C9FF', dim: 1.12, fog: [1.6, 4.4] } };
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

let rnd, pick, rr, G, batches, inks, anims, kits;
// modèle 3D du pack KayKit, posé par instances (regroupées à la fin de la construction)
function kput(name, x, y, z, ry, sx, sy, sz) { const K = kit(name); if (!K) return false; (kits[name] || (kits[name] = [])).push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy ?? sx, sz ?? sx))); return true; }
function mx(x, y, z, ry = 0, rz = 0) { return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)); }
function put(geo, color, m, ink) {
  const g = nonIdx(geo); g.applyMatrix4(m); g.computeVertexNormals(); (batches[color] || (batches[color] = [])).push(g);
  if (ink) { const o = nonIdx(ink); o.applyMatrix4(m); inks.push(o); }
}
// style jouet : les gros volumes ont des arêtes bien arrondies, comme des pièces en plastique
const rbox = (w, h, d) => { const m = Math.min(w, h, d); return m > 1.2 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(m * 0.2, 1.4)) : new THREE.BoxGeometry(w, h, d); };
function bx(w, h, d, c, x, y, z, ry = 0, ink = true, rz = 0) { put(rbox(w, h, d), c, mx(x, y, z, ry, rz), ink ? rbox(w + T, h + T, d + T) : null); }
function cy(rt, rb, h, seg, c, x, y, z, ink = true) { put(new THREE.CylinderGeometry(rt, rb, h, seg), c, mx(x, y, z), ink ? new THREE.CylinderGeometry(rt + T / 2, rb + T / 2, h + T, seg) : null); }
function ic(r, c, x, y, z, ink = true) { const m = mx(x, y, z, rnd() * 6); put(new THREE.IcosahedronGeometry(r, 0), c, m, ink ? new THREE.IcosahedronGeometry(r + T / 2, 0) : null); }
function roof(len, width, c, x, yTop, z, ry) {
  const r = width / Math.sqrt(3);
  const g = new THREE.CylinderGeometry(r, r, len, 3, 1, false, Math.PI / 2).rotateZ(Math.PI / 2);
  const gi = new THREE.CylinderGeometry(r + T / 2, r + T / 2, len + T, 3, 1, false, Math.PI / 2).rotateZ(Math.PI / 2);
  put(g, c, mx(x, yTop + r / 2, z, ry), gi);
}
const rot = (dx, dz, a) => [dx * Math.cos(a) + dz * Math.sin(a), -dx * Math.sin(a) + dz * Math.cos(a)];
function tree(x, z, s = 1) { cy(0.3 * s, 0.4 * s, 2 * s, 6, '#8B5E3C', x, 0.3 + s, z); ic(1.7 * s, pick(TH.foli), x, 0.3 + 3.3 * s, z); }
// fenêtres : sombres le jour, allumées la nuit (couleur « glow » fusionnée à part)
function win(w, h, d, x, y, z, ry = 0) { put(new THREE.BoxGeometry(w, h, d), 'glow', mx(x, y, z, ry), null); }
const roofCol = (c) => (TH.snowRoofs && rnd() < 0.8 ? '#F4F8FB' : c);
function dmesh(geo, inkGeo, c, parent, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, typeof c === 'string' ? toon(c) : c); m.castShadow = true; m.receiveShadow = true; m.position.set(x, y, z);
  if (inkGeo) m.add(new THREE.Mesh(inkGeo, INK)); parent.add(m); return m;
}
const dbox = (w, h, d, c, p, x, y, z) => { const m = Math.min(w, h, d), r = m > 0.5 ? Math.min(m * 0.3, 0.5) : 0; return r ? dmesh(new RoundedBoxGeometry(w, h, d, 2, r), new RoundedBoxGeometry(w + T, h + T, d + T, 2, r + T / 2), c, p, x, y, z) : dmesh(new THREE.BoxGeometry(w, h, d), new THREE.BoxGeometry(w + T, h + T, d + T), c, p, x, y, z); };

// ---------- véhicules ----------
const wheelCache = {};
const KCAR = { sedan: 'car_sedan', taxi: 'car_taxi', compact: 'car_hatchback', van: 'car_stationwagon', sport: 'car_sedan', pickup: 'car_stationwagon' };
export function carModel(type, color, opt = {}) {
  const kn = opt.police ? 'car_police' : KCAR[type], K = kn && kit(kn);
  if (K) { // voiture du pack KayKit, à la taille des nôtres
    const g = new THREE.Group(), len = { compact: 3.6, van: 4.9 }[type] || 4.5, s = len / K.size.x, m = new THREE.Mesh(K.geo, kitMaterial());
    m.scale.setScalar(s); m.castShadow = true; g.add(m); g.userData.len = len; return g;
  }
  return carModel0(type, color, opt);
}
function carModel0(type, color, opt = {}) {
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
  wr *= 1.22; const wg = wheelCache[wr] || (wheelCache[wr] = new THREE.CylinderGeometry(wr, wr, 0.62, 14)), hub = wheelCache['h' + wr] || (wheelCache['h' + wr] = new THREE.CylinderGeometry(wr * 0.45, wr * 0.45, 0.66, 10));
  for (const x of wx) for (const z of [wz, -wz]) { const w = new THREE.Mesh(wg, toon('#1E1B33')); w.rotation.x = Math.PI / 2; w.position.set(x, wr, z); w.add(new THREE.Mesh(hub, toon('#F4F1E8'))); g.add(w); }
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
  tall: Tm(0, 3.5, 0), tallK: Tm(0, 3.5, 0), crownC: Tm(0, 3.12, 0), jewel: Tm(0.5, 3.12, 0), stache: Tm(0.53, 2.47, 0), mono: new THREE.Matrix4().makeRotationZ(Math.PI / 2).premultiply(Tm(0.55, 2.72, 0.22)),
  phone: Tm(0.25, 2.62, 0.62), canopy: Tm(0.1, 4.25, 0.5), canopyK: Tm(0.1, 4.25, 0.5), handle: Tm(0.1, 3.3, 0.55), bag: Tm(0, 1.05, 0.8), pack: Tm(-0.8, 1.8, 0), shop: Tm(0.1, 1.0, 0.84),
};
// Silhouette cartoon : grosse tête ronde, ventre rond, petites jambes et petits bras
const HEADX = Tm(0, 2.78, 0).multiply(new THREE.Matrix4().makeScale(1.4, 1.4, 1.4)).multiply(Tm(0, -2.62, 0));
const BODYX = Tm(0, 1.4, 0).multiply(new THREE.Matrix4().makeScale(1.4, 0.85, 1.4)).multiply(Tm(0, -1.55, 0));
for (const k of ['head', 'headK', 'glass', 'hairCap', 'hairLong', 'hairBun', 'brim', 'brimK', 'crown', 'crownK', 'band', 'capDome', 'visor', 'beanie', 'pom', 'tall', 'tallK', 'crownC', 'jewel', 'stache', 'mono', 'phone']) LOC[k] = HEADX.clone().multiply(LOC[k]);
for (const k of ['belt', 'skirt', 'skirtK', 'tie', 'shirt', 'hood', 'pack']) LOC[k] = BODYX.clone().multiply(LOC[k]);
for (const k of ['brim', 'brimK', 'crown', 'crownK', 'band', 'capDome', 'visor', 'beanie', 'pom', 'tall', 'tallK', 'crownC', 'jewel']) LOC[k] = Tm(0, 0.32, 0).multiply(LOC[k]); // les chapeaux remontent au-dessus des gros yeux
LOC.hairCap = Tm(0, 0.1, 0).multiply(LOC.hairCap);
LOC.body = Tm(0, 1.4, 0); LOC.bodyK = Tm(0, 1.4, 0); LOC.hood = Tm(-0.7, 2.25, 0);
for (const k of ['canopy', 'canopyK', 'handle']) LOC[k] = Tm(0, 0.7, 0).multiply(LOC[k]);
LOC.bag = Tm(0, 0.95, 1.05); LOC.shop = Tm(0.1, 0.95, 1.08);
Object.assign(LOC, { balloon: Tm(0.2, 5.6, -1.25), bstring: Tm(0.2, 3.3, -1.1), baguette: Tm(0.15, 1.55, -1.0).multiply(new THREE.Matrix4().makeRotationZ(1.15)),
  bouq: Tm(0.95, 1.35, -0.45), flowers: Tm(0.95, 1.85, -0.45), guitar: Tm(-0.92, 1.45, 0.15), gneck: Tm(-0.95, 2.55, 0.35).multiply(new THREE.Matrix4().makeRotationX(-0.35)),
  cone: Tm(0.75, 1.55, -0.95), scoop: Tm(0.75, 1.92, -0.95), dots: Tm(0, 0, 0), stripes: Tm(0, 0, 0), leash: Tm(0, 0, 0) });
Object.assign(LOC, { glintL: Tm(0.95, 3.0, 0.22), glintR: Tm(0.95, 3.0, -0.32), earL: Tm(-0.02, 2.8, 0.8), earR: Tm(-0.02, 2.8, -0.8), blushL: Tm(0.66, 2.6, 0.46), blushR: Tm(0.66, 2.6, -0.46) });
Object.assign(LOC, { eyeL: Tm(0.66, 2.95, 0.27), eyeR: Tm(0.66, 2.95, -0.27), pupL: Tm(0.84, 2.93, 0.27), pupR: Tm(0.84, 2.93, -0.27), nose: Tm(0.9, 2.72, 0), mouth: Tm(0.84, 2.45, 0), brow: Tm(0.8, 3.22, 0) });
const DLOC = { dogBody: Tm(0, 0.75, 0), dogK: Tm(0, 0.75, 0), dogHead: Tm(0.7, 1.15, 0), dogTail: Tm(-0.66, 1.05, 0) };
const DOG = Object.keys(DLOC);
function partsFor(l) {
  const k = ['body', 'bodyK', 'head', 'headK', 'nose', 'brow', 'mouth']; if (!l.glasses) k.push('eyeL', 'eyeR', 'pupL', 'pupR', 'glintL', 'glintR'); k.push('earL', 'earR', 'blushL', 'blushR'); // lunettes noires : on ne voit pas les yeux
  if (l.out === 'trench') k.push('belt'); if (l.out === 'dress') k.push('skirt', 'skirtK'); if (l.out === 'hoodie') k.push('hood'); if (l.out === 'suit') k.push('tie', 'shirt');
  if (l.glasses) k.push('glass');
  if (l.hat !== 'beanie' && l.hat !== 'tophat') { if (l.hair !== 'bald') k.push('hairCap'); if (l.hair === 'long') k.push('hairLong'); if (l.hair === 'bun' && l.hat === 'none') k.push('hairBun'); }
  if (l.hat === 'fedora') k.push('brim', 'brimK', 'crown', 'crownK', 'band'); if (l.hat === 'cap') k.push('capDome', 'visor'); if (l.hat === 'beanie') k.push('beanie', 'pom');
  if (l.hat === 'tophat') k.push('brim', 'brimK', 'tall', 'tallK'); if (l.hat === 'crown') k.push('crownC', 'jewel');
  if (l.face === 'stache') k.push('stache'); if (l.face === 'monocle') k.push('mono');
  if (l.acc === 2) k.push('bag'); if (l.acc === 3) k.push('pack'); if (l.acc === 4) k.push('shop');
  if (l.acc === 1) k.push('balloon', 'bstring'); if (l.acc === 5) k.push('leash'); if (l.acc === 6) k.push('baguette'); if (l.acc === 7) k.push('bouq', 'flowers');
  if (l.acc === 8) k.push('guitar', 'gneck'); if (l.acc === 9) k.push('cone', 'scoop');
  if (l.pat === 'pois') k.push('dots'); if (l.pat === 'rayures') k.push('stripes');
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
    this.hemi = new THREE.HemisphereLight('#ffffff', '#9a8fc0', 1.7); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff4dc', 2.3);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);
    this.labelsEl = document.createElement('div'); this.labelsEl.className = 'labels'; container.appendChild(this.labelsEl);
    this.pool = []; this.fx = []; this.rings = []; this.carMeshes = new Map(); this.toolKey = ''; this.dying = new Map(); this.slumped = new Map(); this.hops = new Map(); this.shake = 0;
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = this.renderer.domElement.parentElement.clientWidth || innerWidth, h = this.renderer.domElement.parentElement.clientHeight || innerHeight;
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.w = w; this.h = h;
  }

  build(city) {
    this.city = city;
    N = city.N; WX = city.waterX; ZMAX = N * S; CC = (N * S - R) / 2;
    const A = city.ambiance;
    TH = { ...SEASON[A.season], snowRoofs: A.season === 'hiver', night: A.time === 'nuit', dusk: A.time === 'soir' };
    const g = makeRng(city.seed ^ 0x2545f491); rnd = g.r; pick = g.pick; rr = g.range;
    if (G) { this.scene.remove(G); G.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    G = new THREE.Group(); this.scene.add(G); this.G = G;
    batches = {}; inks = []; kits = {}; anims = []; this.anims = anims; this.eventProps = []; this.lampHeads = [];
    this.applyAmbiance(A);
    const { type, land } = city;
    // bitume (découpé autour de la rivière, sauf sur les ponts)
    const amat = toon(A.season === 'hiver' && A.weather === 'neige' ? '#6A6F86' : '#4A4E69');
    const strip = (x0, x1, z0, z1) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), amat); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); m.receiveShadow = true; G.add(m); };
    if (city.river) {
      const rz0 = city.river.j * S, rz1 = rz0 + B;
      strip(-12, WX, -12, rz0); strip(-12, WX, rz1, ZMAX);
      for (const a of city.river.bridges) strip(Kf(a) - R / 2, Kf(a) + R / 2, rz0, rz1);
    } else strip(-12, WX, -12, ZMAX);
    this.clouds = [];
    this.scenery();
    const wg = new THREE.PlaneGeometry(1700, 1700, 90, 90);
    const wcol = TH.night ? '#1F4F8A' : A.season === 'hiver' ? '#6FB3E0' : '#3FA9F5';
    this.water = new THREE.Mesh(wg, toon(wcol)); this.water.rotation.x = -Math.PI / 2; this.water.position.set(WX + 850, -0.9, CC); this.water.receiveShadow = true; G.add(this.water);
    this.waterBase = wg.attributes.position.array.slice();
    bx(2, 3.4, ZMAX + 12, '#8E9AAF', WX + 1, -1.3, ZMAX / 2 - 6, 0, true);
    for (let z = -4; z < ZMAX - 4; z += 9) cy(0.32, 0.38, 0.8, 6, '#3D3A55', WX - 0.8, 0.4, z);
    if (city.river) this.river(city.river, wcol);
    const houseBy = new Map(); for (const h of city.houses) { const k = h.i + ',' + h.j; if (!houseBy.has(k)) houseBy.set(k, []); houseBy.get(k).push(h); }
    const LM = { banque: 'banque', commissariat: 'commissariat', fete: 'fete', stade: 'stade', parc: 'parc', mairie: 'mairie', hopital: 'hopital', gare: 'gare', commercial: 'commercial', cinema: 'cinema', zoo: 'zoo', piscine: 'piscine', halle: 'halle', chantier: 'chantier', cimetiere: 'cimetiere', universite: 'universite' };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const t = type[i][j]; if (t === 'eau' || t === 'riviere') continue;
      const x0 = i * S, z0 = j * S, cx = x0 + B / 2, cz = z0 + B / 2, lm = land[i + ',' + j];
      bx(B, 0.3, B, t === 'vieux' ? '#EBC9A4' : t === 'port' ? '#C8CDD6' : '#EDE3CF', cx, 0.15, cz, 0, false);
      if (lm && LM[lm]) this[LM[lm]](x0, z0, cx, cz);
      else if (t === 'centre') this.centre(x0, z0); else if (t === 'residentiel') this.residentiel(x0, z0, cx, cz, houseBy.get(i + ',' + j) || []); else if (t === 'vieux') this.vieux(x0, z0); else this.port(x0, z0, cx, cz);
    }
    for (const tr of city.trucks) this.foodTruck(tr);
    const rv = city.river, inRiver = (z) => rv && z > rv.j * S - 1 && z < rv.j * S + B + 1;
    const nearX = (a) => { const d = ((a - Kf(0)) % S + S) % S; return d < 8.5 || d > S - 8.5; };
    for (let k = 0; k <= N; k++) { const z = Kf(k); for (let a = -6; a < WX - 6; a += 6) if (!nearX(a)) bx(2.6, 0.06, 0.32, '#F4F1E8', a, 0.03, z, 0, false); }
    for (let k = 0; k <= N - 1; k++) { const x = Kf(k); for (let a = -6; a < ZMAX - 6; a += 6) if (!nearX(a) && (!inRiver(a) || rv.bridges.includes(k))) bx(0.32, 0.06, 2.6, '#F4F1E8', x, 0.03, a, 0, false); }
    const lampPos = [];
    for (let a = 0; a <= N - 1; a++) for (let b = 0; b <= N; b++) {
      const X = Kf(a), Z = Kf(b);
      if (rv && (inRiver(Z - 9) && inRiver(Z + 9))) continue;
      for (let q = -4.2; q <= 4.3; q += 1.4) {
        if (b > 0 && !inRiver(Z - 7.6)) bx(0.75, 0.06, 2.4, '#F4F1E8', X + q, 0.035, Z - 7.6, 0, false);
        if (b < N && !inRiver(Z + 7.6)) bx(0.75, 0.06, 2.4, '#F4F1E8', X + q, 0.035, Z + 7.6, 0, false);
        if (a > 0) bx(2.4, 0.06, 0.75, '#F4F1E8', X - 7.6, 0.035, Z + q, 0, false);
        if (a < N - 1) bx(2.4, 0.06, 0.75, '#F4F1E8', X + 7.6, 0.035, Z + q, 0, false);
      }
      for (const [sx, sz, ok] of [[7.1, 7.1, a <= N - 2 && b <= N - 1], [-7.1, -7.1, a >= 1 && b >= 1]]) {
        if (!ok || inRiver(Z + sz)) continue; const px = X + sx, pz = Z + sz;
        // plus de poteaux de feux : les barrières suffisent
        lampPos.push([px - Math.sign(sx) * 0.5, pz - Math.sign(sz) * 0.5]);
      }
    }
    const lg = new THREE.SphereGeometry(0.34, 8, 6), m4 = new THREE.Matrix4();
    this.lampEW = new THREE.InstancedMesh(lg, basic('#38E54D'), lampPos.length); this.lampNS = new THREE.InstancedMesh(lg, basic('#FF3B3B'), lampPos.length);
    lampPos.forEach(([x, z], k) => { this.lampEW.setMatrixAt(k, m4.makeTranslation(x, 6.15, z)); this.lampNS.setMatrixAt(k, m4.makeTranslation(x, 5.3, z)); });
    // barrières jouets aux feux : baissées quand les voitures doivent s'arrêter (les piétons passent), levées sinon.
    // Une voiture qui fonce dedans la casse.
    const bars = [];
    for (let a = 0; a <= N - 1; a++) for (let b = 0; b <= N; b++) {
      const X = Kf(a), Z = Kf(b); if (rv && inRiver(Z) && !rv.bridges.includes(a)) continue;
      bars.push({ x: X - 10.2, z: Z, ax: 'ew', side: 1 }, { x: X + 10.2, z: Z, ax: 'ew', side: -1 }, { x: X, z: Z - 10.2, ax: 'ns', side: -1 }, { x: X, z: Z + 10.2, ax: 'ns', side: 1 });
    }
    const armGeo = (() => { const parts = []; for (let k = 0; k < 6; k++) { const g = new THREE.BoxGeometry(0.32, 0.32, 1.75).translate(0, 0, 0.3 + k * 1.75 + 0.875); const col = new THREE.Color(k % 2 ? '#FFFFFF' : '#FF3D57'), n = g.attributes.position.count, arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(arr, i * 3); g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); parts.push(g); } return mergeGeometries(parts); })();
    const arms = new THREE.InstancedMesh(armGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), bars.length);
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.36, 1.6, 8), toon('#FFD600'), bars.length);
    const q = new THREE.Matrix4();
    bars.forEach((B, k) => { B.px = B.ax === 'ew' ? B.x : B.x + B.side * 5.6; B.pz = B.ax === 'ew' ? B.z + B.side * 5.6 : B.z; B.ang = 0; B.broken = -99; posts.setMatrixAt(k, q.makeTranslation(B.px, 0.8, B.pz)); });
    arms.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.add(arms, posts);
    this.barriers = { list: bars, arms, posts };
    this.streetLamps();
    this.traffic();
    for (const c in batches) {
      const mat = c === 'glow' ? (TH.night || TH.dusk ? basic(TH.night ? '#FFE38A' : '#FFD9A0') : toon('#5E7387')) : toon(c);
      const m = new THREE.Mesh(mergeGeometries(batches[c]), mat); m.castShadow = c !== 'glow'; m.receiveShadow = true; G.add(m);
    }
    G.add(new THREE.Mesh(mergeGeometries(inks), INK));
    for (const name in kits) { const K = kit(name), L = kits[name], m = new THREE.InstancedMesh(K.geo, kitMaterial(), L.length); L.forEach((M, k) => m.setMatrixAt(k, M)); m.castShadow = m.receiveShadow = true; G.add(m); }
    batches = null; inks = null; kits = null;
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Group(); b.position.set(rr(WX + 20, WX + 64), -0.6, rr(10, ZMAX - 14)); b.rotation.y = rnd() * 6; G.add(b);
      dbox(9, 1.6, 3.4, '#FFFFFF', b, 0, 0.4, 0); dbox(9.2, 0.45, 3.6, pick(['#E63946', '#3A86FF', '#FFBE0B']), b, 0, 0.9, 0); dbox(3, 2, 2.6, '#1D3557', b, -1.5, 2.2, 0);
      const ph = rnd() * 6; anims.push((t) => { b.position.y = -0.6 + 0.3 * Math.sin(t * 1.1 + ph); b.rotation.z = 0.06 * Math.sin(t * 1.3 + ph); });
    }
    const cloudCol = A.weather === 'pluie' ? '#B9C0CC' : TH.night ? '#3A4266' : '#FFFFFF', nCloud = A.weather === 'clair' || A.weather === 'canicule' ? 6 : 16;
    for (let k = 0; k < nCloud; k++) {
      const c = new THREE.Group(); const n = 3 + Math.floor(rnd() * 3);
      for (let q = 0; q < n; q++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(rr(5, 9), 0), toon(cloudCol)); m.position.set(q * 7 - n * 3.5, rr(-1, 2), rr(-3, 3)); m.castShadow = true; c.add(m); }
      c.position.set(rr(-250, 550), rr(75, 95), rr(-200, 500)); c.userData.v = rr(3, 6); G.add(c); this.clouds.push(c);
    }
    this.makeCrowd();
    this.buildEvents();
    this.carMeshes.clear(); this.carFx = new Map(); this.pigeons = new Map();
    this.toolsGroup = new THREE.Group(); G.add(this.toolsGroup); this.toolKey = '';
    this.makeWeather();
  }

  // ---------- ambiance : ciel, lumière, brouillard ----------
  applyAmbiance(A) {
    const T0 = TIME[A.time], W = WEATHER[A.weather];
    const sky = new THREE.Color(T0.sky); if (W.mix) sky.lerp(new THREE.Color(W.to), TH.night ? W.mix * 0.35 : W.mix);
    this.SKY.copy(sky); this.scene.background = this.SKY; this.fog.color.copy(sky);
    this.sun.color.set(T0.sun); this.sun.intensity = T0.sunI * (W.dim || 1); this.sunOff = T0.off;
    this.hemi.color.set(T0.hemi); this.hemi.groundColor.set(T0.hemiG); this.hemi.intensity = T0.hemiI * (W.dim ? 0.85 + W.dim * 0.15 : 1);
    this.fogK = W.fog; this.weather = A.weather;
  }
  makeWeather() {
    if (this.precip) { this.scene.remove(this.precip); this.precip.geometry.dispose(); this.precip = null; }
    const w = this.weather;
    if (w === 'brouillard') {
      // nappes de brume qui dérivent au ras du sol : on voit que c'est du brouillard, pas un bug d'affichage
      const tex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
      for (let k = 0; k < 26; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat); const s = rr(40, 90); m.scale.set(s, 1, s * rr(0.5, 0.9)); const x0 = rr(-60, WX + 40), z0 = rr(-40, ZMAX + 40), y = rr(2.5, 6), v = rr(1.5, 3.5); m.position.set(x0, y, z0); G.add(m); anims.push((t) => { m.position.x = ((x0 + t * v + 80) % (WX + 160)) - 80; }); }
    } if (w !== 'pluie' && w !== 'neige') return;
    const n = w === 'pluie' ? 5000 : 3500, rain = w === 'pluie';
    const pos = new Float32Array(n * (rain ? 6 : 3)), seed = [];
    for (let i = 0; i < n; i++) seed.push([Math.random() * 220 - 110, Math.random() * 90, Math.random() * 220 - 110, Math.random()]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.precip = rain ? new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#C9DDF5', transparent: true, opacity: 0.55 }))
      : new THREE.Points(geo, new THREE.PointsMaterial({ color: '#FFFFFF', size: 0.55, transparent: true, opacity: 0.95 }));
    this.precip.frustumCulled = false; this.precip.userData = { seed, rain }; this.scene.add(this.precip);
  }
  updateWeather(t, focus) {
    const P = this.precip; if (!P) return;
    const a = P.geometry.attributes.position.array, { seed, rain } = P.userData;
    for (let i = 0; i < seed.length; i++) {
      const [sx, sy, sz, r] = seed[i];
      const y = ((sy - t * (rain ? 38 : 4.5) * (0.8 + r * 0.4)) % 90 + 90) % 90;
      const x = focus.x + sx + (rain ? -y * 0.12 : Math.sin(t * 0.8 + r * 20) * 1.5), z = focus.z + sz;
      if (rain) { a.set([x, y, z, x + 0.25, y + 1.6, z], i * 6); } else a.set([x, y, z], i * 3);
    }
    P.geometry.attributes.position.needsUpdate = true;
  }
  streetLamps() {
    // réverbères le long des trottoirs : leurs têtes s'allument et éclairent le sol le soir et la nuit
    const heads = [];
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < N; j++) {
      const t = this.city.type[i][j]; if (t === 'eau' || t === 'riviere') continue;
      for (const [x, z] of [[i * S + B / 2, j * S + 0.4], [i * S + B / 2, j * S + B - 0.4], [i * S + 0.4, j * S + B / 2], [i * S + B - 0.4, j * S + B / 2]]) {
        if (!kput('streetlight', x, 0.3, z, Math.abs(z - (j * S + B / 2)) > 5 ? (z < j * S + B / 2 ? Math.PI / 2 : -Math.PI / 2) : (x < i * S + B / 2 ? Math.PI : 0), 5.6 / kit('streetlight')?.size.y || 1)) cy(0.13, 0.16, 5, 6, '#2D2A4A', x, 2.5, z); heads.push([x, z]);
      }
    }
    const on = TH.night || TH.dusk;
    const hm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 8, 6), on ? basic('#FFE9A8') : toon('#E8E4D8'), heads.length);
    const m4 = new THREE.Matrix4(); heads.forEach(([x, z], k) => hm.setMatrixAt(k, m4.makeTranslation(x, 5.2, z))); G.add(hm);
    if (on) {
      const pool = new THREE.InstancedMesh(new THREE.CircleGeometry(3.6, 18).rotateX(-Math.PI / 2), basic('#FFD76A', { transparent: true, opacity: TH.night ? 0.16 : 0.07, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), heads.length);
      heads.forEach(([x, z], k) => pool.setMatrixAt(k, m4.makeTranslation(x, 0.36, z))); G.add(pool);
    }
  }
  river(rv, wcol) {
    const z0 = rv.j * S, zc = z0 + B / 2, w = WX + 14;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w + 900, B + 4), toon(wcol)); m.rotation.x = -Math.PI / 2; m.position.set((w + 900) / 2 - 914, -0.9, zc); G.add(m);
    for (const z of [z0 - 0.5, z0 + B + 0.5]) bx(w, 2.6, 1, '#9AA5B8', w / 2 - 14, -0.7, z, 0, true);
    for (const a of rv.bridges) {
      if (a >= N - 1 && false) continue;
      const x = Kf(a);
      bx(R + 1.5, 1.2, B + 2, '#B4A79A', x, -0.3, zc, 0, true); bx(R, 0.12, B + 2, '#4A4E69', x, 0.3, zc, 0, false);
      for (const sx of [R / 2 + 0.5, -R / 2 - 0.5]) { bx(0.5, 1.1, B + 2, '#E9E2D0', x + sx, 0.85, zc, 0, true); for (let q = z0; q <= z0 + B; q += 6.5) cy(0.3, 0.3, 1.6, 6, '#E9E2D0', x + sx, 1.1, q); }
      cy(1.4, 1.8, 2, 8, '#9AA5B8', x, -1.6, zc);
    }
    // péniche et canards
    const boat = new THREE.Group(); G.add(boat); dbox(14, 1.6, 4, '#2B2D42', boat, 0, 0, 0); dbox(6, 2, 3.2, pick(['#E63946', '#2A9D8F', '#FFBE0B']), boat, -2, 1.6, 0);
    for (let k = 0; k < 3; k++) dbox(1, 0.5, 1, '#3BB273', boat, 3 + k * 1.2, 1, 0);
    anims.push((t) => { const L = WX - 30, u = ((t * 2.2) % (2 * L) + 2 * L) % (2 * L), back = u > L; boat.position.set(-4 + (back ? 2 * L - u : u), -0.4 + Math.sin(t * 1.3) * 0.1, zc + (back ? -5 : 5)); boat.rotation.y = back ? Math.PI : 0; });
    for (let k = 0; k < 5; k++) {
      const d = new THREE.Group(); G.add(d); dbox(0.9, 0.5, 0.6, '#FFFFFF', d, 0, 0, 0); dbox(0.4, 0.4, 0.4, '#2BB673', d, 0.45, 0.4, 0); dbox(0.25, 0.1, 0.2, '#FF9F1C', d, 0.72, 0.35, 0);
      const ph = rnd() * 100, cx = rr(20, WX - 40); anims.push((t) => { d.position.set(cx + Math.sin(t * 0.2 + ph) * 12, -0.6, zc + Math.cos(t * 0.27 + ph) * 7); d.rotation.y = -t * 0.2 - ph; });
    }
  }

  centre(x0, z0) {
    const glass = ['#5DA9E9', '#7FD1C7', '#9AA7FF', '#4FC1E9', '#8EC5FF', '#B794F6'];
    const lay = pick([1, 2, 2, 4]); let lots;
    if (lay === 1) lots = [[x0 + 3, z0 + 3, 20, 20]];
    else if (lay === 2) lots = rnd() < 0.5 ? [[x0 + 3, z0 + 3, 9.6, 20], [x0 + 13.4, z0 + 3, 9.6, 20]] : [[x0 + 3, z0 + 3, 20, 9.6], [x0 + 3, z0 + 13.4, 20, 9.6]];
    else lots = [[x0 + 3, z0 + 3, 9.6, 9.6], [x0 + 13.4, z0 + 3, 9.6, 9.6], [x0 + 3, z0 + 13.4, 9.6, 9.6], [x0 + 13.4, z0 + 13.4, 9.6, 9.6]];
    if (kit('building_C')) {
      const tall = ['building_C', 'building_D', 'building_G', 'building_H'], low = ['building_A', 'building_B', 'building_E', 'building_F'];
      for (const [lx, lz, w, d] of lots) {
        const nx = Math.max(1, Math.round(w / 9.6)), nz = Math.max(1, Math.round(d / 9.6)), tw = w / nx, td = d / nz;
        for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
          const name = rnd() < 0.65 ? pick(tall) : pick(low), K = kit(name), s0 = Math.min(tw, td) * 0.92 / 2;
          kput(name, lx + tw * (a + 0.5), 0.3, lz + td * (b + 0.5), Math.floor(rnd() * 4) * Math.PI / 2, s0, s0 * rr(1.0, name.includes('C') || name.includes('D') || name.includes('G') || name.includes('H') ? 1.9 : 1.3), s0);
        }
      }
      return;
    }
    for (const [lx, lz, w, d] of lots) {
      const h = rr(16, 40) * (lay === 1 ? 1.15 : 1), c = pick(glass), tx = lx + w / 2, tz = lz + d / 2;
      bx(w - 0.8, h, d - 0.8, c, tx, 0.3 + h / 2, tz);
      for (let y = 2.8; y < h - 1; y += 3.1) { bx(w - 0.45, 0.5, d - 0.45, '#EAF7FF', tx, 0.3 + y, tz, 0, false); if (rnd() < (TH.night ? 0.75 : 1)) win(w - 0.6, 1.3, d - 0.6, tx, 0.3 + y + 1.3, tz); }
      if (rnd() < 0.5) { cy(0.15, 0.15, 6, 5, '#5B5F7A', tx, 0.3 + h + 3, tz, false); ic(0.5, '#FF5A5F', tx, 0.3 + h + 6.2, tz, false); }
      else bx(w - 3.5, 1.6, d - 3.5, '#C9CEE6', tx, 0.3 + h + 0.8, tz);
    }
  }
  residentiel(x0, z0, cx, cz, houses) {
    bx(B - 4, 0.25, B - 4, TH.grass, cx, 0.42, cz, 0, false);
    for (const [x, z] of this.city.resTrees) if (x > x0 && x < x0 + B && z > z0 && z < z0 + B) tree(x, z, 1.1);
    for (const h of houses) {
      const { hx: lx, hz: lz, w, d, h: hh, ry } = h;
      bx(w, hh, d, pick(['#FFE8A3', '#FFC2B4', '#BDE0FE', '#CDB4DB', '#FFFFFF', '#B9FBC0', '#FFD6A5']), lx, 0.55 + hh / 2, lz, ry);
      roof(w + 0.9, d + 0.9, roofCol(pick(['#E4572E', '#B5523B', '#6B4F9E', '#3F88C5', '#2A9D8F'])), lx, 0.55 + hh, lz, ry);
      const [dx, dz] = rot(0, d / 2 + 0.06, ry); bx(1, 1.9, 0.15, '#7A4E2D', lx + dx, 1.5, lz + dz, ry, false);
      for (const sx of [-w / 3, w / 3]) { const [wx, wz] = rot(sx, d / 2 + 0.07, ry); win(1.1, 1, 0.1, lx + wx, 0.55 + hh * 0.62, lz + wz, ry); }
      // allée jusqu'au trottoir et boîte aux lettres : c'est ici qu'on entre se cacher
      const px = (lx + dx + h.x) / 2; bx(Math.abs(h.x - (lx + dx)), 0.08, 1.3, '#D9CBB5', px, 0.56, lz, 0, false);
      bx(0.5, 0.5, 0.4, pick(['#E63946', '#3A86FF', '#FFD23F']), h.x + (h.x < lx ? 1.1 : -1.1), 1.4, lz + 1.2); cy(0.07, 0.07, 1.1, 4, '#3D3A55', h.x + (h.x < lx ? 1.1 : -1.1), 0.85, lz + 1.2, false);
      if (rnd() < 0.6) { const [ex, ez] = rot(w / 4, 0, ry); bx(0.8, 2, 0.8, '#8D6E63', lx + ex, 0.55 + hh + 1.4, lz + ez); }
      if (rnd() < 0.4) tree(lx + (lx - x0 > B / 2 ? -4 : 4), lz + (rnd() < 0.5 ? 4 : -4), 0.7);
    }
  }
  vieux(x0, z0) {
    const cols = ['#FF8C61', '#FFD166', '#EF476F', '#06D6A0', '#F78FB3', '#7B9EFF', '#FFB4A2', '#9B5DE5'], awn = ['#E63946', '#2A9D8F', '#F4A261', '#3D5A80'];
    for (const side of [0, 1]) {
      let x = x0 + 3; const zc = side ? z0 + B - 6 : z0 + 6, az = side ? z0 + B - 2.3 : z0 + 2.3;
      while (x < x0 + B - 5) { const w = Math.min(rr(3.6, 5.4), x0 + B - 3 - x); const h = rr(6, 12.5);
        bx(w - 0.15, h, 6, pick(cols), x + w / 2, 0.3 + h / 2, zc); bx(w + 0.05, 0.5, 6.4, '#5C4B51', x + w / 2, 0.3 + h + 0.25, zc, 0, false);
        bx(w - 0.6, 0.25, 1.5, pick(awn), x + w / 2, 4.0, az); for (let y = 5.6; y < h - 0.5; y += 2.6) win(Math.min(1.4, w - 1.6), 1.2, 6.15, x + w / 2, 0.3 + y, zc); x += w; }
    }
    for (const side of [0, 1]) {
      let z = z0 + 9; const xc = side ? x0 + B - 6 : x0 + 6, ax = side ? x0 + B - 2.3 : x0 + 2.3;
      while (z < z0 + B - 11) { const d = Math.min(rr(3.6, 4.5), z0 + B - 9 - z); const h = rr(6, 11);
        bx(6, h, d - 0.15, pick(cols), xc, 0.3 + h / 2, z + d / 2); bx(6.4, 0.5, d + 0.05, '#5C4B51', xc, 0.3 + h + 0.25, z + d / 2, 0, false);
        bx(1.5, 0.25, d - 0.6, pick(awn), ax, 4.0, z + d / 2); for (let y = 5.6; y < h - 0.5; y += 2.6) win(6.15, 1.2, Math.min(1.4, d - 1.6), xc, 0.3 + y, z + d / 2); z += d; }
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
    bx(B - 4, 0.25, B - 4, TH.lawn, cx, 0.42, cz, 0, false);
    bx(B - 4, 0.27, 2.4, '#E9D8A6', cx, 0.44, cz, 0, false); bx(2.4, 0.27, B - 4, '#E9D8A6', cx, 0.44, cz, 0, false);
    const q = Math.floor(rnd() * 4);
    for (let k = 0; k < 4; k++) {
      const qx = x0 + (k % 2 ? 19 : 7), qz = z0 + (k < 2 ? 7 : 19);
      if (k === q) { cy(4, 4, 0.3, 14, this.city.ambiance.season === 'hiver' ? '#DDF3FF' : '#5FC9F8', qx, 0.5, qz); }
      else { tree(qx - 2, qz - 1.5, rr(0.8, 1.1)); tree(qx + 2.2, qz + 2, rr(0.7, 1)); if (rnd() < 0.6) bx(2.4, 0.5, 0.8, '#8D6E63', qx + 2, 0.8, qz - 3); }
    }
  }
  banque(x0, z0, cx, cz) {
    bx(21, 0.8, 21, '#E7E2D5', cx, 0.7, cz); bx(17, 8, 13, '#F6E7C1', cx, 5.1, cz - 2);
    for (let k = 0; k < 6; k++) cy(0.6, 0.6, 7, 8, '#FFFFFF', cx - 7 + k * 2.8, 4.6, cz + 6.5);
    bx(18, 1.1, 16, '#E9B949', cx, 9.6, cz); roof(18, 16, roofCol('#E9B949'), cx, 10.15, cz, 0);
  }
  commissariat(x0, z0, cx, cz) {
    bx(18, 7, 13, '#3D5A98', cx, 3.8, cz - 2); bx(18.3, 1.2, 13.3, '#FFFFFF', cx, 5.6, cz - 2, 0, false); bx(18.4, 0.6, 13.4, '#22335C', cx, 7.6, cz - 2, 0, false);
    const g = new THREE.Group(); g.position.set(cx, 8.6, cz - 2); G.add(g);
    const a = dmesh(new THREE.IcosahedronGeometry(0.8, 0), null, basic('#FF3B3B'), g, -1.2, 0, 0), b = dmesh(new THREE.IcosahedronGeometry(0.8, 0), null, basic('#3B82F6'), g, 1.2, 0, 0);
    anims.push((t) => { const on = Math.floor(t * 3) % 2; a.visible = !!on; b.visible = !on; });
    const p = carModel('sedan', '#F4F1E8', { police: true }); p.position.set(cx - 4, 0.3, cz + 8.3); G.add(p);
  }
  fete(x0, z0, cx, cz) {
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

  // ---------- nouveaux lieux ----------
  mairie(x0, z0, cx, cz) {
    bx(B - 4, 0.25, B - 4, TH.lawn, cx, 0.42, cz, 0, false);
    bx(20, 9, 11, '#F6EEDC', cx, 4.8, cz - 3); bx(20.6, 0.8, 11.6, '#C9B48A', cx, 9.6, cz - 3, 0, false); roof(20, 11, roofCol('#3D5A80'), cx, 10, cz - 3, 0);
    for (let k = 0; k < 5; k++) cy(0.45, 0.45, 6, 8, '#FFFFFF', cx - 6 + k * 3, 3.6, cz + 2.8);
    bx(4, 7, 4, '#F6EEDC', cx, 15, cz - 3); put(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 16).rotateX(Math.PI / 2), '#FFFFFF', mx(cx, 16, cz - 0.95), null);
    const hand = new THREE.Group(); hand.position.set(cx, 16, cz - 0.8); G.add(hand); dbox(0.2, 1.1, 0.1, '#241b3a', hand, 0, 0.5, 0); anims.push((t) => { hand.rotation.z = -t * 0.5; });
    roof(4.4, 4.4, roofCol('#3D5A80'), cx, 18.5, cz - 3, 0);
    for (let k = 0; k < 3; k++) bx(9 - k * 1.5, 0.4, 1.3, '#D9CBB5', cx, 0.5 + k * 0.4, cz + 4.6 + k * 0.9 - 1.8, 0, false);
    cy(0.1, 0.1, 8, 4, '#5C5880', cx + 9, 4.3, cz + 6, false);
    const flag = new THREE.Group(); flag.position.set(cx + 9, 7.5, cz + 6); G.add(flag);
    ['#1D4ED8', '#FFFFFF', '#E63946'].forEach((c, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.08), toon(c)); m.position.set(0.45 + k * 0.9, 0, 0); flag.add(m); });
    anims.push((t) => { flag.rotation.y = Math.sin(t * 3) * 0.25; });
  }
  hopital(x0, z0, cx, cz) {
    bx(18, 12, 12, '#F4F8FB', cx - 1, 6.3, cz - 2); bx(8, 7, 8, '#E3EEF6', cx + 6, 3.8, cz + 6);
    for (let y = 2.5; y < 11; y += 3) win(18.1, 1.2, 12.1, cx - 1, 0.3 + y, cz - 2);
    bx(4.6, 1.4, 0.4, '#E63946', cx - 1, 9, cz + 4.2, 0, false); bx(1.4, 4.6, 0.4, '#E63946', cx - 1, 9, cz + 4.2, 0, false);
    cy(4, 4, 0.2, 20, '#5C677D', cx - 1, 12.4, cz - 2, false); bx(0.5, 3, 0.1, '#FFFFFF', cx - 2, 12.55, cz - 2, 0, false); bx(0.5, 3, 0.1, '#FFFFFF', cx, 12.55, cz - 2, 0, false); bx(2, 0.5, 0.1, '#FFFFFF', cx - 1, 12.56, cz - 2, 0, false);
    const amb = carModel('van', '#FFFFFF'); amb.position.set(cx - 7, 0.3, cz + 8.5); G.add(amb); dbox(5.22, 0.4, 2.32, '#E63946', amb, 0, 1.3, 0);
    const sir = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 1.4), basic('#3B82F6')); sir.position.set(1, 3.2, 0); amb.add(sir); anims.push((t) => { sir.visible = Math.floor(t * 3) % 2 === 0; });
  }
  gare(x0, z0, cx, cz) {
    bx(B - 2, 0.5, B - 6, '#C9B9A6', cx, 0.4, cz);
    const hall = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 22, 16, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), basic('#9FD4F5', { transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
    hall.rotation.y = Math.PI / 2; hall.position.set(cx, 4, cz); G.add(hall);
    for (const x of [cx - 10, cx - 3, cx + 4, cx + 10]) { const a = new THREE.Mesh(new THREE.TorusGeometry(8, 0.35, 6, 16, Math.PI), toon('#5C5880')); a.position.set(x, 4, cz); a.rotation.y = Math.PI / 2; G.add(a); }
    bx(24, 7, 3, '#E9C46A', cx, 3.8, cz + 9.5); win(20, 2, 3.1, cx, 4, cz + 9.5);
    put(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 16).rotateX(Math.PI / 2), '#FFFFFF', mx(cx, 9, cz + 11.1), null); bx(26, 0.25, 0.25, '#8D6E63', cx, 0.6, cz - 3, 0, false); bx(26, 0.25, 0.25, '#8D6E63', cx, 0.6, cz - 1.4, 0, false);
    const train = new THREE.Group(); G.add(train);
    for (let k = 0; k < 3; k++) { dbox(7, 2.8, 2.6, k === 0 ? '#E63946' : '#F4F1E8', train, k * 7.4, 1.9, 0); dbox(6.4, 0.9, 2.66, '#BDE7FF', train, k * 7.4, 2.4, 0); }
    anims.push((t) => { const u = (t * 0.05) % 1, x = u < 0.4 ? -40 + u / 0.4 * 46 : u < 0.6 ? 6 : 6 + (u - 0.6) / 0.4 * 60; train.position.set(x0 + x - 10, 0.3, cz - 2.2); train.visible = x > -16 && x < 30; });
  }
  commercial(x0, z0, cx, cz) {
    bx(B - 2, 0.3, B - 2, '#8E93A8', cx, 0.35, cz, 0, false);
    bx(22, 7, 13, '#F4F1E8', cx, 3.8, cz - 5); for (const [k, c] of ['#E63946', '#FFD23F', '#3A86FF'].entries()) bx(22.1, 1, 0.3, c, cx, 5.5 + k * 1.1, cz + 1.6, 0, false);
    win(14, 3, 0.2, cx, 2, cz + 1.6); bx(10, 2.4, 0.6, '#241b3a', cx, 9, cz + 1); 
    for (let x = x0 + 3; x < x0 + B - 3; x += 3.2) for (const z of [cz + 5.5, cz + 10.5]) { bx(0.12, 0.05, 4, '#FFFFFF', x, 0.52, z, 0, false); if (rnd() < 0.3) { const c = carModel(pick(['compact']), pick(['#FF5A5F', '#3A86FF', '#FFD23F', '#F4F1E8', '#3DDC97'])); c.rotation.y = Math.PI / 2; c.position.set(x + 1.6, 0.35, z); G.add(c); } }
    for (let k = 0; k < 6; k++) bx(0.9, 0.9, 1.4, '#C0C7D6', cx - 9 + k * 1, 1.1, cz + 3.2);
  }
  cinema(x0, z0, cx, cz) {
    bx(20, 11, 16, '#3D2C5E', cx, 5.8, cz - 3); bx(20.4, 0.8, 16.4, '#241b3a', cx, 11.6, cz - 3, 0, false);
    bx(16, 3, 2, '#FFD23F', cx, 7, cz + 5.6); bx(14, 1.4, 2.1, '#241b3a', cx, 7, cz + 5.6, 0, false);
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 6, 4), basic('#FFF7AE'), 28), m4 = new THREE.Matrix4();
    for (let k = 0; k < 28; k++) bulbs.setMatrixAt(k, m4.makeTranslation(cx - 7.8 + (k % 14) * 1.2, k < 14 ? 8.6 : 5.4, cz + 6.7)); G.add(bulbs);
    anims.push((t) => { bulbs.material.color.set(Math.floor(t * 4) % 2 ? '#FFF7AE' : '#FF9F1C'); });
    for (const [k, c] of ['#E63946', '#3A86FF', '#3DDC97'].entries()) { bx(3, 4.2, 0.3, '#FFFFFF', cx - 6 + k * 6, 2.6, cz + 5.1); bx(2.5, 3.6, 0.32, c, cx - 6 + k * 6, 2.6, cz + 5.1, 0, false); }
    cy(0.3, 0.3, 0.3, 8, '#E63946', cx, 0.45, cz + 9); bx(9, 0.06, 2, '#C1121F', cx, 0.5, cz + 8, 0, false);
  }
  zoo(x0, z0, cx, cz) {
    bx(B - 4, 0.25, B - 4, TH.lawn, cx, 0.42, cz, 0, false);
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const ex = x0 + 3 + a * 10.5, ez = z0 + 3 + b * 10.5; for (const [w, d, x, z] of [[9.5, 0.3, ex + 4.75, ez], [9.5, 0.3, ex + 4.75, ez + 9.5], [0.3, 9.5, ex, ez + 4.75], [0.3, 9.5, ex + 9.5, ez + 4.75]]) bx(w, 1, d, '#8D6E63', x, 1, z, 0, false); }
    const gir = new THREE.Group(); gir.position.set(x0 + 7.5, 0.5, z0 + 7.5); G.add(gir);
    for (const [x, z] of [[0.6, 0.4], [-0.6, 0.4], [0.6, -0.4], [-0.6, -0.4]]) dbox(0.3, 2.4, 0.3, '#F4B942', gir, x, 1.2, z);
    dbox(2, 1.2, 1.1, '#F4B942', gir, 0, 2.9, 0); const neck = new THREE.Group(); neck.position.set(0.8, 3.2, 0); gir.add(neck); dbox(0.45, 3.2, 0.45, '#F4B942', neck, 0, 1.6, 0); dbox(1, 0.6, 0.55, '#F4B942', neck, 0.3, 3.3, 0);
    anims.push((t) => { neck.rotation.z = -0.2 + Math.sin(t * 0.9) * 0.25; gir.position.x = x0 + 7.5 + Math.sin(t * 0.2) * 2; });
    const ele = new THREE.Group(); ele.position.set(x0 + 18, 0.5, z0 + 7.5); G.add(ele);
    dbox(3.2, 2.2, 2, '#9EA3B0', ele, 0, 2.2, 0); for (const [x, z] of [[1, 0.6], [-1, 0.6], [1, -0.6], [-1, -0.6]]) dbox(0.6, 1.2, 0.6, '#9EA3B0', ele, x, 0.6, z);
    dbox(1.3, 1.3, 1.4, '#9EA3B0', ele, 2, 2.6, 0); const trunk = new THREE.Group(); trunk.position.set(2.6, 2.2, 0); ele.add(trunk); dbox(0.4, 1.6, 0.4, '#9EA3B0', trunk, 0, -0.8, 0);
    anims.push((t) => { trunk.rotation.z = Math.sin(t * 1.4) * 0.5; ele.rotation.y = Math.sin(t * 0.15) * 0.8; });
    cy(4, 4, 0.2, 16, '#5FC9F8', x0 + 8, 0.55, z0 + 18.5);
    for (let k = 0; k < 5; k++) { const p = new THREE.Group(); G.add(p); dbox(0.5, 0.8, 0.4, '#1B1B1B', p, 0, 0.4, 0); dbox(0.4, 0.6, 0.42, '#FFFFFF', p, 0.06, 0.4, 0); const ph = k * 1.3; anims.push((t) => { p.position.set(x0 + 5 + k * 1.4, 0.55 + Math.abs(Math.sin(t * 4 + ph)) * 0.3, z0 + 21.5); }); }
    for (let k = 0; k < 3; k++) tree(x0 + 15 + k * 3, z0 + 16 + (k % 2) * 4, 0.9);
  }
  piscine(x0, z0, cx, cz) {
    bx(B - 3, 0.35, B - 3, '#F1E3C8', cx, 0.45, cz, 0, false);
    const cold = this.city.ambiance.season === 'hiver';
    bx(18, 0.2, 10, cold ? '#DDF3FF' : '#4FC3F7', cx, 0.62, cz - 2, 0, false); for (let k = 1; k < 4; k++) bx(18, 0.05, 0.15, '#FFFFFF', cx, 0.73, cz - 7 + k * 2.5, 0, false);
    bx(0.6, 2.6, 0.6, '#FFFFFF', cx - 9.5, 1.6, cz - 2); bx(3, 0.2, 0.7, '#3A86FF', cx - 8.2, 2.9, cz - 2);
    for (let k = 0; k < 4; k++) { const u = cx - 7 + k * 4.5; cy(0.06, 0.06, 2.8, 4, '#EEE', u, 1.9, cz + 7, false); cy(0.1, 1.8, 0.6, 8, pick(['#E63946', '#FFD23F', '#3A86FF', '#F15BB5']), u, 3.3, cz + 7); bx(1, 0.2, 2.2, '#FFFFFF', u + 1.4, 0.75, cz + 8); }
    if (!cold) for (let k = 0; k < 6; k++) { const h = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), toon(pick(['#F5C6A0', '#C68642', '#8D5524']))); G.add(h); const ph = rnd() * 10, sx = rr(-7, 7), sz = rr(-5.5, 1.5);
      anims.push((t) => { h.position.set(cx + sx + Math.sin(t * 0.4 + ph) * 3, 0.85 + Math.sin(t * 3 + ph) * 0.08, cz + sz + Math.cos(t * 0.3 + ph) * 1.5); }); }
  }
  halle(x0, z0, cx, cz) {
    bx(B - 3, 0.3, B - 3, '#E3D3B8', cx, 0.4, cz, 0, false);
    for (const x of [cx - 10, cx - 3.3, cx + 3.3, cx + 10]) for (const z of [cz - 9, cz, cz + 9]) cy(0.35, 0.35, 7, 8, '#4F6D7A', x, 3.8, z);
    bx(22, 0.6, 20, '#4F6D7A', cx, 7.5, cz); roof(22, 20, roofCol('#2A9D8F'), cx, 7.8, cz, Math.PI / 2);
    const prod = ['#E63946', '#FF9F1C', '#3BB273', '#FFD23F', '#9B5DE5'];
    for (let k = 0; k < 6; k++) { const sx = cx - 7 + (k % 3) * 7, sz = cz - 4.5 + Math.floor(k / 3) * 9; bx(4.5, 1, 2, '#8D6E63', sx, 1, sz); for (let q = 0; q < 4; q++) ic(0.4, pick(prod), sx - 1.6 + q * 1.05, 1.75, sz, false); bx(4.6, 0.2, 2.4, pick(['#E63946', '#2A9D8F', '#F4A261']), sx, 3.2, sz, 0, false); }
  }
  chantier(x0, z0, cx, cz) {
    bx(B - 3, 0.3, B - 3, '#C9A66B', cx, 0.4, cz, 0, false);
    for (let x = x0 + 2; x < x0 + B - 1; x += 2.2) for (const z of [z0 + 1.6, z0 + B - 1.6]) bx(1.9, 1.1, 0.25, rnd() < 0.5 ? '#FF9F1C' : '#FFFFFF', x, 0.95, z, 0, false);
    for (let fl = 0; fl < 3; fl++) { bx(12, 0.4, 10, '#B0B7C3', cx - 3, 3.5 + fl * 3.4, cz - 2); for (const [a, b] of [[-5.5, -4.5], [5.5, -4.5], [-5.5, 4.5], [5.5, 4.5]]) bx(0.5, 3.2, 0.5, '#8E9AAF', cx - 3 + a, 1.9 + fl * 3.4, cz - 2 + b); }
    bx(1, 22, 1, '#FFC300', cx + 8, 11.3, cz + 6);
    const arm = new THREE.Group(); arm.position.set(cx + 8, 22.5, cz + 6); G.add(arm); dbox(18, 0.8, 0.8, '#FFC300', arm, -5, 0, 0); dbox(2.5, 1.6, 1.6, '#5C5880', arm, 3, -0.2, 0);
    const hook = new THREE.Group(); hook.position.set(-12, 0, 0); arm.add(hook); dmesh(new THREE.CylinderGeometry(0.05, 0.05, 8, 4), null, '#241b3a', hook, 0, -4, 0); dbox(3, 0.5, 0.5, '#8E9AAF', hook, 0, -8.2, 0);
    anims.push((t) => { arm.rotation.y = Math.sin(t * 0.18) * 1.6; hook.position.y = Math.sin(t * 0.5) * 2; });
    const mix = new THREE.Group(); mix.position.set(cx + 4, 0.5, cz - 8); G.add(mix); const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 2.4, 8), toon('#FF9F1C')); drum.rotation.z = 1.2; drum.position.y = 1.6; mix.add(drum); anims.push((t) => { drum.rotation.y = t * 2; });
    for (let k = 0; k < 3; k++) put(new THREE.ConeGeometry(1.6, 1.6, 7), '#E9C46A', mx(x0 + 4 + k * 3, 1.2, z0 + B - 5), null);
  }
  cimetiere(x0, z0, cx, cz) {
    bx(B - 4, 0.25, B - 4, TH.lawn, cx, 0.42, cz, 0, false);
    for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) { const x = x0 + 5 + a * 4, z = z0 + 5 + b * 4.6; if (a === 2 && b < 2) continue; bx(1.1, rr(1.1, 1.8), 0.35, pick(['#9EA3B0', '#B8BCC6', '#7E8494']), x, 1.2, z); }
    bx(5, 4.5, 5, '#C9C2B5', cx, 2.6, z0 + 7); roof(5.4, 5.4, roofCol('#5C4B51'), cx, 4.85, z0 + 7, 0); bx(0.3, 1.6, 0.3, '#5C4B51', cx, 8, z0 + 7); bx(1, 0.3, 0.3, '#5C4B51', cx, 8.3, z0 + 7);
    for (const [x, z] of [[x0 + 3, z0 + 3], [x0 + B - 3, z0 + 3], [x0 + 3, z0 + B - 3], [x0 + B - 3, z0 + B - 3]]) { cy(0.25, 0.3, 1.2, 6, '#8B5E3C', x, 0.9, z); put(new THREE.ConeGeometry(1, 5, 7), '#24603F', mx(x, 4, z), new THREE.ConeGeometry(1.15, 5.3, 7)); }
    if (TH.night) { const ghost = new THREE.Mesh(new THREE.CapsuleGeometry(0.6, 1, 4, 8), basic('#E8F4FF', { transparent: true, opacity: 0.5 })); G.add(ghost); anims.push((t) => { ghost.position.set(cx + Math.sin(t * 0.3) * 8, 2.5 + Math.sin(t * 1.7) * 0.5, cz + Math.cos(t * 0.4) * 6); }); }
  }
  universite(x0, z0, cx, cz) {
    bx(B - 4, 0.25, B - 4, TH.lawn, cx, 0.42, cz, 0, false);
    bx(22, 8, 7, '#B5523B', cx, 4.4, z0 + 5.5); for (let y = 2; y < 8; y += 2.6) win(20, 1.2, 7.1, cx, 0.3 + y, z0 + 5.5);
    roof(22, 7, roofCol('#3D405B'), cx, 8.4, z0 + 5.5, 0);
    bx(4, 14, 4, '#B5523B', cx, 7.3, z0 + 5.5); roof(4.4, 4.4, roofCol('#3D405B'), cx, 14.3, z0 + 5.5, 0); put(new THREE.CylinderGeometry(1.2, 1.2, 0.3, 14).rotateX(Math.PI / 2), '#FFFFFF', mx(cx, 12, z0 + 7.6), null);
    bx(1.6, 1.2, 1.6, '#B8BCC6', cx, 1, cz + 4); bx(0.8, 2.2, 0.8, '#B8BCC6', cx, 2.8, cz + 4); bx(1.8, 0.4, 0.4, '#B8BCC6', cx, 3.5, cz + 4);
    for (let k = 0; k < 4; k++) tree(x0 + 4 + k * 6, z0 + B - 4, 0.9);
    for (let k = 0; k < 3; k++) bx(2.4, 0.5, 0.8, '#8D6E63', x0 + 7 + k * 6, 0.8, cz + 7);
  }
  foodTruck(tr) {
    const g = carModel('van', pick(['#FF9F1C', '#3DDC97', '#F15BB5', '#FFD23F', '#3A86FF'])); g.position.set(tr.x, 0.3, tr.z); g.rotation.y = 0; G.add(g);
    dbox(4, 0.15, 1.6, pick(['#E63946', '#2A9D8F', '#FFFFFF']), g, 0, 3.2, 1.9).rotation.x = 0.35;
    dbox(2.2, 1, 0.12, '#241b3a', g, 0, 2.4, 1.2);
    dbox(1.6, 0.8, 0.12, '#FFFFFF', g, 0, 4.0, 0); 
  }

  // ---------- décors des événements (n'apparaissent que pendant l'événement) ----------
  buildEvents() {
    for (const e of this.city.events) {
      const g = new THREE.Group(); g.visible = false; G.add(g); const P = { e, g, upd: null };
      if (e.kind === 'mariage') {
        for (const s of [-2.2, 2.2]) dbox(0.4, 4, 0.4, '#FFFFFF', g, e.x + s, 2.3, e.z + 4);
        const arch = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.35, 6, 14, Math.PI), toon('#F7A8C8')); arch.position.set(e.x, 4.3, e.z + 4); g.add(arch);
        for (let k = 0; k < 7; k++) dmesh(new THREE.IcosahedronGeometry(0.35, 0), null, pick(['#FFFFFF', '#F15BB5', '#FFD23F']), g, e.x - 2.2 + k * 0.73, 4.3 + Math.sin(k / 6 * Math.PI) * 2.2, e.z + 4);
        const carpet = new THREE.Mesh(new THREE.BoxGeometry(2, 0.06, 9), toon('#C1121F')); carpet.position.set(e.x, 0.36, e.z + 2); g.add(carpet);
        const car = carModel('sedan', '#FFFFFF'); car.position.set(e.x + 9, 0.3, e.z + 8); g.add(car);
        P.upd = (t) => { if (Math.random() < 0.3) this.confetti(e.x + rr(-3, 3), e.z + 4, 1); };
      } else if (e.kind === 'tournage' || e.kind === 'braderie') {
        if (e.kind === 'tournage') {
          const cam = new THREE.Group(); cam.position.set(e.x - 3, 0.3, e.z - 4); g.add(cam);
          for (const a of [0, 2.1, 4.2]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 4), toon('#241b3a')); l.position.set(Math.cos(a) * 0.5, 1.1, Math.sin(a) * 0.5); l.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25); cam.add(l); }
          dbox(1.2, 0.8, 0.7, '#241b3a', cam, 0, 2.5, 0); dmesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 8), null, '#241b3a', cam, 0.8, 2.5, 0).rotation.z = Math.PI / 2;
          for (const s of [-1, 1]) { const sp = new THREE.Group(); sp.position.set(e.x + s * 6, 0.3, e.z - 4.5); g.add(sp); dmesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 4), null, '#241b3a', sp, 0, 2, 0); dmesh(new THREE.CylinderGeometry(0.6, 0.4, 0.9, 8), null, basic('#FFF7AE'), sp, 0, 4.2, 0);
            const beam = new THREE.Mesh(new THREE.ConeGeometry(3, 6, 12, 1, true), basic('#FFF7AE', { transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide })); beam.position.set(-s * 1.5, 2.2, 1.5); beam.rotation.z = s * 0.9; sp.add(beam); }
          dbox(0.9, 0.1, 0.9, '#C1121F', g, e.x + 3, 1.1, e.z - 5); dbox(0.9, 0.9, 0.1, '#C1121F', g, e.x + 3, 1.6, e.z - 5.4);
          const clap = new THREE.Group(); clap.position.set(e.x + 3, 2.6, e.z - 5); g.add(clap); dbox(0.7, 0.5, 0.05, '#1B1B1B', clap, 0, 0, 0);
          P.upd = (t) => { clap.rotation.z = Math.floor(t * 0.5) % 4 === 0 ? 0.6 : 0; };
        } else for (let k = 0; k < 5; k++) { const x = e.x - 10 + k * 5; dbox(3.4, 0.9, 1.4, '#8D6E63', g, x, 0.75, e.z + 2.6); dbox(3.6, 0.15, 1.8, pick(['#E63946', '#2A9D8F', '#F4A261', '#3A86FF']), g, x, 2.7, e.z + 2.6); for (let q = 0; q < 3; q++) dbox(0.6, 0.5, 0.5, pick(['#FFD23F', '#9B5DE5', '#FFFFFF', '#3DDC97']), g, x - 1 + q, 1.45, e.z + 2.6); }
      } else if (e.kind === 'accident' || e.kind === 'livraison') {
        if (e.kind === 'accident') {
          const a = carModel('sedan', '#3A86FF'), b = carModel('compact', '#FFD23F'); a.position.set(e.x - 2, 0.3, e.z + 1); a.rotation.y = 0.6; b.position.set(e.x + 1.5, 0.3, e.z - 0.5); b.rotation.y = 2.2; b.rotation.z = 0.15; g.add(a, b);
          const tow = carModel('truck', '#FF9F1C'); tow.position.set(e.x + 9, 0.3, e.z + 2.6); g.add(tow);
          for (let k = 0; k < 6; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 6), toon('#FF6B1C')); c.position.set(e.x - 6 + k * 2.4, 0.75, e.z + 5); g.add(c); }
          P.upd = (t) => { if (Math.random() < 0.15) this.smoke(e.x, e.z, 1); };
        } else {
          const tr = carModel('truck', pick(['#E63946', '#3A86FF'])); const ax = e.axis === 'x'; tr.position.set(e.x + (ax ? 6 : 2.6), 0.3, e.z + (ax ? 2.6 : 6)); tr.rotation.y = ax ? 0 : -Math.PI / 2; g.add(tr);
          for (let k = 0; k < 6; k++) dbox(rr(1, 2.2), rr(0.8, 1.6), rr(1, 1.8), pick(['#C69C6D', '#B5835A', '#FFFFFF']), g, e.x + (ax ? 1 + k * 1.1 : 4.6) + rr(-0.3, 0.3), 0.8 + (k % 2) * 1.2, e.z + (ax ? 4.6 : 1 + k * 1.1));
          dbox(3, 1.2, 1.4, '#9B5DE5', g, e.x + (ax ? 6 : 5.5), 1, e.z + (ax ? 5.5 : 6));
        }
      } else if (e.kind === 'concert') {
        dbox(12, 1.4, 6, '#3D3A55', g, e.x, 1, e.z); for (const s of [-1, 1]) { dbox(0.4, 7, 0.4, '#241b3a', g, e.x + s * 5.8, 4.4, e.z - 2.6); dbox(1.8, 3, 1.6, '#1B1B1B', g, e.x + s * 7.4, 2, e.z + 1.5); }
        dbox(12.4, 0.5, 0.5, '#241b3a', g, e.x, 7.9, e.z - 2.6);
        const beams = []; for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.ConeGeometry(2, 10, 10, 1, true), basic(['#F15BB5', '#3A86FF', '#FFD23F', '#3DDC97'][k], { transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide })); b.position.set(e.x - 4.5 + k * 3, 3, e.z - 1); g.add(b); beams.push(b); }
        const band = []; for (let k = 0; k < 3; k++) { const m = new THREE.Group(); m.position.set(e.x - 3 + k * 3, 1.7, e.z - 0.5); g.add(m); dbox(0.9, 1.6, 0.6, pick(['#E63946', '#9B5DE5', '#FFD23F']), m, 0, 0.8, 0); dmesh(new THREE.IcosahedronGeometry(0.45, 1), null, '#F5C6A0', m, 0, 2, 0); band.push(m); }
        P.upd = (t) => { beams.forEach((b, k) => { b.rotation.z = Math.sin(t * 1.5 + k) * 0.6; b.rotation.x = Math.cos(t * 1.2 + k) * 0.3; }); band.forEach((m, k) => { m.position.y = 1.7 + Math.abs(Math.sin(t * 6 + k)) * 0.4; }); };
      } else if (e.kind === 'parade') {
        const fl = new THREE.Group(); g.add(fl); dbox(6, 1.2, 3, '#F15BB5', fl, 0, 1, 0); dbox(3, 2.5, 2.4, '#FFD23F', fl, -0.5, 2.9, 0);
        const bal = dmesh(new THREE.IcosahedronGeometry(1.6, 1), new THREE.IcosahedronGeometry(1.8, 1), '#3DDC97', fl, 0.5, 7.2, 0); dmesh(new THREE.CylinderGeometry(0.04, 0.04, 3, 4), null, '#241b3a', fl, 0.5, 5, 0);
        P.upd = (t) => { const q = rectPos(e.rect, e.s0 + 1.1 * t, 1); fl.position.set(q.x, 0.3, q.z); fl.rotation.y = q.yaw; bal.position.y = 7.2 + Math.sin(t * 2) * 0.3; if (Math.random() < 0.5) this.confetti(q.x, q.z, 1); };
      } else continue;
      this.eventProps.push(P);
    }
  }
  updateEvents(t) {
    this.blockers = [];
    for (const P of this.eventProps) { const on = t >= P.e.start && t < P.e.end; P.g.visible = on; if (on && P.upd) P.upd(t); if (on && (P.e.kind === 'accident' || P.e.kind === 'livraison')) this.blockers.push(P.e); }
  }

  // ---------- campagne ----------
  scenery() {
    const TS = rnd() * 10;
    const noise2 = (x, z, s) => ((Math.sin(x + s) * Math.sin(z * 1.3 + s * 1.7) + 0.5 * Math.sin(x * 2.1 + z * 0.7 + s * 2.3) + 0.25 * Math.sin(x * 4.3 - z * 3.1 + s * 0.9)) / 1.75) * 0.5 + 0.5;
    const HW = Kf(N - 2);
    const outside = (x, z) => Math.hypot(Math.max(-12 - x, x - WX, 0), Math.max(-12 - z, z - ZMAX, 0));
    const rv = this.city.river, rz0 = rv ? rv.j * S - 2 : 0, rz1 = rv ? rv.j * S + B + 2 : 0;
    const H = (x, z) => {
      if (x > WX + 2) return -7;
      if (rv && z > rz0 && z < rz1) return -3; // le lit de la rivière traverse la ville et la campagne
      const d = outside(x, z); if (d <= 0) return -0.06;
      let h = sm((d - 10) / 120) * (8 + 28 * noise2(x * 0.02, z * 0.02, TS)) + sm((d - 170) / 260) * (45 + 125 * noise2(x * 0.007, z * 0.007, TS + 4));
      h *= sm((WX + 2 - x) / 45); if (x < -12) h *= sm((Math.abs(z - HW) - 9) / 28);
      return h - 0.06;
    };
    const FIELD = TH.fields, winter = this.city.ambiance.season === 'hiver';
    const colorAt = (x, h, z) => {
      if (h < -1) return '#E8D39A'; const d = outside(x, z); if (d < 1) return TH.ground;
      if (x > WX - 30 && h < 2.6) return winter ? '#EDE6D6' : '#F2DDA4'; if (h > 95 || (winter && h > 30)) return '#FFFFFF'; if (h > 62) return '#A7A3B5'; if (h > 40) return winter ? '#DCE8EE' : '#6FAF5B';
      if (d > 18 && d < 200 && h < 16 && noise2(x * 0.012, z * 0.012, TS + 9) > 0.52) return FIELD[(Math.floor(x / 24) + Math.floor(z / 18) * 3) & 3];
      return h > 18 ? TH.hill : TH.ground;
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
      const x = CC + rr(-830, 830), z = CC + rr(-830, 830); if (x > WX - 11) continue;
      const d = outside(x, z); if (d < 16 || (x < -12 && Math.abs(z - HW) < 15)) continue;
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
      round.setColorAt(i, c.set(pick(TH.foli))); pine.setColorAt(i, c.set(pick(TH.pine)));
    });
    for (let k = 0, made = 0; k < 400 && made < 5; k++) {
      const x = CC + rr(-500, 230), z = CC + rr(-500, 500), d = outside(x, z), h = H(x, z);
      if (d < 35 || d > 170 || h > 12 || x > WX - 46 || Math.abs(z - HW) < 25) continue;
      const ry = rnd() * 3; bx(9, 5, 6, '#C1121F', x, h + 2.5, z, ry); roof(10, 6.8, roofCol('#5C4033'), x, h + 5, z, ry);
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
    const hw = new THREE.Mesh(new THREE.PlaneGeometry(720, 13), toon('#4A4E69')); hw.rotation.x = -Math.PI / 2; hw.position.set(-372, 0.02, HW); hw.receiveShadow = true; G.add(hw);
    for (let a = -726; a < -16; a += 7) bx(2.6, 0.06, 0.32, '#F4F1E8', a, 0.05, HW, 0, false);
    const lx = WX + 64, lz = -40;
    put(new THREE.IcosahedronGeometry(16, 1).scale(1, 0.22, 1), '#F2DDA4', mx(lx, -0.6, lz), null); put(new THREE.IcosahedronGeometry(10, 1).scale(1, 0.3, 1), '#9BD770', mx(lx, 0.8, lz), null);
    cy(1.7, 2.3, 4, 10, '#FFFFFF', lx, 4.4, lz); cy(1.5, 1.7, 4, 10, '#E63946', lx, 8.4, lz); cy(1.3, 1.5, 4, 10, '#FFFFFF', lx, 12.4, lz); cy(1.3, 1.3, 1.6, 8, '#FFF7AE', lx, 15.2, lz, false); cy(0.1, 1.8, 1.7, 8, '#E63946', lx, 16.8, lz);
    const beam = new THREE.Group(); beam.position.set(lx, 15.2, lz); G.add(beam);
    const bm = new THREE.Mesh(new THREE.ConeGeometry(4, 46, 12, 1, true), basic('#FFF7AE', { transparent: true, opacity: TH.night ? 0.5 : 0.28, depthWrite: false, side: THREE.DoubleSide })); bm.rotation.z = Math.PI / 2; bm.position.x = 23; beam.add(bm);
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
    const A = this.city.ambiance, rv = this.city.river;
    const hL = [...Array(N + 1).keys()].filter((k) => !rv || (k !== rv.j + 1 && k !== rv.j) || true).map(Kf);
    const vL = [...Array(N).keys()].filter((k) => !rv || rv.bridges.includes(k)).map(Kf);
    const TY = ['sedan', 'sedan', 'compact', 'compact', 'taxi', 'van', 'pickup', 'truck', 'sport'];
    const COLS = ['#FF5A5F', '#3DDC97', '#3A86FF', '#FFD23F', '#F4F1E8', '#B39DDB', '#FF9F1C', '#F15BB5', '#2B2D42', '#06D6A0'];
    const free = (axis, line, dir, pos, lane) => !this.npcCars.some((c) => c.axis === axis && c.line === line && c.dir === dir && c.lane === lane && Math.abs(c.pos - pos) < 14);
    const dens = { matin: 1.15, midi: 0.9, soir: 1.05, nuit: 0.45 }[A.time] * (A.weather === 'pluie' ? 1.15 : 1) * (N / 8) * rr(0.8, 1.2);
    const add = (type, opts = {}) => {
      const axis = opts.axis || (rnd() < 0.5 ? 'x' : 'z'), line = opts.line ?? pick(axis === 'x' ? hL : vL), dir = rnd() < 0.5 ? 1 : -1, lane = opts.lane || 2.6;
      const lo = axis === 'x' && line === Kf(N - 2) ? -700 : -6, hi = axis === 'x' ? WX - 6 : ZMAX - 6;
      let pos = rr(lo, hi), k = 0; while (k++ < 20 && !free(axis, line, dir, pos, lane)) pos = rr(lo, hi);
      if (!free(axis, line, dir, pos, lane)) return;
      const police = opts.police;
      const g = opts.model || carModel(police ? 'sedan' : type, police ? '#F4F1E8' : type === 'taxi' ? '#FFD23F' : type === 'bus' ? pick(['#E63946', '#3A86FF', '#FFD23F']) : pick(COLS), { police });
      G.add(g);
      this.npcCars.push({ g, type, len: g.userData.len, axis, line, dir, pos, lo, hi, lane, v: 5, vmax: opts.vmax || (type === 'bus' || type === 'truck' ? rr(6.5, 8.5) : rr(8.5, 12)), stops: opts.stops, stopT: 0 });
    };
    for (let n = 0; n < Math.round(40 * dens); n++) add(pick(TY), { police: n < 2 });
    // bus (fonction pure du temps, partagée avec le serveur : on peut les prendre) et leurs abribus
    this.busesR = this.city.buses.map((b) => { const g = carModel('bus', b.color); G.add(g); return { b, g }; });
    for (const st of this.city.stops) { const z = st.z + st.side * 1.0; bx(4, 2.6, 0.2, '#BDE7FF', st.x, 1.6, z + st.side * 0.9, 0, false); bx(4.4, 0.25, 1.6, '#3D5A80', st.x, 3, z + st.side * 0.3, 0, false); bx(0.8, 2.2, 0.15, '#FFD23F', st.x + 2.6, 1.4, st.z, 0, false); bx(1.6, 0.6, 0.12, '#2F7BFF', st.x + 2.6, 2.8, st.z, 0, false); }
    // toilettes publiques : cabine arrondie, porte, voyant OCCUPÉ / LIBRE
    this.wcR = this.city.toilets.map((w) => {
      const g = new THREE.Group(); g.position.set(w.x, 0.3, w.z); g.rotation.y = w.yaw; G.add(g);
      dmesh(new RoundedBoxGeometry(3.2, 3.4, 3.2, 2, 0.7), null, '#9AD1C3', g, 0, 1.7, 0); dbox(0.3, 2.4, 1.5, '#3D5A80', g, 1.62, 1.3, 0);
      dbox(0.2, 0.5, 2.4, '#F4F1E8', g, 1.7, 3.05, 0);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), basic('#2FE08C')); lamp.position.set(1.85, 2.75, 0.95); g.add(lamp);
      return { w, g, lamp };
    });
    // vélos et trottinettes au bord des voies
    const bikeN = Math.round((A.weather === 'pluie' || A.weather === 'neige' ? 6 : 16) * (N / 8));
    for (let n = 0; n < bikeN; n++) { const tp = rnd() < 0.5 ? 'bike' : 'scooter'; add(tp, { lane: 4.6, model: this.twoWheeler(tp), vmax: tp === 'bike' ? rr(4, 5.5) : rr(5, 6.5) }); }
    // tramway sur une avenue
    this.tram = null;
    const tl = pick(hL.slice(2, -2));
    if (tl != null) {
      for (const dz of [-0.7, 0.7]) bx(WX, 0.08, 0.2, '#8E9AAF', WX / 2 - 6, 0.06, tl + dz, 0, false);
      const tram = new THREE.Group(); G.add(tram);
      for (let k = 0; k < 3; k++) { dbox(8, 3, 2.4, k === 1 ? '#3DDC97' : '#F4F1E8', tram, -k * 8.4, 2, 0); dbox(7.4, 1, 2.46, '#BDE7FF', tram, -k * 8.4, 2.5, 0); }
      dmesh(new THREE.CylinderGeometry(0.04, 0.04, 3, 4), null, '#241b3a', tram, -4, 5, 0);
      this.tram = { g: tram, line: tl, pos: rr(0, WX), dir: 1, v: 0, stopUntil: 0, stations: [WX * 0.3, WX * 0.7] };
      for (const x of this.tram.stations) bx(10, 0.4, 2, '#D9CBB5', x, 0.3, tl + 3.4, 0, false);
    }
  }
  twoWheeler(type) {
    const g = new THREE.Group(), c = pick(['#E63946', '#3A86FF', '#FFD23F', '#3DDC97', '#1B1B1B']);
    for (const x of [0.7, -0.7]) { const w = new THREE.Mesh(new THREE.TorusGeometry(type === 'bike' ? 0.42 : 0.25, 0.07, 6, 12), toon('#1E1B33')); w.position.set(x, type === 'bike' ? 0.45 : 0.28, 0); g.add(w); }
    dbox(1.5, 0.12, 0.12, c, g, 0, type === 'bike' ? 0.8 : 0.4, 0); dbox(0.1, type === 'bike' ? 0.8 : 1.2, 0.1, c, g, 0.7, type === 'bike' ? 0.9 : 0.9, 0);
    dbox(0.5, 1, 0.45, pick(['#FF9F1C', '#9B5DE5', '#06D6A0', '#F15BB5']), g, -0.1, 1.5, 0); dmesh(new THREE.IcosahedronGeometry(0.3, 1), null, pick(['#F5C6A0', '#C68642', '#8D5524']), g, -0.05, 2.25, 0);
    if (type === 'bike' && rnd() < 0.5) dbox(0.6, 0.6, 0.6, '#E63946', g, -0.7, 1.2, 0); // livreur
    g.userData.len = 1.8; return g;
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
      if (c.stops) for (const sx of c.stops) { const dd = (sx - c.pos) * c.dir; if (dd > -0.5 && dd < 10 && c.stopT < 4) { target = Math.min(target, Math.max(0, dd) * 0.9); if (c.v < 0.3) c.stopT += dt; } else if (dd < -5 || dd > 20) c.stopT = 0; }
      for (const ev of this.blockers || []) { const along = c.axis === 'x' ? ev.x : ev.z, perp = c.axis === 'x' ? ev.z : ev.x; if (Math.abs(perp - c.line) < 7) { const dd = (along - c.pos) * c.dir - (6 + c.len / 2); if (dd > -1 && dd < 18) target = Math.min(target, Math.max(0, dd) * 1.1); } }
      c.v += clamp(target - c.v, -22 * dt, 7 * dt); c.pos += c.v * dt * c.dir;
      if (c.pos > c.hi) c.pos -= c.hi - c.lo; if (c.pos < c.lo) c.pos += c.hi - c.lo;
      if (c.axis === 'x') { c.g.position.set(c.pos, 0, c.line + c.dir * c.lane); c.g.rotation.y = c.dir > 0 ? 0 : Math.PI; }
      else { c.g.position.set(c.line - c.dir * c.lane, 0, c.pos); c.g.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2; }
      if (c.g.userData.siren) { const on = Math.floor(t * 4) % 2; c.g.userData.siren[0].visible = !!on; c.g.userData.siren[1].visible = !on; }
    }
    const T = this.tram;
    if (T) {
      let target = 7; for (const sx of T.stations) { const dd = (sx - T.pos) * T.dir; if (dd > -0.5 && dd < 14 && t > T.stopUntil + 3) { target = Math.max(0, dd) * 0.8; if (T.v < 0.2 && dd < 1) T.stopUntil = t + 5; } }
      if (t < T.stopUntil) target = 0;
      T.v += clamp(target - T.v, -10 * dt, 3 * dt); T.pos += T.v * T.dir * dt;
      if (T.pos > WX + 30) { T.dir = -1; } if (T.pos < -40) T.dir = 1;
      T.g.position.set(T.pos, 0.3, T.line); T.g.rotation.y = T.dir > 0 ? 0 : Math.PI;
    }
    this.lampEW.material.color.set(L.ew ? '#38E54D' : L.ewAmber ? '#FFB703' : '#FF3B3B');
    if (this.barriers) this.tickBarriers(L, dt, t);
    this.lampNS.material.color.set(L.ns ? '#38E54D' : L.nsAmber ? '#FFB703' : '#FF3B3B');
  }

  // ---------- foule (passants + joueurs) ----------
  makeCrowd() {
    const NPC = this.city.people.length, NP = NPC + 16; this.NP = NP; this.NPC = NPC;
    const IM = (geo, mat, shadow = true) => { const m = new THREE.InstancedMesh(geo, mat, NP); m.castShadow = shadow; m.frustumCulled = false; for (let i = 0; i < NP; i++) m.setMatrixAt(i, ZERO); G.add(m); return m; };
    const W = toon('#ffffff'), half = (r, a = 0.5) => new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI * a);
    this.inst = {
      body: IM(new THREE.SphereGeometry(0.86, 16, 12).scale(1, 0.95, 1), W), bodyK: IM(new THREE.SphereGeometry(1.0, 16, 12).scale(1, 0.95, 1), INK, false),
      belt: IM(new THREE.CylinderGeometry(0.66, 0.66, 0.14, 10), toon('#5B3A29'), false),
      skirt: IM(new THREE.CylinderGeometry(0.6, 1.0, 1.0, 10), W), skirtK: IM(new THREE.CylinderGeometry(0.72, 1.13, 1.2, 10), INK, false),
      hood: IM(new THREE.IcosahedronGeometry(0.55, 1), W, false), tie: IM(new THREE.BoxGeometry(0.14, 0.95, 0.3), W, false), shirt: IM(new THREE.BoxGeometry(0.1, 0.35, 0.42), toon('#FFFFFF'), false),
      head: IM(new THREE.SphereGeometry(0.56, 16, 12), W), headK: IM(new THREE.SphereGeometry(0.65, 16, 12), INK, false),
      eyeL: IM(new THREE.SphereGeometry(0.24, 10, 8).scale(0.7, 1.15, 1), toon('#FFFFFF'), false), eyeR: IM(new THREE.SphereGeometry(0.24, 10, 8).scale(0.7, 1.15, 1), toon('#FFFFFF'), false),
      pupL: IM(new THREE.SphereGeometry(0.13, 8, 6), basic('#1B1530'), false), pupR: IM(new THREE.SphereGeometry(0.13, 8, 6), basic('#1B1530'), false),
      nose: IM(new THREE.SphereGeometry(0.17, 10, 8), W, false), brow: IM(new THREE.BoxGeometry(0.1, 0.09, 0.75), basic('#2A1E18'), false), mouth: IM(new THREE.CapsuleGeometry(0.06, 0.26, 2, 6).rotateX(Math.PI / 2), basic('#5A1630'), false),
      balloon: IM(new THREE.SphereGeometry(0.62, 14, 10).scale(1, 1.18, 1), W), bstring: IM(new THREE.CylinderGeometry(0.025, 0.025, 4.3, 4), basic('#F4F1E8'), false),
      baguette: IM(new THREE.CapsuleGeometry(0.15, 1.5, 3, 8), toon('#D9A15B')),
      bouq: IM(new THREE.ConeGeometry(0.34, 0.8, 8).rotateX(Math.PI), toon('#F4F1E8')), flowers: IM(mergeGeometries([[0, 0, 0], [0.2, 0.1, 0.15], [-0.15, 0.08, 0.2], [0.1, 0.12, -0.2], [-0.12, 0.05, -0.15]].map(([x, y, z]) => new THREE.SphereGeometry(0.2, 8, 6).translate(x, y, z))), W, false),
      guitar: IM(new THREE.SphereGeometry(0.62, 12, 8).scale(0.35, 1, 0.85), toon('#C0662B')), gneck: IM(new THREE.BoxGeometry(0.14, 1.5, 0.2), toon('#5A3A22'), false),
      cone: IM(new THREE.ConeGeometry(0.2, 0.55, 8).rotateX(Math.PI), toon('#E0A050'), false), scoop: IM(new THREE.SphereGeometry(0.26, 10, 8), W, false),
      dots: IM(mergeGeometries((() => { const g = []; for (const la of [-0.55, -0.15, 0.25, 0.6]) for (let k = 0; k < 8; k++) { const lo = k * Math.PI / 4 + (la > 0 ? 0.4 : 0), r = 0.9; g.push(new THREE.SphereGeometry(0.1, 6, 4).translate(r * Math.cos(la) * Math.cos(lo), 1.4 + 0.86 * Math.sin(la), r * Math.cos(la) * Math.sin(lo))); } return g; })()), W, false),
      stripes: IM(mergeGeometries([-0.5, -0.15, 0.2, 0.52].map((dy) => new THREE.TorusGeometry(Math.sqrt(Math.max(0.05, 0.86 * 0.86 - dy * dy)) * 1.03, 0.07, 4, 24).rotateX(Math.PI / 2).translate(0, 1.4 + dy * 0.95, 0))), W, false),
      leash: IM((() => { const a = new THREE.Vector3(0.05, 1.05, 1.0), b = new THREE.Vector3(1.05, 1.3, 1.6), d = b.clone().sub(a), g = new THREE.CylinderGeometry(0.035, 0.035, d.length(), 4); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); })(), basic('#E63946'), false),
      glintL: IM(new THREE.SphereGeometry(0.05, 6, 4), basic('#FFFFFF'), false), glintR: IM(new THREE.SphereGeometry(0.05, 6, 4), basic('#FFFFFF'), false),
      earL: IM(new THREE.SphereGeometry(0.2, 8, 6).scale(0.6, 1, 0.5), W, false), earR: IM(new THREE.SphereGeometry(0.2, 8, 6).scale(0.6, 1, 0.5), W, false),
      blushL: IM(new THREE.SphereGeometry(0.15, 8, 6).scale(0.3, 0.6, 1), basic('#FF8FA3', { transparent: true, opacity: 0.75 }), false), blushR: IM(new THREE.SphereGeometry(0.15, 8, 6).scale(0.3, 0.6, 1), basic('#FF8FA3', { transparent: true, opacity: 0.75 }), false),
      handL: IM(new THREE.SphereGeometry(0.19, 10, 8).translate(0, -0.4, 0), W, false), handR: IM(new THREE.SphereGeometry(0.19, 10, 8).translate(0, -0.4, 0), W, false),
      shoeL: IM(new RoundedBoxGeometry(0.62, 0.26, 0.4, 2, 0.11).translate(0.1, -0.4, 0), W, false), shoeR: IM(new RoundedBoxGeometry(0.62, 0.26, 0.4, 2, 0.11).translate(0.1, -0.4, 0), W, false),
      armL: IM(new THREE.CapsuleGeometry(0.17, 0.4, 2, 6), W, false), armR: IM(new THREE.CapsuleGeometry(0.17, 0.4, 2, 6), W, false),
      glass: IM(new THREE.BoxGeometry(0.2, 0.24, 1.0), toon('#15132B'), false),
      hairCap: IM(half(0.61), W, false), hairLong: IM(new THREE.BoxGeometry(0.34, 0.95, 1.0), W, false), hairBun: IM(new THREE.IcosahedronGeometry(0.28, 1), W, false),
      brim: IM(new THREE.CylinderGeometry(0.9, 0.9, 0.09, 14), W), brimK: IM(new THREE.CylinderGeometry(1.03, 1.03, 0.24, 14), INK, false),
      crown: IM(new THREE.CylinderGeometry(0.44, 0.52, 0.52, 12), W), crownK: IM(new THREE.CylinderGeometry(0.57, 0.65, 0.7, 12), INK, false),
      band: IM(new THREE.CylinderGeometry(0.535, 0.535, 0.16, 12), W, false),
      capDome: IM(half(0.62), W), visor: IM(new THREE.BoxGeometry(0.75, 0.08, 0.95), W, false), beanie: IM(half(0.64, 0.6), W), pom: IM(new THREE.IcosahedronGeometry(0.22, 1), toon('#FFFFFF'), false),
      legL: IM(new THREE.CapsuleGeometry(0.23, 0.22, 2, 8), W), legR: IM(new THREE.CapsuleGeometry(0.23, 0.22, 2, 8), W),
      // parapluie plus petit et transparent : il ne cache plus la personne en dessous
      canopy: IM(new THREE.CylinderGeometry(0.05, 0.95, 0.4, 8), new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: grad, transparent: true, opacity: 0.45, depthWrite: false }), false), canopyK: IM(new THREE.TorusGeometry(0.95, 0.05, 4, 16).rotateX(Math.PI / 2).translate(0, -0.2, 0), INK, false),
      handle: IM(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 4), toon('#3E2C23'), false),
      phone: IM(new THREE.BoxGeometry(0.16, 0.55, 0.3), toon('#1B1B1B'), false),
      tall: IM(new THREE.CylinderGeometry(0.5, 0.5, 1.1, 12), W), tallK: IM(new THREE.CylinderGeometry(0.63, 0.63, 1.25, 12), INK, false),
      crownC: IM(new THREE.CylinderGeometry(0.6, 0.5, 0.5, 8, 1, true), toon('#FFD23F'), false), jewel: IM(new THREE.OctahedronGeometry(0.14, 0), toon('#E63946'), false),
      stache: IM(new THREE.BoxGeometry(0.16, 0.14, 0.6), toon('#3A2A1E'), false), mono: IM(new THREE.TorusGeometry(0.17, 0.04, 6, 14), toon('#FFD23F'), false),
      bag: IM(new THREE.BoxGeometry(0.75, 0.52, 0.22), toon('#6D4C41')), pack: IM(new THREE.BoxGeometry(0.5, 0.95, 0.85), W), shop: IM(new THREE.BoxGeometry(0.75, 0.8, 0.25), toon('#E9C46A')),
      dogBody: IM(new THREE.BoxGeometry(1.15, 0.55, 0.5), W), dogK: IM(new THREE.BoxGeometry(1.4, 0.8, 0.75), INK, false), dogHead: IM(new THREE.BoxGeometry(0.55, 0.5, 0.48), W), dogTail: IM(new THREE.BoxGeometry(0.42, 0.12, 0.12), W, false),
    };
    this.mk = new THREE.InstancedMesh(new THREE.ConeGeometry(0.9, 1.6, 4).rotateX(Math.PI), basic('#FFD23F'), NP); this.mk.frustumCulled = false; this.mk.count = 0; G.add(this.mk);
    // suspects : un simple anneau jaune au sol, qui ne cache rien
    this.sus = new THREE.InstancedMesh(new THREE.RingGeometry(1.05, 1.45, 20).rotateX(-Math.PI / 2), basic('#FFD23F', { transparent: true, opacity: 0.9, depthWrite: false }), NP); this.sus.frustumCulled = false; this.sus.count = 0; G.add(this.sus);
    this.slots = []; // état d'affichage par instance
    for (let i = 0; i < NP; i++) this.slots.push({ look: null, parts: [], hidden: true, wasHidden: true, x: 0, z: 0, yaw: 0, ph: Math.random() * 6 });
    this.city.people.forEach((p, i) => this.setLook(i, p.look));
    this.playerSlots = new Map(); this.freeSlots = [...Array(16).keys()].map((k) => NPC + k);
    this.charPos = [];
  }
  setLook(i, l) {
    const s = this.slots[i], c = new THREE.Color(), I = this.inst;
    for (const k of [...s.parts, 'legL', 'legR', 'armL', 'armR', 'handL', 'handR', 'shoeL', 'shoeR', ...DOG]) I[k].setMatrixAt(i, ZERO);
    s.look = l; s.parts = partsFor(l); s.wasHidden = true;
    const sc = (k, v) => I[k].setColorAt(i, c.set(v));
    sc('body', l.cOut); sc('skirt', l.cOut); sc('hood', l.cOut); sc('head', l.skin); sc('hairCap', l.cHair); sc('hairLong', l.cHair); sc('hairBun', l.cHair);
    sc('brim', l.cHat); sc('crown', l.cHat); sc('tall', l.cHat); sc('band', BANDS[l.band] || '#FFFFFF'); sc('capDome', l.cHat); sc('visor', l.cHat); sc('beanie', l.cHat);
    sc('legL', l.legs); sc('legR', l.legs); sc('nose', l.skin); sc('armL', l.cOut); sc('armR', l.cOut); sc('handL', l.skin); sc('handR', l.skin); sc('earL', l.skin); sc('earR', l.skin);
    { const SH = ['#2A1E18', '#F4F1E8', '#8D5A3B', '#E63946', '#2F7BFF', '#1B1530'], h = [...String(l.cOut) + String(l.legs)].reduce((a, c) => a + c.charCodeAt(0), 0); sc('shoeL', SH[h % SH.length]); sc('shoeR', SH[h % SH.length]); } sc('canopy', l.ucol); sc('pack', l.cPack); sc('balloon', l.ucol); sc('flowers', l.ucol); sc('scoop', l.ucol); sc('tie', l.cTie || '#E63946');
    { const c = new THREE.Color(l.cOut), lum = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; sc('dots', lum > 0.6 ? '#1B1530' : '#FFFFFF'); sc('stripes', lum > 0.6 ? '#1B1530' : '#FFFFFF'); } sc('dogBody', l.cDog); sc('dogHead', l.cDog); sc('dogTail', l.cDog);
    for (const k in I) if (I[k].instanceColor) I[k].instanceColor.needsUpdate = true;
  }
  playerSlot(aid, look) {
    if (this.playerSlots.has(aid)) { const i = this.playerSlots.get(aid); if (look && this.slots[i].look !== look) this.setLook(i, look); return i; }
    const i = this.freeSlots.shift(); if (i == null) return null;
    this.playerSlots.set(aid, i); this.setLook(i, look); return i;
  }
  // chars : [{aid, x, z, yaw, moving, running, hidden}] ; dead : Set d'ids de passants ; markers : fonction(look) -> bool
  updateCrowd(t, dt, dead, chars, markerFn, highlight) {
    const I = this.inst, mB = new THREE.Matrix4(), m2 = new THREE.Matrix4(), m3 = new THREE.Matrix4(), m4 = new THREE.Matrix4(), mL = new THREE.Matrix4(), mR = new THREE.Matrix4(), mT = new THREE.Matrix4();
    const q = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
    const legM = (z, sw) => mL.makeTranslation(0, 0.72, z).multiply(mR.makeRotationZ(sw)).multiply(mT.makeTranslation(0, -0.3, 0));
    const armM = (z, sw, out) => mL.makeTranslation(0, 1.78, z).multiply(mR.makeRotationZ(sw)).multiply(m4.makeRotationX(out)).multiply(mT.makeTranslation(0, -0.38, 0));
    this.charPos.length = 0; let mkc = 0, susc = 0;
    const write = (i, x, z, yaw, moving, speed, hidden, extraY = 0, roll = 0, squash = 1, pitch = 0, ges = null) => {
      const s = this.slots[i];
      if (hidden) { if (!s.wasHidden) { for (const k of [...s.parts, 'legL', 'legR', 'armL', 'armR', 'handL', 'handR', 'shoeL', 'shoeR', 'phone', ...DOG]) I[k].setMatrixAt(i, ZERO); s.wasHidden = true; } return; }
      s.wasHidden = false; s.x = x; s.z = z;
      if (ges === 'look') yaw += Math.sin(t * 2.2 + i) * 0.9; else if (ges === 'shoe') { squash = 0.72; pitch = 0.35; extraY -= 0.25; }
      else if (ges === 'sit') { extraY -= 0.5; squash = 0.85; }
      else if (ges === 'dance') { const b = t * 7 + i; yaw += Math.sin(b * 0.5) * 1.4; extraY += Math.abs(Math.sin(b)) * 0.55; squash = 1 + Math.sin(b * 2) * 0.08; roll += Math.sin(b * 0.5) * 0.25; moving = true; speed = 3; }
      const l = s.look;
      if (moving) s.ph += dt * speed * 4.4; const bob = moving ? Math.abs(Math.sin(s.ph)) * 0.16 : 0, sw = moving ? Math.sin(s.ph) * 0.65 : 0, sq = moving ? Math.sin(s.ph * 2) * 0.035 : Math.sin(t * 2 + i) * 0.02;
      q.setFromAxisAngle(UP, yaw); pv.set(x, 0.3 + bob + extraY, z); sv.set(l.sc * l.sx * (squash < 1 ? 1.6 : 1), l.sc * l.sy * (1 + sq) * squash, l.sc * l.sx * (squash < 1 ? 1.6 : 1));
      mB.compose(pv, q, sv); if (roll) mB.multiply(m2.makeRotationZ(roll)); if (pitch) mB.multiply(m2.makeRotationX(pitch));
      if (moving && ges !== 'dance') mB.multiply(m2.makeRotationX(Math.sin(s.ph) * 0.09)); // démarche dandinante, façon cartoon
      for (const k of s.parts) I[k].setMatrixAt(i, m2.multiplyMatrices(mB, LOC[k]));
      I.phone.setMatrixAt(i, ges === 'phone' ? m2.multiplyMatrices(mB, LOC.phone) : ZERO);
      I.legL.setMatrixAt(i, m2.multiplyMatrices(mB, legM(0.26, sw))); I.shoeL.setMatrixAt(i, m2);
      I.legR.setMatrixAt(i, m2.multiplyMatrices(mB, legM(-0.26, -sw))); I.shoeR.setMatrixAt(i, m2);
      const up = ges === 'dance' ? Math.PI * 0.8 : speed > 4 ? Math.PI * 0.75 : 0, wave = ges === 'wave' ? Math.PI * 0.85 + Math.sin(t * 9) * 0.35 : 0; // bras en l'air quand on danse ou qu'on fuit en panique
      I.armL.setMatrixAt(i, m2.multiplyMatrices(mB, armM(0.86, -sw * 1.1, -0.35 - up))); I.handL.setMatrixAt(i, m2);
      I.armR.setMatrixAt(i, m2.multiplyMatrices(mB, armM(-0.86, sw * 1.1, 0.35 + up + wave))); I.handR.setMatrixAt(i, m2);
      if (l.acc === 5) {
        pv.set(x, 0.3 + Math.abs(Math.sin(s.ph * 1.3)) * 0.22, z); sv.set(1, 1, 1); m3.compose(pv, q, sv).multiply(m2.makeTranslation(0.4, 0, 1.6));
        for (const k of DOG) { m4.multiplyMatrices(m3, DLOC[k]); if (k === 'dogTail') m4.multiply(m2.makeRotationY(Math.sin(t * 12 + i) * 0.7)); I[k].setMatrixAt(i, m4); }
      }
      if (markerFn && markerFn(l, i)) this.sus.setMatrixAt(susc++, m2.makeTranslation(x, 0.42, z));
    };
    const people = this.city.people, now = performance.now() / 1000;
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      const pos = npcPos(p, Math.max(0, t));
      const Sl = this.slumped.get(p.id);
      if (Sl) { const k = Math.min(1, (now - Sl.t0) * 1.2); write(i, Sl.x, Sl.z, Sl.yaw, false, 0, false, -0.25 * k, 0, 1, k * Math.PI / 2 * 0.95); continue; } // meurtre discret : la victime s'affaisse sans bruit
      const D = this.dying.get(p.id);
      if (D && now - D.t0 < 2.2) { // mort cartoon très exagérée : vols planés, rebonds, vrilles, crêpe
        const k = (now - D.t0) / 2.2, m = D.method;
        const bounce = (k0, h) => { const u = Math.max(0, k - k0) / (1 - k0); return Math.abs(Math.sin(u * Math.PI * 3)) * h * (1 - u); };
        if (m === 'bombe') { const f = Math.min(1, k / 0.7); write(i, D.x + D.vx * f * 18, D.z + D.vz * f * 18, D.yaw + k * 40, false, 0, false, k < 0.7 ? Math.sin(f * Math.PI) * 24 : bounce(0.7, 2.5), k * 30, 1, k * 18); }
        else if (m === 'ecraser') { const f = Math.min(1, k / 0.45); write(i, D.x + D.vx * f * 12, D.z + D.vz * f * 12, D.yaw + f * 25, false, 0, false, k < 0.45 ? Math.sin(f * Math.PI) * 6 : 0, k < 0.45 ? f * 15 : 0, k < 0.45 ? 1 : 0.1, 0); }
        else if (m === 'pousser') write(i, D.x + D.vx * k * 9, D.z + D.vz * k * 9, D.yaw + k * 16, false, 0, false, Math.sin(k * Math.PI) * 7 - k * 4, k * 9);
        else write(i, D.x, D.z, D.yaw + Math.min(1, k * 1.6) * 20, false, 0, false, (k < 0.35 ? Math.sin(k / 0.35 * Math.PI) * 3.5 : bounce(0.35, 1.4)), 0, 1, Math.min(1, k * 2) * Math.PI / 2);
        continue;
      }
      const hidden = dead.has(p.id) || !!pos.hidden;
      const H = this.hops.get(p.id), hop = H && now - H < 0.9 ? Math.abs(Math.sin((now - H) / 0.45 * Math.PI)) * 1.1 : 0;
      const dance = p.dance && !hidden ? Math.abs(Math.sin(t * 7 + i)) * 0.35 : 0, perf = p.perf ? Math.abs(Math.sin(t * 5)) * 0.25 : 0;
      write(i, pos.x, pos.z, pos.yaw + (p.dance ? Math.sin(t * 3 + i) * 0.5 : 0), pos.moving && t > 0, pos.run ? 4.6 : p.kind === 'jog' ? 3.4 : p.sp || 1.6, hidden, hop + dance + perf + (pos.run ? Math.abs(Math.sin(t * 9 + i)) * 0.35 : 0), pos.run ? Math.sin(t * 13 + i) * 0.12 : 0, 1, 0, pos.ges);
      if (!hidden) this.charPos.push({ kind: 'npc', id: p.id, x: pos.x, z: pos.z, look: p.look });
    }
    const seen = new Set();
    for (const c of chars) {
      const i = this.playerSlot(c.aid, c.look); if (i == null) continue; seen.add(c.aid);
      write(i, c.x, c.z, c.yaw, c.moving, c.running ? 3.6 : 1.7, c.hidden, c.y || 0, c.roll || 0, 1, 0, c.moving ? null : c.ges);
      if (!c.hidden && !c.self) this.charPos.push({ kind: 'aid', id: c.aid, x: c.x, z: c.z, look: c.look });
    }
    for (const [aid, i] of this.playerSlots) if (!seen.has(aid)) { write(i, 0, 0, 0, false, 0, true); if (typeof aid === 'string') { this.playerSlots.delete(aid); this.freeSlots.push(i); } }
    for (const k in I) I[k].instanceMatrix.needsUpdate = true;
    if (highlight) for (const h of highlight) this.mk.setMatrixAt(mkc++, m2.compose(new THREE.Vector3(h.x, 6.2 + Math.sin(t * 6) * 0.4, h.z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
    this.mk.count = mkc; this.mk.instanceMatrix.needsUpdate = true; this.sus.count = susc; this.sus.instanceMatrix.needsUpdate = true;
  }
  // ---------- voitures du jeu ----------
  syncCars(list, t, bombs) {
    const now = performance.now() / 1000, bset = new Map((bombs || []).map((b) => [b[0], b[1]]));
    for (const c of list) {
      let g = this.carMeshes.get(c.id);
      const base = this.city.parked[c.id];
      if (!g || (c.state === 2 && !g.userData.wreck)) {
        if (g) G.remove(g);
        g = carModel(base.type, c.state === 2 ? '#2E2A33' : base.color); if (c.state === 2) { g.userData.wreck = true; g.traverse((o) => { if (o.material && o.material.color && o.material !== INK) o.material = toon('#2E2A33'); }); }
        G.add(g); this.carMeshes.set(c.id, g);
      }
      g.position.set(c.x, 0, c.z); g.rotation.set(0, c.yaw, 0);
      if (c.sinkT >= 0) { const k = t - c.sinkT; g.position.y = -0.9 - Math.min(4.5, k * 1.1) + Math.sin(k * 5) * 0.15 * Math.max(0, 1 - k / 3); g.rotation.z = -0.5; if (k > 6) g.visible = false; }
      else if (c.flyY) { g.position.y = c.flyY; g.rotation.z = c.flyPitch || 0; }
      if (g.userData.lid) g.userData.lid.rotation.z = c.lidOpen ? -1.15 : 0;
      if (c.trunkShake) g.rotation.x = Math.sin(now * 25) * 0.03; // ça gigote dans le coffre
      if (c.state === 1 && Math.random() < 0.6) this.flame(c.x + rr(-1.5, 1.5), c.z + rr(-1, 1));
      if (c.state === 2 && Math.random() < 0.08) this.smoke(c.x, c.z, 1);
      let bl = g.userData.bomb;
      if (bset.has(c.id)) {
        if (!bl) { bl = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), basic('#FF2020')); bl.position.set(0, 2.9, 0); g.add(bl); g.userData.bomb = bl; }
        const left = bset.get(c.id); bl.visible = Math.floor(now * (left < 3 ? 8 : 2.5)) % 2 === 0;
      } else if (bl) { g.remove(bl); g.userData.bomb = null; }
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
  // objets de la partie : caméras de police, caisses de bombes, pièges (vus par la police seulement)
  setProps({ cams = [], crates = [], traps = [], camR = 12 }, police) {
    const key = JSON.stringify([cams, crates, traps, police]); if (key === this.propKey) return; this.propKey = key;
    const g = this.toolsGroup; while (g.children.length) g.remove(g.children[0]);
    for (const c of cams) {
      dmesh(new THREE.CylinderGeometry(0.12, 0.12, 4, 6), null, '#2D2A4A', g, c[1], 2.2, c[2]);
      dbox(0.9, 0.5, 0.5, '#F4F1E8', g, c[1], 4.3, c[2]); dbox(0.2, 0.2, 0.3, '#FF5A5F', g, c[1] + 0.5, 4.3, c[2]);
      if (police) { const r = new THREE.Mesh(new THREE.RingGeometry(camR - 0.5, camR, 48), basic('#3DDC97', { transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.set(c[1], 0.5, c[2]); g.add(r); }
    }
    // objets à ramasser, posés par terre et reconnaissables de loin
    for (const c of crates) {
      const [, x, z, ty] = c;
      if (ty === 'fumi') { dmesh(new THREE.CylinderGeometry(0.38, 0.38, 1.0, 12), null, '#A9A4B5', g, x, 0.85, z); dmesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8), null, '#3DDC97', g, x, 1.5, z); }
      else if (ty === 'tenue') { dbox(1.0, 0.7, 0.9, '#9B5DE5', g, x, 0.7, z); dmesh(new THREE.TorusGeometry(0.28, 0.07, 6, 12), null, '#FFD600', g, x, 1.2, z); }
      else { dmesh(new THREE.SphereGeometry(0.55, 14, 10), null, '#1B1530', g, x, 0.9, z); dmesh(new THREE.CylinderGeometry(0.06, 0.06, 0.45, 5), null, '#C8A27A', g, x + 0.2, 1.55, z); dmesh(new THREE.SphereGeometry(0.13, 6, 4), null, '#FF9F1C', g, x + 0.28, 1.82, z); }
      const r = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 32), basic('#FFD600', { transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.set(x, 0.45, z); g.add(r);
    }
    for (const t of traps) { const r = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.5, 6), basic('#3A86FF', { transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.set(t[0], 0.5, t[1]); g.add(r); }
  }
  // nuage de fumigène : beaucoup de boules grises qui gonflent
  smokeCloud(x, z, r, dt) {
    const n = Math.min(6, Math.ceil(dt * 55));
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * r; this.part(new THREE.IcosahedronGeometry(1.1, 0), pick(['#C9C5D3', '#A9A4B5', '#E4E1EA']), x + Math.cos(a) * d, 0.6 + Math.random() * 1.5, z + Math.sin(a) * d, [rr(-0.3, 0.3), 0.6 + Math.random() * 0.6, rr(-0.3, 0.3)], 1.6, { grav: -0.2, grow: 1.4, spin: 0.6 }); }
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
  // ---------- effets cartoon ----------
  part(geo, col, x, y, z, v, life, opts = {}) {
    const m = new THREE.Mesh(geo, opts.basic ? basic(col, opts.op ? { transparent: true, opacity: opts.op } : undefined) : toon(col)); m.position.set(x, y, z); G.add(m);
    this.fx.push({ m, vx: v[0], vy: v[1], vz: v[2], life, life0: life, grav: opts.grav ?? 22, grow: opts.grow || 0, spin: opts.spin ?? 5 });
  }
  explosion(x, z) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    for (let k = 0; k < 18; k++) { const a = Math.random() * 6.28, v = 3 + Math.random() * 6; this.part(geo, pick(['#FFD23F', '#FF9F1C', '#FF5A5F', '#FFFFFF']), x, 1.5, z, [Math.cos(a) * v * 0.6, 3 + Math.random() * 5, Math.sin(a) * v * 0.6], 0.8, { basic: true, grav: 2, grow: 1.3 }); }
    for (let k = 0; k < 14; k++) { const a = Math.random() * 6.28, v = 6 + Math.random() * 9; this.part(new THREE.BoxGeometry(0.6, 0.3, 0.8), pick(['#2E2A33', '#5C5880', '#8E9AAF']), x, 1.5, z, [Math.cos(a) * v, 10 + Math.random() * 10, Math.sin(a) * v], 1.8); }
    for (let k = 0; k < 6; k++) this.smoke(x, z, 1);
    this.addRing(x, z, CFG.BOMB_RADIUS, '#FF9F1C', 0.6, 0.4);
    this.shake = 1;
  }
  flame(x, z) { this.part(new THREE.OctahedronGeometry(0.5, 0), pick(['#FF9F1C', '#FFD23F', '#FF5A5F']), x, 1.6, z, [rr(-0.5, 0.5), 3 + Math.random() * 2, rr(-0.5, 0.5)], 0.7, { basic: true, grav: -1, grow: -1, spin: 3 }); }
  smoke(x, z, n = 1) { for (let k = 0; k < n; k++) this.part(new THREE.IcosahedronGeometry(0.8, 0), pick(['#8E8A99', '#6B6778', '#A9A4B5']), x + rr(-1, 1), 2.5, z + rr(-1, 1), [rr(-0.4, 0.4), 2.5, rr(-0.4, 0.4)], 2.2, { grav: -0.5, grow: 1.2, spin: 1 }); }
  confetti(x, z, n = 12) { for (let k = 0; k < n; k++) { const a = Math.random() * 6.28; this.part(new THREE.BoxGeometry(0.25, 0.04, 0.18), pick(['#F15BB5', '#FFD23F', '#3A86FF', '#3DDC97', '#FF5A5F']), x, 4 + Math.random() * 2, z, [Math.cos(a) * 2, 3 + Math.random() * 3, Math.sin(a) * 2], 2.2, { grav: 4, spin: 9 }); } }
  ghost(x, z) {
    const g = new THREE.Group(); g.position.set(x, 1, z); G.add(g);
    g.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 0.9, 4, 10), basic('#F4FBFF', { transparent: true, opacity: 0.75 })));
    for (const s of [-0.2, 0.2]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), basic('#241b3a')); e.position.set(0.48, 0.45, s); g.add(e); }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 6, 16), basic('#FFD23F')); halo.rotation.x = Math.PI / 2; halo.position.y = 1.25; g.add(halo);
    const t0 = performance.now() / 1000; this.ghosts = this.ghosts || []; this.ghosts.push({ g, t0, x, z });
  }
  kill(npc, method, x, z) {
    const p = this.city.people[npc]; if (!p) return;
    const q = npcPos(p, Math.max(0, this.lastT || 0)), a = Math.random() * 6.28;
    this.dying.set(npc, { t0: performance.now() / 1000, method, x: q.x || x, z: q.z || z, yaw: q.yaw || 0, vx: Math.cos(a), vz: Math.sin(a) });
    const D = this.dying.get(npc), endX = (q.x || x) + D.vx * ({ bombe: 18, ecraser: 12, pousser: 9 }[method] || 0), endZ = (q.z || z) + D.vz * ({ bombe: 18, ecraser: 12, pousser: 9 }[method] || 0);
    setTimeout(() => { this.dying.delete(npc); if (method !== 'plongeon' && method !== 'incendie') { this.ghost(endX, endZ); this.stars(endX, endZ); } }, 2200);
    if (method === 'pousser' || method === 'plongeon') setTimeout(() => this.splash(endX, endZ), method === 'pousser' ? 1100 : 0);
    else if (method === 'couteau' || method === 'ecraser') this.poof(q.x || x, q.z || z);
  }
  slump(npc) { const p = this.city.people[npc]; if (!p) return; const q = npcPos(p, Math.max(0, this.lastT || 0)); this.slumped.set(npc, { x: q.x, z: q.z, yaw: q.yaw || 0, t0: performance.now() / 1000 }); }
  unslump(npc) { const S = this.slumped.get(npc); this.slumped.delete(npc); if (S) { this.ghost(S.x, S.z); this.stars(S.x, S.z); } }
  // petites étoiles qui tournent, comme dans les dessins animés
  stars(x, z) {
    const g = new THREE.Group(); g.position.set(x, 1.6, z); G.add(g);
    for (let k = 0; k < 5; k++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), basic('#FFD23F')); s.position.set(Math.cos(k * 1.256) * 1.1, 0, Math.sin(k * 1.256) * 1.1); g.add(s); }
    const t0 = performance.now(); const f = () => { const k = (performance.now() - t0) / 1000; g.rotation.y = k * 5; g.position.y = 1.6 + Math.sin(k * 6) * 0.15; if (k < 2.2) requestAnimationFrame(f); else G.remove(g); }; f();
  }
  hop(ids) { const now = performance.now() / 1000; for (const id of ids) this.hops.set(id, now + Math.random() * 0.3); }
  alarm(x, z) {
    const r = this.addRing(x, z, 6, '#FF3B3B', 3, 0.25), t0 = performance.now();
    const f = () => { const k = (performance.now() - t0) / 1000; if (k > 3) return; r.children[0].material.color.set(Math.floor(k * 6) % 2 ? '#3B82F6' : '#FF3B3B'); requestAnimationFrame(f); }; f();
  }
  // ---------- reportage télé : petite caméra sur la scène du crime, rendue dans un coin de l'écran ----------
  startTV(x, z, kind, el) {
    if (!this.tvCam) this.tvCam = new THREE.PerspectiveCamera(42, 16 / 9, 0.5, 900);
    this.tv = { x, z, kind, el, t0: performance.now(), a: Math.random() * 6.28 };
    this.crimeScene(x, z, kind);
  }
  stopTV() { this.tv = null; }
  crimeScene(x, z, kind) {
    const g = new THREE.Group(); g.position.set(x, 0.3, z); G.add(g);
    // contour à la craie
    const chalk = basic('#FFFFFF');
    for (const [w, d, px, pz, r] of [[1.6, 0.12, 0, 0, 0], [0.12, 1.1, 0.8, 0, 0], [0.12, 1.1, -0.8, 0, 0], [1.1, 0.12, 1.2, 0.55, 0.5], [1.1, 0.12, 1.2, -0.55, -0.5], [0.9, 0.12, -1.2, 0.35, -0.4], [0.9, 0.12, -1.2, -0.35, 0.4]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), chalk); m.position.set(px, 0.05, pz); m.rotation.y = r; g.add(m); }
    const head = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.06, 4, 16), chalk); head.rotation.x = Math.PI / 2; head.position.set(-1.9, 0.05, 0); g.add(head);
    // ruban de police
    const P = [[-3, -3], [3, -3], [3, 3], [-3, 3]];
    P.forEach(([a, b], k) => { dmesh(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 5), null, '#FF6B1C', g, a, 0.6, b); const [c, d] = P[(k + 1) % 4]; const len = Math.hypot(c - a, d - b); const t = new THREE.Mesh(new THREE.BoxGeometry(len, 0.18, 0.03), basic('#FFD23F')); t.position.set((a + c) / 2, 1, (b + d) / 2); t.rotation.y = -Math.atan2(d - b, c - a); g.add(t); });
    // journaliste avec micro et caméraman
    const rep = new THREE.Group(); rep.position.set(4.2, 0, 1.2); rep.rotation.y = Math.PI; g.add(rep);
    dmesh(new THREE.CapsuleGeometry(0.55, 0.8, 3, 8), new THREE.CapsuleGeometry(0.68, 0.8, 3, 8), '#E63946', rep, 0, 1.25, 0); dmesh(new THREE.IcosahedronGeometry(0.5, 1), null, '#F5C6A0', rep, 0, 2.3, 0); dmesh(new THREE.CapsuleGeometry(0.5, 0.1, 3, 8), null, '#5A3825', rep, -0.1, 2.55, 0);
    dmesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 5), null, '#241b3a', rep, 0.55, 1.9, 0.2); dmesh(new THREE.SphereGeometry(0.13, 6, 4), null, '#241b3a', rep, 0.6, 2.18, 0.2);
    const cam = new THREE.Group(); cam.position.set(7.5, 0, 1.6); cam.rotation.y = Math.PI * 0.95; g.add(cam);
    dmesh(new THREE.CapsuleGeometry(0.55, 0.8, 3, 8), new THREE.CapsuleGeometry(0.68, 0.8, 3, 8), '#3D405B', cam, 0, 1.25, 0); dmesh(new THREE.IcosahedronGeometry(0.5, 1), null, '#C68642', cam, 0, 2.3, 0);
    dbox(0.9, 0.6, 0.5, '#241b3a', cam, 0.4, 2.4, 0.4); const rec = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), basic('#FF2020')); rec.position.set(0.6, 2.8, 0.4); cam.add(rec);
    const t0 = performance.now(); const anim = () => { const k = (performance.now() - t0) / 1000; rep.position.y = Math.abs(Math.sin(k * 5)) * 0.12; rep.rotation.z = Math.sin(k * 3) * 0.08; rec.visible = Math.floor(k * 2) % 2 === 0; if (k > 25) { G.remove(g); return; } requestAnimationFrame(anim); }; anim();
  }
  renderTV() {
    const T = this.tv; if (!T) return;
    if (performance.now() - T.t0 > 9000 || !T.el || !T.el.isConnected) { this.tv = null; return; }
    const r = T.el.getBoundingClientRect(), c = this.renderer.domElement.getBoundingClientRect();
    if (!r.width) return;
    const k = (performance.now() - T.t0) / 1000, a = T.a + k * 0.25, cam = this.tvCam;
    const cp = clearOrbit(this.city, T.x, T.z, a, 11, 17); cam.position.set(cp.x, cp.y, cp.z); cam.lookAt(T.x, 1, T.z); cam.aspect = r.width / r.height; cam.updateProjectionMatrix();
    const x = r.left - c.left, y = c.height - (r.top - c.top) - r.height, R = this.renderer;
    R.setScissorTest(true); R.setScissor(x, y, r.width, r.height); R.setViewport(x, y, r.width, r.height);
    const f0 = this.fog.near, f1 = this.fog.far; this.fog.near = 20 * Math.max(1.1, this.fogK?.[0] || 1.8); this.fog.far = 20 * Math.max(3, this.fogK?.[1] || 5);
    const av = this.arrow?.visible; if (this.arrow) this.arrow.visible = false;
    R.render(this.scene, cam);
    if (this.arrow) this.arrow.visible = av;
    this.fog.near = f0; this.fog.far = f1;
    R.setScissorTest(false); R.setViewport(0, 0, c.width, c.height);
  }
  // pigeons des indics : ils volent au-dessus de la ville, tout le monde les voit
  setPigeons(list, t) {
    this.pigeons = this.pigeons || new Map(); const seen = new Set();
    for (const [id, x, z] of list) {
      let p = this.pigeons.get(id);
      if (!p) { const g = new THREE.Group(); dmesh(new THREE.IcosahedronGeometry(0.9, 1).scale(1.3, 0.9, 0.9), null, '#8E9AAF', g, 0, 0, 0); dmesh(new THREE.IcosahedronGeometry(0.55, 1), null, '#6B7A8F', g, 1.1, 0.5, 0); dmesh(new THREE.ConeGeometry(0.18, 0.5, 6).rotateZ(-Math.PI / 2), null, '#FF9F1C', g, 1.75, 0.45, 0);
        const wl = new THREE.Group(), wr = new THREE.Group(); wl.position.z = 0.6; wr.position.z = -0.6; g.add(wl, wr); dbox(1.2, 0.1, 1.8, '#E8EEF4', wl, 0, 0, 0.9); dbox(1.2, 0.1, 1.8, '#E8EEF4', wr, 0, 0, -0.9);
        G.add(g); p = { g, wl, wr, x, z }; this.pigeons.set(id, p); }
      seen.add(id); const k = 0.15; const yaw = Math.atan2(-(z - p.z), x - p.x); if (Math.hypot(x - p.x, z - p.z) > 0.2) p.g.rotation.y = yaw;
      p.x += (x - p.x) * k; p.z += (z - p.z) * k; p.g.position.set(p.x, 16 + Math.sin(t * 2 + id) * 0.6, p.z);
      const f = Math.sin(t * 14 + id) * 0.8; p.wl.rotation.x = f; p.wr.rotation.x = -f;
    }
    for (const [id, p] of this.pigeons) if (!seen.has(id)) { G.remove(p.g); this.pigeons.delete(id); }
  }
  poop(x, z) {
    this.part(new THREE.SphereGeometry(0.35, 6, 4), '#FFFFFF', x, 15, z, [0, -2, 0], 0.75, { grav: 30 });
    setTimeout(() => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.9, 10).rotateX(-Math.PI / 2), basic('#FFFFFF')); m.position.set(x, 0.38, z); G.add(m); setTimeout(() => G.remove(m), 15000); }, 700);
  }
  // photo de l'écran (pour la une de la Gazette)
  capture() { try { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/jpeg', 0.85); } catch { return null; } }
  // flèche au sol qui pointe vers la cible
  // bus et voyants des toilettes, à chaque image
  tickProps(t, wcOcc) {
    for (const R of this.busesR || []) { const q = busPos(R.b, t); R.g.position.set(q.x, 0.3, q.z); R.g.rotation.y = q.yaw; }
    for (const R of this.wcR || []) { const busy = wcOcc.has(R.w.id) || wcNpcBusy(R.w, t); R.lamp.material.color.set(busy ? '#FF3D57' : '#2FE08C'); }
  }
  tickBarriers(L, dt, t) {
    const B = this.barriers, q = new THREE.Matrix4(), r = new THREE.Matrix4(), e = new THREE.Euler();
    B.list.forEach((b, k) => {
      const go = b.ax === 'ew' ? L.ew || L.ewAmber : L.ns || L.nsAmber, broken = t - b.broken < 8;
      b.ang += ((go ? 1.35 : 0) - b.ang) * Math.min(1, dt * 3);
      if (broken) { B.arms.setMatrixAt(k, ZERO); return; }
      // le bras part du poteau et traverse la chaussée ; il se lève en pivotant
      const dir = -b.side; // vers l'autre côté de la rue
      if (b.ax === 'ew') e.set(dir > 0 ? -b.ang : b.ang, 0, 0); else e.set(0, 0, 0);
      if (b.ax === 'ew') q.makeTranslation(b.px, 1.45, b.pz).multiply(r.makeRotationFromEuler(e)).multiply(new THREE.Matrix4().makeScale(1, 1, dir));
      else q.makeTranslation(b.px, 1.45, b.pz).multiply(r.makeRotationY(Math.PI / 2 * dir)).multiply(new THREE.Matrix4().makeRotationX(-b.ang));
      B.arms.setMatrixAt(k, q);
    });
    B.arms.instanceMatrix.needsUpdate = true;
  }
  breakBarrier(k, t) { const b = this.barriers?.list[k]; if (!b || t - b.broken < 8) return null; b.broken = t; const cx = b.ax === 'ew' ? b.x : b.px - b.side * 5.6, cz = b.ax === 'ew' ? b.pz - b.side * 5.6 : b.z;
    for (let i = 0; i < 6; i++) this.part(new THREE.BoxGeometry(0.3, 0.3, 1.6), i % 2 ? '#FFFFFF' : '#FF3D57', cx + rr(-2, 2), 1.4, cz + rr(-2, 2), [rr(-6, 6), rr(5, 9), rr(-6, 6)], 1.6, { spin: 9 }); return { x: cx, z: cz }; }
  // une voiture lancée casse les barrières baissées qu'elle touche
  smashBarriers(cars, t) {
    const B = this.barriers; if (!B) return [];
    const hit = [];
    for (const b of B.list) {
      if (b.ang > 0.6 || t - b.broken < 8) continue;
      const cx = b.ax === 'ew' ? b.x : b.px - b.side * 5.6, cz = b.ax === 'ew' ? b.pz - b.side * 5.6 : b.z;
      for (const c of cars) if (Math.abs(c.speed) > 3 && Math.abs(c.x - (b.ax === 'ew' ? b.x : c.x)) < 1.6 && Math.abs(c.z - (b.ax === 'ns' ? b.z : c.z)) < 1.6 && Math.hypot(c.x - cx, c.z - cz) < 6) {
        hit.push(b); break;
        for (let k = 0; k < 6; k++) this.part(new THREE.BoxGeometry(0.3, 0.3, 1.6), k % 2 ? '#FFFFFF' : '#FF3D57', cx + rr(-2, 2), 1.4, cz + rr(-2, 2), [rr(-6, 6), rr(5, 9), rr(-6, 6)], 1.6, { spin: 9 });
        break;
      }
    }
    return hit;
  }
  // photo de la scène de crime (pour la police) : rendue hors écran, depuis un point de vue dégagé
  photo(x, z) {
    const W = 320, H = 200;
    if (!this.photoRT) { this.photoRT = new THREE.WebGLRenderTarget(W, H); this.photoCam = new THREE.PerspectiveCamera(48, W / H, 0.5, 400); this.photoBuf = new Uint8Array(W * H * 4); }
    let cp = null; const a0 = Math.random() * 6.28;
    for (const [d, h] of [[9, 4.5], [8, 7], [6, 11]]) { for (let k = 0; k < 8 && !cp; k++) { const a = a0 + k * Math.PI / 4, c = { x: x + Math.cos(a) * d, y: h, z: z + Math.sin(a) * d }; if (!occluded(this.city, c.x, c.y, c.z, x, 1.5, z)) cp = c; } if (cp) break; }
    cp = cp || { x: x + 3, y: 14, z: z + 3 };
    this.photoCam.position.set(cp.x, cp.y, cp.z); this.photoCam.lookAt(x, 1.2, z);
    const R = this.renderer, prev = R.getRenderTarget();
    const hid = [...this.rings.map((r) => r.g), this.arrow, this.toolsGroup].filter(Boolean), vis = hid.map((o) => o.visible); hid.forEach((o) => (o.visible = false)); // une vraie photo : sans les repères de jeu
    R.setRenderTarget(this.photoRT); R.render(this.scene, this.photoCam); hid.forEach((o, k) => (o.visible = vis[k])); R.readRenderTargetPixels(this.photoRT, 0, 0, W, H, this.photoBuf); R.setRenderTarget(prev);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d'), img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(this.photoBuf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/jpeg', 0.8);
  }
  // cercle autour des pieds du joueur, avec une encoche qui pointe vers la cible
  setArrow(a, t) {
    if (!this.arrow) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.75, 40).rotateX(-Math.PI / 2), basic('#FFD600', { transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
      const ink = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.85, 40).rotateX(-Math.PI / 2), basic('#14102E', { transparent: true, opacity: 0.6, depthWrite: false, fog: false })); ink.position.y = -0.02;
      const sh = new THREE.Shape(); sh.moveTo(1.7, 0.45); sh.lineTo(2.55, 0); sh.lineTo(1.7, -0.45); sh.closePath();
      const tip = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), basic('#FF3D57', { depthWrite: false, fog: false }));
      for (const [m, o] of [[ink, 9], [ring, 10], [tip, 11]]) { m.material.depthTest = false; m.renderOrder = o; } // visible même derrière un mur
      g.add(ink, ring, tip); this.arrow = g; this.arrowTip = tip;
    }
    if (this.arrow.parent !== G) G.add(this.arrow);
    this.arrow.visible = !!a; if (!a) return;
    this.arrow.position.set(a.x, 0.42, a.z); this.arrowTip.rotation.y = a.a;
    this.arrowTip.position.set(Math.cos(a.a) * Math.sin(t * 5) * 0.12, 0, -Math.sin(a.a) * Math.sin(t * 5) * 0.12);
    const s = a.near ? 1 + Math.sin(t * 8) * 0.06 : 1; this.arrow.scale.set(s, 1, s);
  }
  // ---------- étiquettes ----------
  setLabels(list) {
    while (this.pool.length < list.length) { const d = document.createElement('div'); d.className = 'lbl'; this.labelsEl.appendChild(d); this.pool.push(d); }
    const v = new THREE.Vector3();
    this.pool.forEach((d, i) => {
      const L = list[i]; if (!L) { d.style.display = 'none'; return; }
      v.set(L.x, L.y, L.z).project(this.camera);
      if (L.target && (v.z > 1 || v.x < -0.45 || v.x > 0.6 || v.y > 0.62 || v.y < -0.7)) { if (v.z > 1) { v.x = -v.x; v.y = -1; } const k = Math.max(v.x < 0 ? -v.x / 0.45 : v.x / 0.6, v.y > 0 ? v.y / 0.62 : -v.y / 0.7, 1); v.x /= k; v.y /= k; } // la cible reste visible au bord de l'écran
      else if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) { d.style.display = 'none'; return; }
      d.style.display = 'block'; d.style.left = ((v.x + 1) / 2 * this.w) + 'px'; d.style.top = ((1 - v.y) / 2 * this.h) + 'px';
      d.style.background = L.bg; d.style.color = L.fg || '#241b3a'; { const cn = 'lbl' + (L.big ? ' pop' : '') + (L.comic ? ' comic' : '') + (L.target ? ' target' : ''); if (d.className !== cn) d.className = cn; }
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
    this.lastT = t;
    this.updateTraffic(dt, t);
    this.updateEvents(t);
    this.anims.forEach((f) => f(t, dt));
    const pos = this.water.geometry.attributes.position, base = this.waterBase;
    for (let i = 0; i < pos.count; i++) { const x = base[i * 3], y = base[i * 3 + 1]; pos.array[i * 3 + 2] = 0.28 * Math.sin(x * 0.12 + t * 1.3) + 0.2 * Math.sin(y * 0.17 + t * 0.9); }
    pos.needsUpdate = true;
    this.clouds.forEach((c) => { c.position.x += c.userData.v * dt; if (c.position.x > 600) c.position.x = -300; });
    this.fx = this.fx.filter((f) => { f.life -= dt; f.vy -= f.grav * dt; f.m.position.x += f.vx * dt; f.m.position.z += f.vz * dt; f.m.position.y += f.vy * dt; f.m.rotation.x += dt * f.spin;
      if (f.grow) f.m.scale.multiplyScalar(Math.max(0.2, 1 + f.grow * dt)); if (f.m.position.y < 0.2 && f.grav > 0) { f.m.position.y = 0.2; f.vy = 0; f.vx *= 0.9; f.vz *= 0.9; }
      if (f.life <= 0) { G.remove(f.m); f.m.geometry.dispose(); return false; } return true; });
    const now = performance.now();
    this.rings = this.rings.filter((r) => { if (now > r.until) { G.remove(r.g); return false; } r.g.scale.setScalar(1 + 0.04 * Math.sin(now / 150)); return true; });
    this.ghosts = (this.ghosts || []).filter((h) => { const k = now / 1000 - h.t0; h.g.position.set(h.x + Math.sin(k * 3) * 0.6, 1 + k * 2.2, h.z); h.g.rotation.y = Math.sin(k * 2) * 0.5; if (k > 3.2) { G.remove(h.g); return false; } return true; });
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -shadowSize; sc.right = sc.top = shadowSize; sc.updateProjectionMatrix();
    const o = this.sunOff || [70, 150, 50];
    this.sun.target.position.set(focus.x, 0, focus.z); this.sun.position.set(focus.x + o[0], o[1], focus.z + o[2]);
    // brouillard proportionnel à la distance de la caméra : la météo gêne autant le Chasseur que les Voyous
    const d = this.camera.position.distanceTo(new THREE.Vector3(focus.x, 0, focus.z)), k = this.fogK || [1.8, 5];
    this.fog.near = Math.max(d * k[0], 70 * k[0] / 1.8); this.fog.far = Math.max(d * k[1], 190 * k[1] / 5); this.scene.fog = this.fog;
    this.updateWeather(t, focus);
    if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 2.2); this.camera.position.x += (Math.random() - 0.5) * this.shake * 1.6; this.camera.position.y += (Math.random() - 0.5) * this.shake * 1.6; }
    this.renderer.render(this.scene, this.camera);
    this.renderTV();
  }
}
