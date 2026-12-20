// Joueurs IA. Ils passent par exactement les mêmes messages que les humains (state, act, arrest, tool)
// et n'utilisent que ce qu'un humain voit à l'écran : pas de triche sur l'identité des joueurs.
// Ils imitent un humain : temps de réaction variables, hésitations, petits détours, erreurs selon le niveau.
import { CFG, MODE } from '../shared/config.js';
import { npcPos, stepCar, walkBlocked, Kf, traitKey, isWater } from '../shared/city.js';

const { S, B } = CFG;
// lignes de trottoir de la ville (dépend de sa taille et de la rivière)
function lines(city) {
  if (city._lines) return city._lines;
  const LX = [], LZ = [];
  for (let i = 0; i < city.N - 1; i++) LX.push(i * S + 1.5, i * S + B - 1.5);
  for (let j = 0; j < city.N; j++) if (!city.river || j !== city.river.j) LZ.push(j * S + 1.5, j * S + B - 1.5);
  return (city._lines = { LX, LZ });
}
const nearest = (arr, v) => arr.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const wrap = (a) => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
const rand = (a, b) => a + Math.random() * (b - a);
const chance = (p) => Math.random() < p;
// temps de réaction « humain » : moyenne du niveau, avec une queue de distribution (parfois très lent)
const humanDelay = (mean) => mean * (0.6 + Math.random() * 0.8) * (chance(0.12) ? 2.5 : 1);

export const BOT_NAMES = ['Kevin_13', 'lulu', 'Bastos', 'MaxouDu69', 'sarah.b', 'Theo', 'Ninja_Paupiette', 'Camille', 'yanis', 'jojo', 'Clem', 'NoobMaster', 'Pauline', 'Hugo_92', 'lea.mtt', 'Dédé', 'GrosRaton', 'Inès', 'tom', 'Babou'];

// Profils par niveau. Facile : impulsif et maladroit. Moyen : correct, quelques erreurs. Fort : patient et discret.
const LV = {
  facile: { react: 1.6, walk: [2.0, 2.6], runP: 0.45, maxWit: 99, patience: 0, camAvoid: false, plongeonP: 0.25, jumpMiss: 0.35, pettyP: 0.5, wanderP: 0.25, pauseP: 0.18, distract: 0.5, missP: 0.35,
    hReact: 2.4, noise: 3.2, thresh: 1.0, revealP: 0.4, track: false, tools: 1, randomArrestEvery: 60 },
  moyen: { react: 0.9, walk: [1.6, 2.1], runP: 0.12, maxWit: 2, patience: 25, camAvoid: true, plongeonP: 0.55, jumpMiss: 0.1, pettyP: 0.25, wanderP: 0.12, pauseP: 0.1, distract: 0.2, missP: 0.1,
    hReact: 1.4, noise: 1.3, thresh: 2.2, revealP: 0.7, track: true, tools: 3, randomArrestEvery: 0 },
  fort: { react: 0.45, walk: [1.3, 1.9], runP: 0, maxWit: 1, patience: 20, camAvoid: true, plongeonP: 0.8, jumpMiss: 0.02, pettyP: 0.1, wanderP: 0.06, pauseP: 0.06, distract: 0, missP: 0.02,
    hReact: 0.8, noise: 0.5, thresh: 3.0, revealP: 0.92, track: true, tools: 4, randomArrestEvery: 0, smart: true },
};

// Itinéraire à pied le long des trottoirs (lignes à 1,5 m du bord des pâtés), comme les passants.
// S'il faut traverser la rivière, on passe par le pont le plus proche.
function clearLine(city, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.8);
  for (let k = 1; k <= n; k++) if (walkBlocked(city, a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n)) return false;
  return true;
}
function sidewalkRoute(p, t, city) {
  if (Math.hypot(t.x - p.x, t.z - p.z) < 14 && clearLine(city, p, t)) return [{ x: t.x, z: t.z }]; // tout près : on y va tout droit
  const rv = city.river;
  if (rv) {
    const z0 = rv.j * S - 3, z1 = rv.j * S + B + 3, side = (z) => (z < rv.j * S + B / 2 ? 0 : 1);
    if (side(p.z) !== side(t.z)) {
      const bx = rv.bridges.filter((a) => a < city.N - 1).map(Kf).reduce((a, b) => (Math.abs(b - (p.x + t.x) / 2) < Math.abs(a - (p.x + t.x) / 2) ? b : a), Kf(0));
      const near = side(p.z) ? z1 : z0, far = side(p.z) ? z0 : z1;
      return sidewalkLeg(p, { x: bx + 7.5, z: near }, city).concat([{ x: bx, z: near }, { x: bx, z: far }, { x: bx + 7.5, z: far }], sidewalkLeg({ x: bx + 7.5, z: far }, t, city));
    }
  }
  return sidewalkLeg(p, t, city);
}
function sidewalkLeg(p, t, city) {
  const { LX, LZ } = lines(city);
  const pts = [];
  const onX = LX.some((x) => Math.abs(x - p.x) < 0.6), xMid = nearest(LX, t.x), zMid = nearest(LZ, t.z);
  let x = p.x, z = p.z;
  if (!onX && !LZ.some((v) => Math.abs(v - p.z) < 0.6)) { const nx = nearest(LX, x), nz = nearest(LZ, z); if (Math.abs(nx - x) < Math.abs(nz - z)) x = nx; else z = nz; pts.push({ x, z }); }
  if (LX.some((v) => Math.abs(v - x) < 0.6)) { pts.push({ x, z: zMid }, { x: xMid, z: zMid }, { x: xMid, z: t.z }); }
  else { pts.push({ x: xMid, z }, { x: xMid, z: t.z }); }
  pts.push({ x: t.x, z: t.z });
  return pts;
}

export class VoyouBot {
  constructor(game, p, level) {
    this.g = game; this.p = p; this.lv = level; this.L = LV[level];
    this.path = []; this.replanAt = 0; this.readyAt = null; this.waitSince = null; this.pauseUntil = 0; this.fleeUntil = 0;
    this.speed = rand(...this.L.walk); this.running = false; this.nextMood = 0; this.drivePlan = null; this.stuck = 0; this.pettyAt = rand(20, 60);
    this.wobble = rand(0, 6); this.rivalAlert = level !== 'facile';
  }
  receive(m) {
    const t = this.g.t;
    if (m.type === 'target' && m.id != null) { // nouvelle cible commune : on y va, plus ou moins vite
      this.method = m.method; this.burnPlan = false; this.bombPlan = false; this.plan = null; this.readyAt = null; this.waitSince = null; this.path = [];
      this.thinkUntil = t + humanDelay(this.L.react + 1) + (chance(this.L.distract) ? rand(3, 10) : 0);
    }
    if (m.type === 'contract' && m.contract) {
      const meth = m.contract.method; this.method = meth;
      this.burnPlan = meth === 'incendie' && chance(this.L.plongeonP + 0.15);
      this.bombPlan = meth === 'bombe' && chance(this.L.plongeonP + 0.15); this.bombGiveUp = t + rand(45, 75);
      this.plan = !this.bombPlan && (this.burnPlan || chance(meth === 'plongeon' ? this.L.plongeonP + 0.2 : this.L.plongeonP * 0.3)) ? { kind: 'getCar' } : null; this.readyAt = null; this.waitSince = null; this.path = []; this.thinkUntil = t + humanDelay(this.L.react + 1.5) + (chance(this.L.distract) ? rand(10, 35) : 0); } // le temps de lire le contrat
    if (m.type === 'you') {
      if (m.mode === 'car') { this.drivePlan = null; this.stuck = 0; }
      else if (this.plan && this.plan.kind === 'drive') this.plan = null; // voiture garée près de la cible : place au kidnapping
      else { this.p.x = m.x; this.p.z = m.z; this.path = []; this.pauseUntil = t + humanDelay(1); }
      if (m.hidden) this.hideUntil = t + rand(...{ facile: [12, 45], moyen: [7, 20], fort: [4, 12] }[this.lv]);
      if (m.kicked) { (this.bad || (this.bad = new Map())).set(m.house ?? this.lastHouse, t + 200); this.fleeUntil = t + rand(5, 9); this.fleeGoal = this.farPoint(); this.running = this.lv === 'facile'; }
    }
    if (m.type === 'ev' && m.kind === 'cooldown') this.pauseUntil = t + Math.min(3, m.left);
    if (m.type === 'ev' && m.kind === 'rival') this.rivalAlert = true;
    if (m.type === 'contract' && m.contract) this.rivalAlert = !!m.contract.rivals;
    if (m.type === 'ev' && m.kind === 'denounce' && m.me) {
      const h = this.nearHouse(45);
      if (h && chance(this.lv === 'facile' ? 0.3 : 0.6)) { this.hideGoal = h; this.path = []; }
      else if (this.lv !== 'facile' || chance(0.4)) { this.fleeUntil = t + rand(8, 14); this.fleeGoal = this.farPoint(); this.path = []; if (this.lv === 'facile') this.running = true; }
    }
  }
  farPoint() {
    const a = Math.random() * 6.28, r = rand(60, 110);
    const c = this.g.city; return { x: Math.max(2, Math.min(c.waterX - 14, this.p.x + Math.cos(a) * r)), z: Math.max(2, Math.min(c.N * S - 10, this.p.z + Math.sin(a) * r)) };
  }
  nearHouse(r) {
    let best = null, bd = r;
    for (const h of this.g.houses) { if (h.guest != null || (this.bad && this.bad.get(h.id) > this.g.t)) continue; const d = Math.hypot(h.x - this.p.x, h.z - this.p.z); if (d < bd) { bd = d; best = h; } }
    return best;
  }
  act(a, extra) { this.g.message(this.p.id, { type: 'act', a, x: this.p.x, z: this.p.z, ...(extra || {}) }); }
  witnesses(x, z, r, skip) {
    let w = 0; for (const n of this.g.city.people) { if (n.id === skip || this.g.dead.has(n.id)) continue; const q = npcPos(n, this.g.t); if (Math.abs(q.x - x) < r && Math.abs(q.z - z) < r && Math.hypot(q.x - x, q.z - z) < r) w++; } return w;
  }
  camNear() { return false; }
  freeCarNear(x, z, r) { return this.g.freeCarNear(x, z, r); }
  tick(dt, t) {
    const p = this.p; if (p.down || p.role !== 'voyou') return;
    // repéré ou pris au piège : fumigène ou changement de tenue
    const marked = this.g.marks.some((k) => k.aid === p.aid);
    if (t < p.stuck && p.item === 'fumi' && chance(dt * 1.5)) this.g.message(p.id, { type: 'tool', tool: 'smoke' });
    else if (marked && p.item === 'tenue' && t >= p.stuck && chance(dt * 0.8)) this.g.message(p.id, { type: 'tool', tool: 'outfit' });
    if (t < p.stuck) return this.sendState(false);
    if (p.hidden) { if (t > (this.hideUntil || 0)) this.act('exit'); return; }
    if (p.mode === 'car') return this.drive(dt, t);
    if (t < this.pauseUntil) return this.sendState(false);
    if (this.burnCar != null) { const car = this.g.cars[this.burnCar]; this.burnCar = null; if (car && Math.hypot(car.x - p.x, car.z - p.z) < CFG.ACT_RANGE) { this.pauseUntil = t + humanDelay(1); this.fleeUntil = t + rand(6, 10); this.fleeGoal = this.farPoint(); return this.act('burn', { carId: car.id }); } }
    if (this.hideGoal && !this.g.unlocked('hide')) this.hideGoal = null;
    if (this.hideGoal) {
      const h = this.hideGoal;
      if (h.guest != null) this.hideGoal = null;
      else if (Math.hypot(h.x - p.x, h.z - p.z) < CFG.HOUSE_RANGE - 0.5) { this.hideGoal = null; this.lastHouse = h.id; return this.act('hide', { house: h.id }); }
      else { if (!this.path.length || t > this.replanAt) { this.path = sidewalkRoute(p, h, this.g.city); this.replanAt = t + 6; } return this.walk(dt, t); }
    }
    // de temps en temps, un bot discret va se cacher pour faire retomber la chaleur
    if (p.heat >= 3 && !this.hideGoal && t > (this.nextHideT || 0) && chance(dt * (this.lv === 'fort' ? 0.05 : 0.02))) { this.nextHideT = t + 90; const h = this.nearHouse(30); if (h) { this.hideGoal = h; this.path = []; } }
    // humeur : petites pauses et regards autour comme un humain qui réfléchit
    if (t > this.nextMood) {
      this.nextMood = t + rand(4, 9);
      if (chance(this.L.pauseP)) { this.pauseUntil = t + rand(0.6, 2.5); return this.sendState(false); }
      this.speed = rand(...this.L.walk);
    }
    let goal = null, strike = false;
    const c = p.contract;
    if (t < this.fleeUntil && this.fleeGoal) goal = this.fleeGoal;
    else if (this.pettyAt < t && this.g.unlocked('enter') && this.wantsPetty(t)) { const car = this.freeCarNear(p.x, p.z, 4); if (car) { this.petty = true; return this.act('enter', { carId: car.id }); } const far = this.freeCarNear(p.x, p.z, 25); if (far) goal = { x: far.x, z: far.z }; else this.pettyAt = t + rand(15, 30); }
    else if (c && !this.g.dead.has(c.target) && !(this.thinkUntil > t) && this.plan && this.plan.kind === 'getCar' && this.g.unlocked('kidnap') && (!this.burnPlan || this.g.unlocked('burn')) && !(p.cd.kidnap > t)) {
      // embuscade : repérer une voiture garée sur le chemin de la cible, l'attendre, et la mettre dans le coffre
      const P = this.plan, tgt = this.g.city.people[c.target];
      let car = P.carId != null ? this.g.cars[P.carId] : null;
      if (!car || car.driver != null || car.wreck || car.trunk != null || car.burnT >= 0 || t > P.until) {
        car = null;
        for (let k = 2; k <= 44 && !car; k += 3) { const f = npcPos(tgt, t + k), cc = this.freeCarNear(f.x, f.z, 5.5); if (cc && Math.hypot(cc.x - p.x, cc.z - p.z) / 2 < k + 4) { car = cc; P.until = t + k + 10; } }
        P.carId = car ? car.id : null; if (!car) { P.fails = (P.fails || 0) + 1; if (P.fails > 3) this.plan = null; }
      }
      if (car) {
        const tq = npcPos(tgt, t), dT = Math.hypot(tq.x - p.x, tq.z - p.z), dC = Math.hypot(car.x - p.x, car.z - p.z);
        if (dC < 4) {
          if (dT < CFG.KIDNAP_RANGE + 0.6) { strike = this.tryStrike(t, tq, c, true); if (strike) this.plan = null; }
          if (!strike) return this.sendState(false); // on attend, l'air de rien, près de la voiture
        } else goal = { x: car.x, z: car.z };
      }
    }
    else if (c && !this.g.dead.has(c.target) && !(this.thinkUntil > t) && this.bombPlan && this.g.unlocked('bomb') && !(p.cd.bombe > t) && (t < this.bombGiveUp || (this.bombPlan = false))) {
      // voiture piégée : repérer une voiture garée là où la cible passera dans une dizaine de secondes
      const fut = npcPos(this.g.city.people[c.target], t + CFG.BOMB_TIMER + 1);
      let car = this.bombCar != null ? this.g.cars[this.bombCar] : null;
      if (!car || car.driver != null || car.wreck || !(t < this.bombCarUntil)) { car = this.freeCarNear(fut.x, fut.z, 9); this.bombCar = car ? car.id : null; this.bombCarUntil = t + 6; }
      if (!car) goal = fut;
      else if (Math.hypot(car.x - p.x, car.z - p.z) < CFG.ACT_RANGE - 0.4) {
        const at = npcPos(this.g.city.people[c.target], t + CFG.BOMB_TIMER);
        if (Math.hypot(at.x - car.x, at.z - car.z) < CFG.BOMB_RADIUS - 1 && !this.camNear(p.x, p.z)) { this.bombPlan = false; this.bombCar = null; this.fleeUntil = t + 9; this.fleeGoal = this.farPoint(); return this.act('bomb', { carId: car.id }); }
        this.bombCar = null; return this.sendState(false);
      } else goal = { x: car.x, z: car.z };
    }
    else if (c && !this.g.dead.has(c.target) && !(this.thinkUntil > t)) {
      const tq = npcPos(this.g.city.people[c.target], t), d = Math.hypot(tq.x - p.x, tq.z - p.z);
      // course à la même cible : un bot attentif repère le rival qui rôde autour et le règle à l'arme blanche
      if (this.rivalAlert && d < 12 && !(p.cd.couteau > t)) {
        const r = this.g.free().find((o) => o !== p && o.mode === 'foot' && !o.hidden && o.contract && o.contract.target === c.target && Math.hypot(o.x - p.x, o.z - p.z) < CFG.KNIFE_RANGE + 0.5);
        if (r && chance(dt * { facile: 0.15, moyen: 0.4, fort: 0.9 }[this.lv])) { this.pauseUntil = t + humanDelay(0.6); return this.act('knife'); }
      }
      if (d < CFG.PUSH_RANGE && this.g.unlocked('push') && (this.method === 'pousser' || chance(0.3)) && this.g.nearWater(tq.x, tq.z, CFG.PUSH_WATER) && !(p.cd.pousser > t) && this.witnesses(tq.x, tq.z, CFG.METHODS.pousser.noise, c.target) <= this.L.maxWit + 1) { this.pauseUntil = t + humanDelay(0.8); return this.act('push'); }
      if (d < CFG.KNIFE_RANGE + (this.lv === 'facile' ? 0.6 : -0.2)) strike = this.tryStrike(t, tq, c);
      // viser là où la cible va être, comme un joueur qui lui coupe la route
      const ahead = d > 4 ? npcPos(this.g.city.people[c.target], t + Math.min(6, d / Math.max(1, this.speed))) : tq;
      goal = d > 3 ? ahead : { x: tq.x + (p.x - tq.x) / Math.max(d, 0.1) * 1.4, z: tq.z + (p.z - tq.z) / Math.max(d, 0.1) * 1.4 };
      this.closing = d < 15;
      this.running = d > 50 && chance(this.L.runP * dt * 2) ? true : d < 25 ? false : this.running;
    } else if (!this.loiter || t > this.loiter.until) {
      const { LX, LZ } = lines(this.g.city);
      this.loiter = { x: nearest(LX, p.x + rand(-40, 40)), z: nearest(LZ, p.z + rand(-40, 40)), until: t + rand(8, 20) }; this.path = [];
    }
    if (!goal && this.loiter) goal = this.loiter;
    if (strike || !goal) return this.sendState(false);
    const gd = this.pathGoal ? Math.hypot(goal.x - this.pathGoal.x, goal.z - this.pathGoal.z) : 1e9, near = Math.hypot(goal.x - p.x, goal.z - p.z) < 15;
    if (!this.path.length || gd > (near ? 1.5 : 6) || t > this.replanAt) {
      this.path = this.lv === 'facile' && chance(0.5) && !this.g.city.river ? [{ x: goal.x, z: goal.z }] : sidewalkRoute(p, goal, this.g.city); // un débutant coupe souvent tout droit
      this.pathGoal = { x: goal.x, z: goal.z }; this.replanAt = t + (near ? rand(0.8, 1.6) : rand(5, 8));
    }
    this.walk(dt, t);
  }
  wantsPetty(t) {
    const L = this.L, scores = this.g.free().map((o) => o.score), mine = this.p.score;
    const last = scores.length > 1 && mine <= Math.min(...scores);
    const urgent = last && this.g.nextDenounceT - t < 25 && this.lv !== 'facile';
    if (urgent || chance(L.pettyP * 0.02)) return true;
    this.pettyAt = t + rand(10, 25); return false;
  }
  tryStrike(t, tq, c, forceKidnap) {
    const L = this.L, p = this.p;
    if (this.readyAt == null) this.readyAt = t + humanDelay(L.react);
    if (t < this.readyAt) return false;
    if (this.waitSince == null) this.waitSince = t;
    const waited = t - this.waitSince;
    if (L.camAvoid && this.camNear(p.x, p.z) && waited < L.patience * 1.5) return false;
    const car = this.freeCarNear(p.x, p.z, CFG.KIDNAP_CAR_RANGE - 0.5);
    const wantPlongeon = car && this.g.unlocked('kidnap') && !(p.cd.kidnap > t) && (forceKidnap || (c.method === 'plongeon' || this.burnPlan ? chance(0.9) : chance(L.plongeonP * 0.5)));
    const noise = wantPlongeon ? CFG.KIDNAP_NOISE : CFG.METHODS.couteau.noise;
    const w = this.witnesses(tq.x, tq.z, noise, c.target);
    const ok = w <= L.maxWit || (waited > L.patience && w <= L.maxWit + 2) || waited > L.patience * 2.5;
    if (!ok) { this.readyAt = t + rand(0.4, 1); return false; }
    this.readyAt = null; this.waitSince = null;
    if (chance(L.missP)) { this.readyAt = t + rand(1, 3); this.pauseUntil = t + rand(0.5, 1.5); return true; } // hésitation au dernier moment
    if (wantPlongeon) { this.jumpPlan = !chance(L.jumpMiss); this.act('kidnap'); }
    else { if (p.cd.couteau > t) return false; this.act('knife'); }
    return true;
  }
  walk(dt, t) {
    const p = this.p; let move = (this.running ? CFG.RUN : this.closing ? Math.max(this.speed, 2.3) : this.speed) * dt;
    while (move > 0 && this.path.length) {
      const w = this.path[0], dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.3) { this.path.shift(); continue; }
      const s = Math.min(move, d), nx = p.x + dx / d * s, nz = p.z + dz / d * s;
      if (walkBlocked(this.g.city, nx, nz)) { if (this.lastBlock && t - this.lastBlock < 0.3) { this.path = []; this.loiter = null; break; } this.lastBlock = t; this.path = sidewalkRoute(p, this.path[this.path.length - 1], this.g.city); this.replanAt = t + 1; break; }
      p.x = nx; p.z = nz; p.yaw = Math.atan2(-dz, dx); move -= s;
    }
    // léger balancement latéral : personne ne marche parfaitement droit
    this.sendState(true);
  }
  sendState(moving) {
    const p = this.p;
    // à l'arrêt, un bot qui sait jouer fait comme les passants (téléphone, regard autour)
    const g = moving || this.lv === 'facile' ? null : ['phone', 'look', 'phone', null][Math.floor(this.g.t / 9 + (p.id & 3)) & 3];
    this.g.message(p.id, { type: 'state', x: p.x, z: p.z, yaw: p.yaw || 0, running: moving && this.running, g });
  }
  drive(dt, t) {
    const p = this.p, car = this.g.cars[p.carId]; if (!car || car.sinking) return;
    if (!this.drivePlan) {
      const N = this.g.city.N, wx = this.g.city.waterX;
      const kz = Math.max(0, Math.min(N, Math.round((car.z + CFG.R / 2) / S))), roadZ = Kf(kz);
      const onH = Math.abs(car.z - roadZ) < 7;
      const c = p.contract;
      if (car.trunk == null && this.plan && this.plan.kind === 'drive' && c && !this.g.dead.has(c.target)) {
        const tq = npcPos(this.g.city.people[c.target], t);
        const xk = Kf(Math.max(0, Math.min(N - 1, Math.round((tq.x + CFG.R / 2) / S)))), zk = Kf(Math.max(0, Math.min(N, Math.round((tq.z + CFG.R / 2) / S))));
        this.drivePlan = { kind: 'joyride', pts: (onH ? [] : [{ x: car.x, z: roadZ + 2.6 }]).concat([{ x: xk, z: roadZ + 2.6 }, { x: xk, z: zk }]), until: t + 40 };
      } else if (car.trunk != null && this.burnPlan) {
        // s'éloigner un peu, se garer, sortir et mettre le feu
        const kx = Math.max(0, Math.min(N - 2, Math.round((car.x + CFG.R / 2) / S + (chance(0.5) ? 1 : -1))));
        this.drivePlan = { kind: 'joyride', pts: (onH ? [] : [{ x: car.x, z: roadZ + 2.6 }]).concat([{ x: Kf(kx), z: roadZ + 2.6 }]), until: t + rand(8, 14) };
      } else if (car.trunk != null) {
        this.drivePlan = { kind: 'port', pts: (onH ? [] : [{ x: car.x, z: roadZ + 2.6 }]).concat([{ x: wx - 36, z: roadZ + 2.6 }, { x: wx + 34, z: roadZ + 2.6 }]),
          jumpX: (this.lv === 'fort' ? wx - 15 : this.lv === 'moyen' ? rand(wx - 22, wx - 14) : rand(wx - 30, wx - 4)) };
      } else {
        const kx = Math.max(0, Math.min(N - 1, Math.round((car.x + CFG.R / 2) / S + (chance(0.5) ? 2 : -2))));
        this.drivePlan = { kind: 'joyride', pts: (onH ? [] : [{ x: car.x, z: roadZ + 2.6 }]).concat([{ x: Kf(kx), z: roadZ + 2.6 }]), until: t + rand(8, 16) };
      }
    }
    const P = this.drivePlan, w = P.pts[0];
    if (P.kind === 'port' && car.x > P.jumpX && this.jumpPlan !== false && Math.abs(car.speed) > 6) { this.act('jump'); return; }
    const inp = { throttle: 0, steer: 0 };
    const near = w && Math.hypot(w.x - car.x, w.z - car.z) < 6 && P.pts.length === 1;
    if (P.kind === 'joyride' && (!w || near || t > P.until)) {
      if (Math.abs(car.speed) < 1.5) { this.petty = false; if (!this.plan) this.pettyAt = t + rand(40, 80); if (car.trunk != null && this.burnPlan) this.burnCar = car.id; return this.act('exit'); }
      inp.throttle = car.speed > 0 ? -1 : 1; stepCar(car, inp, dt, this.g.city);
      return this.g.message(p.id, { type: 'state', running: false, car: { x: car.x, z: car.z, yaw: car.yaw, speed: car.speed } });
    }
    if (w) {
      const dx = w.x - car.x, dz = w.z - car.z;
      if (Math.hypot(dx, dz) < 5 && P.pts.length > 1) P.pts.shift();
      const diff = wrap(Math.atan2(-dz, dx) - car.yaw);
      inp.steer = Math.max(-1, Math.min(1, diff * 2.2)); inp.throttle = Math.abs(diff) > 1.3 ? 0.35 : 1;
      const cap = this.lv === 'fort' && P.kind === 'joyride' ? 12 : 19; if (car.speed > cap) inp.throttle = 0;
    }
    if (Math.abs(car.speed) < 0.8 && inp.throttle > 0) { this.stuck += dt; if (this.stuck > 1.5) { inp.throttle = -1; if (this.stuck > 2.6) this.stuck = 0; } } else this.stuck = 0;
    stepCar(car, inp, dt, this.g.city);
    this.g.message(p.id, { type: 'state', running: false, car: { x: car.x, z: car.z, yaw: car.yaw, speed: car.speed } });
  }
}

// Policier IA : il se promène près de la cible comme un passant, pose des pièges et des leurres,
// et arrête ceux qui ont un comportement louche (course, chaleur, approche trop directe). Il se trompe parfois.
export class PoliceBot extends VoyouBot {
  constructor(game, p, level) { super(game, p, level); this.suspect = null; this.anchor = null; this.watch = new Map(); }
  receive(m) {
    const t = this.g.t;
    if (m.type === 'you') { this.p.x = m.x; this.p.z = m.z; this.path = []; }
    if (m.type === 'ev' && (m.kind === 'alert' || m.kind === 'denounce')) this.alarmAt = { x: m.x, z: m.z, until: t + 12 };
    if (m.type === 'stuck') this.pauseUntil = t + m.for;
    if (m.type === 'ev' && m.kind === 'camAlert') this.camAlert = { aid: m.aid, until: t + 3 };
  }
  // indices visibles par un humain : quelqu'un qui court, qui fonce vers la cible, qui sort des trottoirs
  suspicion(o, tq) {
    const prev = this.watch.get(o.aid), now = { x: o.x, z: o.z, t: this.g.t };
    this.watch.set(o.aid, now);
    let s = o.running ? 2 : 0;
    if (prev && now.t - prev.t > 0.2) { const v = Math.hypot(now.x - prev.x, now.z - prev.z) / (now.t - prev.t); if (v > 2.3) s += 1; if (tq) { const d0 = Math.hypot(prev.x - tq.x, prev.z - tq.z), d1 = Math.hypot(now.x - tq.x, now.z - tq.z); if (d0 - d1 > 0.3 && d1 < 15) s += 1.2; } }
    if (this.g.marks.some((k) => k.aid === o.aid)) s += 4;
    return s;
  }
  tick(dt, t) {
    const p = this.p, L = this.L; if (p.down || p.role !== 'policier') return;
    if (p.mode === 'car') return this.act('exit');
    if (t < this.pauseUntil || t < p.stuck) return this.sendState(false);
    const T = this.g.target, tq = T ? npcPos(this.g.city.people[T.id], t) : null;
    if (tq && Math.hypot(tq.x - p.x, tq.z - p.z) < MODE.VEST_RANGE - 1 && !(p.cd.vest > t) && chance(dt * 0.5)) this.g.message(p.id, { type: 'tool', tool: 'vest' });
    if (tq && Math.hypot(tq.x - p.x, tq.z - p.z) < 9 && !(p.cd.cam > t) && chance(dt * 0.15)) this.g.message(p.id, { type: 'tool', tool: 'cam' });
    if (this.camAlert && t < this.camAlert.until) { const o = this.g.all().find((x) => x.aid === this.camAlert.aid); if (o && !o.down) { this.suspect = o; this.suspectUntil = t + 5; this.readyAt = t + humanDelay(L.hReact); } this.camAlert = null; }
    // outils : leurre dès qu'une nouvelle cible apparaît, pièges sur son chemin, flair quand ça bouge
    if (T && T.n !== this.decoyFor && !(p.cd.decoy > t) && chance(dt * 0.6)) { this.decoyFor = T.n; this.g.message(p.id, { type: 'tool', tool: 'decoy' }); }
    if (tq && Math.hypot(tq.x - p.x, tq.z - p.z) < 10 && !(p.cd.trap > t) && chance(dt * (this.lv === 'facile' ? 0.05 : 0.2))) this.g.message(p.id, { type: 'tool', tool: 'trap' });
    // repérer un suspect parmi les personnes proches de la cible
    if (!this.suspect || t > this.suspectUntil) {
      this.suspect = null;
      const cand = this.g.alive().filter((o) => o !== p && o.mode === 'foot' && (!tq || Math.hypot(o.x - tq.x, o.z - tq.z) < 18 || Math.hypot(o.x - p.x, o.z - p.z) < 14));
      let best = null, bs = L.thresh || 2;
      for (const o of cand) { if (o.role === 'policier') continue; const s = this.suspicion(o, tq) + (Math.random() - 0.5) * L.noise; if (s > bs) { bs = s; best = o; } }
      if (best && t > (this.flairT || 0) && !(p.cd.flair > t)) { this.flairT = t + 10; this.g.message(p.id, { type: 'tool', tool: 'flair' }); }
      if (best) { this.suspect = best; this.suspectUntil = t + rand(4, 8); this.readyAt = t + humanDelay(L.hReact); }
      // un débutant arrête parfois n'importe qui
      if (!best && this.lv === 'facile' && tq && chance(dt * 0.02)) { const n = this.g.nearestVictim(p, p.x, p.z, 3); if (n && n.kind === 'npc') { this.act('arrest'); this.pauseUntil = t + 2; return; } }
    }
    let goal;
    if (this.suspect && !this.suspect.down) {
      const o = this.suspect, d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < CFG.KNIFE_RANGE + 0.3 && t >= (this.readyAt || 0)) { this.act('arrest'); this.suspect = null; this.pauseUntil = t + humanDelay(1); return; }
      goal = { x: o.x, z: o.z }; this.closing = d < 10;
    } else if (this.alarmAt && t < this.alarmAt.until) goal = this.alarmAt;
    else if (tq) {
      // rester à une distance « naturelle » de la cible, en faisant semblant de flâner
      if (!this.anchor || t > this.anchor.until || Math.hypot(this.anchor.x - tq.x, this.anchor.z - tq.z) > 14) { const a = Math.random() * 6.28; this.anchor = { x: tq.x + Math.cos(a) * rand(5, 10), z: tq.z + Math.sin(a) * rand(5, 10), until: t + rand(4, 8) }; }
      goal = this.anchor; this.closing = false;
      if (Math.hypot(goal.x - p.x, goal.z - p.z) < 1.5) return this.sendState(false);
    } else return this.sendState(false);
    const gd = this.pathGoal ? Math.hypot(goal.x - this.pathGoal.x, goal.z - this.pathGoal.z) : 1e9;
    if (!this.path.length || gd > 2 || t > this.replanAt) { this.path = sidewalkRoute(p, goal, this.g.city); this.pathGoal = { x: goal.x, z: goal.z }; this.replanAt = t + rand(1, 2); }
    this.walk(dt, t);
  }
}
// les anciennes parties avec Chasseur vu du ciel n'existent plus
export const HunterBot = PoliceBot;
