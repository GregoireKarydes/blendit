// Génération de la ville et règles spatiales communes au serveur et aux clients.
// Tout est déterministe à partir de la graine : aucune donnée de la ville ne passe par le réseau.
import { CFG } from './config.js';
import { makeRng } from './rng.js';

const { B, R, S } = CFG;
export const Kf = (k) => k * S - R / 2; // centre de la k-ième rue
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

// des signes qu'on reconnaît de loin, même en formes simples
export const TIE_NAMES = { '#E63946': 'rouge', '#FFD600': 'jaune', '#2FE08C': 'verte', '#2F7BFF': 'bleue', '#FF7AB6': 'rose' };
export const ACC_NAMES = ['les mains vides', 'un ballon', 'une mallette', 'un sac à dos', 'un sac de courses', 'un chien en laisse', 'une baguette sous le bras', 'un bouquet de fleurs', 'une guitare dans le dos', 'une glace à la main'];
export function randomLook(g) {
  const out = g.pick(['trench', 'trench', 'hoodie', 'suit', 'dress', 'tshirt', 'tshirt']);
  let hat = out === 'trench' || out === 'suit' ? g.pick(['fedora', 'fedora', 'none', 'cap']) : g.pick(['none', 'none', 'cap', 'beanie']);
  if (g.r() < 0.03) hat = 'tophat'; // quelques passants chics : un haut-de-forme n'est pas une signature
  return {
    out, cOut: g.pick(OUTFITS[out]), skin: g.pick(SKINS), hair: g.pick(['short', 'short', 'long', 'bun', 'bald']), cHair: g.pick(HAIRS),
    hat, cHat: hat === 'tophat' ? '#1B1B1B' : hat === 'fedora' ? g.pick(['#3E2C23', '#2B2D42', '#7A5C3E', '#C9B79C']) : g.pick(CAP_COLORS),
    band: g.pick(Object.keys(BANDS)), glasses: g.r() < (out === 'trench' ? 0.6 : 0.25),
    legs: g.pick(['#2F2A4A', '#3A5A8C', '#1E1E24', '#C2A878', '#5C677D']),
    face: g.r() < 0.12 ? (g.r() < 0.7 ? 'stache' : 'monocle') : null,
    acc: g.pick([0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), ucol: g.pick(UMB_COLORS),
    pat: (out === 'dress' || out === 'tshirt' || out === 'hoodie') && g.r() < 0.5 ? g.pick(['pois', 'rayures']) : null, cTie: g.pick(Object.keys(TIE_NAMES)), cPack: g.pick(['#FF9F1C', '#3DDC97', '#9B5DE5', '#E63946']),
    cDog: g.pick(['#C68642', '#FFFFFF', '#2B2B2B', '#E0A878']),
    sc: g.r() < 0.07 ? 0.68 : 1, sx: g.range(0.82, 1.05), sy: g.range(0.9, 1.12),
  };
}

// Traits lisibles, utilisés par les contrats et les indices. Chaque trait a une clé comparable et un texte.
export const TRAIT_ORDER = ['hat', 'out', 'acc', 'district'];
export function traitKey(look, k) {
  if (k === 'hat') return look.hat === 'fedora' ? 'fedora:' + look.band : look.hat === 'cap' ? 'cap:' + (COLOR_NAMES[look.cHat] || '') : look.hat;
  if (k === 'out') return look.out + ':' + (COLOR_NAMES[look.cOut] || '') + ':' + (look.pat || '') + (look.out === 'suit' ? ':' + look.cTie : '');
  if (k === 'acc') return look.acc === 1 ? 'acc1:' + COLOR_NAMES[look.ucol] : 'acc' + look.acc;
  return '';
}
export function traitText(look, k) {
  if (k === 'hat') return look.hat === 'fedora' ? 'chapeau à ruban ' + look.band : look.hat === 'cap' ? 'casquette ' + fem(COLOR_NAMES[look.cHat] || '') : look.hat === 'beanie' ? 'bonnet à pompon' : look.hat === 'tophat' ? 'haut-de-forme' : look.hat === 'crown' ? 'couronne' : 'tête nue';
  if (k === 'out') {
    const fe = look.out === 'dress', col = fe ? fem(COLOR_NAMES[look.cOut] || '') : COLOR_NAMES[look.cOut] || '';
    const pat = look.pat === 'pois' ? ' à pois' : look.pat === 'rayures' ? (fe ? ' rayée' : ' rayé') : '';
    return OUTFIT_NAMES[look.out] + ' ' + col + pat + (look.out === 'suit' ? ', cravate ' + (TIE_NAMES[look.cTie] || 'rouge') : '');
  }
  if (k === 'acc') return look.acc === 1 ? 'un ballon ' + (COLOR_NAMES[look.ucol] || '') : ACC_NAMES[look.acc] || ACC_NAMES[0];
  return '';
}
export const DISTRICT_NAMES = { centre: 'centre d’affaires', residentiel: 'quartier résidentiel', vieux: 'vieux quartier', port: 'port', parc: 'parc' };

// Le monde change à chaque partie sans changer les règles : saison, heure, météo, forme de la ville, lieux, foule, événements.
export const SEASON_NAMES = { printemps: 'Printemps', ete: 'Été', automne: 'Automne', hiver: 'Hiver' };
export const TIME_NAMES = { matin: 'matin', midi: 'midi', soir: 'coucher de soleil', nuit: 'nuit' };
export const WEATHER_NAMES = { clair: 'temps clair', pluie: 'pluie', brouillard: 'brouillard', neige: 'neige', canicule: 'canicule' };
export const LANDMARK_NAMES = {
  banque: 'Banque', commissariat: 'Commissariat', fete: 'Fête foraine', stade: 'Stade', parc: 'Parc', mairie: 'Mairie', hopital: 'Hôpital', gare: 'Gare',
  commercial: 'Centre commercial', cinema: 'Cinéma', zoo: 'Zoo', piscine: 'Piscine', halle: 'Marché couvert', chantier: 'Chantier', cimetiere: 'Cimetière', universite: 'Université',
};
const WALKABLE = new Set(['parc', 'cimetiere', 'universite']);
// ville resserrée : on se croise vraiment (5×5 pâtés jusqu'à 4 joueurs, 6×6 jusqu'à 7, 7×7 au-delà)
export const sizeFor = (players) => (players <= 4 ? 5 : players <= 7 ? 6 : 7);

// Adapte un look à l'ambiance : parapluies sous la pluie, bonnets en hiver, t-shirts en été…
export function adjustLook(l, amb, g) {
  if (amb.season === 'hiver') {
    if (l.out === 'tshirt' || l.out === 'dress') { l.out = g.pick(['trench', 'hoodie']); l.cOut = g.pick(OUTFITS[l.out]); }
    if (g.r() < 0.4) { l.hat = 'beanie'; l.cHat = g.pick(CAP_COLORS); }
  }
  if (amb.season === 'ete' || amb.weather === 'canicule') {
    if (l.out === 'trench' && g.r() < 0.7) { l.out = g.pick(['tshirt', 'dress']); l.cOut = g.pick(OUTFITS[l.out]); }
    if (l.hat === 'beanie') l.hat = 'cap';
    if (g.r() < 0.35) l.glasses = true;
  }
  if (amb.time === 'nuit' && g.r() < 0.5) l.glasses = false;
  return l;
}

export function generateCity(seed, opts = {}) {
  const N = opts.N || 8;
  const g = makeRng(seed);
  const city = { seed, N, warp: { at: Infinity }, waterX: (N - 1) * S, bounds: { x0: -11.5, x1: (N - 1) * S - 0.5, z0: -11.5, z1: N * S - 0.5 } };
  const sc = (N / 8) * (N / 8);

  // ambiance
  const season = g.pick(['printemps', 'ete', 'automne', 'hiver']);
  const time = g.pick(['matin', 'midi', 'midi', 'midi', 'soir', 'soir', 'nuit']);
  const weather = g.pick({ printemps: ['clair', 'clair', 'pluie', 'brouillard'], ete: ['clair', 'clair', 'canicule', 'canicule', 'pluie'], automne: ['clair', 'pluie', 'pluie', 'brouillard'], hiver: ['clair', 'neige', 'neige', 'brouillard'] }[season]);
  city.ambiance = { season, time, weather };

  // rivière et ponts
  city.river = null;
  if (g.r() < 0.5) {
    const j = g.int(1, N - 3), bridges = [N - 1];
    const cand = [...Array(N - 1).keys()].sort(() => g.r() - 0.5);
    for (const a of cand.slice(0, N >= 8 ? 3 : 2)) bridges.push(a);
    city.river = { j, bridges };
  }

  // quartiers
  const seeds = [{ x: g.range(0.3, 0.55) * (N - 2), z: g.range(0.3, 0.6) * N, t: 'centre' }];
  for (const t of ['residentiel', 'residentiel', 'vieux', 'vieux', g.pick(['residentiel', 'vieux', 'centre'])]) seeds.push({ x: g.range(0, N - 2.5), z: g.range(0, N - 0.5), t });
  const type = [];
  for (let i = 0; i < N; i++) {
    type[i] = [];
    for (let j = 0; j < N; j++) {
      if (i === N - 1) type[i][j] = 'eau';
      else if (city.river && j === city.river.j) type[i][j] = 'riviere';
      else if (i === N - 2) type[i][j] = 'port';
      else { let best, bd = 1e9; for (const s of seeds) { const d = Math.hypot(i - s.x, j - s.z) + g.r() * 0.6; if (d < bd) { bd = d; best = s.t; } } type[i][j] = best; }
    }
  }
  city.type = type;
  const landBlock = (i, j) => i >= 0 && j >= 0 && i < N - 1 && j < N && type[i][j] !== 'eau' && type[i][j] !== 'riviere';

  // lieux remarquables tirés dans le catalogue
  const land = {}, used = new Set();
  const free = (f) => { for (let k = 0; k < 400; k++) { const i = g.int(0, N - 3), j = g.int(0, N - 1), key = i + ',' + j; if (landBlock(i, j) && !used.has(key) && (!f || f(type[i][j]))) { used.add(key); return key; } } return null; };
  const pool = ['banque', 'commissariat', 'fete', 'stade', 'mairie', 'hopital', 'gare', 'commercial', 'cinema', 'zoo', 'piscine', 'halle', 'chantier', 'cimetiere', 'universite'].sort(() => g.r() - 0.5);
  const nLand = Math.max(3, N - 2 + g.int(0, 1));
  const rule = { banque: (t) => t === 'centre', mairie: (t) => t === 'centre' || t === 'vieux', halle: (t) => t === 'vieux', commercial: (t) => t !== 'vieux', chantier: (t) => t === 'centre' || t === 'residentiel', cimetiere: (t) => t !== 'centre', zoo: (t) => t !== 'centre' };
  for (const name of pool.slice(0, nLand)) { const k = free(rule[name]) || free(); if (k) land[k] = name; }
  for (let k = 0; k < (N >= 7 ? 2 : 1); k++) { const b = free(k === 0 ? (t) => t === 'residentiel' : null); if (b) land[b] = 'parc'; }
  city.land = land;
  const blocksOf = (f) => { const out = []; for (let i = 0; i < N - 1; i++) for (let j = 0; j < N; j++) if (landBlock(i, j) && f(i, j)) out.push([i, j]); return out; };
  const parks = blocksOf((i, j) => land[i + ',' + j] === 'parc');
  const lmBlock = (name) => { const k = Object.keys(land).find((key) => land[key] === name); return k ? k.split(',').map(Number) : null; };

  // maisons d'habitation où l'on peut se cacher (porte côté trottoir)
  const houses = [], resTrees = [];
  for (const [i, j] of blocksOf((i, j) => type[i][j] === 'residentiel' && !land[i + ',' + j])) {
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const hx = i * S + 8 + a * 10, hz = j * S + 8 + b * 10;
      if (g.r() < 0.15) { resTrees.push([hx, hz]); continue; }
      const w = g.range(5.5, 7.5), d = g.range(5, 6.3), h = g.range(3.4, 5.2), ry = a ? Math.PI / 2 : -Math.PI / 2;
      houses.push({ id: houses.length, i, j, hx, hz, ry, w, d, h, x: a ? i * S + B - 1.6 : i * S + 1.6, z: hz });
    }
  }
  city.houses = houses; city.resTrees = resTrees;

  // camions-restaurants (et leur file d'attente)
  const trucks = [];
  for (const [i, j] of blocksOf((i, j) => type[i][j] === 'vieux' || type[i][j] === 'centre' || land[i + ',' + j] === 'parc').sort(() => g.r() - 0.5).slice(0, 3 + Math.round(2 * sc))) {
    const x = i * S + g.range(6, B - 6), z = j * S - 1.4;
    if (city.river && j === city.river.j + 1) continue;
    trucks.push({ x, z, yaw: Math.PI, qx: x - 1.6, qz: j * S + 1.5 });
  }
  city.trucks = trucks;

  // ---------- la foule ----------
  const people = [];
  const add = (p) => { p.W = city.warp; p.id = people.length; p.look = adjustLook(p.look || randomLook(g), city.ambiance, g); people.push(p); return p; };
  const loopBlocks = blocksOf(() => true);
  const pickLoopBlock = () => { for (;;) { const [i, j] = g.pick(loopBlocks); if (i === N - 2 && g.r() < 0.5) continue; return [i, j]; } };
  const nLoop = Math.round(105 * sc), nIdle = Math.round(12 * sc); // moins de monde : chaque passant compte
  // la plupart des promeneurs s'arrêtent de temps en temps : téléphone, regard autour, lacet à refaire
  for (let k = 0; k < nLoop; k++) { const [i, j] = pickLoopBlock(); const P = g.range(16, 40); { const dir = g.r() < 0.5 ? 1 : -1; add({ kind: 'loop', lane: dir > 0 ? 1.0 + g.r() * 0.4 : 2.0 + g.r() * 0.5, x0: i * S, z0: j * S, s0: g.r() * 4 * (B - 3), dir, sp: g.range(1.2, 2.0), P: g.r() < 0.75 ? P : 0, D: g.range(1.5, 5), ph: g.r() * P, ges: g.pick(['phone', 'phone', 'look', 'shoe']) }); } }
  for (let k = 0; k < nIdle; k++) { const [i, j] = pickLoopBlock(); const q = perimPos({ x0: i * S, z0: j * S, dir: 1 }, g.r() * 4 * (B - 3)); add({ kind: 'idle', ix: q.x, iz: q.z, yaw0: g.r() * 6.28, x0: i * S, z0: j * S }); }
  // groupes qui discutent
  for (let k = 0; k < Math.round(9 * sc); k++) {
    const [i, j] = pickLoopBlock(); const c = perimPos({ x0: i * S, z0: j * S, dir: 1 }, g.r() * 4 * (B - 3)); const n = g.int(2, 4);
    for (let m = 0; m < n; m++) { const a = (m / n) * 6.28 + g.r() * 0.3; add({ kind: 'group', ix: c.x + Math.cos(a) * 1.9, iz: c.z + Math.sin(a) * 1.9, yaw0: Math.atan2(Math.sin(a), -Math.cos(a)), x0: i * S, z0: j * S }); }
  }
  // files d'attente aux camions-restaurants
  for (const tr of trucks) { const n = g.int(2, 4); for (let m = 0; m < n; m++) add({ kind: 'queue', ix: tr.qx - m * 2.1, iz: tr.qz + g.range(-0.15, 0.15), yaw0: 0, x0: Math.floor(tr.qx / S) * S, z0: Math.floor(tr.qz / S) * S }); }
  // musiciens de rue et attroupements, enfants qui jouent, dans les parcs
  for (const [i, j] of parks) {
    const cx = i * S + B / 2, cz = j * S + B / 2;
    if (g.r() < 0.7) { add({ kind: 'show', ix: cx + 5, iz: cz - 5, yaw0: g.r() * 6, perf: true, x0: i * S, z0: j * S }); for (let m = 0; m < g.int(5, 8); m++) { const a = m * 0.9 + g.r() * 0.3; add({ kind: 'show', ix: cx + 5 + Math.cos(a) * 2.6, iz: cz - 5 + Math.sin(a) * 2.6, yaw0: Math.atan2(Math.sin(a), -Math.cos(a)), x0: i * S, z0: j * S }); } }
    for (let m = 0; m < g.int(3, 6); m++) { const l = randomLook(g); l.sc = 0.62; add({ kind: 'kid', cx: cx - 5 + g.range(-2, 2), cz: cz + 5 + g.range(-2, 2), r: g.range(2, 5), a0: g.r() * 6.28, w: g.range(0.5, 0.9) * (g.r() < 0.5 ? 1 : -1), look: l, x0: i * S, z0: j * S }); }
  }
  // joggeurs et touristes en groupe guidé : boucles de 2×2 pâtés
  const superRects = [];
  for (let i = 0; i < N - 3; i++) for (let j = 0; j < N - 1; j++) if ([0, 1].every((a) => [0, 1].every((b) => landBlock(i + a, j + b)))) superRects.push({ x0: i * S + 1.5, z0: j * S + 1.5, x1: (i + 1) * S + B - 1.5, z1: (j + 1) * S + B - 1.5 });
  if (superRects.length) {
    for (let k = 0; k < Math.round(10 * sc); k++) { const r = g.pick(superRects); add({ kind: 'jog', rect: r, s0: g.r() * 400, dir: g.r() < 0.5 ? 1 : -1, sp: g.range(3.2, 3.9), x0: Math.floor(r.x0 / S) * S, z0: Math.floor(r.z0 / S) * S }); }
    for (let k = 0; k < 2; k++) {
      const r = g.pick(superRects), s0 = g.r() * 400, dir = g.r() < 0.5 ? 1 : -1, n = g.int(6, 9);
      for (let m = 0; m <= n; m++) { const l = randomLook(g); if (m === 0) { l.acc = 1; l.ucol = '#FFD23F'; } else if (g.r() < 0.5) { l.acc = 3; } add({ kind: 'tour', rect: r, s0, dir, sp: 1.0, lag: m === 0 ? 0 : 2.6 + Math.floor((m - 1) / 2) * 2.3, lat: m === 0 ? 0 : (m % 2 ? 1.15 : -1.15), look: l, x0: Math.floor(r.x0 / S) * S, z0: Math.floor(r.z0 / S) * S }); }
    }
  }

  // promeneurs et pêcheurs sur les quais (le long de la mer et de la rivière)
  const quays = [[city.waterX - 1.6, -8, city.waterX - 1.6, N * S - 16]];
  if (city.river) { const z0 = city.river.j * S, z1 = z0 + B; quays.push([-8, z0 - 1.4, city.waterX - 16, z0 - 1.4], [-8, z1 + 1.4, city.waterX - 16, z1 + 1.4]); }
  city.quays = quays;
  for (const [x0, z0, x1, z1] of quays) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    for (let k = 0; k < Math.round(len / 22); k++) add({ kind: 'quay', seg: [x0, z0, x1, z1], len, s0: g.r() * 2 * len, sp: g.range(1.0, 1.7), x0: Math.floor(x0 / S) * S, z0: Math.floor(z0 / S) * S });
    for (let k = 0; k < Math.round(len / 70); k++) { const u = g.range(0.1, 0.9), l = randomLook(g); l.hat = 'cap'; add({ kind: 'idle', fish: true, ix: x0 + (x1 - x0) * u, iz: z0 + (z1 - z0) * u, yaw0: x0 === x1 ? 0 : (z0 < (city.river?.j ?? 0) * S ? -Math.PI / 2 : Math.PI / 2), look: l, x0: Math.floor(x0 / S) * S, z0: Math.floor(z0 / S) * S }); }
  }

  // ---------- événements de décor, tirés au sort ----------
  const events = [];
  const centre = blocksOf((i, j) => type[i][j] === 'centre' && !land[i + ',' + j]);
  const vieux = blocksOf((i, j) => type[i][j] === 'vieux' && !land[i + ',' + j]);
  const cand = [];
  if (centre.length) cand.push('pointe');
  if (lmBlock('mairie')) cand.push('mariage');
  if (centre.length || vieux.length) cand.push('tournage');
  if (vieux.length) cand.push('braderie');
  if (superRects.length) cand.push('parade');
  cand.push('accident', 'livraison');
  if (parks.length) cand.push('concert');
  if (lmBlock('stade')) cand.push('match');
  const chosen = cand.sort(() => g.r() - 0.5).slice(0, Math.min(cand.length, g.int(5, 7)));
  const slots = chosen.map((_, k) => 25 + (k / chosen.length) * 560 + g.range(0, 60)).sort(() => g.r() - 0.5);
  const LABELS = { pointe: 'Heure de pointe au centre', mariage: 'Mariage à la mairie', tournage: 'Tournage de film', braderie: 'Braderie dans le vieux quartier', parade: 'Parade en ville', accident: 'Accident et dépanneuse', livraison: 'Livraison qui bloque une rue', concert: 'Concert au parc', match: 'Sortie du match au stade' };
  const gather = (ev, n, spots, extra = {}) => { for (let m = 0; m < n; m++) { const [x, z, yaw] = spots(m); add({ kind: 'event', ev: ev.id, win: [ev.start, ev.end], ix: x, iz: z, yaw0: yaw, door: { x: x + (ev.dx || 0), z: z + (ev.dz || 0) }, x0: Math.floor(x / S) * S, z0: Math.floor(z / S) * S, ...extra }); } };
  chosen.forEach((kind, k) => {
    const start = Math.round(kind === 'match' ? g.range(430, 560) : slots[k]), dur = Math.round(g.range(90, 160));
    const ev = { id: events.length, kind, label: LABELS[kind], start, end: start + dur };
    if (kind === 'pointe') {
      const n = Math.round(28 * sc);
      for (let m = 0; m < n; m++) { const [i, j] = g.pick(centre); const l = randomLook(g); l.out = 'suit'; l.cOut = g.pick(OUTFITS.suit); if (g.r() < 0.6) l.acc = 2; add({ kind: 'loop', win: [start, start + dur], rush: true, x0: i * S, z0: j * S, s0: g.r() * 4 * (B - 3), dir: g.r() < 0.5 ? 1 : -1, sp: g.range(1.6, 2.1), look: l }); }
      const [i, j] = centre[0]; ev.x = i * S + B / 2; ev.z = j * S + B / 2;
    } else if (kind === 'mariage') {
      const [i, j] = lmBlock('mairie'); ev.x = i * S + B / 2; ev.z = j * S + B - 1.5; ev.dz = 10;
      gather(ev, 14, (m) => [i * S + 6 + (m % 7) * 2.2, j * S + B - (m < 7 ? 0.8 : 2.3), -Math.PI / 2]);
    } else if (kind === 'tournage' || kind === 'braderie') {
      const [i, j] = g.pick(kind === 'braderie' ? vieux : centre.concat(vieux)); ev.x = i * S + B / 2; ev.z = j * S + 1.5; ev.dz = -9;
      const n = kind === 'braderie' ? 18 : 9;
      gather(ev, n, (m) => [i * S + 3 + (m / n) * (B - 6) + g.range(-0.4, 0.4), j * S + g.range(0.6, 2.4), g.r() * 6.28]);
    } else if (kind === 'parade') {
      const r = g.pick(superRects), s0 = g.r() * 300; ev.rect = r; ev.s0 = s0; ev.x = (r.x0 + r.x1) / 2; ev.z = (r.z0 + r.z1) / 2;
      for (let m = 0; m < 6; m++) { const l = randomLook(g); l.out = g.pick(['hoodie', 'dress', 'tshirt']); l.cOut = g.pick(OUTFITS[l.out]); add({ kind: 'tour', win: [start, start + dur], rect: r, s0, dir: 1, sp: 1.1, lag: 5 + Math.floor(m / 2) * 3.2, lat: (m % 2 ? 1 : -1) * 1.4, look: l, x0: Math.floor(r.x0 / S) * S, z0: Math.floor(r.z0 / S) * S }); }
    } else if (kind === 'accident' || kind === 'livraison') {
      const a = g.int(1, N - 2), b = g.int(1, N - 1); ev.x = Kf(a); ev.z = Kf(b); ev.axis = g.r() < 0.5 ? 'x' : 'z';
      if (city.river && (b === city.river.j || b === city.river.j + 1)) ev.z = Kf(b === city.river.j ? b - 1 : b + 1 > N ? b - 2 : b + 1);
      if (kind === 'accident') { ev.dx = 8; gather(ev, 8, (m) => [ev.x + 7.5 + (m % 4) * 1.1, ev.z + 7.5 + Math.floor(m / 4) * 1.2, Math.PI * 0.75]); }
    } else if (kind === 'concert') {
      const [i, j] = g.pick(parks); ev.x = i * S + B / 2; ev.z = j * S + 6; ev.dz = -9;
      gather(ev, Math.round(22 * sc) + 6, (m) => [i * S + 5 + (m % 8) * 2.1 + g.range(-0.3, 0.3), j * S + 11 + Math.floor(m / 8) * 2 + g.range(-0.3, 0.3), Math.PI / 2], { dance: true });
    } else if (kind === 'match') {
      const [i, j] = lmBlock('stade'); ev.x = i * S + B / 2; ev.z = j * S + B / 2;
      for (let m = 0; m < Math.round(26 * sc); m++) { const bi = Math.max(0, Math.min(N - 3, i + g.int(-1, 1))), bj = Math.max(0, Math.min(N - 1, j + g.int(-1, 1))); if (!landBlock(bi, bj)) continue; const l = randomLook(g); l.out = 'hoodie'; l.cOut = g.pick(['#FF5A5F', '#3A86FF']); l.hat = g.r() < 0.5 ? 'beanie' : 'cap'; l.cHat = l.cOut; add({ kind: 'loop', win: [start, start + dur], rush: true, x0: bi * S, z0: bj * S, s0: g.r() * 4 * (B - 3), dir: g.r() < 0.5 ? 1 : -1, sp: g.range(1.5, 2.1), look: l }); }
    }
    events.push(ev);
  });
  city.events = events.sort((a, b) => a.start - b.start);
  city.people = people;
  for (const p of people) if (p.kind === 'idle' || p.kind === 'group' || p.kind === 'queue' || p.kind === 'show' || p.kind === 'event') { p.ix ??= 0; p.iz ??= 0; }

  // voitures garées le long des trottoirs
  const parked = [];
  const TYPES = [['sedan', 34], ['compact', 22], ['taxi', 8], ['van', 10], ['pickup', 8], ['sport', 8], ['icecream', 3]];
  const pickType = () => { let r = g.r() * 93; for (const [k, w] of TYPES) { if ((r -= w) < 0) return k; } return 'sedan'; };
  const COLS = ['#FF5A5F', '#3DDC97', '#3A86FF', '#FFD23F', '#F4F1E8', '#B39DDB', '#FF9F1C', '#F15BB5', '#2B2D42', '#06D6A0'];
  const nPark = Math.round(CFG.PARKED_CARS * sc);
  for (let tries = 0; parked.length < nPark && tries < 800; tries++) {
    const axis = g.r() < 0.5 ? 'x' : 'z', k = g.int(0, axis === 'x' ? N : N - 1), side = g.r() < 0.5 ? 1 : -1;
    const along = g.int(0, N - 2) * S + g.range(8, S - 8) - R / 2, line = Kf(k);
    if (axis === 'x' && (along < -2 || along > city.waterX - 8)) continue;
    if (axis === 'z' && (along < -2 || along > N * S - 8)) continue;
    const x = axis === 'x' ? along : line + side * 4.6, z = axis === 'x' ? line + side * 4.6 : along;
    if (isWater(city, x, z) || isWater(city, x + 3, z) || isWater(city, x - 3, z) || isWater(city, x, z + 3) || isWater(city, x, z - 3)) continue;
    if (parked.some((c) => Math.hypot(c.x - x, c.z - z) < 7) || trucks.some((c) => Math.hypot(c.x - x, c.z - z) < 8)) continue;
    const yaw = axis === 'x' ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    const type = pickType();
    parked.push({ id: parked.length, x, z, yaw, type, color: type === 'taxi' ? '#FFD23F' : type === 'icecream' ? '#F7A8C8' : g.pick(COLS) });
  }
  city.parked = parked;
  // ---------- mobilier qu'on peut utiliser ----------
  // lignes de bus : allers-retours sur une rue horizontale, arrêts des deux côtés
  const lines = [...Array(N - 1).keys()].map((k) => k + 1).filter((k) => !city.river || (k !== city.river.j && k !== city.river.j + 1));
  city.buses = []; city.stops = [];
  const nLines = Math.min(lines.length, N >= 7 ? 2 : 1);
  for (let l = 0; l < nLines; l++) {
    const k = lines.splice(g.int(0, lines.length - 1), 1)[0], z = Kf(k), last = N - 2;
    const xs = [0, Math.round(last / 2), last].map((i) => i * S + B / 2); // arrêts au milieu des pâtés, sur le trottoir
    for (const x of xs) for (const side of [1, -1]) city.stops.push({ id: city.stops.length, x, z: z + side * 7.4, side, line: z });
    const legs = []; let t = 0; const V = 7.5, D = 7; // vitesse et temps d'arrêt
    const route = [[xs[0], 1], [xs[1], 1], [xs[2], -1], [xs[1], -1]]; // départ, arrêts, demi-tour
    for (let q = 0; q < route.length; q++) {
      const [xa, dir] = route[q], xb = route[(q + 1) % route.length][0];
      legs.push({ t0: t, t1: t + D, xa, xb: xa, dir, stop: xa }); t += D;
      const nd = xb > xa ? 1 : -1; legs.push({ t0: t, t1: t + Math.abs(xb - xa) / V, xa, xb, dir: nd, stop: null }); t += Math.abs(xb - xa) / V;
    }
    for (let b = 0; b < 2; b++) city.buses.push({ id: city.buses.length, line: z, legs, P: t, off: b * t / 2 + g.range(0, 6), color: ['#E63946', '#2F7BFF', '#FFB21E'][(l + b) % 3] });
  }
  // toilettes publiques (sanisettes) au coin de quelques pâtés de maisons
  city.toilets = [];
  for (let k = 0, tries = 0; k < Math.max(3, N - 2) && tries < 60; tries++) {
    const bi = g.int(0, N - 3), bj = g.int(0, N - 1), s = g.range(3, B - 6) + g.int(0, 3) * (B - 3);
    const blk = { x0: bi * S, z0: bj * S, dir: 1 }, door = perimPos({ ...blk, lane: 1.3 }, s), box = perimPos({ ...blk, lane: 3.4 }, s);
    if (walkBlocked(city, door.x, door.z) || city.toilets.some((w) => Math.hypot(w.x - box.x, w.z - box.z) < 40) || city.stops.some((st) => Math.hypot(st.x - door.x, st.z - door.z) < 8)) continue;
    city.toilets.push({ id: k++, x: box.x, z: box.z, dx: door.x, dz: door.z, yaw: Math.atan2(-(door.z - box.z), door.x - box.x), P: g.range(40, 70), a: g.range(0, 40), len: g.range(8, 16) });
  }
  return city;
}
// où est le bus à l'instant t (fonction pure, identique sur le serveur et chez tous les joueurs)
export function busPos(bus, t) {
  const u = (((t + bus.off) % bus.P) + bus.P) % bus.P;
  const L = bus.legs.find((l) => u >= l.t0 && u < l.t1) || bus.legs[0];
  const k = L.t1 > L.t0 ? (u - L.t0) / (L.t1 - L.t0) : 0, x = L.xa + (L.xb - L.xa) * k;
  return { x, z: bus.line + L.dir * 2.6, yaw: L.dir > 0 ? 0 : Math.PI, dir: L.dir, stopX: L.stop, side: L.dir, leave: L.stop != null ? L.t1 - u : 0 };
}
// un passant occupe-t-il ces toilettes ? (fonction pure : les joueurs ne peuvent pas savoir qui est dedans)
export function wcNpcBusy(w, t) { const u = (((t + w.a) % w.P) + w.P) % w.P; return u < w.len; }

// Les événements en cours et à venir, pour l'affichage
export function cityEvents(city, t) {
  return { now: city.events.filter((e) => t >= e.start && t < e.end), next: city.events.find((e) => e.start > t) || null };
}
export function ambianceText(city) {
  const a = city.ambiance;
  return `${SEASON_NAMES[a.season]} · ${TIME_NAMES[a.time]} · ${WEATHER_NAMES[a.weather]}`;
}

// ---------- passants : position en fonction pure du temps ----------
export function perimPos(p, s) {
  const o = p.lane ?? 1.5, L = B - 3, P = 4 * L; // les passants gardent leur droite : on ne se rentre plus dedans
  s = ((s % P) + P) % P;
  const seg = Math.floor(s / L), u = s % L;
  const pts = [[p.x0 + o + u, p.z0 + o, 0], [p.x0 + B - o, p.z0 + o + u, -Math.PI / 2], [p.x0 + B - o - u, p.z0 + B - o, Math.PI], [p.x0 + o, p.z0 + B - o - u, Math.PI / 2]][seg];
  return { x: pts[0], z: pts[1], yaw: pts[2] + (p.dir < 0 ? Math.PI : 0) };
}
export function rectPos(r, s, dir) {
  const w = r.x1 - r.x0, h = r.z1 - r.z0, P = 2 * (w + h);
  s = ((s % P) + P) % P;
  let q;
  if (s < w) q = [r.x0 + s, r.z0, 0];
  else if (s < w + h) q = [r.x1, r.z0 + s - w, -Math.PI / 2];
  else if (s < 2 * w + h) q = [r.x1 - (s - w - h), r.z1, Math.PI];
  else q = [r.x0, r.z1 - (s - 2 * w - h), Math.PI / 2];
  return { x: q[0], z: q[1], yaw: q[2] + (dir < 0 ? Math.PI : 0) };
}
const ENTER = 5;
// Temps de la foule : pendant la panique générale, tout le monde accélère (même calcul partout)
export const crowdT = (p, t) => (p.W && t > p.W.at ? t + (t - p.W.at) * CFG.PANIC_CROWD : t);
// Fuite après un meurtre : la personne court (son temps accélère) dans le sens qui l'éloigne du drame.
export const FLEE = { RUN: 3.4, DUR: 5, R: 24 };
const fleeK = (p, t) => { let k = 0, run = false; for (const f of p.F) { const u = t - f.t0; if (u <= 0) continue; k += f.s * (FLEE.RUN - 1) * Math.min(u, FLEE.DUR); if (u < FLEE.DUR) run = f; } return [k, run]; };
// Quelques passants « bizarres » bougent comme des joueurs : petits sprints, demi-tours soudains.
// Ainsi, courir ou faire demi-tour ne prouve plus qu'on est un joueur.
const QUIRK = { RUN: 1.8, LEN: 2.2 };
function quirk(p, t) {
  if (p.kind !== 'loop' && p.kind !== 'quay') return null;
  if (p.id % 6 !== 1) return null;
  const P = 24 + (p.id % 13) * 2, u0 = t + (p.id * 7.3) % P, b = Math.floor(u0 / P), u = u0 - b * P;
  const sum = b - 2 * Math.floor(b / 3), sign = b % 3 === 2 ? -1 : 1;
  const k = sum * QUIRK.RUN * QUIRK.LEN + sign * QUIRK.RUN * Math.min(u, QUIRK.LEN);
  return { k, run: u < QUIRK.LEN, back: u < QUIRK.LEN && sign < 0 };
}
// Faux suspects : quelques passants se mettent à suivre la cible comme le ferait un joueur
// (à distance, avec des arrêts, des petits sprints pour rattraper). Le serveur les choisit et les envoie à tous.
function stalkLag(S, t) {
  const u = (t - S.t0) % S.P, a = S.a, d = S.d;
  return S.L0 + (u < a ? 0 : u < a + d ? u - a : u < a + 2 * d ? d - (u - a - d) : 0);
}
function stalkPos(p, t) {
  const S = p.S; if (!S || !S.tp || t < S.t0 || t > S.t1 + 3) return null;
  if (p.F && p.F.some((f) => t - f.t0 > 0 && t - f.t0 < 8)) return null; // un meurtre à côté : il fuit comme tout le monde
  const lag = stalkLag(S, t), a = npcPos(S.tp, t - lag), b = npcPos(S.tp, t - lag + 0.25);
  let dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
  if (l < 0.05) { // la cible ne bouge pas : il se poste à quelques mètres, comme s'il attendait quelqu'un
    const r = 2.6 + S.L0 * 0.35; let ang = S.L0 * 2.1 + (S.side > 0 ? 0 : Math.PI), x, z;
    for (let k = 0; k < 8; k++, ang += Math.PI / 4) { x = a.x + Math.cos(ang) * r; z = a.z + Math.sin(ang) * r; if (!S.city || !walkBlocked(S.city, x, z)) break; }
    const k0 = Math.min(1, (t - S.t0) / 3, (S.t1 + 3 - t) / 3), o = npcPosQ(p, t);
    return { ...o, x: o.x + (x - o.x) * k0, z: o.z + (z - o.z) * k0, yaw: Math.atan2(-(a.z - z), a.x - x), moving: k0 < 1, ges: k0 >= 1 ? (Math.floor((t - S.t0) / S.P) % 2 ? 'phone' : 'look') : null };
  }
  let nx = -dz / l * S.side, nz = dx / l * S.side;
  if (S.city && walkBlocked(S.city, a.x + nx, a.z + nz)) { nx = 0; nz = 0; }
  const f = { x: a.x + nx, z: a.z + nz, yaw: Math.atan2(-dz, dx) || a.yaw, moving: l > 0.05 && !(stalkLag(S, t + 0.1) > lag + 0.05), hidden: false, ges: null };
  const u = (t - S.t0) % S.P; if (u >= S.a + S.d && u < S.a + 2 * S.d) f.run = true; // il rattrape son retard en courant
  if (!f.moving) f.ges = (Math.floor((t - S.t0) / S.P) % 2) ? 'phone' : 'look'; // à l'arrêt, il fait semblant
  const k = Math.min(1, (t - S.t0) / 3, (S.t1 + 3 - t) / 3); // il rejoint puis quitte la filature en douceur
  if (k >= 1) return f;
  const o = npcPosQ(p, t); return { ...o, x: o.x + (f.x - o.x) * k, z: o.z + (f.z - o.z) * k, moving: true, ges: null };
}
export function npcPos(p, t) {
  if (p.S) { const q = stalkPos(p, t); if (q) return q; }
  return npcPosQ(p, t);
}
function npcPosQ(p, t) {
  const Q = quirk(p, t);
  if (Q) { const q = npcPosF(p, t, Q.k); if (Q.run && !q.hidden) { q.moving = true; q.run = true; q.ges = null; if (Q.back) q.yaw += Math.PI; } return q; }
  return npcPosF(p, t);
}
function npcPosF(p, t, extra = 0) {
  if (!p.F) return npcPos0(p, t + extra);
  const [k, run] = fleeK(p, t), fix = p.kind !== 'loop' && p.kind !== 'jog' && p.kind !== 'tour' && p.kind !== 'quay';
  if (fix) { // les passants immobiles partent en courant puis restent là où ils se sont réfugiés
    const q = npcPos0(p, t); let ox = 0, oz = 0;
    for (const f of p.F) { const u = t - f.t0; if (u > 0) { const d = 3.2 * Math.min(u, FLEE.DUR * 0.8); ox += f.ax * d; oz += f.az * d; } }
    q.x += ox; q.z += oz; if (run) { q.moving = true; q.run = true; q.ges = null; q.yaw = Math.atan2(-run.az, run.ax); }
    return q;
  }
  const q = npcPos0(p, t + k + extra);
  if (run) { q.moving = true; q.run = true; q.ges = null; if (run.s < 0) q.yaw += Math.PI; }
  return q;
}
function npcPos0(p, t) {
  t = crowdT(p, t);
  if (p.win && (t < p.win[0] || t > p.win[1])) return { x: p.ix ?? p.x0, z: p.iz ?? p.z0, yaw: 0, moving: false, hidden: true };
  let q;
  if (p.kind === 'loop') {
    let mt = t, stop = false;
    if (p.P) { const u = t + p.ph, c = Math.floor(u / p.P), r = u - c * p.P; mt = c * (p.P - p.D) + Math.min(r, p.P - p.D) - p.ph; stop = r > p.P - p.D; }
    q = perimPos(p, p.s0 + p.sp * p.dir * mt); q.moving = !stop; if (stop) q.ges = p.ges;
  }
  else if (p.kind === 'jog' || p.kind === 'tour') {
    q = rectPos(p.rect, p.s0 + p.sp * p.dir * t - (p.lag || 0) * p.dir, p.dir); q.moving = true;
    if (p.lat) { q.x += Math.sin(q.yaw) * p.lat; q.z += Math.cos(q.yaw) * p.lat; }
  } else if (p.kind === 'quay') {
    const [x0, z0, x1, z1] = p.seg, L = p.len, s = (((p.s0 + p.sp * t) % (2 * L)) + 2 * L) % (2 * L), back = s > L, u = (back ? 2 * L - s : s) / L;
    q = { x: x0 + (x1 - x0) * u, z: z0 + (z1 - z0) * u, yaw: Math.atan2(-(z1 - z0), x1 - x0) + (back ? Math.PI : 0), moving: true };
  } else if (p.kind === 'kid') {
    const a = p.a0 + p.w * t; q = { x: p.cx + Math.cos(a) * p.r, z: p.cz + Math.sin(a) * p.r, yaw: Math.atan2(-Math.cos(a) * p.w, -Math.sin(a) * p.w), moving: true };
  } else { q = { x: p.ix, z: p.iz, yaw: p.yaw0, moving: false }; if (p.kind === 'queue' || (p.kind === 'idle' && !p.fish)) q.ges = p.id % 3 === 0 ? 'phone' : p.id % 3 === 1 ? 'look' : null; }
  if (p.win) {
    // arrivée et départ : les passants d'un événement arrivent à pied, ceux d'une heure de pointe sortent des immeubles
    const from = p.door || (p.rush ? { x: p.x0 + B / 2, z: p.z0 + B / 2 } : null);
    if (from) {
      const k = Math.min((t - p.win[0]) / ENTER, (p.win[1] - t) / ENTER);
      if (k < 1) { const e = Math.max(0, k); q = { x: from.x + (q.x - from.x) * e, z: from.z + (q.z - from.z) * e, yaw: Math.atan2(-(q.z - from.z), q.x - from.x) + ((t - p.win[0]) / ENTER < 1 ? 0 : Math.PI), moving: true }; }
    }
  }
  return q;
}
// Peut être la cible d'un contrat : un adulte, présent toute la partie
export const canBeTarget = (p) => !p.win && p.kind !== 'kid' && (p.look.sc || 1) >= 1;
export function districtAt(city, x, z) {
  const N = city.N, i = clamp(Math.floor((x + R / 2) / S), 0, N - 1), j = clamp(Math.floor((z + R / 2) / S), 0, N - 1);
  return city.land[i + ',' + j] === 'parc' ? 'parc' : city.type[i][j];
}

// ---------- feux ----------
export function lights(t) {
  const ph = ((t % CFG.LIGHT_CYCLE) + CFG.LIGHT_CYCLE) % CFG.LIGHT_CYCLE;
  return { ew: ph < 5, ns: ph >= 6 && ph < 11, ewAmber: ph >= 5 && ph < 6, nsAmber: ph >= 11 };
}
export function intersectionAt(x, z, N = 8) {
  const a = Math.round((x + R / 2) / S), b = Math.round((z + R / 2) / S);
  if (a < 0 || a > N - 1 || b < 0 || b > N) return null;
  return Math.abs(x - Kf(a)) < R / 2 && Math.abs(z - Kf(b)) < R / 2 ? a * 16 + b : null;
}

// ---------- eau, collisions ----------
export function isWater(city, x, z) {
  if (x > city.waterX) return true;
  const rv = city.river; if (!rv || x < -12) return false;
  const z0 = rv.j * S; if (z < z0 || z > z0 + B) return false;
  const a = Math.round((x + R / 2) / S);
  return !(Math.abs(x - Kf(a)) < R / 2 && rv.bridges.includes(a));
}
function lot(city, x, z, m) {
  const N = city.N, i = Math.floor(x / S), j = Math.floor(z / S);
  if (i < 0 || j < 0 || i >= N || j >= N) return false;
  const lx = x - i * S, lz = z - j * S;
  if (lx >= B || lz >= B) return false;
  return lx > m && lx < B - m && lz > m && lz < B - m ? city.land[i + ',' + j] || city.type[i][j] : false;
}
export function walkBlocked(city, x, z) {
  const b = city.bounds;
  if (x < b.x0 || z < b.z0 || z > b.z1 || x > b.x1) return true;
  if (isWater(city, x, z)) return true;
  const l = lot(city, x, z, 3);
  return !!l && !WALKABLE.has(l);
}
export function carBlocked(city, x, z) {
  const b = city.bounds;
  if (x < b.x0 || z < b.z0 || z > b.z1) return true;
  if (isWater(city, x, z)) return false;
  return !!lot(city, x, z, 2.2);
}
export function nearestWalkable(city, x, z) {
  for (let r = 0; r < 40; r += 1.5) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!walkBlocked(city, px, pz)) return { x: px, z: pz }; }
  return { x: 1.5, z: 1.5 };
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

// ---------- hauteur des bâtiments (pour que la caméra ne passe jamais derrière un immeuble) ----------
const LM_H = { banque: 12, commissariat: 10, fete: 21, stade: 16, parc: 7, mairie: 19, hopital: 13, gare: 12, commercial: 11, cinema: 12, zoo: 9, piscine: 5, halle: 9, chantier: 24, cimetiere: 9, universite: 15 };
const TYPE_H = { centre: 44, vieux: 13, residentiel: 8, port: 22 };
export function heightAt(city, x, z) {
  const i = Math.floor(x / S), j = Math.floor(z / S);
  if (i < 0 || j < 0 || i >= city.N || j >= city.N) return 0;
  const lx = x - i * S, lz = z - j * S; if (lx < 2 || lz < 2 || lx > B - 2 || lz > B - 2) return 0;
  const lm = city.land[i + ',' + j]; return lm ? LM_H[lm] || 14 : TYPE_H[city.type[i][j]] || 0;
}
// Le segment caméra → cible traverse-t-il un bâtiment ?
export function occluded(city, cx, cy, cz, tx, ty, tz) {
  for (let k = 1; k < 28; k++) { const u = k / 28, x = cx + (tx - cx) * u, y = cy + (ty - cy) * u, z = cz + (tz - cz) * u; if (y < heightAt(city, x, z)) return true; }
  return false;
}
// Position de caméra en orbite qui voit la cible : on tourne, puis on monte si besoin
export function clearOrbit(city, tx, tz, ang, r, h) {
  for (const [dr, dh] of [[1, 1], [0.85, 1.6], [0.7, 2.4], [0.45, 3.4]]) for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, 3.14]) {
    const x = tx + Math.cos(ang + da) * r * dr, z = tz + Math.sin(ang + da) * r * dr, y = h * dh;
    if (!occluded(city, x, y, z, tx, 1.5, tz)) return { x, y, z };
  }
  return { x: tx + 2, y: 60, z: tz + 2 };
}
