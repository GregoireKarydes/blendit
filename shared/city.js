// Génération de la ville et règles spatiales communes au serveur et aux clients.
// Tout est déterministe à partir de la graine : aucune donnée de la ville ne passe par le réseau.
import { CFG } from './config.js';
import { makeRng } from './rng.js';

const { N, B, R, S } = CFG;
export const Kf = (k) => k * S - R / 2; // centre de la k-ième rue
export const CITY_BOUNDS = { x0: -11.5, x1: 265.5, z0: -11.5, z1: 303.5 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- catalogue de looks (passants et joueurs) ----------
export const COLOR_NAMES = {
  '#D8B26E': 'beige', '#A8A8B3': 'gris', '#6C7A9C': 'bleu marine', '#B5735A': 'rouille',
  '#FF5A5F': 'rouge', '#3DDC97': 'vert', '#3A86FF': 'bleu', '#FFD23F': 'jaune', '#9B5DE5': 'violet', '#FF9F1C': 'orange',
  '#2B2D42': 'anthracite', '#3D405B': 'gris foncé', '#5C677D': 'gris bleu',
  '#F15BB5': 'rose', '#00BBF9': 'bleu ciel', '#FEE440': 'jaune', '#E63946': 'rouge',
  '#FFFFFF': 'blanc', '#06D6A0': 'vert', '#EF476F': 'rose', '#118AB2': 'bleu', '#FFD166': 'jaune',
  '#2BB673': 'vert', '#1B1B1B': 'noir', '#1D4ED8': 'bleu',
};
const FEM = { gris: 'grise', vert: 'verte', bleu: 'bleue', violet: 'violette', noir: 'noire', blanc: 'blanche', 'gris foncé': 'grise foncée', 'gris bleu': 'gris bleu' };
const fem = (c) => FEM[c] || c;
export const OUTFITS = {
  trench: ['#D8B26E', '#A8A8B3', '#6C7A9C', '#B5735A'],
  hoodie: ['#FF5A5F', '#3DDC97', '#3A86FF', '#FFD23F', '#9B5DE5', '#FF9F1C'],
  suit: ['#2B2D42', '#3D405B', '#5C677D'],
  dress: ['#F15BB5', '#00BBF9', '#FEE440', '#E63946', '#9B5DE5'],
  tshirt: ['#FFFFFF', '#06D6A0', '#EF476F', '#118AB2', '#FFD166'],
};
export const OUTFIT_NAMES = { trench: 'imperméable', hoodie: 'sweat à capuche', suit: 'costume', dress: 'robe', tshirt: 't-shirt' };
export const BANDS = { rouge: '#E63946', vert: '#2BB673', bleu: '#3A86FF', jaune: '#FFBE0B' };
export const SKINS = ['#F5C6A0', '#E0A878', '#C68642', '#8D5524', '#FFDBAC', '#F1C27D'];
export const HAIRS = ['#2B1B10', '#5A3825', '#C68E3F', '#E8D27A', '#B5442E', '#9E9E9E', '#1B1B1B'];
const CAP_COLORS = ['#E63946', '#3A86FF', '#FFD23F', '#2BB673', '#F15BB5', '#1B1B1B'];
const UMB_COLORS = ['#F15BB5', '#3A86FF', '#FFD23F', '#E63946'];

export function randomLook(g) {
  const out = g.pick(['trench', 'trench', 'hoodie', 'suit', 'dress', 'tshirt', 'tshirt']);
  const hat = out === 'trench' || out === 'suit' ? g.pick(['fedora', 'fedora', 'none', 'cap']) : g.pick(['none', 'none', 'cap', 'beanie']);
  return {
    out, cOut: g.pick(OUTFITS[out]), skin: g.pick(SKINS), hair: g.pick(['short', 'short', 'long', 'bun', 'bald']), cHair: g.pick(HAIRS),
    hat, cHat: hat === 'fedora' ? g.pick(['#3E2C23', '#2B2D42', '#7A5C3E', '#C9B79C']) : g.pick(CAP_COLORS),
    band: g.pick(Object.keys(BANDS)), glasses: g.r() < (out === 'trench' ? 0.6 : 0.25),
    legs: g.pick(['#2F2A4A', '#3A5A8C', '#1E1E24', '#C2A878', '#5C677D']),
    acc: g.pick([0, 0, 0, 1, 2, 3, 4, 5]), ucol: g.pick(UMB_COLORS), cPack: g.pick(['#FF9F1C', '#3DDC97', '#9B5DE5', '#E63946']),
    cDog: g.pick(['#C68642', '#FFFFFF', '#2B2B2B', '#E0A878']),
    sc: g.r() < 0.07 ? 0.68 : 1, sx: g.range(0.85, 1.25), sy: g.range(0.9, 1.12),
  };
}

// Traits lisibles, utilisés par les contrats et les indices. Chaque trait a une clé comparable et un texte.
export const TRAIT_ORDER = ['hat', 'out', 'acc', 'district'];
export function traitKey(look, k) {
  if (k === 'hat') return look.hat === 'fedora' ? 'fedora:' + look.band : look.hat === 'cap' ? 'cap:' + (COLOR_NAMES[look.cHat] || '') : look.hat;
  if (k === 'out') return look.out + ':' + (COLOR_NAMES[look.cOut] || '');
  if (k === 'acc') return look.acc === 1 ? 'acc1:' + COLOR_NAMES[look.ucol] : 'acc' + look.acc;
  return '';
}
export function traitText(look, k) {
  if (k === 'hat') return look.hat === 'fedora' ? 'chapeau à ruban ' + look.band : look.hat === 'cap' ? 'casquette ' + fem(COLOR_NAMES[look.cHat] || '') : look.hat === 'beanie' ? 'bonnet à pompon' : 'tête nue';
  if (k === 'out') return OUTFIT_NAMES[look.out] + ' ' + (look.out === 'dress' ? fem(COLOR_NAMES[look.cOut] || '') : COLOR_NAMES[look.cOut] || '');
  if (k === 'acc') return ['les mains vides', 'parapluie ' + COLOR_NAMES[look.ucol], 'une mallette', 'un sac à dos', 'un sac de courses', 'un chien'][look.acc];
  return '';
}
export const DISTRICT_NAMES = { centre: 'centre d’affaires', residentiel: 'quartier résidentiel', vieux: 'vieux quartier', port: 'port', parc: 'parc' };

// ---------- génération ----------
export function generateCity(seed) {
  const g = makeRng(seed);
  const seeds = [{ x: g.range(2.2, 4.2), z: g.range(2.5, 4.8), t: 'centre' }];
  for (const t of ['residentiel', 'residentiel', 'vieux', 'vieux', g.pick(['residentiel', 'vieux', 'centre'])]) seeds.push({ x: g.range(0, 5.5), z: g.range(0, 7.5), t });
  const type = [];
  for (let i = 0; i < N; i++) {
    type[i] = [];
    for (let j = 0; j < N; j++) {
      if (i === 7) type[i][j] = 'eau';
      else if (i === 6) type[i][j] = 'port';
      else {
        let best, bd = 1e9;
        for (const s of seeds) { const d = Math.hypot(i - s.x, j - s.z) + g.r() * 0.6; if (d < bd) { bd = d; best = s.t; } }
        type[i][j] = best;
      }
    }
  }
  // lieux remarquables
  const land = {}, used = new Set();
  const free = (f) => { for (let k = 0; k < 300; k++) { const i = g.int(0, 5), j = g.int(0, N - 1), key = i + ',' + j; if (!used.has(key) && (!f || f(type[i][j]))) { used.add(key); return key; } } return null; };
  let bb = null, bd = 1e9;
  for (let i = 0; i < 6; i++) for (let j = 0; j < N; j++) if (type[i][j] === 'centre') { const d = Math.hypot(i - seeds[0].x, j - seeds[0].z); if (d < bd) { bd = d; bb = i + ',' + j; } }
  if (bb) { used.add(bb); land[bb] = 'banque'; }
  for (const [name, f] of [['commissariat'], ['fete', (t) => t !== 'centre'], ['stade'], ['parc'], ['parc'], ['parc', (t) => t === 'residentiel']]) { const k = free(f); if (k) land[k] = name; }

  // passants
  const people = [];
  for (let id = 0; id < CFG.NPC_COUNT; id++) {
    let bi, bj; do { bi = g.int(0, 6); bj = g.int(0, N - 1); } while (bi === 6 && g.r() < 0.5);
    people.push({ id, x0: bi * S, z0: bj * S, s0: g.r() * 4 * (B - 3), dir: g.r() < 0.5 ? 1 : -1, sp: g.range(1.2, 2.0), idle: g.r() < 0.12, yaw0: g.r() * 6.28, look: randomLook(g) });
  }
  for (const p of people) if (p.idle) { const q = perimPos(p, p.s0); p.ix = q.x; p.iz = q.z; }

  // voitures garées le long des trottoirs
  const parked = [];
  const TYPES = [['sedan', 34], ['compact', 22], ['taxi', 8], ['van', 10], ['pickup', 8], ['sport', 8], ['icecream', 3]];
  const pickType = () => { let r = g.r() * 93; for (const [k, w] of TYPES) { if ((r -= w) < 0) return k; } return 'sedan'; };
  const COLS = ['#FF5A5F', '#3DDC97', '#3A86FF', '#FFD23F', '#F4F1E8', '#B39DDB', '#FF9F1C', '#F15BB5', '#2B2D42', '#06D6A0'];
  for (let tries = 0; parked.length < CFG.PARKED_CARS && tries < 500; tries++) {
    const axis = g.r() < 0.5 ? 'x' : 'z', k = g.int(0, axis === 'x' ? 8 : 7), side = g.r() < 0.5 ? 1 : -1;
    const along = g.range(0, 7) * S + g.range(10, S - 10) - R / 2;
    const line = Kf(k);
    if (axis === 'x' && (along < -2 || along > 258)) continue;
    if (axis === 'z' && (along < -2 || along > 298)) continue;
    const x = axis === 'x' ? along : line + side * 4.6, z = axis === 'x' ? line + side * 4.6 : along;
    if (parked.some((c) => Math.hypot(c.x - x, c.z - z) < 7)) continue;
    const yaw = axis === 'x' ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    const type = pickType();
    parked.push({ id: parked.length, x, z, yaw, type, color: type === 'taxi' ? '#FFD23F' : type === 'icecream' ? '#F7A8C8' : g.pick(COLS) });
  }
  return { seed, type, land, people, parked };
}

// ---------- passants : position en fonction pure du temps ----------
export function perimPos(p, s) {
  const o = 1.5, L = B - 3, P = 4 * L;
  s = ((s % P) + P) % P;
  const seg = Math.floor(s / L), u = s % L;
  const pts = [[p.x0 + o + u, p.z0 + o, 0], [p.x0 + B - o, p.z0 + o + u, -Math.PI / 2], [p.x0 + B - o - u, p.z0 + B - o, Math.PI], [p.x0 + o, p.z0 + B - o - u, Math.PI / 2]][seg];
  return { x: pts[0], z: pts[1], yaw: pts[2] + (p.dir < 0 ? Math.PI : 0) };
}
export function npcPos(p, t) {
  if (p.idle) return { x: p.ix, z: p.iz, yaw: p.yaw0, moving: false };
  const q = perimPos(p, p.s0 + p.sp * p.dir * t); q.moving = true; return q;
}
export function districtAt(city, x, z) {
  const i = clamp(Math.floor((x + R / 2) / S), 0, N - 1), j = clamp(Math.floor((z + R / 2) / S), 0, N - 1);
  return city.land[i + ',' + j] === 'parc' ? 'parc' : city.type[i][j];
}

// ---------- feux ----------
export function lights(t) {
  const ph = ((t % CFG.LIGHT_CYCLE) + CFG.LIGHT_CYCLE) % CFG.LIGHT_CYCLE;
  return { ew: ph < 5, ns: ph >= 6 && ph < 11, ewAmber: ph >= 5 && ph < 6, nsAmber: ph >= 11 };
}
export function intersectionAt(x, z) {
  const a = Math.round((x + R / 2) / S), b = Math.round((z + R / 2) / S);
  if (a < 0 || a > 7 || b < 0 || b > 8) return null;
  return Math.abs(x - Kf(a)) < R / 2 && Math.abs(z - Kf(b)) < R / 2 ? a * 16 + b : null;
}

// ---------- collisions ----------
function lot(city, x, z, m) {
  const i = Math.floor(x / S), j = Math.floor(z / S);
  if (i < 0 || j < 0 || i >= N || j >= N) return false;
  const lx = x - i * S, lz = z - j * S;
  if (lx >= B || lz >= B) return false;
  return lx > m && lx < B - m && lz > m && lz < B - m ? city.land[i + ',' + j] || city.type[i][j] : false;
}
export function walkBlocked(city, x, z) {
  if (x < CITY_BOUNDS.x0 || z < CITY_BOUNDS.z0 || z > CITY_BOUNDS.z1 || x > CITY_BOUNDS.x1) return true;
  const l = lot(city, x, z, 3);
  return !!l && l !== 'parc';
}
export function carBlocked(city, x, z) {
  if (x < CITY_BOUNDS.x0 || z < CITY_BOUNDS.z0 || z > CITY_BOUNDS.z1) return true;
  if (x > CFG.WATER_X) return false;
  return !!lot(city, x, z, 2.2);
}

// ---------- physique de voiture (arcade) ----------
export function stepCar(car, inp, dt, city) {
  const C = CFG;
  if (car.sinking) return;
  if (inp.throttle > 0) car.speed += C.CAR_ACC * dt * inp.throttle * (car.speed < 0 ? 2.5 : 1);
  else if (inp.throttle < 0) car.speed += C.CAR_ACC * 1.6 * dt * inp.throttle;
  else { const d = (inp.coast || 6) * dt; car.speed = Math.abs(car.speed) <= d ? 0 : car.speed - Math.sign(car.speed) * d; }
  car.speed = clamp(car.speed, -7, C.CAR_MAX);
  car.yaw += (inp.steer || 0) * C.CAR_TURN * dt * clamp(car.speed / 5, -1, 1);
  const fx = Math.cos(car.yaw), fz = -Math.sin(car.yaw);
  const nx = car.x + fx * car.speed * dt, nz = car.z + fz * car.speed * dt, sg = car.speed >= 0 ? 1 : -1;
  if (carBlocked(city, nx + fx * 2.1 * sg, nz + fz * 2.1 * sg) || carBlocked(city, nx, nz)) { car.speed *= -0.25; return; }
  car.x = nx; car.z = nz;
}
