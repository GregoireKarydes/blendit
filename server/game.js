// Règles d'une partie : le serveur fait autorité sur les points, les éliminations, les alertes et les arrestations.
import { CFG } from '../shared/config.js';
import { makeRng } from '../shared/rng.js';
import { VoyouBot, HunterBot } from './bots.js';
import { generateCity, npcPos, lights, intersectionAt, stepCar, randomLook, traitKey, traitText, DISTRICT_NAMES, walkBlocked, perimPos } from '../shared/city.js';

const TICK = 50;
const r2 = (v) => Math.round(v * 100) / 100;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const CLUE_TRAITS = ['hat', 'out', 'acc', 'district'];

export function npcDistrict(city, p) {
  const i = Math.round(p.x0 / CFG.S), j = Math.round(p.z0 / CFG.S);
  return city.land[i + ',' + j] === 'parc' ? 'parc' : city.type[i][j];
}

export class Game {
  constructor({ players, hunter, onEnd }) {
    this.seed = 1 + Math.floor(Math.random() * 2e9);
    this.city = generateCity(this.seed);
    this.rng = makeRng(this.seed ^ 0x5bd1e995);
    this.practice = hunter == null;
    this.duration = this.practice ? CFG.PRACTICE_DURATION : CFG.GAME_DURATION;
    this.startAt = Date.now() + 4000;
    this.t = -4;
    this.onEnd = onEnd;
    this.ended = false;
    this.dead = new Set();
    this.cars = this.city.parked.map((c) => ({ id: c.id, x: c.x, z: c.z, yaw: c.yaw, speed: 0, type: c.type, color: c.color, driver: null, trunk: null, lastDriver: null, stolen: false, sinking: false, sinkT: 0, jumpT: -99 }));
    this.players = new Map();
    const aids = [...Array(9000).keys()].map((k) => k + 1000).sort(() => Math.random() - 0.5);
    for (const c of players) {
      const role = c.id === hunter ? 'chasseur' : 'voyou';
      const p = {
        id: c.id, name: c.name, send: c.send, bot: c.bot || null, role, aid: aids.pop(), look: randomLook(this.rng), x: 0, z: 0, yaw: 0,
        mode: 'foot', carId: null, running: false, score: 0, heat: 0, heatT: 0, lastScoreT: 0, arrested: false,
        contract: null, nextContractT: 0, crimeT: {}, inter: null, pingT: 0,
        stats: { feu: 0, vitesse: 0, vol: 0, couteau: 0, ecraser: 0, plongeon: 0, noye: 0 },
      };
      if (c.bot) p.send = (m) => p.brain && p.brain.receive(m);
      if (role === 'voyou') this.spawn(p);
      this.players.set(c.id, p);
    }
    this.hunter = hunter ? { id: hunter, arrests: CFG.ARRESTS_START, regenT: CFG.ARREST_REGEN, lockUntil: 0, cameras: [], checkpoints: [], innocents: 0, arrested: 0 } : null;
    this.clues = new Map(); // cid -> [{k, key, text}]
    this.nextClueT = CFG.CLUE_EVERY; this.nextDenounceT = CFG.DENOUNCE_EVERY;
    this.marks = [];
    this.cid = 1;
    const looks = this.voyous().map((p) => ({ aid: p.aid, look: p.look }));
    for (const p of this.players.values()) {
      p.send({ type: 'start', seed: this.seed, role: p.role, practice: this.practice, duration: this.duration, startIn: 4,
        me: p.role === 'voyou' ? { aid: p.aid, look: p.look, x: p.x, z: p.z } : null, looks,
        hunterName: hunter ? this.players.get(hunter).name : null, cfg: { cameras: CFG.CAMERAS, checkpoints: CFG.CHECKPOINTS } });
    }
    for (const p of this.players.values()) if (p.bot) p.brain = p.role === 'chasseur' ? new HunterBot(this, p, p.bot) : new VoyouBot(this, p, p.bot);
    for (const p of this.voyous()) this.newContract(p);
    this.timer = setInterval(() => this.tick(), TICK);
  }

  voyous(all = true) { return [...this.players.values()].filter((p) => p.role === 'voyou' || (all && p.role === 'indic')); }
  free() { return [...this.players.values()].filter((p) => p.role === 'voyou' && !p.arrested); }
  send(p, m) { p.send(m); }
  toAll(m, filter) { for (const p of this.players.values()) if (!filter || filter(p)) p.send(m); }
  toHunter(m) { if (this.hunter) { const h = this.players.get(this.hunter.id); if (h) h.send(m); } }
  feed(text, filter) { this.toAll({ type: 'ev', kind: 'feed', text }, filter); }

  spawn(p) {
    const g = this.rng;
    for (let k = 0; k < 50; k++) {
      const bi = g.int(0, 5), bj = g.int(0, CFG.N - 1);
      const q = perimPos({ x0: bi * CFG.S, z0: bj * CFG.S, dir: 1 }, g.r() * 4 * (CFG.B - 3));
      const others = this.voyous().filter((o) => o !== p && o.x);
      if (others.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 60) || k > 40) { p.x = q.x; p.z = q.z; return; }
    }
  }

  // ---------- contrats ----------
  newContract(p) {
    const taken = new Set(this.voyous().map((o) => o.contract?.target).filter((v) => v != null));
    const g = this.rng; let target = null;
    for (let k = 0; k < 200; k++) {
      const n = this.city.people[g.int(0, this.city.people.length - 1)];
      if (this.dead.has(n.id) || taken.has(n.id)) continue;
      const q = npcPos(n, Math.max(0, this.t));
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (k < 150 && (d < 35 || d > 140)) continue;
      target = n; break;
    }
    if (!target) return;
    const method = g.pick(Object.keys(CFG.METHODS));
    const c = {
      cid: this.cid++, target: target.id, method, until: Math.max(0, this.t) + CFG.CONTRACT_TIME,
      traits: ['hat', 'out', 'acc'].map((k) => traitText(target.look, k)), district: DISTRICT_NAMES[npcDistrict(this.city, target)],
    };
    p.contract = c;
    p.send({ type: 'contract', contract: { ...c, mult: CFG.CONTRACT_MULT, methodLabel: CFG.METHODS[method].label } });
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
      const q = npcPos(n, this.t);
      if (Math.abs(q.x - x) < noise && Math.abs(q.z - z) < noise && Math.hypot(q.x - x, q.z - z) < noise) { w++; if (wit.length < 6) wit.push(n.id); }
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
  kill(p, method, x, z) {
    const c = p.contract; if (!c) return;
    const m = CFG.METHODS[method];
    const pts = m.pts * (c.method === method ? CFG.CONTRACT_MULT : 1);
    this.dead.add(c.target);
    this.addScore(p, pts); p.stats[method]++;
    const w = this.incident(p, x, z, m.noise, m.label, true, c.target);
    this.toAll({ type: 'ev', kind: 'kill', npc: c.target, method, x: r2(x), z: r2(z) });
    p.send({ type: 'ev', kind: 'points', pts, label: `${m.label}${c.method === method ? ' ×' + CFG.CONTRACT_MULT : ''} · contrat rempli`, x: r2(x), z: r2(z), witnesses: w, big: true });
    this.feed(`Un Voyou a rempli son contrat : ${m.label} (+${pts})`, (o) => o !== p && o.role !== 'chasseur');
    this.toHunter({ type: 'ev', kind: 'feed', text: `Trop tard : une victime a été éliminée (${m.label})` });
    this.endContract(p, 'done');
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
    if (x > CFG.WATER_X - 1) x = CFG.WATER_X - 2;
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
        car.driver = null; p.mode = 'foot'; p.carId = null; p.x = CFG.WATER_X - 4; p.z = Math.max(-8, Math.min(300, car.z));
        p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z), drowned: true });
        p.send({ type: 'ev', kind: 'points', pts: -CFG.DROWN_PENALTY, label: 'Noyé ! Il fallait sauter', x: r2(car.x), z: r2(car.z), big: true });
        if (victim != null && p.contract?.target === victim) this.endContract(p, 'failed');
      }
      return;
    }
    if (victim == null) return;
    const owner = this.players.get(car.lastDriver);
    if (owner && owner.contract?.target === victim && this.t - car.jumpT < 10) this.kill(owner, 'plongeon', car.x, car.z);
    else this.toAll({ type: 'ev', kind: 'kill', npc: victim, method: 'plongeon', x: r2(car.x), z: r2(car.z) });
  }
  freeCarNear(x, z, range) {
    let best = null, bd = range;
    for (const c of this.cars) { if (c.driver != null || c.sinking || c.trunk != null) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
    return best;
  }

  // ---------- messages ----------
  message(id, m) {
    const p = this.players.get(id); if (!p || this.ended) return;
    if (m.type === 'state' && p.role === 'voyou' && !p.arrested && this.t >= 0) return this.onState(p, m);
    if (m.type === 'act' && p.role === 'voyou' && !p.arrested && this.t >= 0) return this.onAct(p, m);
    if (m.type === 'arrest' && p.role === 'chasseur') return this.onArrest(p, m);
    if (m.type === 'tool' && p.role === 'chasseur') return this.onTool(p, m);
    if (m.type === 'ping' && p.role === 'indic') return this.onPing(p, m);
  }
  onState(p, m) {
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    p.running = !!m.running;
    if (p.mode === 'car') {
      const car = this.cars[p.carId]; const s = m.car || {};
      if (!car || car.sinking || num(s.x) == null || num(s.z) == null) return;
      if (Math.hypot(s.x - car.x, s.z - car.z) > 30) return;
      car.x = s.x; car.z = s.z; car.yaw = num(s.yaw) ?? car.yaw; car.speed = Math.max(-8, Math.min(CFG.CAR_MAX + 1, num(s.speed) ?? 0));
      p.x = car.x; p.z = car.z; p.yaw = car.yaw;
      if (car.x > CFG.WATER_X + 0.5) return this.carSinks(car);
      const sp = Math.abs(car.speed);
      const inter = intersectionAt(car.x, car.z);
      if (inter != null && inter !== p.inter && sp > 3) {
        const axis = Math.abs(Math.cos(car.yaw)) > Math.abs(Math.sin(car.yaw)) ? 'ew' : 'ns';
        if (!lights(this.t)[axis]) this.crime(p, 'feu', car.x, car.z);
      }
      p.inter = inter;
      if (sp > CFG.SPEED_LIMIT) this.crime(p, 'vitesse', car.x, car.z);
      if (p.contract && sp > CFG.RUNOVER_SPEED && !this.dead.has(p.contract.target)) {
        const q = npcPos(this.city.people[p.contract.target], this.t);
        if (Math.hypot(q.x - car.x, q.z - car.z) < CFG.RUNOVER_RANGE) this.kill(p, 'ecraser', q.x, q.z);
      }
      if (this.hunter && car.trunk != null) for (const cp of this.hunter.checkpoints) if (Math.hypot(cp.x - car.x, cp.z - car.z) < CFG.CHECKPOINT_RADIUS) { this.arrest(p, 'Contrôle de police : un kidnappé dans le coffre !'); break; }
      return;
    }
    const x = num(m.x), z = num(m.z); if (x == null || z == null) return;
    if (Math.hypot(x - p.x, z - p.z) > 20) return p.send({ type: 'you', mode: 'foot', x: r2(p.x), z: r2(p.z) });
    p.x = x; p.z = z; p.yaw = num(m.yaw) ?? p.yaw;
  }
  onAct(p, m) {
    if (p.mode === 'foot' && typeof m.x === 'number' && typeof m.z === 'number' && Math.hypot(m.x - p.x, m.z - p.z) < 4) { p.x = m.x; p.z = m.z; }
    const tgt = p.contract && !this.dead.has(p.contract.target) ? npcPos(this.city.people[p.contract.target], this.t) : null;
    const dT = tgt ? Math.hypot(tgt.x - p.x, tgt.z - p.z) : 1e9;
    if (m.a === 'knife' && p.mode === 'foot' && dT <= CFG.KNIFE_RANGE + 1.5) return this.kill(p, 'couteau', tgt.x, tgt.z);
    if (m.a === 'kidnap' && p.mode === 'foot' && dT <= CFG.KIDNAP_RANGE + 1.5) {
      const car = this.freeCarNear(p.x, p.z, CFG.KIDNAP_CAR_RANGE + 1); if (!car) return;
      car.trunk = p.contract.target; this.dead.add(car.trunk);
      this.toAll({ type: 'ev', kind: 'kidnap', npc: car.trunk, carId: car.id });
      this.incident(p, tgt.x, tgt.z, CFG.KIDNAP_NOISE, 'Kidnapping', true, car.trunk);
      if (!car.stolen) { car.stolen = true; this.crime(p, 'vol', car.x, car.z); }
      p.send({ type: 'ev', kind: 'points', pts: 0, label: 'Dans le coffre ! Fonce au port et saute avant l’eau', x: r2(car.x), z: r2(car.z), big: true });
      return this.drive(p, car);
    }
    if (m.a === 'enter' && p.mode === 'foot') {
      const car = this.cars[m.carId];
      if (!car || car.driver != null || car.sinking || Math.hypot(car.x - p.x, car.z - p.z) > CFG.ENTER_CAR_RANGE + 1) return;
      if (!car.stolen) { car.stolen = true; this.crime(p, 'vol', car.x, car.z); }
      return this.drive(p, car);
    }
    if ((m.a === 'exit' || m.a === 'jump') && p.mode === 'car') return this.leaveCar(p, m.a === 'jump');
  }
  onArrest(h, m) {
    const H = this.hunter; if (!H || this.t < 0) return;
    if (this.t < H.lockUntil) return h.send({ type: 'ev', kind: 'feed', text: 'Outils bloqués : bavure en cours' });
    if (H.arrests <= 0) return h.send({ type: 'ev', kind: 'feed', text: 'Plus d’arrestation disponible pour l’instant' });
    H.arrests--;
    if (m.kind === 'aid') {
      const p = [...this.players.values()].find((o) => o.aid === m.id && o.role === 'voyou' && !o.arrested);
      if (p) return this.arrest(p, null);
    }
    H.lockUntil = this.t + CFG.INNOCENT_PENALTY; H.innocents++;
    this.toAll({ type: 'ev', kind: 'bavure', npc: m.kind === 'npc' ? m.id : null, text: `Bavure ! ${h.name} a arrêté un innocent. Outils bloqués ${CFG.INNOCENT_PENALTY} s` });
  }
  arrest(p, why) {
    const H = this.hunter; if (!H || p.arrested) return;
    if (p.mode === 'car') { const car = this.cars[p.carId]; if (car) { car.driver = null; if (car.trunk != null) { this.toAll({ type: 'ev', kind: 'rescue', npc: car.trunk }); this.dead.delete(car.trunk); car.trunk = null; } } p.mode = 'foot'; p.carId = null; }
    p.arrested = true; p.role = 'indic'; H.arrested++;
    if (p.contract) this.endContract(p, 'arrested');
    this.toAll({ type: 'ev', kind: 'arrest', name: p.name, aid: p.aid, text: `${why ? why + ' ' : ''}${this.players.get(H.id)?.name || 'Le Chasseur'} a arrêté ${p.name} !` });
    p.send({ type: 'role', role: 'indic' });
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
    this.players.delete(id);
    if (this.hunter && id === this.hunter.id) { this.feed('Le Chasseur a quitté la partie.'); return this.end(); }
    if (!this.free().length) this.end();
  }

  // ---------- boucle ----------
  tick() {
    if (this.ended) return;
    const dt = TICK / 1000; this.t = (Date.now() - this.startAt) / 1000;
    if (this.t >= 0) {
      for (const car of this.cars) {
        if (car.sinking) continue;
        if (car.driver == null && Math.abs(car.speed) > 0.01) stepCar(car, { throttle: 0, coast: CFG.CAR_COAST }, dt, this.city);
        if (car.x > CFG.WATER_X + 0.5) this.carSinks(car);
      }
      for (const p of this.free()) {
        if (p.contract && this.t > p.contract.until) { p.send({ type: 'ev', kind: 'feed', text: 'Contrat expiré. Le Boss t’en envoie un autre.' }); this.endContract(p, 'expired'); }
        if (!p.contract && this.t >= p.nextContractT) this.newContract(p);
        if (p.heat > 0 && this.t - p.heatT > CFG.HEAT_DECAY) { p.heat--; p.heatT = this.t; }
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
      if (this.t >= this.duration) return this.end();
    }
    this.snapshots();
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
    const free = this.free(); if (!free.length) return;
    free.sort((a, b) => a.score - b.score || a.lastScoreT - b.lastScoreT);
    const p = free[0], k = this.rng.pick(['hat', 'out', 'acc']), r = CFG.DENOUNCE_RADIUS;
    const a = Math.random() * 6.28, o = Math.random() * r * 0.5;
    this.toHunter({ type: 'ev', kind: 'denounce', x: r2(p.x + Math.cos(a) * o), z: r2(p.z + Math.sin(a) * o), r, k, key: traitKey(p.look, k), trait: traitText(p.look, k),
      text: `Le Boss dénonce le plus sage : il est dans le cercle rouge · signe distinctif : ${traitText(p.look, k)}` });
    this.toAll({ type: 'ev', kind: 'denounce', name: p.name, text: `Le Boss a balancé ${p.name} au Chasseur ! ${p.score} pts : le plus sage de la bande` }, (o) => o.role !== 'chasseur' && o !== p);
    p.send({ type: 'ev', kind: 'denounce', me: true, text: 'Le Boss t’a balancé ! Le Chasseur sait où tu es : bouge !' });
  }
  snapshots() {
    const t = r2(this.t);
    const cars = this.cars.map((c) => [c.id, r2(c.x), r2(c.z), r2(c.yaw), r2(c.speed), c.driver != null ? 1 : 0, c.sinking ? r2(c.sinkT) : -1, c.trunk != null ? 1 : 0]);
    const chars = this.free().map((p) => [p.aid, r2(p.x), r2(p.z), r2(p.yaw || 0), p.mode === 'car' ? p.carId : -1, p.running ? 1 : 0]);
    const scores = this.voyous().map((p) => [p.name, p.score, p.arrested ? 1 : 0]).sort((a, b) => b[1] - a[1]);
    const H = this.hunter;
    const base = { type: 'snap', t, left: r2(this.duration - this.t), denounceIn: H ? r2(this.nextDenounceT - this.t) : null, cars, chars, dead: [...this.dead], scores,
      cams: H ? H.cameras : [], cps: H ? H.checkpoints : [] };
    for (const p of this.players.values()) {
      const s = { ...base };
      if (p.role === 'voyou') s.me = { score: p.score, heat: p.heat, mode: p.mode, carId: p.carId };
      if (p.role === 'chasseur') s.hunter = { arrests: H.arrests, regenIn: r2(H.regenT - this.t), lockIn: r2(Math.max(0, H.lockUntil - this.t)), marks: this.marks.map((k) => k.aid), arrested: H.arrested };
      if (p.role === 'indic') s.pingIn = r2(Math.max(0, p.pingT - this.t));
      p.send(s);
    }
  }
  end() {
    if (this.ended) return; this.ended = true; clearInterval(this.timer);
    const vs = this.voyous().map((p) => ({ name: p.name, score: p.score, arrested: p.arrested, stats: p.stats }));
    const ranking = [...vs.filter((v) => !v.arrested).sort((a, b) => b.score - a.score), ...vs.filter((v) => v.arrested).sort((a, b) => b.score - a.score)];
    const H = this.hunter, hp = H && this.players.get(H.id);
    const needed = Math.ceil(vs.length / 2);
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
    if (hunter && hunter.innocents) titles.push({ title: 'Chasseur myope', name: hunter.name, why: `${hunter.innocents} innocent${hunter.innocents > 1 ? 's' : ''} arrêté${hunter.innocents > 1 ? 's' : ''}` });
    this.toAll({ type: 'end', ranking, winner: ranking.find((v) => !v.arrested)?.name || null, hunter, titles, practice: this.practice });
    this.onEnd();
  }
  stop() { this.ended = true; clearInterval(this.timer); }
}
