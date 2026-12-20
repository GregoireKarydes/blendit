// Règles d'une partie « même cible pour tous » : tout le monde est à pied dans la foule, Voyous et policiers.
// Tous les Voyous visent la même personne ; les policiers, déguisés en passants, les arrêtent et posent des pièges.
// Une seule touche pour tuer. Quand on meurt (ou qu'on est arrêté), on revient quelques secondes plus tard avec la moitié de ses points.
import { CFG, MODE, actAt, ACT_NAMES } from '../shared/config.js';
import { makeRng } from '../shared/rng.js';
import { VoyouBot, PoliceBot } from './bots.js';
import { FLEE, busPos, wcNpcBusy, carBlocked, generateCity, npcPos, lights, intersectionAt, stepCar, randomLook, traitKey, traitText, DISTRICT_NAMES, walkBlocked, perimPos, isWater, nearestWalkable, sizeFor, canBeTarget, districtAt, adjustLook } from '../shared/city.js';
import { headline, eventHeadline, weatherHeadline, calmHeadline } from './news.js';

const TICK = 50;
const withCosm = (l, c) => { if (c === 'stache' || c === 'monocle') l.face = c; if (c === 'tophat' || c === 'crown') { l.hat = c; l.cHat = c === 'crown' ? '#FFD23F' : '#1B1B1B'; } return l; };
const r2 = (v) => Math.round(v * 100) / 100;

export function npcDistrict(city, p) {
  const i = Math.max(0, Math.min(city.N - 1, Math.round(p.x0 / CFG.S))), j = Math.max(0, Math.min(city.N - 1, Math.round(p.z0 / CFG.S)));
  return city.land[i + ',' + j] === 'parc' ? 'parc' : city.type[i][j];
}
const QNAMES = { centre: 'au centre d’affaires', residentiel: 'dans le quartier résidentiel', vieux: 'dans le vieux quartier', port: 'sur le port', parc: 'au parc', riviere: 'au bord de la rivière', eau: 'sur le port' };

export class Game {
  constructor({ players, hunter, onEnd }) {
    const police = hunter == null ? [] : Array.isArray(hunter) ? hunter : [hunter];
    this.seed = 1 + Math.floor(Math.random() * 2e9);
    this.city = generateCity(this.seed, { N: sizeFor(players.length) });
    this.rng = makeRng(this.seed ^ 0x5bd1e995);
    this.practice = players.length < 2;
    this.duration = this.practice ? CFG.PRACTICE_DURATION : CFG.GAME_DURATION;
    this.startAt = Date.now() + 4000;
    this.city.warp.at = this.duration - CFG.PANIC; this.act = 1;
    this.t = -4; this.onEnd = onEnd; this.ended = false;
    this.dead = new Set();
    this.cars = this.city.parked.map((c) => ({ id: c.id, x: c.x, z: c.z, yaw: c.yaw, speed: 0, type: c.type, color: c.color, driver: null, trunk: null, lastDriver: null, stolen: false, sinking: false, sinkT: 0, jumpT: -99, burnT: -1, wreck: false }));
    this.houses = [];
    this.bombs = []; this.news = []; this.nextCalmT = 70; this.evIdx = 0;
    this.rec = []; this.recT = 0; this.highlights = []; this.recDead = new Set();
    this.traps = []; this.decoys = []; this.marks = []; this.did = 1; this.smokes = []; this.cams = []; this.vest = null; this.bodies = [];
    this.crates = this.makeCrates();
    this.players = new Map();
    const aids = [...Array(9000).keys()].map((k) => k + 1000).sort(() => Math.random() - 0.5);
    for (const c of players) {
      const role = police.includes(c.id) ? 'policier' : 'voyou';
      const p = {
        id: c.id, name: c.name, send: c.send, bot: c.bot || null, role, aid: aids.pop(), look: withCosm(adjustLook(randomLook(this.rng), this.city.ambiance, this.rng), c.cosm), x: 0, z: 0, yaw: 0,
        mode: 'foot', carId: null, running: false, score: 0, heat: 0, heatT: 0, lastScoreT: 0, down: null, stuck: 0, item: null, // un seul objet à la fois, ramassé par terre : bombe, fumigène ou tenue
        crimeT: {}, inter: null, cd: {}, arrested: false,
        stats: { fumi: 0, couteau: 0, pousser: 0, ecraser: 0, bombe: 0, innocents: 0, rivaux: 0, flics: 0, arrests: 0, bavures: 0, morts: 0, feu: 0, vitesse: 0, vol: 0, pieges: 0, leurres: 0 },
      };
      if (c.bot) p.send = (m) => p.brain && p.brain.receive(m);
      this.spawn(p);
      this.players.set(c.id, p);
    }
    this.hunter = police.length ? { ids: [...police], orig: police } : null; // compatibilité : la « police »
    this.nextDenounceT = MODE.DENOUNCE_EVERY;
    const looks = [...this.players.values()].map((p) => ({ aid: p.aid, look: p.look }));
    for (const p of this.players.values()) {
      p.send({ type: 'start', mode: 'cible', you: p.name, seed: this.seed, N: this.city.N, panicAt: this.city.warp.at, role: p.role, practice: this.practice, duration: this.duration, startIn: 4,
        me: { aid: p.aid, look: p.look, x: p.x, z: p.z }, looks, police: police.length });
    }
    for (const p of this.players.values()) if (p.bot) p.brain = p.role === 'policier' ? new PoliceBot(this, p, p.bot) : new VoyouBot(this, p, p.bot);
    this.target = null; this.nextTargetT = 0;
    this.pushNews(weatherHeadline(this.city.ambiance.weather), 6);
    this.timer = setInterval(() => this.tick(), TICK);
  }

  all() { return [...this.players.values()]; }
  alive() { return this.all().filter((p) => !p.down); }
  voyous() { return this.all().filter((p) => p.role === 'voyou'); }
  free() { return this.voyous().filter((p) => !p.down); } // Voyous en jeu (nom gardé pour les IA)
  cops() { return this.all().filter((p) => p.role === 'policier'); }
  toAll(m, filter) { for (const p of this.players.values()) if (!filter || filter(p)) p.send(m); }
  toHunter(m) { for (const p of this.cops()) p.send(m); }
  feed(text, filter) { this.toAll({ type: 'ev', kind: 'feed', text }, filter); }
  unlocked(a) { return ['knife', 'push', 'honk', 'kill', 'exit', 'jump'].includes(a); } // plus de voitures ni de maisons
  quarter(x, z) { return QNAMES[districtAt(this.city, x, z)] || 'en ville'; }
  addScore(p, pts) { p.score = Math.max(0, p.score + pts); p.lastScoreT = this.t; }
  ready(p, k) { return (p.cd[k] || 0) <= this.t; }

  spawn(p) {
    const g = this.rng;
    for (let k = 0; k < 80; k++) {
      const bi = g.int(0, this.city.N - 3), bj = g.int(0, this.city.N - 1);
      const q = perimPos({ x0: bi * CFG.S, z0: bj * CFG.S, dir: 1 }, g.r() * 4 * (CFG.B - 3));
      if (walkBlocked(this.city, q.x, q.z)) continue;
      const others = this.alive().filter((o) => o !== p && (o.x || o.z));
      if (others.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 20) || k > 40) { p.x = q.x; p.z = q.z; return; }
    }
  }
  makeCrates() {
    const out = [], g = this.rng, n = Math.max(3, Math.round((this.city.N - 1) * this.city.N * MODE.CRATES_PER_BLOCKS));
    for (let k = 0; k < 200 && out.length < n; k++) {
      const bi = g.int(0, this.city.N - 3), bj = g.int(0, this.city.N - 1), q = perimPos({ x0: bi * CFG.S, z0: bj * CFG.S, dir: 1 }, g.r() * 4 * (CFG.B - 3));
      if (walkBlocked(this.city, q.x, q.z) || out.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 25)) continue;
      out.push({ id: out.length, x: r2(q.x), z: r2(q.z), backAt: 0, type: ['bombe', 'fumi', 'tenue'][out.length % 3] });
    }
    return out;
  }

  // ---------- la cible commune ----------
  newTarget() {
    const g = this.rng, vs = this.free();
    const cx = vs.length ? vs.reduce((a, p) => a + p.x, 0) / vs.length : this.city.waterX / 2, cz = vs.length ? vs.reduce((a, p) => a + p.z, 0) / vs.length : this.city.N * 19;
    let target = null;
    for (let k = 0; k < 300 && !target; k++) {
      const n = this.city.people[g.int(0, this.city.people.length - 1)];
      if (this.dead.has(n.id) || !canBeTarget(n)) continue;
      const q = npcPos(n, Math.max(0, this.t)), d = Math.hypot(q.x - cx, q.z - cz);
      if (k < 220 && (d > 45 || vs.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 12))) continue;
      target = n;
    }
    if (!target) return;
    let method = g.pick(['couteau', 'pousser', 'ecraser', 'bombe']);
    if (method === 'pousser') { let ok = false; for (let k = 0; k < 30 && !ok; k++) { const q = npcPos(target, Math.max(0, this.t) + k * 4); ok = this.nearWater(q.x, q.z, MODE.PUSH_WATER - 1); } if (!ok) method = 'bombe'; }
    this.target = { id: target.id, method, since: this.t, n: (this.target?.n || 0) + 1 };
    for (const p of this.voyous()) p.contract = { target: target.id, method, until: 1e9, cid: this.target.n };
    // 3 ou 4 passants proches vont « filer » la cible comme des joueurs : la police doit vraiment observer
    const tq0 = npcPos(target, Math.max(0, this.t)), stalk = [];
    const near = this.city.people.filter((n) => n !== target && !this.dead.has(n.id) && ['loop', 'idle', 'quay'].includes(n.kind) && (() => { const q = npcPos(n, Math.max(0, this.t)); return !q.hidden && Math.hypot(q.x - tq0.x, q.z - tq0.z) < 35; })());
    for (let k = 0; k < 4 && near.length; k++) {
      const n = near.splice(g.int(0, near.length - 1), 1)[0], t0 = r2(this.t + g.range(2, 10));
      const S = { tid: target.id, t0, t1: r2(t0 + g.range(35, 70)), L0: r2(g.range(2.5, 7)), P: r2(g.range(9, 16)), a: r2(g.range(4, 8)), d: r2(g.range(1.2, 3)), side: g.r() < 0.5 ? 0.45 : -0.45 };
      n.S = { ...S, tp: target, city: this.city }; stalk.push([n.id, S]);
    }
    this.toAll({ type: 'target', id: target.id, method, stalk, label: MODE.KILL[method].label, mult: MODE.FAVORED_MULT, traits: ['hat', 'out', 'acc'].map((k) => traitText(target.look, k)), n: this.target.n });
  }
  targetDown(byP, method) {
    const T = this.target; this.target = null; this.nextTargetT = this.t + MODE.NEXT_TARGET;
    for (const d of this.decoys) d.until = this.t; // les leurres disparaissent avec la cible
    this.vest = null;
    for (const p of this.voyous()) p.contract = null;
    this.toAll({ type: 'target', id: null, by: byP ? byP.name : null, method, nextIn: MODE.NEXT_TARGET });
  }

  // ---------- incidents, témoins, alertes pour la police ----------
  incident(p, x, z, noise, label, isKill, skip) {
    let w = 0; const wit = [];
    for (const n of this.city.people) {
      if (n.id === skip || this.dead.has(n.id)) continue;
      const q = npcPos(n, this.t); if (q.hidden) continue;
      if (Math.abs(q.x - x) < noise && Math.abs(q.z - z) < noise && Math.hypot(q.x - x, q.z - z) < noise) { w++; if (wit.length < 6) wit.push(n.id); }
    }
    if (p) { p.heat = Math.min(CFG.HEAT_MAX, p.heat + Math.min(2, w) + (isKill ? 1 : 0)); p.heatT = this.t; }
    if (wit.length) this.toAll({ type: 'ev', kind: 'witness', ids: wit });
    if (w > 0) { // sans témoin, personne ne prévient la police
      const r = w === 0 ? 30 : w < 3 ? 18 : 10, a = Math.random() * 6.28, o = Math.random() * r * 0.5;
      this.toHunter({ type: 'ev', kind: 'alert', x: r2(x + Math.cos(a) * o), z: r2(z + Math.sin(a) * o), r, label: label + (w ? ` · ${w} témoin${w > 1 ? 's' : ''}` : '') });
    }
    return w;
  }
  crime(p, kind, x, z) {
    if ((p.crimeT[kind] || -99) + CFG.CRIME_COOLDOWN > this.t) return;
    p.crimeT[kind] = this.t;
    const c = CFG.CRIMES[kind]; if (!c) return;
    this.addScore(p, c.pts); p.stats[kind] = (p.stats[kind] || 0) + 1;
    const w = this.incident(p, x, z, c.noise, c.label, false);
    p.send({ type: 'ev', kind: 'points', pts: c.pts, label: c.label, x: r2(x), z: r2(z), witnesses: w });
  }
  // tout le monde autour d'un meurtre part en courant, chacun dans le sens qui l'éloigne
  flee(x, z) {
    const ids = [];
    for (const n of this.city.people) {
      if (this.dead.has(n.id)) continue;
      const q = npcPos(n, this.t); if (q.hidden) continue;
      const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz); if (d > FLEE.R || d < 0.01) continue;
      const q1 = npcPos(n, this.t + 0.6), s = (q1.x - q.x) * dx + (q1.z - q.z) * dz >= 0 ? 1 : -1;
      const f = { t0: r2(this.t), s, ax: r2(dx / d), az: r2(dz / d) };
      (n.F || (n.F = [])).push(f); ids.push([n.id, s, f.ax, f.az]);
    }
    if (ids.length) this.toAll({ type: 'ev', kind: 'flee', t0: r2(this.t), ids });
  }
  // une caméra de police voit une action louche
  suspicious(p, x, z, what) {
    for (const c of this.cams) {
      if (Math.hypot(c.x - x, c.z - z) > MODE.CAM_R) continue;
      this.mark(p, MODE.MARK_TIME);
      this.toHunter({ type: 'ev', kind: 'camAlert', x: r2(x), z: r2(z), cam: c.id, aid: p.aid, text: `CAMÉRA : action suspecte (${what})` });
      return true;
    }
    return false;
  }
  // une photo par scène de crime pour la police (une explosion à plusieurs victimes ne compte qu'une fois)
  scene(x, z, w, found) { const L = this.lastScene; if (L && this.t - L.t < 4 && Math.hypot(L.x - x, L.z - z) < 12) return; this.lastScene = { t: this.t, x, z }; this.toHunter({ type: 'ev', kind: 'scene', x: r2(x), z: r2(z), w, found }); }
  nearRoad(x, z) { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; for (const d of [2.2, 3.4]) { const X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (!carBlocked(this.city, X, Z) && !isWater(this.city, X, Z)) return true; } } return false; }
  nearWater(x, z, r) { for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; for (const d of [r * 0.5, r]) if (isWater(this.city, x + Math.cos(a) * d, z + Math.sin(a) * d)) return true; } return false; }
  // la personne la plus proche : passant, joueur (Voyou ou policier) ou leurre
  nearestVictim(p, x, z, range) {
    let best = null, bd = range;
    const T = this.target && !this.dead.has(this.target.id) ? this.target.id : null;
    if (T != null) { const q = npcPos(this.city.people[T], this.t); const d = Math.hypot(q.x - x, q.z - z); if (d <= range) return { kind: 'npc', id: T, x: q.x, z: q.z, d }; }
    for (const n of this.city.people) { if (this.dead.has(n.id)) continue; const q = npcPos(n, this.t); if (q.hidden) continue; const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = { kind: 'npc', id: n.id, x: q.x, z: q.z, d }; } }
    for (const o of this.alive()) { if (o === p || o.mode !== 'foot') continue; const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; best = { kind: 'player', o, x: o.x, z: o.z, d }; } }
    for (const dc of this.decoys) { const d = Math.hypot(dc.x - x, dc.z - z); if (d < bd + 0.6) { bd = d; best = { kind: 'decoy', dc, x: dc.x, z: dc.z, d }; } }
    return best;
  }

  // il faut rester une seconde au contact (touche maintenue) : on vérifie le début du geste
  held(p, need) {
    if (p.bot) return true;
    const A = p.aim; return !!A && this.t - A.t >= need - 0.2 && Math.hypot(p.x - A.px, p.z - A.pz) < 1.8;
  }
  // ---------- tuer (une seule touche) ----------
  onKill(p, m) {
    if (p.mode !== 'foot' || this.t < p.stuck) return; // coup de couteau instantané, façon Among Us
    const aimOk = m && typeof m.tx === 'number' && typeof m.tz === 'number' && Math.hypot(m.tx - p.x, m.tz - p.z) < MODE.KILL_RANGE + 1.5;
    const v = (aimOk && this.nearestVictim(p, m.tx, m.tz, 1.1)) || this.nearestVictim(p, p.x, p.z, MODE.KILL_RANGE + 1.2); if (!v) return;
    // une seule touche : la façon de tuer dépend de la situation (bombe portée, eau à côté, route à côté, sinon couteau)
    const method = p.item === 'bombe' ? 'bombe' : this.nearWater(v.x, v.z, MODE.PUSH_WATER) ? 'pousser' : this.nearRoad(v.x, v.z) ? 'ecraser' : 'couteau';
    if (method !== 'bombe' && !this.ready(p, method)) return p.send({ type: 'ev', kind: 'cooldown', a: method, left: r2(p.cd[method] - this.t) });
    if (method !== 'bombe') p.cd[method] = this.t + MODE.KILL[method].cd;
    if (v.kind === 'decoy') return this.decoyTrap(p, v.dc);
    // gilet posé par la police : le coup rate, l'agresseur est sonné et repéré
    if (v.kind === 'npc' && this.vest && this.vest.npc === v.id && this.t < this.vest.until) {
      this.vest = null; p.stuck = this.t + MODE.VEST_STUN; this.mark(p, MODE.MARK_TIME);
      p.send({ type: 'stuck', for: MODE.VEST_STUN, why: 'vest' });
      p.send({ type: 'ev', kind: 'points', pts: 0, label: 'GILET PARE-COUPS ! La cible était protégée', x: r2(v.x), z: r2(v.z), big: true });
      this.toHunter({ type: 'ev', kind: 'camAlert', x: r2(v.x), z: r2(v.z), aid: p.aid, text: 'Le gilet a sauvé la cible : agresseur repéré !' });
      this.toAll({ type: 'ev', kind: 'vestHit', x: r2(v.x), z: r2(v.z) });
      return;
    }
    this.suspicious(p, v.x, v.z, method === 'bombe' ? 'bombe collée' : 'agression');
    if (method === 'bombe') { // bombe collée : la victime continue sa route… puis BOUM
      p.item = null;
      this.bombs.push(v.kind === 'npc' ? { npc: v.id, at: this.t + MODE.STICKY, owner: p.id } : { aid: v.o.aid, at: this.t + MODE.STICKY, owner: p.id });
      p.send({ type: 'ev', kind: 'points', pts: 0, label: `Bombe collée ! BOUM dans ${MODE.STICKY} s : éloigne-toi`, x: r2(v.x), z: r2(v.z), big: true });
      return;
    }
    if (method === 'pousser') this.toAll({ type: 'ev', kind: 'splash', x: r2(v.x), z: r2(v.z) });
    if (method === 'ecraser') this.toAll({ type: 'ev', kind: 'sound', s: 'horn', x: r2(v.x), z: r2(v.z) }); // poussé sur la route : une voiture passait…
    if (v.kind === 'player') return this.killPlayer(p, v.o, method, v.x, v.z);
    this.killNpc(p, v.id, method, v.x, v.z);
  }
  killNpc(p, npc, method, x, z, quiet) {
    if (npc == null || this.dead.has(npc)) return;
    const m = MODE.KILL[method] || MODE.KILL.couteau, isTarget = !!this.target && this.target.id === npc;
    this.dead.add(npc);
    let w0 = 0; if (p && method === 'couteau') for (const n of this.city.people) { if (n.id === npc || this.dead.has(n.id)) continue; const q = npcPos(n, this.t); if (!q.hidden && Math.abs(q.x - x) < m.noise && Math.abs(q.z - z) < m.noise && Math.hypot(q.x - x, q.z - z) < m.noise) { w0++; break; } }
    const silent = !!p && method === 'couteau' && w0 === 0;
    if (p) p.lastKillT = this.t;
    if (silent) { // personne n'a rien vu : la victime s'affaisse, on ne découvre le corps que plus tard
      this.toAll({ type: 'ev', kind: 'kill', npc, method, quiet: true, x: r2(x), z: r2(z) });
      this.bodies.push({ npc, x, z, at: this.t + MODE.DISCOVER });
    } else { this.toAll({ type: 'ev', kind: 'kill', npc, method, x: r2(x), z: r2(z), innocent: !isTarget }); this.flee(x, z); }
    const q = this.quarter(x, z);
    if (p) {
      const w = this.incident(p, x, z, m.noise, isTarget ? 'Meurtre' : 'Meurtre d’un passant', true, npc);
      if (!silent) this.scene(x, z, w, false);
      if (isTarget) {
        const fav = this.target.method === method, pts = Math.round(m.pts * (fav ? MODE.FAVORED_MULT : 1) * (this.act === 4 ? CFG.PANIC_MULT : 1) * (silent ? MODE.STEALTH_MULT : 1));
        this.addScore(p, pts); p.stats[method]++;
        p.send({ type: 'ev', kind: 'points', pts, label: `${m.label}${fav ? ' ×' + MODE.FAVORED_MULT : ''}${silent ? ' · DISCRET ×' + MODE.STEALTH_MULT : ''}${this.act === 4 ? ' · PANIQUE ×2' : ''} · cible éliminée`, x: r2(x), z: r2(z), witnesses: w, big: true });
        for (const o of this.voyous()) if (o !== p && !o.down && Math.hypot(o.x - x, o.z - z) < 30) o.send({ type: 'ev', kind: 'tooLate', x: r2(x), z: r2(z), rival: true, text: `TROP TARD ! ${p.name} a eu la cible avant toi.` });
        this.highlight(x, z, method, `${p.name} : ${m.label}`, 3 + pts / 20);
        this.pushNews(headline(method, { q }), undefined, { x, z, kind: method });
        this.targetDown(p, method);
      } else if (!quiet) {
        p.stats.innocents++;
        p.send({ type: 'ev', kind: 'points', pts: 0, label: 'Pas la cible : 0 point', x: r2(x), z: r2(z), witnesses: w });
        this.highlight(x, z, method, `${p.name} se trompe de victime`, 2);
        this.pushNews(headline(Math.random() < 0.5 ? 'innocent' : method, { q }), undefined, { x, z, kind: method });
      }
    } else if (isTarget) this.targetDown(null, method);
  }
  // un joueur tombe (tué par un autre, ou arrêté) : il revient quelques secondes plus tard avec la moitié de ses points
  down(v, by, method, x, z, arrested) {
    if (!v || v.down) return;
    if (v.mode === 'car') { const car = this.cars[v.carId]; if (car) car.driver = null; v.mode = 'foot'; v.carId = null; }
    if (v.mode === 'bus' || v.mode === 'wc') { v.mode = 'foot'; v.bus = v.wc = null; }
    v.score = Math.floor(v.score / 2); v.stats.morts++; v.item = null; v.heat = 0;
    v.down = { until: this.t + MODE.DOWN }; this.flee(x, z);
    this.toAll({ type: 'ev', kind: arrested ? 'arrest' : 'pkill', aid: v.aid, method, x: r2(x), z: r2(z), name: v.name, text: arrested ? `${by.name} a arrêté ${v.name} !` : `${v.name} s’est fait éliminer !` });
    v.send({ type: 'down', in: MODE.DOWN, cam: { x: r2(x), z: r2(z), by: by ? by.name : 'une explosion', byAid: by ? by.aid : null, method: arrested ? 'arrest' : method } });
  }
  killPlayer(p, v, method, x, z) {
    if (!v || v.down) return;
    const wasCop = v.role === 'policier';
    this.down(v, p, method, x, z, false);
    if (p) {
      const gain = wasCop ? MODE.POLICE_KILL : MODE.PLAYER_KILL;
      this.addScore(p, gain); p.stats[wasCop ? 'flics' : 'rivaux']++;
      p.send({ type: 'ev', kind: 'points', pts: gain, label: wasCop ? `C’était un policier infiltré ! (${v.name})` : `C’était un Voyou ! (${v.name})`, x: r2(x), z: r2(z), big: true });
      this.incident(p, x, z, MODE.KILL[method]?.noise || 15, 'Règlement de comptes', true);
      this.highlight(x, z, method, `${p.name} élimine ${v.name}`, 6);
      this.pushNews(headline('pkill', { name: v.name, q: this.quarter(x, z) }), undefined, { x, z, kind: method });
    }
  }
  respawn(p) {
    p.down = null; p.heat = 0; p.cd = {}; p.stuck = 0; p.mode = 'foot'; p.bus = p.wc = null; this.spawn(p);
    p.send({ type: 'respawn', x: r2(p.x), z: r2(p.z), score: p.score });
  }

  // ---------- bus : on monte à un arrêt quand le bus y est, on descend au prochain ----------
  busIn(p) {
    if (p.mode !== 'foot' || this.t < p.stuck) return;
    for (const st of this.city.stops) {
      if (Math.hypot(st.x - p.x, st.z - p.z) > 4) continue;
      const b = this.city.buses.find((b) => { const q = busPos(b, this.t); return q.stopX === st.x && q.side === st.side && Math.abs(q.z - st.line) < 4 && q.leave > 0.3; });
      if (!b) return p.send({ type: 'ev', kind: 'feed', text: 'Pas de bus à l’arrêt : attends qu’il arrive' });
      p.mode = 'bus'; p.bus = b.id; p.ges = null;
      this.toAll({ type: 'ev', kind: 'sound', s: 'bus', x: r2(st.x), z: r2(st.z) });
      return p.send({ type: 'you', mode: 'bus', bus: b.id });
    }
  }
  busOut(p) {
    if (p.mode !== 'bus') return;
    const q = busPos(this.city.buses[p.bus], this.t);
    if (q.stopX == null) return p.send({ type: 'ev', kind: 'feed', text: 'Attends le prochain arrêt pour descendre' });
    const st = this.city.stops.find((s2) => s2.x === q.stopX && s2.side === q.side && Math.abs(s2.line - this.city.buses[p.bus].line) < 1);
    p.mode = 'foot'; p.bus = null; p.x = st ? st.x + (Math.random() - 0.5) * 2 : q.x; p.z = st ? st.z : q.z;
    p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z) });
  }
  // ---------- toilettes publiques : on s'y cache, mais n'importe qui peut ouvrir la porte ----------
  wcBusy(w) { return this.all().some((o) => o.mode === 'wc' && o.wc === w.id) || wcNpcBusy(w, this.t); }
  wcIn(p, id) {
    const w = this.city.toilets[id]; if (!w || p.mode !== 'foot' || this.t < p.stuck || Math.hypot(w.dx - p.x, w.dz - p.z) > 2.6) return;
    if (this.wcBusy(w)) return p.send({ type: 'ev', kind: 'feed', text: 'C’est occupé !' });
    p.mode = 'wc'; p.wc = w.id; p.wcUntil = this.t + 25; p.ges = null; p.x = w.dx; p.z = w.dz;
    this.toAll({ type: 'ev', kind: 'sound', s: 'door', x: r2(w.dx), z: r2(w.dz) });
    p.send({ type: 'you', mode: 'wc', wc: w.id, left: 25 });
  }
  wcOut(p, text) {
    const w = this.city.toilets[p.wc]; p.mode = 'foot'; p.wc = null; if (w) { p.x = w.dx; p.z = w.dz; }
    this.toAll({ type: 'ev', kind: 'sound', s: 'flush', x: r2(p.x), z: r2(p.z) });
    p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z) }); if (text) p.send({ type: 'ev', kind: 'feed', text });
  }
  wcOpen(p, id) {
    const w = this.city.toilets[id]; if (!w || p.mode !== 'foot' || Math.hypot(w.dx - p.x, w.dz - p.z) > 2.6) return;
    const o = this.all().find((x) => x.mode === 'wc' && x.wc === w.id);
    if (!o) { this.toAll({ type: 'ev', kind: 'wcopen', id, who: wcNpcBusy(w, this.t) ? 'npc' : 'empty', x: r2(w.dx), z: r2(w.dz) }); return; }
    if (p.role === 'policier' && o.role === 'voyou') { this.wcOut(o); return this.onArrest(p, { tx: o.x, tz: o.z }); } // pris la main dans le sac
    this.toAll({ type: 'ev', kind: 'wcopen', id, who: 'player', x: r2(w.dx), z: r2(w.dz) });
    this.wcOut(o, 'Quelqu’un a ouvert la porte !');
  }
  // ---------- police ----------
  onArrest(c, m) {
    if (c.mode !== 'foot' || this.t < c.stuck) return;
    if (!this.ready(c, 'arrest')) return c.send({ type: 'ev', kind: 'cooldown', a: 'arrest', left: r2(c.cd.arrest - this.t) });
    const aimOk = m && typeof m.tx === 'number' && typeof m.tz === 'number' && Math.hypot(m.tx - c.x, m.tz - c.z) < MODE.ARREST_RANGE + 1.5;
    const v = (aimOk && this.nearestVictim(c, m.tx, m.tz, 1.1)) || this.nearestVictim(c, c.x, c.z, MODE.ARREST_RANGE + 1.2); if (!v || v.kind === 'decoy') return;
    c.cd.arrest = this.t + 1.5;
    if (v.kind === 'player' && v.o.role === 'voyou') {
      const taken = Math.max(MODE.ARREST_MIN, Math.ceil(v.o.score / 2)); // le policier empoche ce que le Voyou perd
      this.addScore(c, taken); c.stats.arrests++;
      c.send({ type: 'ev', kind: 'points', pts: taken, label: `Arrêté : ${v.o.name} ! Tu lui prends ses points`, x: r2(v.x), z: r2(v.z), big: true });
      this.highlight(v.x, v.z, 'arrest', `${c.name} arrête ${v.o.name}`, 5);
      this.pushNews(headline('arrest', { name: v.o.name }), 3, { x: v.x, z: v.z, kind: 'arrest' });
      return this.down(v.o, c, 'arrest', v.x, v.z, true);
    }
    if (v.kind === 'player') return c.send({ type: 'ev', kind: 'feed', text: 'C’est un collègue !' });
    // arrestation ratée : personne d'autre ne le sait, mais les menottes sont indisponibles un moment
    c.stats.bavures++; c.cd.arrest = this.t + MODE.MISS_LOCK;
    c.send({ type: 'ev', kind: 'miss', left: MODE.MISS_LOCK, x: r2(v.x), z: r2(v.z) });
    this.highlight(v.x, v.z, 'bavure', `${c.name} arrête un innocent`, 2.5); this.pushNews(headline('bavure', { q: this.quarter(v.x, v.z) }), 3);
  }
  onVoyouTool(p, m) {
    if (p.mode !== 'foot') return;
    const deny = (k) => p.send({ type: 'ev', kind: 'cooldown', a: k, left: r2((p.cd[k] || 0) - this.t) });
    if (m.tool === 'smoke') { // fumigène : nuage opaque, on se libère d'un piège et on n'est plus repéré
      if (p.item !== 'fumi') return p.send({ type: 'ev', kind: 'feed', text: 'Pas de fumigène : ramasse-en un par terre' });
      p.item = null; p.stuck = 0; p.stats.fumi = (p.stats.fumi || 0) + 1;
      this.marks = this.marks.filter((k) => k.aid !== p.aid);
      this.smokes.push({ x: r2(p.x), z: r2(p.z), until: this.t + MODE.SMOKE_TIME });
      this.toAll({ type: 'ev', kind: 'smoke', x: r2(p.x), z: r2(p.z), r: MODE.SMOKE_R, time: MODE.SMOKE_TIME });
      this.suspicious(p, p.x, p.z, 'fumigène');
      return;
    }
    if (m.tool === 'outfit') { // changer de tenue : nouvelle apparence, on n'est plus repéré
      if (p.item !== 'tenue') return p.send({ type: 'ev', kind: 'feed', text: 'Pas de déguisement : ramasse-en un par terre' });
      if (this.t < p.stuck) return;
      p.item = null; p.stuck = this.t + MODE.OUTFIT_TIME;
      p.look = adjustLook(randomLook(this.rng), this.city.ambiance, this.rng);
      this.marks = this.marks.filter((k) => k.aid !== p.aid);
      this.toAll({ type: 'look', aid: p.aid, look: p.look, puff: [r2(p.x), r2(p.z)] });
      p.send({ type: 'stuck', for: MODE.OUTFIT_TIME, why: 'outfit' });
      this.suspicious(p, p.x, p.z, 'changement de tenue');
    }
  }
  onTool(c, m) {
    return; // la police n'a plus d'outils : elle observe et arrête (E)
    if (c.mode !== 'foot' || this.t < c.stuck) return;
    const deny = (k) => c.send({ type: 'ev', kind: 'cooldown', a: k, left: r2((c.cd[k] || 0) - this.t) });
    if (m.tool === 'cam') { // caméra : alerte « action suspecte » si un Voyou agit dans son champ
      if (!this.ready(c, 'cam')) return deny('cam');
      c.cd.cam = this.t + MODE.CAM_EVERY;
      const mine = this.cams.filter((k) => k.owner === c.id); if (mine.length >= MODE.CAM_MAX) this.cams.splice(this.cams.indexOf(mine[0]), 1);
      this.cams.push({ id: this.did++, x: r2(c.x), z: r2(c.z), owner: c.id });
      return c.send({ type: 'ev', kind: 'feed', text: `Caméra posée : elle surveille ${MODE.CAM_R} m autour` });
    }
    if (m.tool === 'vest') { // gilet pare-coups sur la cible : la prochaine attaque rate
      if (!this.ready(c, 'vest')) return deny('vest');
      if (!this.target) return c.send({ type: 'ev', kind: 'feed', text: 'Pas de cible en ce moment' });
      const q = npcPos(this.city.people[this.target.id], this.t);
      if (Math.hypot(q.x - c.x, q.z - c.z) > MODE.VEST_RANGE) return c.send({ type: 'ev', kind: 'feed', text: 'Approche-toi de la cible pour lui glisser le gilet' });
      c.cd.vest = this.t + MODE.VEST_EVERY; this.vest = { npc: this.target.id, until: this.t + 60 };
      return c.send({ type: 'ev', kind: 'feed', text: 'Gilet posé : la prochaine attaque contre la cible ratera' });
    }
    if (m.tool === 'trap') { // piège à filet invisible pour les Voyous, posé à ses pieds
      if (!this.ready(c, 'trap')) return deny('trap');
      c.cd.trap = this.t + MODE.TRAP_EVERY; c.stats.pieges++;
      const mine = this.traps.filter((t) => t.owner === c.id); if (mine.length >= MODE.TRAP_MAX) this.traps.splice(this.traps.indexOf(mine[0]), 1);
      this.traps.push({ x: r2(c.x), z: r2(c.z), owner: c.id });
      return c.send({ type: 'ev', kind: 'feed', text: 'Piège posé : un Voyou qui marche dessus sera immobilisé' });
    }
    if (m.tool === 'decoy') { // leurre : un sosie de la cible marche près d'elle
      if (!this.ready(c, 'decoy')) return deny('decoy');
      if (!this.target) return c.send({ type: 'ev', kind: 'feed', text: 'Pas de cible en ce moment' });
      c.cd.decoy = this.t + MODE.DECOY_EVERY; c.stats.leurres++;
      const tp = this.city.people[this.target.id], q = npcPos(tp, this.t), a = Math.random() * 6.28;
      let x = q.x + Math.cos(a) * 6, z = q.z + Math.sin(a) * 6; if (walkBlocked(this.city, x, z)) ({ x, z } = nearestWalkable(this.city, x, z));
      this.decoys.push({ id: this.did++, x, z, yaw: 0, until: this.t + MODE.DECOY_TIME, owner: c.id, ang: a, cx: x, cz: z });
      return c.send({ type: 'ev', kind: 'feed', text: 'Leurre en place : un sosie de la cible se promène' });
    }
    if (m.tool === 'flair') { // flair : les Voyous pressés ou « chauds » autour de soi se trahissent
      if (!this.ready(c, 'flair')) return deny('flair');
      c.cd.flair = this.t + MODE.FLAIR_EVERY;
      const found = this.free().filter((p) => p.mode === 'foot' && Math.hypot(p.x - c.x, p.z - c.z) < MODE.FLAIR_RADIUS && (p.running || (p.spd || 0) > 2.25 || this.t - (p.ranT || -99) < 10 || p.heat >= 1));
      for (const p of found) this.mark(p, MODE.FLAIR_TIME);
      return c.send({ type: 'ev', kind: 'flair', x: r2(c.x), z: r2(c.z), r: MODE.FLAIR_RADIUS, n: found.length });
    }
  }
  mark(p, time) { this.marks = this.marks.filter((k) => k.aid !== p.aid); this.marks.push({ aid: p.aid, until: this.t + time }); }
  catchIn(p, why) { // un Voyou pris au piège ou par le leurre : immobilisé et repéré par la police
    p.stuck = this.t + MODE.TRAP_STUCK; this.mark(p, MODE.MARK_TIME);
    p.send({ type: 'stuck', for: MODE.TRAP_STUCK, why });
    this.toAll({ type: 'ev', kind: 'caught', x: r2(p.x), z: r2(p.z), why });
    this.toHunter({ type: 'ev', kind: 'feed', text: why === 'decoy' ? 'Le leurre a marché : un Voyou est repéré !' : 'Un Voyou est pris dans ton piège !' });
    this.highlight(p.x, p.z, 'piege', why === 'decoy' ? `${p.name} attaque le leurre` : `${p.name} marche sur un piège`, 3);
  }
  decoyTrap(p, dc) {
    this.decoys = this.decoys.filter((d) => d !== dc);
    this.toAll({ type: 'ev', kind: 'decoy', x: r2(dc.x), z: r2(dc.z) });
    p.send({ type: 'ev', kind: 'points', pts: 0, label: 'C’ÉTAIT UN LEURRE !', x: r2(dc.x), z: r2(dc.z), big: true });
    this.catchIn(p, 'decoy');
  }

  // ---------- la Gazette et le replay ----------
  pushNews(text, delay, loc) { if (text) { this.news.push({ at: this.t + (delay ?? 5 + Math.random() * 6), text, loc }); (this.allNews || (this.allNews = [])).push(text); } }
  highlight(x, z, kind, title, weight) { if (this.t >= 0) this.highlights.push({ t: this.t, x: r2(x), z: r2(z), kind, title, w: weight }); }
  record() {
    const chars = this.all().filter((p) => p.x || p.z).map((p) => [p.aid, r2(p.x), r2(p.z), r2(p.yaw || 0), p.mode === 'car' ? p.carId : -1, p.down ? 1 : 0]);
    const cars = this.cars.filter((c) => c.stolen).map((c) => [c.id, r2(c.x), r2(c.z), r2(c.yaw), c.sinking ? r2(c.sinkT) : -1, c.wreck ? 2 : 0, 0]);
    const nd = []; for (const id of this.dead) if (!this.recDead.has(id)) { this.recDead.add(id); nd.push(id); }
    this.rec.push({ t: r2(this.t), chars, cars, nd });
  }
  replay() {
    const hs = [...this.highlights].sort((a, b) => b.w - a.w).slice(0, 4).sort((a, b) => a.t - b.t);
    return hs.map((h) => {
      const t0 = Math.max(0, h.t - 6), t1 = h.t + 3;
      const before = []; for (const f of this.rec) if (f.t < t0) before.push(...f.nd);
      return { ...h, t0, t1, dead: before, frames: this.rec.filter((f) => f.t >= t0 && f.t <= t1) };
    });
  }

  // ---------- voitures ----------
  drive(p, car) { car.driver = p.id; car.lastDriver = p.id; p.mode = 'car'; p.carId = car.id; p.inter = null; p.send({ type: 'you', mode: 'car', carId: car.id, car: { x: car.x, z: car.z, yaw: car.yaw, speed: car.speed } }); }
  leaveCar(p, jump) {
    const car = this.cars[p.carId]; if (!car) return;
    car.driver = null; car.lastDriver = p.id; if (jump) car.jumpT = this.t;
    p.mode = 'foot'; p.carId = null;
    const side = jump ? 3.2 : 2.6;
    let x = car.x + Math.sin(car.yaw) * side, z = car.z + Math.cos(car.yaw) * side;
    if (walkBlocked(this.city, x, z)) { x = car.x - Math.sin(car.yaw) * side; z = car.z - Math.cos(car.yaw) * side; }
    if (walkBlocked(this.city, x, z)) ({ x, z } = nearestWalkable(this.city, car.x, car.z));
    p.x = x; p.z = z;
    p.send({ type: 'you', mode: 'foot', x: r2(x), z: r2(z), jump: !!jump });
  }
  carSinks(car) {
    car.sinking = true; car.sinkT = this.t; car.speed = 0;
    if (car.driver != null) {
      const p = this.players.get(car.driver);
      if (p) { car.driver = null; p.mode = 'foot'; p.carId = null; this.down(p, null, 'plongeon', car.x, car.z, false); this.highlight(car.x, car.z, 'noye', `${p.name} finit dans l’eau`, 3); this.pushNews(headline('noye', { q: this.quarter(car.x, car.z) })); }
    }
  }
  freeCarNear(x, z, range) {
    let best = null, bd = range;
    for (const c of this.cars) { if (c.driver != null || c.sinking || c.wreck) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
    return best;
  }

  // ---------- messages ----------
  message(id, m) {
    const p = this.players.get(id); if (!p || this.ended || p.down || this.t < 0) return;
    if (m.type === 'state') return this.onState(p, m);
    if (m.type === 'act') return this.onAct(p, m);
    if (m.type === 'tool') return p.role === 'policier' ? this.onTool(p, m) : this.onVoyouTool(p, m);
  }
  onState(p, m) {
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    if (p.mode === 'bus' || p.mode === 'wc') return; // dans le bus ou aux toilettes : on ne bouge pas soi-même
    p.running = !!m.running;
    if (p.mode === 'car') {
      const car = this.cars[p.carId]; const s = m.car || {};
      if (!car || car.sinking || car.wreck || num(s.x) == null || num(s.z) == null) return;
      if (Math.hypot(s.x - car.x, s.z - car.z) > 30) return;
      car.x = s.x; car.z = s.z; car.yaw = num(s.yaw) ?? car.yaw; car.speed = Math.max(-8, Math.min(CFG.CAR_MAX + 1, num(s.speed) ?? 0));
      p.x = car.x; p.z = car.z; p.yaw = car.yaw;
      if (isWater(this.city, car.x, car.z)) return this.carSinks(car);
      const sp = Math.abs(car.speed);
      const inter = intersectionAt(car.x, car.z, this.city.N);
      if (p.role === 'voyou' && inter != null && inter !== p.inter && sp > 3) { const axis = Math.abs(Math.cos(car.yaw)) > Math.abs(Math.sin(car.yaw)) ? 'ew' : 'ns'; if (!lights(this.t)[axis]) this.crime(p, 'feu', car.x, car.z); }
      p.inter = inter;
      if (p.role === 'voyou' && sp > CFG.SPEED_LIMIT) this.crime(p, 'vitesse', car.x, car.z);
      // écraser : tout le monde peut y passer, même les autres joueurs
      if (p.role === 'voyou' && sp > CFG.RUNOVER_SPEED && this.ready(p, 'ecraser')) {
        const v = this.nearestVictim(p, car.x, car.z, CFG.RUNOVER_RANGE);
        if (v && v.kind !== 'decoy') { p.cd.ecraser = this.t + MODE.KILL.ecraser.cd; if (v.kind === 'player') this.killPlayer(p, v.o, 'ecraser', v.x, v.z); else this.killNpc(p, v.id, 'ecraser', v.x, v.z); }
        else if (v && v.kind === 'decoy') this.decoyTrap(p, v.dc);
      }
      return;
    }
    const x = num(m.x), z = num(m.z); if (x == null || z == null) return;
    if (this.t < p.stuck) return p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z) }); // immobilisé
    if (Math.hypot(x - p.x, z - p.z) > 20) return p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z) });
    p.ges = ['phone', 'look', 'shoe', 'dance', 'wave', 'sit'].includes(m.g) ? m.g : null;
    const dtS = this.t - (p.lastSt || 0); if (dtS > 0.04) { p.spd = (p.spd || 0) * 0.6 + 0.4 * Math.hypot(x - p.x, z - p.z) / dtS; p.lastSt = this.t; if (p.running || p.spd > 2.6) p.ranT = this.t; }
    p.x = x; p.z = z; p.yaw = num(m.yaw) ?? p.yaw;
    if (p.role === 'voyou') {
      if (p.running && this.t - (p.camRunT || -99) > 6 && this.suspicious(p, x, z, 'quelqu’un court')) p.camRunT = this.t;
      // ramasser une bombe en passant sur une caisse
      if (!p.item) for (const c of this.crates) if (this.t >= c.backAt && Math.hypot(c.x - x, c.z - z) < MODE.CRATE_RANGE) {
        p.item = c.type; c.backAt = this.t + MODE.CRATE_RESPAWN;
        p.send({ type: 'ev', kind: 'pickup', item: c.type, text: { bombe: 'Bombe ramassée ! E sur quelqu’un pour la coller', fumi: 'Fumigène ramassé ! F pour disparaître dans la fumée', tenue: 'Déguisement ramassé ! F pour changer de tenue' }[c.type] }); break; }
      // piège de police
      for (const tr of this.traps) if (Math.hypot(tr.x - x, tr.z - z) < MODE.TRAP_RANGE) { this.traps.splice(this.traps.indexOf(tr), 1); this.catchIn(p, 'trap'); break; }
    }
  }
  onAct(p, m) {
    if (typeof m.x === 'number' && typeof m.z === 'number' && p.mode === 'foot' && Math.hypot(m.x - p.x, m.z - p.z) < 4 && this.t >= p.stuck) { p.x = m.x; p.z = m.z; }
    const a = m.a;
    if (a === 'aim') { p.aim = { t: this.t, px: p.x, pz: p.z }; return; }
    if (a === 'kill' || a === 'knife' || a === 'push' || a === 'bomb') return p.role === 'voyou' ? this.onKill(p, m) : this.onArrest(p, m);
    if (a === 'arrest' && p.role === 'policier') return this.onArrest(p, m);
    if (a === 'enter') return; // on ne prend plus de voiture
    if (a === 'bus') return this.busIn(p);
    if (a === 'busout') return this.busOut(p);
    if (a === 'wc') return this.wcIn(p, m.id);
    if (a === 'wcout' && p.mode === 'wc') return this.wcOut(p);
    if (a === 'wcopen') return this.wcOpen(p, m.id);
    if (a === 'enter' && p.mode === 'foot' && this.t >= p.stuck) {
      const car = this.cars[m.carId];
      if (!car || car.driver != null || car.sinking || car.wreck || Math.hypot(car.x - p.x, car.z - p.z) > CFG.ENTER_CAR_RANGE + 1) return;
      if (!car.stolen && p.role === 'voyou') { car.stolen = true; this.crime(p, 'vol', car.x, car.z); }
      car.stolen = true; return this.drive(p, car);
    }
    if ((a === 'exit' || a === 'jump') && p.mode === 'car') return this.leaveCar(p, a === 'jump');
    if (a === 'smash' && p.mode === 'car' && Number.isInteger(m.b) && m.b >= 0 && m.b < 2000 && this.t - ((this.smashT || (this.smashT = {}))[m.b] || -99) > 8) { this.smashT[m.b] = this.t; return this.toAll({ type: 'ev', kind: 'smash', b: m.b }); }
    if (a === 'honk' && this.t - (p.honkT || -9) > 1) { p.honkT = this.t; this.toAll({ type: 'ev', kind: 'sound', s: p.mode === 'car' ? 'horn' : 'whistle', x: r2(p.x), z: r2(p.z) }); }
  }
  leave(id) {
    const p = this.players.get(id); if (!p) return;
    if (p.mode === 'car') { const car = this.cars[p.carId]; if (car) car.driver = null; }
    this.players.delete(id);
    if (!this.all().some((o) => !o.bot)) this.end();
  }

  // ---------- boucle ----------
  tick() {
    if (this.ended) return;
    const dt = TICK / 1000; this.t = (Date.now() - this.startAt) / 1000;
    if (this.t >= 0) {
      for (const car of this.cars) {
        if (car.sinking || car.wreck) continue;
        if (car.driver == null && Math.abs(car.speed) > 0.01) stepCar(car, { throttle: 0, coast: CFG.CAR_COAST }, dt, this.city);
        if (isWater(this.city, car.x, car.z)) this.carSinks(car);
      }
      for (const b of this.bombs.filter((b) => this.t >= b.at)) this.explode(b);
      this.bombs = this.bombs.filter((b) => this.t < b.at);
      if (!this.target && this.t >= this.nextTargetT) this.newTarget();
      if (this.target && this.dead.has(this.target.id)) this.targetDown(null, null);
      this.tickDecoys(dt);
      for (const b of this.bodies.filter((b) => this.t >= b.at)) { // un passant découvre le corps
        this.toAll({ type: 'ev', kind: 'discover', npc: b.npc, x: r2(b.x), z: r2(b.z) }); this.flee(b.x, b.z);
        this.toHunter({ type: 'ev', kind: 'alert', x: r2(b.x), z: r2(b.z), r: 8, label: 'Corps découvert' });
        this.scene(b.x, b.z, 0, true);
      }
      this.bodies = this.bodies.filter((b) => this.t < b.at);
      this.tickWorld();
      for (const p of this.all()) {
        if (p.down && this.t >= p.down.until) this.respawn(p);
        if (p.mode === 'bus') { const q = busPos(this.city.buses[p.bus], this.t); p.x = q.x; p.z = q.z; p.yaw = q.yaw; }
        if (p.mode === 'wc' && this.t >= p.wcUntil) this.wcOut(p, 'Chasse d’eau ! Tu sors des toilettes');
        if (p.heat > 0 && this.t - p.heatT > CFG.HEAT_DECAY) { p.heat--; p.heatT = this.t; }
        // (plus d'étoiles de recherche : la police observe)
      }
      if (this.cops().length && this.t >= this.nextDenounceT) { this.nextDenounceT += MODE.DENOUNCE_EVERY; this.denounce(); }
      for (const p of this.players.values()) if (p.brain && !this.ended && !p.down) p.brain.tick(dt, this.t);
      if (this.ended) return;
      this.marks = this.marks.filter((k) => k.until > this.t);
      this.decoys = this.decoys.filter((d) => d.until > this.t);
      this.smokes = this.smokes.filter((k) => k.until > this.t);
      if (this.vest && this.t > this.vest.until) this.vest = null;
      if (this.t >= this.recT) { this.recT = this.t + 0.5; this.record(); }
      if (this.t >= this.duration) return this.end();
    }
    this.snapshots();
  }
  tickDecoys(dt) {
    for (const d of this.decoys) { // le sosie se promène en rond autour de son point de départ
      d.ang += dt * 0.35; const nx = d.cx + Math.cos(d.ang) * 5, nz = d.cz + Math.sin(d.ang) * 5;
      if (!walkBlocked(this.city, nx, nz)) { d.yaw = Math.atan2(-(nz - d.z), nx - d.x); d.x = nx; d.z = nz; }
    }
  }
  explode(b) {
    const owner = this.players.get(b.owner);
    let x, z;
    if (b.npc != null) { if (this.dead.has(b.npc)) return; const q = npcPos(this.city.people[b.npc], this.t); x = q.x; z = q.z; }
    else { const v = this.all().find((o) => o.aid === b.aid); if (!v || v.down) return; x = v.x; z = v.z; }
    this.toAll({ type: 'ev', kind: 'boom', carId: -1, x: r2(x), z: r2(z) });
    const T = this.target ? this.target.id : null, victims = [];
    for (const n of this.city.people) { if (this.dead.has(n.id)) continue; const q = npcPos(n, this.t); if (!q.hidden && Math.hypot(q.x - x, q.z - z) < MODE.BOMB_RADIUS) victims.push(n.id); }
    for (const o of this.alive()) if (o !== owner && o.mode === 'foot' && Math.hypot(o.x - x, o.z - z) < MODE.BOMB_RADIUS) this.killPlayer(owner || null, o, 'bombe', o.x, o.z);
    victims.sort((a, b2) => (b2 === T) - (a === T));
    const hitTarget = victims.includes(T);
    for (const v of victims) this.killNpc(owner || null, v, 'bombe', x, z, v !== T);
    if (victims.length) this.highlight(x, z, 'bombe', `BOUM : ${victims.length} victime${victims.length > 1 ? 's' : ''}`, 3 + victims.length);
    if (!hitTarget && owner) { owner.send({ type: 'ev', kind: 'points', pts: 0, label: victims.length ? `BOUM ! ${victims.length} passant${victims.length > 1 ? 's' : ''}, mais pas la cible` : 'BOUM ! Personne autour…', x: r2(x), z: r2(z), big: true }); this.incident(owner, x, z, MODE.KILL.bombe.noise, 'Explosion', true); this.pushNews(headline('bombe', { q: this.quarter(x, z) }), undefined, { x, z, kind: 'bombe' }); }
  }
  tickWorld() {
    const act = this.forceAct || actAt(this.t, this.duration);
    if (act !== this.act) { this.act = act; if (act === 4) { this.toAll({ type: 'ev', kind: 'act', act, name: ACT_NAMES[4], text: 'Dernière minute : tous les points ×2 !' }); this.pushNews('Dernière minute : la ville panique, et le Boss double toutes les primes.', 1); } }
    const evs = this.city.events;
    while (this.evIdx < evs.length && evs[this.evIdx].start <= this.t) { const e = evs[this.evIdx++]; this.toAll({ type: 'ev', kind: 'cityEvent', id: e.id, label: e.label }); this.pushNews(eventHeadline(e.kind), 1); }
    if (this.t >= this.nextCalmT) { this.nextCalmT = this.t + 55 + Math.random() * 40; if (!this.news.length) this.pushNews(calmHeadline(), 0); }
    const due = this.news.filter((n) => n.at <= this.t);
    if (due.length) { this.news = this.news.filter((n) => n.at > this.t); this.nextCalmT = Math.max(this.nextCalmT, this.t + 30); } // la Gazette ne s'affiche plus pendant la partie (les titres servent à la une de fin)
  }
  // le Boss balance le Voyou le plus sage à la police : zone + signe distinctif
  denounce() {
    const free = this.free(); if (!free.length) return;
    free.sort((a, b) => a.score - b.score || a.lastScoreT - b.lastScoreT);
    const p = free[0], k = this.rng.pick(['hat', 'out', 'acc']), r = 12, a = Math.random() * 6.28, o = Math.random() * r * 0.5;
    this.toHunter({ type: 'ev', kind: 'denounce', x: r2(p.x + Math.cos(a) * o), z: r2(p.z + Math.sin(a) * o), r, k, key: traitKey(p.look, k), trait: traitText(p.look, k), text: `Le Boss balance le plus sage : dans le cercle rouge, ${traitText(p.look, k)}` });
    p.send({ type: 'ev', kind: 'denounce', me: true, text: 'Le Boss t’a balancé à la police : bouge !' });
    this.toAll({ type: 'ev', kind: 'denounce', name: p.name, text: `Le Boss a balancé ${p.name} à la police` }, (o2) => o2 !== p && o2.role === 'voyou');
  }
  leader() { const f = this.voyous().sort((a, b) => b.score - a.score); return f.length >= 2 && f[0].score - f[1].score >= CFG.BOUNTY_LEAD ? f[0] : null; }
  voiceFor(p, humans) {
    const v = {};
    for (const o of humans) { if (o === p) continue; const d = Math.hypot(p.x - o.x, p.z - o.z); v[o.id] = p.down || o.down ? 0 : Math.round(Math.max(0, 1 - d / CFG.VOICE_RANGE) * 100) / 100; }
    return v;
  }
  snapshots() {
    const t = r2(this.t);
    const cars = this.cars.map((c) => [c.id, r2(c.x), r2(c.z), r2(c.yaw), r2(c.speed), c.driver != null ? 1 : 0, c.sinking ? r2(c.sinkT) : -1, 0, c.wreck ? 2 : 0]);
    const bombs = this.bombs.map((b) => (b.npc != null ? [1, b.npc, r2(b.at - this.t)] : [2, b.aid, r2(b.at - this.t)]));
    const chars = this.alive().map((p) => [p.aid, r2(p.x), r2(p.z), r2(p.yaw || 0), p.mode === 'car' ? p.carId : p.mode === 'bus' || p.mode === 'wc' ? 99 : -1, p.running ? 1 : 0, p.mode === 'foot' ? p.ges || 0 : 0]);
    const scores = this.all().map((p) => [p.name, p.score, p.down ? 1 : 0, p.role === 'policier' ? 1 : 0]).sort((a, b) => b[1] - a[1]);
    const crates = this.crates.filter((c) => this.t >= c.backAt).map((c) => [c.id, c.x, c.z, c.type]);
    const decoys = this.decoys.map((d) => [d.id, r2(d.x), r2(d.z), r2(d.yaw)]);
    const base = { type: 'snap', t, left: r2(this.duration - this.t), cars, chars, dead: [...this.dead], scores, crates, decoys, bombs, wc: this.all().filter((o) => o.mode === 'wc').map((o) => o.wc), smokes: this.smokes.map((k) => [k.x, k.z, r2(k.until - this.t)]), target: this.target ? [this.target.id, this.target.method] : null, nextTargetIn: this.target ? 0 : r2(Math.max(0, this.nextTargetT - this.t)), bounty: this.leader()?.name || null };
    const humans = this.all().filter((p) => !p.bot);
    for (const p of this.players.values()) {
      const s = { ...base };
      if (!p.bot && humans.length > 1) s.vol = this.voiceFor(p, humans);
      const cd = {}; for (const k in p.cd) if (p.cd[k] > this.t) cd[k] = r2(p.cd[k] - this.t);
      s.me = { score: p.score, heat: p.heat, mode: p.mode, carId: p.carId, cd, item: p.item, bomb: p.item === 'bombe', stuck: r2(Math.max(0, p.stuck - this.t)), down: p.down ? r2(p.down.until - this.t) : 0 };
      if (p.role === 'policier') { s.traps = this.traps.map((tr) => [tr.x, tr.z]); s.marks = this.marks.map((k) => k.aid); s.cams = this.cams.map((k) => [k.id, k.x, k.z]); s.vest = this.vest ? this.vest.npc : null; }
      p.send(s);
    }
  }
  end() {
    if (this.ended) return; this.ended = true; clearInterval(this.timer);
    const ps = this.all().map((p) => ({ name: p.name, score: p.score, role: p.role, arrested: false, killed: false, stats: p.stats }));
    const ranking = ps.sort((a, b) => b.score - a.score);
    const best = (f, min = 1) => { const v = ps.map((x) => [x, f(x.stats)]).sort((a, b) => b[1] - a[1])[0]; return v && v[1] >= min ? v : null; };
    const titles = [];
    const add = (b, title, why) => { if (b) titles.push({ title, name: b[0].name, why: why(b[1]) }); };
    add(best((s) => s.couteau), 'Lame de la soirée', (n) => `${n} cible${n > 1 ? 's' : ''} au couteau`);
    add(best((s) => s.bombe), 'Artificier', (n) => `${n} cible${n > 1 ? 's' : ''} explosée${n > 1 ? 's' : ''}`);
    add(best((s) => s.pousser), 'Maître nageur', (n) => `${n} cible${n > 1 ? 's' : ''} à l’eau`);
    add(best((s) => s.ecraser), 'Roi du bitume', (n) => `${n} cible${n > 1 ? 's' : ''} écrasée${n > 1 ? 's' : ''}`);
    add(best((s) => s.rivaux), 'Règlement de comptes', (n) => `${n} Voyou${n > 1 ? 's' : ''} éliminé${n > 1 ? 's' : ''}`);
    add(best((s) => s.flics), 'Tueur de flics', (n) => `${n} policier${n > 1 ? 's' : ''} démasqué${n > 1 ? 's' : ''}`);
    add(best((s) => s.arrests), 'Meilleur flic', (n) => `${n} arrestation${n > 1 ? 's' : ''}`);
    add(best((s) => s.bavures), 'Flic myope', (n) => `${n} innocent${n > 1 ? 's' : ''} menotté${n > 1 ? 's' : ''}`);
    add(best((s) => s.innocents), 'Gâchette facile', (n) => `${n} passant${n > 1 ? 's' : ''} tué${n > 1 ? 's' : ''} pour rien`);
    add(best((s) => s.morts, 2), 'Chat noir', (n) => `mort ${n} fois`);
    const trails = this.all().map((p) => ({ aid: p.aid, name: p.name, pts: this.rec.filter((f, i) => i % 4 === 0).map((f) => { const c = f.chars.find((x) => x[0] === p.aid); return c && !c[5] ? [c[1], c[2]] : null; }) }));
    this.toAll({ type: 'end', mode: 'cible', trails, N: this.city.N, seed: this.seed, replay: this.replay(), headlines: (this.allNews || []).filter((x) => !x.startsWith('Météo')).sort(() => Math.random() - 0.5).slice(0, 3), looks: this.all().map((p) => ({ aid: p.aid, look: p.look, name: p.name })), ranking, winner: ranking[0]?.name || null, hunter: null, titles, practice: this.practice });
    this.onEnd();
  }
  stop() { this.ended = true; clearInterval(this.timer); }
}
