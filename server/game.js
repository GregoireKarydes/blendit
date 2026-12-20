// Règles d'une partie : le serveur fait autorité sur les points, les éliminations, les alertes et les arrestations.
import { CFG, actAt, ACT_NAMES, ACT_UNLOCKS } from '../shared/config.js';
import { makeRng } from '../shared/rng.js';
import { VoyouBot, HunterBot } from './bots.js';
import { generateCity, npcPos, lights, intersectionAt, stepCar, randomLook, traitKey, traitText, DISTRICT_NAMES, walkBlocked, perimPos, isWater, nearestWalkable, sizeFor, canBeTarget, districtAt, adjustLook } from '../shared/city.js';
import { headline, eventHeadline, weatherHeadline, calmHeadline } from './news.js';

const TICK = 50;
// tenue débloquée : moustache et monocle s'ajoutent, haut-de-forme et couronne remplacent le chapeau
const withCosm = (l, c) => { if (c === 'stache' || c === 'monocle') l.face = c; if (c === 'tophat' || c === 'crown') { l.hat = c; l.cHat = c === 'crown' ? '#FFD23F' : '#1B1B1B'; } return l; };
const r2 = (v) => Math.round(v * 100) / 100;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const CLUE_TRAITS = ['hat', 'out', 'acc', 'district'];

export function npcDistrict(city, p) {
  const i = Math.max(0, Math.min(city.N - 1, Math.round(p.x0 / CFG.S))), j = Math.max(0, Math.min(city.N - 1, Math.round(p.z0 / CFG.S)));
  return city.land[i + ',' + j] === 'parc' ? 'parc' : city.type[i][j];
}
const QNAMES = { centre: 'au centre d’affaires', residentiel: 'dans le quartier résidentiel', vieux: 'dans le vieux quartier', port: 'sur le port', parc: 'au parc', riviere: 'au bord de la rivière', eau: 'sur le port' };

export class Game {
  constructor({ players, hunter, onEnd }) {
    const hunters = hunter == null ? [] : Array.isArray(hunter) ? hunter : [hunter]; hunter = hunters[0] ?? null;
    this.seed = 1 + Math.floor(Math.random() * 2e9);
    this.city = generateCity(this.seed, { N: sizeFor(players.length) });
    this.rng = makeRng(this.seed ^ 0x5bd1e995);
    this.practice = hunter == null;
    this.duration = this.practice ? CFG.PRACTICE_DURATION : CFG.GAME_DURATION;
    this.startAt = Date.now() + 4000;
    this.city.warp.at = this.duration - CFG.PANIC; this.act = 1;
    this.t = -4;
    this.onEnd = onEnd;
    this.ended = false;
    this.dead = new Set();
    this.cars = this.city.parked.map((c) => ({ id: c.id, x: c.x, z: c.z, yaw: c.yaw, speed: 0, type: c.type, color: c.color, driver: null, trunk: null, lastDriver: null, stolen: false, sinking: false, sinkT: 0, jumpT: -99, burnT: -1, wreck: false }));
    this.houses = this.city.houses.map((h) => ({ id: h.id, x: h.x, z: h.z, occ: this.rng.r() < CFG.HOUSE_OCCUPIED, flipT: this.rng.range(30, 120), guest: null }));
    this.bombs = []; this.news = []; this.witMem = new Map(); this.nextCalmT = 70; this.evIdx = 0;
    this.rec = []; this.recT = 0; this.highlights = []; this.recDead = new Set();
    this.players = new Map();
    const aids = [...Array(9000).keys()].map((k) => k + 1000).sort(() => Math.random() - 0.5);
    for (const c of players) {
      const role = hunters.includes(c.id) ? 'chasseur' : 'voyou';
      const p = {
        id: c.id, name: c.name, send: c.send, bot: c.bot || null, role, aid: aids.pop(), look: withCosm(adjustLook(randomLook(this.rng), this.city.ambiance, this.rng), c.cosm), x: 0, z: 0, yaw: 0,
        mode: 'foot', carId: null, running: false, score: 0, heat: 0, heatT: 0, lastScoreT: 0, arrested: false,
        contract: null, nextContractT: 0, crimeT: {}, inter: null, pingT: 0, cd: {}, hidden: null,
        stats: { feu: 0, vitesse: 0, vol: 0, couteau: 0, ecraser: 0, pousser: 0, bombe: 0, incendie: 0, plongeon: 0, noye: 0, innocents: 0, alarmes: 0, cachettes: 0 },
      };
      if (c.bot) p.send = (m) => p.brain && p.brain.receive(m);
      if (role === 'voyou') { p.wasVoyou = true; this.spawn(p); }
      this.players.set(c.id, p);
    }
    this.hunter = hunter ? { id: hunter, ids: [...hunters], orig: hunters, arrests: CFG.ARRESTS_START, regenT: CFG.ARREST_REGEN, lockUntil: 0, cameras: [], checkpoints: [], innocents: 0, arrested: 0 } : null;
    this.clues = new Map(); // cid -> [{k, key, text}]
    this.nextClueT = CFG.CLUE_EVERY; this.nextDenounceT = CFG.DENOUNCE_EVERY;
    this.marks = [];
    this.cid = 1;
    const looks = this.voyous().map((p) => ({ aid: p.aid, look: p.look }));
    for (const p of this.players.values()) {
      p.send({ type: 'start', you: p.name, seed: this.seed, N: this.city.N, panicAt: this.city.warp.at, role: p.role, practice: this.practice, duration: this.duration, startIn: 4,
        me: p.role === 'voyou' ? { aid: p.aid, look: p.look, x: p.x, z: p.z } : null, looks,
        hunterName: hunter ? hunters.map((h) => this.players.get(h).name).join(' et ') : null, cfg: { cameras: CFG.CAMERAS, checkpoints: CFG.CHECKPOINTS } });
    }
    for (const p of this.players.values()) if (p.bot) p.brain = p.role === 'chasseur' ? new HunterBot(this, p, p.bot) : new VoyouBot(this, p, p.bot);
    for (const p of this.voyous()) this.newContract(p);
    this.pushNews(weatherHeadline(this.city.ambiance.weather), 6);
    this.timer = setInterval(() => this.tick(), TICK);
  }

  voyous(all = true) { return [...this.players.values()].filter((p) => p.role === 'voyou' || (all && (p.role === 'indic' || p.wasVoyou))); }
  free() { return [...this.players.values()].filter((p) => p.role === 'voyou' && !p.arrested); }
  send(p, m) { p.send(m); }
  toAll(m, filter) { for (const p of this.players.values()) if (!filter || filter(p)) p.send(m); }
  toHunter(m) { if (this.hunter) for (const id of this.hunter.ids) { const h = this.players.get(id); if (h) h.send(m); } }
  feed(text, filter) { this.toAll({ type: 'ev', kind: 'feed', text }, filter); }

  spawn(p) {
    const g = this.rng;
    for (let k = 0; k < 80; k++) {
      const bi = g.int(0, this.city.N - 3), bj = g.int(0, this.city.N - 1);
      const q = perimPos({ x0: bi * CFG.S, z0: bj * CFG.S, dir: 1 }, g.r() * 4 * (CFG.B - 3));
      if (walkBlocked(this.city, q.x, q.z)) continue;
      const others = this.voyous().filter((o) => o !== p && o.x);
      if (others.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 25) || k > 40) { p.x = q.x; p.z = q.z; return; }
    }
  }

  // ---------- contrats ----------
  newContract(p) {
    const g = this.rng; let target = null;
    // une fois sur deux on vise la cible d'un autre Voyou : course contre la montre, et parfois on arrive trop tard
    const others = this.free().filter((o) => o !== p && o.contract && !this.dead.has(o.contract.target));
    if (others.length && g.r() < CFG.SHARED_TARGET) {
      const o = g.pick(others), n = this.city.people[o.contract.target], q = npcPos(n, Math.max(0, this.t));
      if (Math.hypot(q.x - p.x, q.z - p.z) > 20) target = n;
    }
    // sinon, une cible près d'un autre Voyou : les chemins des tueurs se croisent
    const near = this.free().filter((o) => o !== p && !o.hidden);
    if (!target && near.length && g.r() < CFG.TARGET_NEAR_RIVAL) {
      const o = g.pick(near);
      for (let k = 0; k < 120 && !target; k++) { const n = this.city.people[g.int(0, this.city.people.length - 1)]; if (this.dead.has(n.id) || !canBeTarget(n)) continue; const q = npcPos(n, Math.max(0, this.t)); if (Math.hypot(q.x - o.x, q.z - o.z) < 35 && Math.hypot(q.x - p.x, q.z - p.z) > 15) target = n; }
    }
    for (let k = 0; k < 200 && !target; k++) {
      const n = this.city.people[g.int(0, this.city.people.length - 1)];
      if (this.dead.has(n.id) || !canBeTarget(n)) continue;
      const q = npcPos(n, Math.max(0, this.t));
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (k < 150 && (d < 20 || d > 80)) continue;
      target = n;
    }
    if (!target) return;
    let method = g.pick(Object.keys(CFG.METHODS));
    if (method === 'pousser') { // seulement si la cible passe au bord de l'eau
      let ok = false; for (let k = 0; k < 40 && !ok; k++) { const q = npcPos(target, Math.max(0, this.t) + k * 4); ok = this.nearWater(q.x, q.z, CFG.PUSH_WATER - 1); }
      if (!ok) method = g.pick(['couteau', 'ecraser', 'bombe', 'incendie', 'plongeon']);
    }
    const c = {
      cid: this.cid++, target: target.id, method, until: Math.max(0, this.t) + CFG.CONTRACT_TIME, bonus: p.nextBonus || 0,
      traits: ['hat', 'out', 'acc'].map((k) => traitText(target.look, k)), district: DISTRICT_NAMES[npcDistrict(this.city, target)],
    };
    p.contract = c; p.nextBonus = 0;
    const rivals = this.free().filter((o) => o !== p && o.contract && o.contract.target === target.id);
    p.send({ type: 'contract', contract: { ...c, mult: CFG.CONTRACT_MULT, methodLabel: CFG.METHODS[method].label, rivals: rivals.length } });
    for (const o of rivals) o.send({ type: 'ev', kind: 'rival', text: 'Un autre Voyou vient de recevoir la même cible que toi. Dépêche-toi !' });
  }
  endContract(p, reason) {
    if (!p.contract) return;
    const cid = p.contract.cid;
    p.contract = null; p.nextContractT = this.t + CFG.CONTRACT_COOLDOWN;
    if (this.clues.has(cid)) { this.clues.delete(cid); this.toHunter({ type: 'clueDone', cid, reason }); }
    p.send({ type: 'contract', contract: null, reason });
  }

  // ---------- incidents, témoins, alertes ----------
  incident(p, x, z, noise, label, isKill, skip) {
    let w = 0; const wit = [];
    for (const n of this.city.people) {
      if (n.id === skip || this.dead.has(n.id)) continue;
      const q = npcPos(n, this.t); if (q.hidden) continue;
      if (Math.abs(q.x - x) < noise && Math.abs(q.z - z) < noise && Math.hypot(q.x - x, q.z - z) < noise) { w++; if (wit.length < 6) wit.push(n.id); this.witMem.set(n.id, { p, t: this.t, label }); }
    }
    const cam = this.hunter && this.hunter.cameras.some((c) => Math.hypot(c.x - x, c.z - z) < CFG.CAMERA_RADIUS);
    p.heat = Math.min(CFG.HEAT_MAX, p.heat + Math.min(2, w)); p.heatT = this.t;
    if (wit.length) this.toAll({ type: 'ev', kind: 'witness', ids: wit }, (o) => o.role !== 'chasseur');
    if (!this.hunter) return w;
    if (cam) {
      this.marks.push({ aid: p.aid, until: this.t + CFG.CAMERA_MARK });
      this.toHunter({ type: 'ev', kind: 'alert', x: r2(x), z: r2(z), r: 5, exact: true, label: label + ' · caméra', aid: p.aid });
    } else if (isKill || w > 0) {
      let r = w === 0 ? CFG.ALERT_R0 : w < 3 ? CFG.ALERT_R1 : CFG.ALERT_R3;
      r *= 1 - 0.08 * p.heat;
      const a = Math.random() * 6.28, o = Math.random() * r * 0.5;
      this.toHunter({ type: 'ev', kind: 'alert', x: r2(x + Math.cos(a) * o), z: r2(z + Math.sin(a) * o), r: r2(r), label: label + (w ? ` · ${w} témoin${w > 1 ? 's' : ''}` : ' · sans témoin') });
    }
    return w;
  }
  addScore(p, pts) { p.score = Math.max(0, p.score + pts); p.lastScoreT = this.t; }
  crime(p, kind, x, z) {
    if ((p.crimeT[kind] || -99) + CFG.CRIME_COOLDOWN > this.t) return;
    p.crimeT[kind] = this.t;
    const c = CFG.CRIMES[kind];
    this.addScore(p, c.pts); p.stats[kind]++;
    const w = this.incident(p, x, z, c.noise, c.label, false);
    p.send({ type: 'ev', kind: 'points', pts: c.pts, label: c.label, x: r2(x), z: r2(z), witnesses: w });
  }
  // Un passant meurt. Seule la cible du contrat rapporte des points ; un innocent ne sert qu'à faire diversion.
  killNpc(p, npc, method, x, z, quiet) {
    if (npc == null || this.dead.has(npc)) return;
    const m = CFG.METHODS[method], c = p && p.contract, isTarget = !!c && c.target === npc;
    this.dead.add(npc);
    const pts = isTarget ? m.pts * (c.method === method ? CFG.CONTRACT_MULT : 1) * (c.bonus || 1) * (this.act === 4 ? CFG.PANIC_MULT : 1) : 0;
    const q = this.quarter(x, z);
    this.toAll({ type: 'ev', kind: 'kill', npc, method, x: r2(x), z: r2(z), innocent: !isTarget });
    if (p) {
      const w = this.incident(p, x, z, m.noise, isTarget ? m.label : m.label + ' (un passant)', true, npc);
      if (isTarget) {
        this.addScore(p, pts); p.stats[method]++;
        p.send({ type: 'ev', kind: 'points', pts, label: `${m.label}${c.method === method ? ' ×' + CFG.CONTRACT_MULT : ''}${c.bonus ? ' · bonus ×' + c.bonus : ''}${this.act === 4 ? ' · PANIQUE ×2' : ''} · contrat rempli`, x: r2(x), z: r2(z), witnesses: w, big: true });
        this.feed(`Un Voyou a rempli son contrat : ${m.label} (+${pts})`, (o) => o !== p && o.role !== 'chasseur');
        this.toHunter({ type: 'ev', kind: 'feed', text: `Trop tard : une victime a été éliminée (${m.label})` });
        this.highlight(x, z, method, `${p.name} : ${m.label}`, 3 + pts / 20);
        this.endContract(p, 'done');
        this.pushNews(headline(method, { q }), undefined, { x, z, kind: method });
      } else {
        p.stats.innocents++;
        if (!quiet) {
          p.send({ type: 'ev', kind: 'points', pts: 0, label: 'Ce n’était pas ta cible : 0 point', x: r2(x), z: r2(z), witnesses: w });
          this.highlight(x, z, method, `${p.name} se trompe de victime`, 2);
          this.pushNews(headline(Math.random() < 0.5 ? 'innocent' : method, { q }), undefined, { x, z, kind: method });
        }
      }
    }
    // la cible d'un autre joueur vient de mourir : il en reçoit une nouvelle
    for (const o of this.free()) if (o !== p && o.contract && o.contract.target === npc) {
      o.send({ type: 'ev', kind: 'tooLate', x: r2(x), z: r2(z), rival: isTarget, text: isTarget ? 'TROP TARD ! Un autre Voyou t’a volé ta cible.' : 'Ta cible vient de mourir… pas de ta main. Le Boss t’en envoie une autre.' });
      if (isTarget) this.highlight(x, z, method, `${p.name} grille la politesse à ${o.name}`, 4);
      this.endContract(o, 'stolen'); o.nextContractT = this.t + 1; o.nextBonus = CFG.TOOLATE_BONUS;
    }
  }
  quarter(x, z) { return QNAMES[districtAt(this.city, x, z)] || 'en ville'; }
  ready(p, k) { return (p.cd[k] || 0) <= this.t; }
  useCd(p, k) { p.cd[k] = this.t + CFG.COOLDOWNS[k]; }
  nearestNpc(x, z, range, pref) {
    if (pref != null && !this.dead.has(pref)) { const q = npcPos(this.city.people[pref], this.t); if (!q.hidden && Math.hypot(q.x - x, q.z - z) <= range) return { id: pref, ...q }; }
    let best = null, bd = range;
    for (const n of this.city.people) { if (this.dead.has(n.id)) continue; const q = npcPos(n, this.t); if (q.hidden) continue; const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = { id: n.id, ...q }; } }
    return best;
  }
  // un Voyou peut en éliminer un autre : la victime est hors jeu (elle devient indic), le tueur gagne des points
  nearestPlayer(p, x, z, range, footOnly = true) {
    let best = null, bd = range;
    for (const o of this.free()) { if (o === p || o.hidden || (footOnly && o.mode !== 'foot')) continue; const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; best = o; } }
    return best ? { o: best, d: bd } : null;
  }
  killPlayer(p, v, method, x, z) {
    if (!v || v.arrested) return;
    if (v.mode === 'car') { const car = this.cars[v.carId]; if (car) car.driver = null; v.mode = 'foot'; v.carId = null; }
    if (v.hidden) { const h = this.houses[v.hidden.house]; if (h) h.guest = null; v.hidden = null; }
    const bounty = this.leader() === v;
    v.arrested = true; v.killed = true; v.role = 'indic'; v.stats.elimine = (v.stats.elimine || 0) + 1;
    if (this.duration - this.t > CFG.RESPAWN + 30) v.respawnT = this.t + CFG.RESPAWN;
    else { v.role = 'chasseur'; if (this.hunter) this.hunter.ids.push(v.id); if (v.bot) v.brain = new HunterBot(this, v, v.bot); }
    if (v.contract) this.endContract(v, 'dead');
    this.toAll({ type: 'ev', kind: 'pkill', aid: v.aid, method, x: r2(x), z: r2(z), text: `${v.name} a été éliminé par un autre Voyou !` });
    v.send({ type: 'role', role: v.role, killed: true, respawnIn: v.respawnT ? CFG.RESPAWN : null, cam: { x: r2(x), z: r2(z), by: p ? p.name : 'une explosion', byAid: p ? p.aid : null, method } });
    if (p) {
      const gain = CFG.PLAYER_KILL_PTS + (bounty ? CFG.BOUNTY : 0);
      this.addScore(p, gain); p.stats.rivaux = (p.stats.rivaux || 0) + 1;
      p.send({ type: 'ev', kind: 'points', pts: gain, label: `C’était un Voyou ! ${v.name} est éliminé${bounty ? ' · PRIME touchée' : ''}`, x: r2(x), z: r2(z), big: true });
      this.incident(p, x, z, CFG.METHODS[method]?.noise || 15, 'Règlement de comptes', true);
      this.highlight(x, z, method, `${p.name} élimine ${v.name}`, 6);
      this.pushNews(headline('pkill', { name: v.name, q: this.quarter(x, z) }), undefined, { x, z, kind: method });
    }
    if (!this.free().length) this.end();
  }
  nearWater(x, z, r) { for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; for (const d of [r * 0.5, r]) if (isWater(this.city, x + Math.cos(a) * d, z + Math.sin(a) * d)) return true; } return false; }

  // ---------- la Gazette et le replay ----------
  pushNews(text, delay, loc) { if (text) { this.news.push({ at: this.t + (delay ?? 5 + Math.random() * 6), text, loc }); (this.allNews || (this.allNews = [])).push(text); } }
  highlight(x, z, kind, title, weight) { if (this.t >= 0) this.highlights.push({ t: this.t, x: r2(x), z: r2(z), kind, title, w: weight }); }
  record() {
    const chars = this.voyous().filter((p) => p.x || p.z).map((p) => [p.aid, r2(p.x), r2(p.z), r2(p.yaw || 0), p.mode === 'car' ? p.carId : -1, p.hidden || p.arrested ? 1 : 0]);
    const cars = this.cars.filter((c) => c.stolen).map((c) => [c.id, r2(c.x), r2(c.z), r2(c.yaw), c.sinking ? r2(c.sinkT) : -1, c.wreck ? 2 : c.burnT >= 0 ? 1 : 0, c.trunk != null ? 1 : 0]);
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
  drive(p, car) {
    car.driver = p.id; car.lastDriver = p.id; p.mode = 'car'; p.carId = car.id; p.inter = null;
    p.send({ type: 'you', mode: 'car', carId: car.id, car: { x: car.x, z: car.z, yaw: car.yaw, speed: car.speed } });
  }
  leaveCar(p, jump) {
    const car = this.cars[p.carId]; if (!car) return;
    car.driver = null; car.lastDriver = p.id; if (jump) car.jumpT = this.t;
    p.mode = 'foot'; p.carId = null;
    const side = jump ? 3.2 : 2.6;
    let x = car.x + Math.sin(car.yaw) * side, z = car.z + Math.cos(car.yaw) * side;
    if (walkBlocked(this.city, x, z)) { x = car.x - Math.sin(car.yaw) * side; z = car.z - Math.cos(car.yaw) * side; }
    if (walkBlocked(this.city, x, z)) { x = car.x; z = car.z; }
    if (walkBlocked(this.city, x, z)) ({ x, z } = nearestWalkable(this.city, x, z));
    p.x = x; p.z = z;
    p.send({ type: 'you', mode: 'foot', x: r2(x), z: r2(z), jump: !!jump });
  }
  carSinks(car) {
    car.sinking = true; car.sinkT = this.t; car.speed = 0;
    const victim = car.trunk; car.trunk = null;
    if (car.driver != null) {
      const p = this.players.get(car.driver);
      if (p) {
        this.addScore(p, -CFG.DROWN_PENALTY); p.stats.noye++;
        car.driver = null; p.mode = 'foot'; p.carId = null; ({ x: p.x, z: p.z } = nearestWalkable(this.city, car.x, car.z));
        p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z), drowned: true });
        p.send({ type: 'ev', kind: 'points', pts: -CFG.DROWN_PENALTY, label: 'Noyé ! Il fallait sauter', x: r2(car.x), z: r2(car.z), big: true });
        if (victim != null && p.contract?.target === victim) this.endContract(p, 'failed');
        this.highlight(car.x, car.z, 'noye', `${p.name} oublie de sauter`, 3);
        this.pushNews(headline('noye', { q: this.quarter(car.x, car.z) }));
      }
      if (victim != null) { this.dead.delete(victim); this.killNpc(null, victim, 'plongeon', car.x, car.z); }
      return;
    }
    if (victim == null) return;
    this.dead.delete(victim); // il était « mort » dans le coffre ; il meurt vraiment maintenant
    const owner = this.players.get(car.lastDriver);
    this.killNpc(owner && this.t - car.jumpT < 10 ? owner : null, victim, 'plongeon', car.x, car.z);
  }
  freeCarNear(x, z, range) {
    let best = null, bd = range;
    for (const c of this.cars) { if (c.driver != null || c.sinking || c.trunk != null || c.wreck || c.burnT >= 0) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
    return best;
  }

  // ---------- messages ----------
  message(id, m) {
    const p = this.players.get(id); if (!p || this.ended) return;
    if (m.type === 'state' && p.role === 'voyou' && !p.arrested && this.t >= 0) return this.onState(p, m);
    if (m.type === 'act' && p.role === 'voyou' && !p.arrested && this.t >= 0) return this.onAct(p, m);
    if (m.type === 'arrest' && p.role === 'chasseur') return this.onArrest(p, m);
    if (m.type === 'tool' && p.role === 'chasseur') return this.onTool(p, m);
    if (m.type === 'ask' && p.role === 'chasseur') return this.onAsk(p, m);
    if (m.type === 'bino' && p.role === 'chasseur') return this.onBino(p, m);
    if (m.type === 'ping' && p.role === 'indic') return this.onPing(p, m);
    if (m.type === 'pigeon' && p.role === 'indic') { const x = Number(m.x), z = Number(m.z); if (isFinite(x) && isFinite(z)) { p.pg = { x: r2(x), z: r2(z) }; } return; }
    if (m.type === 'poop' && p.role === 'indic') return this.onPoop(p, m);
  }
  onState(p, m) {
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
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
      if (inter != null && inter !== p.inter && sp > 3) {
        const axis = Math.abs(Math.cos(car.yaw)) > Math.abs(Math.sin(car.yaw)) ? 'ew' : 'ns';
        if (!lights(this.t)[axis]) this.crime(p, 'feu', car.x, car.z);
      }
      p.inter = inter;
      if (sp > CFG.SPEED_LIMIT) this.crime(p, 'vitesse', car.x, car.z);
      if (sp > CFG.RUNOVER_SPEED && this.ready(p, 'ecraser')) {
        const n = this.nearestNpc(car.x, car.z, CFG.RUNOVER_RANGE, p.contract?.target);
        if (n) { this.useCd(p, 'ecraser'); this.killNpc(p, n.id, 'ecraser', n.x, n.z); }
        else { const pl = this.nearestPlayer(p, car.x, car.z, CFG.RUNOVER_RANGE); if (pl) { this.useCd(p, 'ecraser'); this.killPlayer(p, pl.o, 'ecraser', pl.o.x, pl.o.z); } }
      }
      if (this.hunter && car.trunk != null) for (const cp of this.hunter.checkpoints) if (Math.hypot(cp.x - car.x, cp.z - car.z) < CFG.CHECKPOINT_RADIUS) { this.arrest(p, 'Contrôle de police : un kidnappé dans le coffre !'); break; }
      return;
    }
    const x = num(m.x), z = num(m.z); if (x == null || z == null) return;
    if (Math.hypot(x - p.x, z - p.z) > 20) return p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z) });
    if (p.hidden) return;
    p.ges = ['phone', 'look', 'shoe', 'dance'].includes(m.g) ? m.g : null;
    const dtS = this.t - (p.lastSt || 0); if (dtS > 0.04) { p.spd = (p.spd || 0) * 0.6 + 0.4 * Math.hypot(x - p.x, z - p.z) / dtS; p.lastSt = this.t; if (p.running || p.spd > 2.6) p.ranT = this.t; }
    // un piéton « chaud » qui passe devant un barrage de police est signalé
    if (this.hunter && p.heat >= 2 && this.t - (p.cpT || -99) > 20) for (const cp of this.hunter.checkpoints) if (Math.hypot(cp.x - x, cp.z - z) < 8) { p.cpT = this.t; this.toHunter({ type: 'ev', kind: 'mark', mk: 'aid', id: p.aid, until: 6, text: 'Barrage : un passant nerveux vient de passer' }); break; }
    p.x = x; p.z = z; p.yaw = num(m.yaw) ?? p.yaw;
  }
  unlocked(a) { return (CFG.UNLOCK[a] || 1) <= this.act; }
  onAct(p, m) {
    if (!this.unlocked(m.a)) return p.send({ type: 'ev', kind: 'feed', text: 'Pas encore débloqué : attends le prochain acte' });
    if (p.hidden) { if (m.a === 'exit' || m.a === 'hide') this.unhide(p, false); return; }
    if (p.mode === 'foot' && typeof m.x === 'number' && typeof m.z === 'number' && Math.hypot(m.x - p.x, m.z - p.z) < 4) { p.x = m.x; p.z = m.z; }
    const deny = (k) => p.send({ type: 'ev', kind: 'cooldown', a: k, left: r2((p.cd[k] || 0) - this.t) });
    const tgt = p.contract && !this.dead.has(p.contract.target) ? p.contract.target : null;
    const carAt = (id) => { const car = this.cars[id]; return car && !car.sinking && !car.wreck && Math.hypot(car.x - p.x, car.z - p.z) <= CFG.ACT_RANGE + 1 ? car : null; };
    if (p.mode === 'foot' && m.a === 'knife') {
      if (!this.ready(p, 'couteau')) return deny('couteau');
      const n = this.nearestNpc(p.x, p.z, CFG.KNIFE_RANGE + 1.5, tgt), pl = this.nearestPlayer(p, p.x, p.z, CFG.KNIFE_RANGE + 1.5);
      if (pl && (!n || (n.id !== tgt && pl.d < Math.hypot(n.x - p.x, n.z - p.z)))) { this.useCd(p, 'couteau'); return this.killPlayer(p, pl.o, 'couteau', pl.o.x, pl.o.z); }
      if (!n) return;
      this.useCd(p, 'couteau'); return this.killNpc(p, n.id, 'couteau', n.x, n.z);
    }
    if (p.mode === 'foot' && m.a === 'push') {
      if (!this.ready(p, 'pousser')) return deny('pousser');
      const pl = this.nearestPlayer(p, p.x, p.z, CFG.PUSH_RANGE + 1.5);
      if (pl && this.nearWater(pl.o.x, pl.o.z, CFG.PUSH_WATER) && this.ready(p, 'pousser')) { const n0 = this.nearestNpc(p.x, p.z, CFG.PUSH_RANGE + 1.5, tgt); if (!n0 || (n0.id !== tgt && pl.d < Math.hypot(n0.x - p.x, n0.z - p.z))) { this.useCd(p, 'pousser'); this.toAll({ type: 'ev', kind: 'splash', x: r2(pl.o.x), z: r2(pl.o.z) }); return this.killPlayer(p, pl.o, 'pousser', pl.o.x, pl.o.z); } }
      const n = this.nearestNpc(p.x, p.z, CFG.PUSH_RANGE + 1.5, tgt); if (!n || !this.nearWater(n.x, n.z, CFG.PUSH_WATER)) return p.send({ type: 'ev', kind: 'feed', text: 'Il faut être au bord de l’eau pour pousser quelqu’un dedans' });
      this.useCd(p, 'pousser'); this.toAll({ type: 'ev', kind: 'splash', x: r2(n.x), z: r2(n.z) }); return this.killNpc(p, n.id, 'pousser', n.x, n.z);
    }
    if (p.mode === 'foot' && m.a === 'kidnap') {
      if (!this.ready(p, 'kidnap')) return deny('kidnap');
      const n = this.nearestNpc(p.x, p.z, CFG.KIDNAP_RANGE + 1.5, tgt); if (!n) return;
      const car = this.freeCarNear(p.x, p.z, CFG.KIDNAP_CAR_RANGE + 1); if (!car) return p.send({ type: 'ev', kind: 'feed', text: 'Il faut une voiture libre tout près pour kidnapper' });
      this.useCd(p, 'kidnap');
      car.trunk = n.id; this.dead.add(n.id);
      this.toAll({ type: 'ev', kind: 'kidnap', npc: n.id, carId: car.id });
      this.incident(p, n.x, n.z, CFG.KIDNAP_NOISE, 'Kidnapping', true, n.id);
      if (!car.stolen) { car.stolen = true; this.crime(p, 'vol', car.x, car.z); }
      p.send({ type: 'ev', kind: 'points', pts: 0, label: n.id === tgt ? 'Dans le coffre ! À l’eau (saute avant) ou au feu' : 'Dans le coffre… mais ce n’est pas ta cible', x: r2(car.x), z: r2(car.z), big: true });
      return this.drive(p, car);
    }
    if (p.mode === 'foot' && m.a === 'bomb' && m.carId == null) {
      if (!this.ready(p, 'bombe')) return deny('bombe');
      const n = this.nearestNpc(p.x, p.z, CFG.KNIFE_RANGE + 1.5, tgt); if (!n || this.bombs.some((b) => b.npc === n.id)) return;
      this.useCd(p, 'bombe'); this.bombs.push({ npc: n.id, at: this.t + CFG.STICKY_TIMER, owner: p.id });
      p.send({ type: 'ev', kind: 'points', pts: 0, label: `Bombe collée ! BOUM dans ${CFG.STICKY_TIMER} s : éloigne-toi`, x: r2(n.x), z: r2(n.z), big: true });
      return;
    }
    if (p.mode === 'foot' && m.a === 'bomb') {
      if (!this.ready(p, 'bombe')) return deny('bombe');
      const car = carAt(m.carId); if (!car || car.driver != null || this.bombs.some((b) => b.carId === car.id)) return;
      this.useCd(p, 'bombe');
      this.bombs.push({ carId: car.id, at: this.t + CFG.BOMB_TIMER, owner: p.id });
      p.send({ type: 'ev', kind: 'points', pts: 0, label: `Bombe posée ! Explosion dans ${CFG.BOMB_TIMER} s`, x: r2(car.x), z: r2(car.z), big: true });
      return;
    }
    if (p.mode === 'foot' && m.a === 'burn') {
      const car = carAt(m.carId); if (!car || car.driver != null || car.burnT >= 0) return;
      const withVictim = car.trunk != null;
      if (withVictim && !this.ready(p, 'incendie')) return deny('incendie');
      if (withVictim) this.useCd(p, 'incendie');
      car.burnT = this.t; car.burner = p.id; car.stolen = true;
      this.toAll({ type: 'ev', kind: 'fire', carId: car.id, x: r2(car.x), z: r2(car.z) });
      if (!withVictim) { this.crime(p, 'incendie', car.x, car.z); this.highlight(car.x, car.z, 'incendie', `${p.name} met le feu à une voiture`, 1.5); this.pushNews(headline('incendieVide', { q: this.quarter(car.x, car.z) })); }
      return;
    }
    if (p.mode === 'foot' && m.a === 'hide') {
      const h = this.houses[m.house];
      if (!h || h.guest != null || Math.hypot(h.x - p.x, h.z - p.z) > CFG.HOUSE_RANGE + 1.5) return;
      if (h.occ) return this.alarm(p, h, 'Il y a quelqu’un ! Alarme !');
      h.guest = p.id; p.hidden = { house: h.id, since: this.t }; p.stats.cachettes++;
      p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z), hidden: true, house: h.id });
      return;
    }
    if (m.a === 'enter' && p.mode === 'foot') {
      const car = this.cars[m.carId];
      if (!car || car.driver != null || car.sinking || car.wreck || car.burnT >= 0 || Math.hypot(car.x - p.x, car.z - p.z) > CFG.ENTER_CAR_RANGE + 1) return;
      if (!car.stolen) { car.stolen = true; this.crime(p, 'vol', car.x, car.z); this.pushNews(Math.random() < 0.3 ? headline('vol', { q: this.quarter(car.x, car.z) }) : null); }
      return this.drive(p, car);
    }
    if ((m.a === 'exit' || m.a === 'jump') && p.mode === 'car') return this.leaveCar(p, m.a === 'jump');
    // incendie sans descendre : on saute de la voiture et elle prend feu derrière soi
    if (m.a === 'burn' && p.mode === 'car') {
      const car = this.cars[p.carId]; if (!car || car.trunk == null || car.burnT >= 0) return;
      if (!this.ready(p, 'incendie')) return deny('incendie');
      this.useCd(p, 'incendie'); car.speed = 0; this.leaveCar(p, true);
      car.burnT = this.t; car.burner = p.id; car.stolen = true;
      this.toAll({ type: 'ev', kind: 'fire', carId: car.id, x: r2(car.x), z: r2(car.z) });
      return;
    }
    if (m.a === 'honk' && this.t - (p.honkT || -9) > 1) { p.honkT = this.t; this.toAll({ type: 'ev', kind: 'sound', s: p.mode === 'car' ? 'horn' : 'whistle', x: r2(p.x), z: r2(p.z) }); }
  }
  // ---------- maisons ----------
  alarm(p, h, text) {
    h.occ = true; h.flipT = this.t + this.rng.range(60, 140); h.guest = null;
    p.hidden = null; p.stats.alarmes++;
    p.send({ type: 'you', mode: 'foot', x: r2(h.x), z: r2(h.z), hidden: false, kicked: true });
    p.send({ type: 'ev', kind: 'points', pts: 0, label: text, x: r2(h.x), z: r2(h.z), big: true });
    this.toAll({ type: 'ev', kind: 'alarm', house: h.id, x: r2(h.x), z: r2(h.z) });
    p.heat = Math.min(CFG.HEAT_MAX, p.heat + 2); p.heatT = this.t;
    this.toHunter({ type: 'ev', kind: 'alert', x: r2(h.x), z: r2(h.z), r: 8, label: 'Alarme : un intrus sort d’une maison' });
    this.incident(p, h.x, h.z, CFG.HOUSE_ALARM_NOISE, 'Alarme', false);
    this.highlight(h.x, h.z, 'alarme', `${p.name} se fait jeter d’une maison`, 2.5);
    this.pushNews(headline('alarme', { q: this.quarter(h.x, h.z) }), 4);
  }
  unhide(p, kicked) {
    const h = this.houses[p.hidden.house];
    if (kicked) return this.alarm(p, h, 'Le propriétaire rentre ! Dehors !');
    h.guest = null; p.hidden = null; h.occ = false;
    p.send({ type: 'you', mode: 'foot', x: r2(h.x), z: r2(h.z), hidden: false });
  }
  // risque par seconde que le propriétaire rentre : il augmente avec le temps passé caché
  houseRisk(p) { return CFG.HOUSE_RISK_BASE + CFG.HOUSE_RISK_GROWTH * (this.t - p.hidden.since); }

  onArrest(h, m) {
    const H = this.hunter; if (!H || this.t < 0) return;
    this.hunterBy = h;
    if (this.t < H.lockUntil) return h.send({ type: 'ev', kind: 'feed', text: 'Outils bloqués : bavure en cours' });
    if (H.arrests <= 0) return h.send({ type: 'ev', kind: 'feed', text: 'Plus d’arrestation disponible pour l’instant' });
    H.arrests--;
    if (m.kind === 'aid') {
      const p = [...this.players.values()].find((o) => o.aid === m.id && o.role === 'voyou' && !o.arrested && !o.hidden);
      if (p) return this.arrest(p, null);
    }
    H.lockUntil = this.t + CFG.INNOCENT_PENALTY; H.innocents++;
    this.toAll({ type: 'ev', kind: 'bavure', npc: m.kind === 'npc' ? m.id : null, text: `Bavure ! ${h.name} a arrêté un innocent. Outils bloqués ${CFG.INNOCENT_PENALTY} s` });
    if (m.kind === 'npc' && this.city.people[m.id]) { const q = npcPos(this.city.people[m.id], this.t); this.highlight(q.x, q.z, 'bavure', `${h.name} arrête un innocent`, 2.5); this.pushNews(headline('bavure', { q: this.quarter(q.x, q.z) }), 3); }
  }
  arrest(p, why) {
    const H = this.hunter; if (!H || p.arrested) return;
    if (p.mode === 'car') { const car = this.cars[p.carId]; if (car) { car.driver = null; if (car.trunk != null) { this.toAll({ type: 'ev', kind: 'rescue', npc: car.trunk }); this.dead.delete(car.trunk); car.trunk = null; } } p.mode = 'foot'; p.carId = null; }
    if (p.hidden) { const hh = this.houses[p.hidden.house]; if (hh) hh.guest = null; p.hidden = null; }
    if (this.leader() === p) { H.arrests++; this.toHunter({ type: 'ev', kind: 'feed', text: 'Prime : le meneur est tombé, une arrestation de plus !' }); }
    p.arrested = true; p.role = 'chasseur'; H.arrested++; H.ids.push(p.id); // arrêté : il rejoint la police
    this.highlight(p.x, p.z, 'arrest', `${p.name} se fait arrêter`, 4);
    this.pushNews(headline('arrest', { name: p.name }), 3);
    if (p.contract) this.endContract(p, 'arrested');
    this.toAll({ type: 'ev', kind: 'arrest', name: p.name, aid: p.aid, text: `${why ? why + ' ' : ''}${this.hunterBy?.name || this.players.get(H.id)?.name || 'Le Chasseur'} a arrêté ${p.name} !` });
    if (p.bot) p.brain = new HunterBot(this, p, p.bot);
    p.send({ type: 'role', role: 'chasseur', recruit: true, cam: { x: r2(p.x), z: r2(p.z), by: this.hunterBy?.name || 'le Chasseur', method: 'arrest' } });
    if (!this.free().length) this.end();
  }
  onTool(h, m) {
    const H = this.hunter; if (!H || this.t < 0) return;
    if (this.t < H.lockUntil) return;
    const x = Number(m.x), z = Number(m.z); if (!isFinite(x) || !isFinite(z)) return;
    const list = m.tool === 'camera' ? H.cameras : m.tool === 'checkpoint' ? H.checkpoints : null; if (!list) return;
    list.push({ x: r2(x), z: r2(z) });
    if (list.length > (m.tool === 'camera' ? CFG.CAMERAS : CFG.CHECKPOINTS)) list.shift();
  }
  // fiente de pigeon : la cible est marquée chez le Chasseur (vrai Voyou… ou fausse piste)
  onPoop(p, m) {
    if (this.t < (p.poopT || 0) || !p.pg) return;
    let pos = null;
    if (m.kind === 'npc' && this.city.people[m.id] && !this.dead.has(m.id)) pos = npcPos(this.city.people[m.id], this.t);
    if (m.kind === 'aid') { const o = this.free().find((x) => x.aid === m.id && x.mode === 'foot' && !x.hidden); if (o) pos = o; }
    if (!pos || Math.hypot(pos.x - p.pg.x, pos.z - p.pg.z) > CFG.POOP_RANGE) return p.send({ type: 'ev', kind: 'feed', text: 'Trop loin : vole au-dessus de quelqu’un' });
    p.poopT = this.t + CFG.POOP_EVERY;
    this.toAll({ type: 'ev', kind: 'poop', x: r2(pos.x), z: r2(pos.z), from: p.name });
    this.toHunter({ type: 'ev', kind: 'mark', mk: m.kind, id: m.id, until: CFG.POOP_MARK, text: `Le pigeon de ${p.name} a marqué quelqu’un` });
  }
  // interroger un passant : s'il a vu quelque chose récemment, il donne un signe distinctif du coupable
  onAsk(h, m) {
    const H = this.hunter; if (this.t < (H.askT || 0) || this.t < H.lockUntil) return h.send({ type: 'ev', kind: 'feed', text: 'Les témoins ont besoin d’une pause' });
    const n = this.city.people[m.id]; if (!n || this.dead.has(n.id)) return;
    H.askT = this.t + CFG.ASK_EVERY;
    const W = this.witMem.get(n.id), q = npcPos(n, this.t);
    if (W && this.t - W.t < CFG.ASK_MEMORY && W.p && !W.p.arrested) {
      const k = this.rng.pick(['hat', 'out', 'acc']);
      // le témoin montre aussi la direction : une zone autour de l'endroit où se trouve le coupable maintenant
      const cp = W.p, a = Math.random() * 6.28, o = Math.random() * 6;
      if (!cp.hidden && cp.mode === 'foot') this.toHunter({ type: 'ev', kind: 'alert', x: r2(cp.x + Math.cos(a) * o), z: r2(cp.z + Math.sin(a) * o), r: 14, label: 'Le témoin : « Il est parti par là ! »' });
      return this.toHunter({ type: 'ev', kind: 'answer', x: r2(q.x), z: r2(q.z), good: true, text: `Témoin : « J’ai vu ${W.label.toLowerCase()} ! Le coupable avait : ${traitText(W.p.look, k)}. »`, k, key: traitKey(W.p.look, k) });
    }
    const silly = ['« J’ai rien vu, je cherchais mon chat. »', '« Vous avez vu ma moustache ? Elle est neuve. »', '« Je suis juste là pour la braderie. »', '« Un meurtre ? Ici ? Non… »', '« Je parle pas aux pigeons. Ah pardon, vous êtes la police. »'];
    this.toHunter({ type: 'ev', kind: 'answer', x: r2(q.x), z: r2(q.z), good: false, text: 'Témoin : ' + this.rng.pick(silly) });
  }
  // jumelles : pendant quelques secondes, ceux qui courent ou pressent le pas dans la zone sont surlignés
  onBino(h, m) {
    const H = this.hunter; if (this.t < (H.binoT || 0) || this.t < H.lockUntil) return;
    const x = Number(m.x), z = Number(m.z); if (!isFinite(x) || !isFinite(z)) return;
    H.binoT = this.t + CFG.BINO_EVERY;
    // ceux qui ont couru récemment ou qui ont de la chaleur (témoins, délits) se trahissent aux jumelles
    const found = this.free().filter((p) => p.mode === 'foot' && !p.hidden && Math.hypot(p.x - x, p.z - z) < CFG.BINO_RADIUS && (p.running || (p.spd || 0) > 2.25 || this.t - (p.ranT || -99) < 10 || p.heat >= 2));
    for (const p of found) this.toHunter({ type: 'ev', kind: 'mark', mk: 'aid', id: p.aid, until: CFG.BINO_TIME, text: 'Jumelles : quelqu’un presse le pas' });
    this.toHunter({ type: 'ev', kind: 'bino', x: r2(x), z: r2(z), r: CFG.BINO_RADIUS, n: found.length });
  }
  onPing(p, m) {
    if (this.t < p.pingT) return;
    const x = Number(m.x), z = Number(m.z); if (!isFinite(x) || !isFinite(z)) return;
    p.pingT = this.t + CFG.INDIC_PING_EVERY;
    this.toHunter({ type: 'ev', kind: 'alert', x: r2(x), z: r2(z), r: CFG.INDIC_PING_RADIUS, indic: true, label: `Signalement de ${p.name} (indic)` });
    p.send({ type: 'ev', kind: 'feed', text: 'Signalement envoyé au Chasseur' });
  }
  leave(id) {
    const p = this.players.get(id); if (!p) return;
    if (p.mode === 'car') { const car = this.cars[p.carId]; if (car) car.driver = null; }
    if (p.hidden) { const h = this.houses[p.hidden.house]; if (h) h.guest = null; }
    this.players.delete(id);
    if (this.hunter && this.hunter.ids.includes(id)) {
      this.hunter.ids = this.hunter.ids.filter((x) => x !== id);
      if (!this.hunter.ids.length) { this.feed('Le Chasseur a quitté la partie.'); return this.end(); }
      this.hunter.id = this.hunter.ids[0];
    }
    if (!this.free().length) this.end();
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
        if (car.burnT >= 0 && this.t - car.burnT > CFG.BURN_TIME) this.burnOut(car);
      }
      for (const b of this.bombs.filter((b) => this.t >= b.at)) this.explode(b);
      this.bombs = this.bombs.filter((b) => this.t < b.at);
      this.tickHouses(dt);
      this.tickWorld();
      for (const p of this.voyous()) if (p.respawnT && this.t >= p.respawnT) this.respawn(p);
      for (const p of this.free()) {
        if (p.contract && this.t > p.contract.until) { p.send({ type: 'ev', kind: 'feed', text: 'Contrat expiré. Le Boss t’en envoie un autre.' }); this.endContract(p, 'expired'); }
        if (!p.contract && this.t >= p.nextContractT) this.newContract(p);
        if (p.heat > 0 && this.t - p.heatT > (p.hidden ? CFG.HOUSE_HEAT_DECAY : CFG.HEAT_DECAY)) { p.heat--; p.heatT = this.t; }
      }
      const H = this.hunter;
      if (H) {
        if (H.arrests < CFG.ARRESTS_MAX && this.t >= H.regenT) { H.arrests++; H.regenT = this.t + CFG.ARREST_REGEN; } else if (H.arrests >= CFG.ARRESTS_MAX) H.regenT = this.t + CFG.ARREST_REGEN;
        if (this.t >= this.nextClueT) { this.nextClueT += CFG.CLUE_EVERY; this.giveClue(); }
        if (this.t >= this.nextDenounceT) { this.nextDenounceT += CFG.DENOUNCE_EVERY; this.denounce(); }
      }
      for (const p of this.players.values()) if (p.brain && !this.ended) p.brain.tick(dt, this.t);
      if (this.ended) return;
      this.marks = this.marks.filter((k) => k.until > this.t);
      if (this.t >= this.recT) { this.recT = this.t + 0.5; this.record(); }
      if (this.t >= this.duration) return this.end();
    }
    this.snapshots();
  }
  respawn(p) {
    p.respawnT = null; p.arrested = false; p.killed = false; p.role = 'voyou'; p.pg = null; p.heat = 0; p.cd = {};
    p.score = Math.floor(p.score / 2); this.spawn(p);
    p.send({ type: 'role', role: 'voyou', respawn: true });
    p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z) });
    this.feed(`${p.name} est de retour en ville… avec la moitié de ses points`);
    this.newContract(p);
  }
  explode(b) {
    const owner = this.players.get(b.owner);
    if (b.npc != null) { // bombe collée sur une personne
      if (this.dead.has(b.npc)) return;
      const q = npcPos(this.city.people[b.npc], this.t);
      return this.blast(q.x, q.z, owner, null);
    }
    const car = this.cars[b.carId]; if (!car || car.sinking || car.wreck) return;
    return this.blast(car.x, car.z, owner, car);
  }
  blast(x, z, owner, car) {
    this.toAll({ type: 'ev', kind: 'boom', carId: car ? car.id : -1, x: r2(x), z: r2(z) });
    if (car && car.driver != null) {
      const d = this.players.get(car.driver);
      if (d) { car.driver = null; d.mode = 'foot'; d.carId = null; ({ x: d.x, z: d.z } = nearestWalkable(this.city, x + 3, z + 3));
        d.send({ type: 'you', mode: 'foot', x: r2(d.x), z: r2(d.z), blown: true });
        if (d !== owner) { this.addScore(d, -CFG.BOMB_DRIVER_PENALTY); d.send({ type: 'ev', kind: 'points', pts: -CFG.BOMB_DRIVER_PENALTY, label: 'BOUM ! Ta voiture était piégée', x: r2(x), z: r2(z), big: true }); } }
    }
    const victims = [];
    if (car) { car.wreck = true; car.speed = 0; car.burnT = -1; car.stolen = true; if (car.trunk != null) { victims.push(car.trunk); this.dead.delete(car.trunk); car.trunk = null; } }
    for (const n of this.city.people) { if (this.dead.has(n.id)) continue; const q = npcPos(n, this.t); if (!q.hidden && Math.hypot(q.x - x, q.z - z) < CFG.BOMB_RADIUS) victims.push(n.id); }
    for (const o of this.free()) if (o.mode === 'foot' && !o.hidden && o !== owner && Math.hypot(o.x - x, o.z - z) < CFG.BOMB_RADIUS) this.killPlayer(owner || null, o, 'bombe', o.x, o.z);
    const tgt = owner?.contract?.target;
    victims.sort((a, b) => (b === tgt) - (a === tgt));
    if (!victims.length && owner) { this.incident(owner, x, z, CFG.METHODS.bombe.noise, 'Explosion', true); owner.send({ type: 'ev', kind: 'points', pts: 0, label: 'BOUM ! Personne autour…', x: r2(x), z: r2(z) }); this.pushNews(headline('bombe', { q: this.quarter(x, z) })); }
    const hitTarget = victims.includes(tgt);
    for (const v of victims) this.killNpc(owner || null, v, 'bombe', x, z, true);
    if (victims.length) {
      this.highlight(x, z, 'bombe', `BOUM : ${victims.length} victime${victims.length > 1 ? 's' : ''}`, 3 + victims.length);
      if (!hitTarget) { if (owner) owner.send({ type: 'ev', kind: 'points', pts: 0, label: `BOUM ! ${victims.length} passant${victims.length > 1 ? 's' : ''}, mais pas ta cible : 0 point`, x: r2(x), z: r2(z), big: true }); this.pushNews(headline('bombe', { q: this.quarter(x, z) }), undefined, { x, z, kind: 'bombe' }); }
    }
  }
  burnOut(car) {
    car.wreck = true; car.burnT = -1; car.speed = 0;
    const v = car.trunk; car.trunk = null;
    this.toAll({ type: 'ev', kind: 'wreck', carId: car.id, x: r2(car.x), z: r2(car.z) });
    if (v != null) { this.dead.delete(v); const p = this.players.get(car.burner); this.killNpc(p || null, v, 'incendie', car.x, car.z); }
  }
  tickHouses(dt) {
    for (const h of this.houses) if (h.guest == null && this.t >= h.flipT) { h.occ = !h.occ; h.flipT = this.t + this.rng.range(40, 140); }
    for (const p of this.free()) if (p.hidden && Math.random() < this.houseRisk(p) * dt) this.unhide(p, true);
  }
  tickWorld() {
    const act = this.forceAct || actAt(this.t, this.duration);
    if (act !== this.act) { this.act = act; this.toAll({ type: 'ev', kind: 'act', act, name: ACT_NAMES[act], text: ACT_UNLOCKS[act] }); this.pushNews(act === 4 ? 'Dernière minute : la ville panique, la police est débordée, et le Boss double toutes les primes.' : null, 1); }
    const evs = this.city.events;
    while (this.evIdx < evs.length && evs[this.evIdx].start <= this.t) {
      const e = evs[this.evIdx++];
      this.toAll({ type: 'ev', kind: 'cityEvent', id: e.id, label: e.label });
      this.pushNews(eventHeadline(e.kind), 1);
    }
    if (this.t >= this.nextCalmT) { this.nextCalmT = this.t + 55 + Math.random() * 40; if (!this.news.length) this.pushNews(calmHeadline(), 0); }
    const due = this.news.filter((n) => n.at <= this.t);
    if (due.length) { this.news = this.news.filter((n) => n.at > this.t); this.nextCalmT = Math.max(this.nextCalmT, this.t + 30); for (const n of due.slice(0, 2)) this.toAll({ type: 'news', text: n.text, tv: n.loc ? { x: r2(n.loc.x), z: r2(n.loc.z), kind: n.loc.kind } : null }); }
  }
  giveClue() {
    const active = this.free().filter((p) => p.contract);
    if (!active.length) return;
    const p = this.rng.pick(active), c = p.contract, list = this.clues.get(c.cid) || [];
    if (list.length >= CLUE_TRAITS.length) return;
    const k = CLUE_TRAITS[list.length], n = this.city.people[c.target];
    const item = k === 'district' ? { k, key: npcDistrict(this.city, n), text: 'Quartier : ' + DISTRICT_NAMES[npcDistrict(this.city, n)] } : { k, key: traitKey(n.look, k), text: traitText(n.look, k) };
    list.push(item); this.clues.set(c.cid, list);
    this.toHunter({ type: 'clue', cid: c.cid, item, n: list.length });
  }
  denounce() {
    const all = this.free(); if (!all.length) return;
    const free = all.filter((p) => !p.hidden);
    if (!free.length) return this.toHunter({ type: 'ev', kind: 'feed', text: 'Le Boss voulait balancer quelqu’un… mais tout le monde se cache.' });
    free.sort((a, b) => a.score - b.score || a.lastScoreT - b.lastScoreT);
    const lead = free.length >= 3 && this.rng.r() < CFG.LEADER_DENOUNCE;
    const p = lead ? free[free.length - 1] : free[0], k = this.rng.pick(['hat', 'out', 'acc']), r = CFG.DENOUNCE_RADIUS;
    const a = Math.random() * 6.28, o = Math.random() * r * 0.5;
    this.toHunter({ type: 'ev', kind: 'denounce', x: r2(p.x + Math.cos(a) * o), z: r2(p.z + Math.sin(a) * o), r, k, key: traitKey(p.look, k), trait: traitText(p.look, k),
      text: `Le Boss dénonce ${lead ? 'le meneur, qui prend trop la lumière' : 'le plus sage'} : il est dans le cercle rouge · signe distinctif : ${traitText(p.look, k)}` });
    this.toAll({ type: 'ev', kind: 'denounce', name: p.name, text: lead ? `Le Boss a balancé ${p.name}, le meneur : « Il prend trop la lumière. »` : `Le Boss a balancé ${p.name} au Chasseur ! ${p.score} pts : le plus sage de la bande` }, (o) => o.role !== 'chasseur' && o !== p);
    p.send({ type: 'ev', kind: 'denounce', me: true, text: 'Le Boss t’a balancé ! Le Chasseur sait où tu es : bouge !' });
    this.pushNews(headline('denounce', { name: p.name }), 2);
  }
  leader() { const f = this.free().sort((a, b) => b.score - a.score); return f.length >= 2 && f[0].score - f[1].score >= CFG.BOUNTY_LEAD ? f[0] : null; }
  bountyName() { return this.leader()?.name || null; }
  // chat vocal : entre Voyous selon la distance, entre Chasseurs et pigeons sans limite, sinon coupé
  voiceFor(p, humans) {
    const v = {};
    for (const o of humans) {
      if (o === p) continue;
      const rp = p.role, ro = o.role;
      if (rp === 'voyou' && ro === 'voyou') { if (p.hidden || o.hidden) { v[o.id] = 0; continue; } const d = Math.hypot(p.x - o.x, p.z - o.z); v[o.id] = Math.round(Math.max(0, 1 - d / CFG.VOICE_RANGE) * 100) / 100; }
      else if ((rp === 'chasseur' || rp === 'indic') && (ro === 'chasseur' || ro === 'indic')) v[o.id] = 1;
      else v[o.id] = 0;
    }
    return v;
  }
  snapshots() {
    const t = r2(this.t);
    const cars = this.cars.map((c) => [c.id, r2(c.x), r2(c.z), r2(c.yaw), r2(c.speed), c.driver != null ? 1 : 0, c.sinking ? r2(c.sinkT) : -1, c.trunk != null ? 1 : 0, c.wreck ? 2 : c.burnT >= 0 ? 1 : 0]);
    const bombs = this.bombs.map((b) => (b.npc != null ? [1, b.npc, r2(b.at - this.t)] : [0, b.carId, r2(b.at - this.t)]));
    const chars = this.free().filter((p) => !p.hidden).map((p) => [p.aid, r2(p.x), r2(p.z), r2(p.yaw || 0), p.mode === 'car' ? p.carId : -1, p.running ? 1 : 0, p.mode === 'foot' ? p.ges || 0 : 0]);
    const scores = this.voyous().map((p) => [p.name, p.score, p.arrested ? 1 : 0]).sort((a, b) => b[1] - a[1]);
    const H = this.hunter;
    const pigeons = [...this.players.values()].filter((p) => p.role === 'indic' && p.pg).map((p) => [p.id, p.pg.x, p.pg.z]);
    const base = { type: 'snap', pigeons, bounty: this.bountyName(), t, left: r2(this.duration - this.t), denounceIn: H ? r2(this.nextDenounceT - this.t) : null, cars, chars, dead: [...this.dead], scores,
      cams: H ? H.cameras : [], cps: H ? H.checkpoints : [] };
    const humans = [...this.players.values()].filter((p) => !p.bot);
    for (const p of this.players.values()) {
      const s = { ...base };
      if (!p.bot && humans.length > 1) s.vol = this.voiceFor(p, humans);
      if (p.role === 'voyou') {
        const cd = {}; for (const k in p.cd) if (p.cd[k] > this.t) cd[k] = r2(p.cd[k] - this.t);
        s.me = { score: p.score, heat: p.heat, mode: p.mode, carId: p.carId, cd, hidden: p.hidden ? { house: p.hidden.house, for: r2(this.t - p.hidden.since), risk: Math.round(this.houseRisk(p) * 1000) / 10 } : null };
        s.bombs = bombs;
      }
      if (p.role === 'chasseur') s.hunter = { arrests: H.arrests, regenIn: r2(H.regenT - this.t), lockIn: r2(Math.max(0, H.lockUntil - this.t)), marks: this.marks.map((k) => k.aid), arrested: H.arrested };
      if (p.role === 'indic') { s.pingIn = r2(Math.max(0, p.pingT - this.t)); s.poopIn = r2(Math.max(0, (p.poopT || 0) - this.t)); }
      p.send(s);
    }
  }
  end() {
    if (this.ended) return; this.ended = true; clearInterval(this.timer);
    const vs = this.voyous().map((p) => ({ name: p.name, score: p.score, arrested: p.arrested, killed: !!p.killed, stats: p.stats }));
    const ranking = [...vs.filter((v) => !v.arrested).sort((a, b) => b.score - a.score), ...vs.filter((v) => v.arrested).sort((a, b) => b.score - a.score)];
    const H = this.hunter, hp = H && { name: H.orig.map((id) => this.players.get(id)?.name).filter(Boolean).join(' et ') };
    const needed = Math.max(1, Math.ceil(vs.filter((v) => !v.killed).length / 2));
    const hunter = H ? { name: hp?.name || 'Chasseur', arrested: H.arrested, needed, win: H.arrested >= needed, innocents: H.innocents } : null;
    const best = (f, min = 1) => { const v = vs.map((x) => [x, f(x.stats)]).sort((a, b) => b[1] - a[1])[0]; return v && v[1] >= min ? v : null; };
    const titles = [];
    const add = (b, title, why) => { if (b) titles.push({ title, name: b[0].name, why: why(b[1]) }); };
    add(best((s) => s.feu + s.vitesse), 'Chauffard de l’année', (n) => `${n} infraction${n > 1 ? 's' : ''} au code de la route`);
    add(best((s) => s.plongeon), 'Roi du Plongeon', (n) => `${n} voiture${n > 1 ? 's' : ''} au fond du port`);
    add(best((s) => s.couteau), 'Lame de la soirée', (n) => `${n} coup${n > 1 ? 's' : ''} de couteau`);
    add(best((s) => s.ecraser), 'Roi du bitume', (n) => `${n} cible${n > 1 ? 's' : ''} écrasée${n > 1 ? 's' : ''}`);
    add(best((s) => s.vol), 'Voleur de bagnoles', (n) => `${n} voiture${n > 1 ? 's' : ''} volée${n > 1 ? 's' : ''}`);
    add(best((s) => s.noye), 'Noyé de la soirée', (n) => `a oublié de sauter ${n} fois`);
    add(best((s) => s.bombe), 'Artificier', (n) => `${n} voiture${n > 1 ? 's' : ''} piégée${n > 1 ? 's' : ''} réussie${n > 1 ? 's' : ''}`);
    add(best((s) => s.incendie), 'Pyromane', (n) => `${n} barbecue${n > 1 ? 's' : ''} de coffre`);
    add(best((s) => s.pousser), 'Maître nageur', (n) => `${n} passant${n > 1 ? 's' : ''} jeté${n > 1 ? 's' : ''} à l’eau`);
    add(best((s) => s.innocents), 'Gâchette facile', (n) => `${n} innocent${n > 1 ? 's' : ''} tué${n > 1 ? 's' : ''} pour rien`);
    add(best((s) => s.alarmes), 'Pire cambrioleur', (n) => `${n} fois jeté${n > 1 ? 's' : ''} dehors par un habitant`);
    add(best((s) => s.cachettes, 2), 'Roi du placard', (n) => `${n} cachettes réussies`);
    add(best((s) => s.rivaux || 0), 'Chasseur de primes', (n) => `${n} Voyou${n > 1 ? 's' : ''} éliminé${n > 1 ? 's' : ''}`);
    if (hunter && hunter.innocents) titles.push({ title: 'Chasseur myope', name: hunter.name, why: `${hunter.innocents} innocent${hunter.innocents > 1 ? 's' : ''} arrêté${hunter.innocents > 1 ? 's' : ''}` });
    // trajets de chacun pendant la partie (un point toutes les 2 s) pour la révélation de fin
    const trails = this.voyous().map((p) => ({ aid: p.aid, name: p.name, pts: this.rec.filter((f, i) => i % 4 === 0).map((f) => { const c = f.chars.find((x) => x[0] === p.aid); return c && !c[5] ? [c[1], c[2]] : null; }) }));
    this.toAll({ type: 'end', trails, N: this.city.N, seed: this.seed, replay: this.replay(), headlines: (this.allNews || []).filter((x) => !x.startsWith('Météo')).sort(() => Math.random() - 0.5).slice(0, 3), looks: this.voyous().map((p) => ({ aid: p.aid, look: p.look, name: p.name })), ranking, winner: ranking.find((v) => !v.arrested)?.name || null, hunter, titles, practice: this.practice });
    this.onEnd();
  }
  stop() { this.ended = true; clearInterval(this.timer); }
}
