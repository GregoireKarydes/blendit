// Joueurs IA. Ils passent par exactement les mêmes messages que les humains (state, act, arrest, tool)
// et n'utilisent que ce qu'un humain voit à l'écran : pas de triche sur l'identité des joueurs.
// Ils imitent un humain : temps de réaction variables, hésitations, petits détours, erreurs selon le niveau.
import { CFG } from '../shared/config.js';
import { npcPos, stepCar, walkBlocked, Kf, traitKey } from '../shared/city.js';

const { S, B } = CFG;
const LX = [], LZ = [];
for (let i = 0; i < 7; i++) LX.push(i * S + 1.5, i * S + B - 1.5);
for (let j = 0; j < 8; j++) LZ.push(j * S + 1.5, j * S + B - 1.5);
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
function sidewalkRoute(p, t) {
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
    this.wobble = rand(0, 6);
  }
  receive(m) {
    const t = this.g.t;
    if (m.type === 'contract' && m.contract) { this.plan = chance(m.contract.method === 'plongeon' ? this.L.plongeonP : this.L.plongeonP * 0.35) ? { kind: 'getCar' } : null; this.readyAt = null; this.waitSince = null; this.path = []; this.thinkUntil = t + humanDelay(this.L.react + 1.5) + (chance(this.L.distract) ? rand(10, 35) : 0); } // le temps de lire le contrat
    if (m.type === 'you') {
      if (m.mode === 'car') { this.drivePlan = null; this.stuck = 0; }
      else if (this.plan && this.plan.kind === 'drive') this.plan = null; // voiture garée près de la cible : place au kidnapping
      else { this.p.x = m.x; this.p.z = m.z; this.path = []; this.pauseUntil = t + humanDelay(1); }
    }
    if (m.type === 'ev' && m.kind === 'denounce' && m.me) {
      if (this.lv !== 'facile' || chance(0.4)) { this.fleeUntil = t + rand(8, 14); this.fleeGoal = this.farPoint(); this.path = []; if (this.lv === 'facile') this.running = true; }
    }
  }
  farPoint() {
    const a = Math.random() * 6.28, r = rand(60, 110);
    return { x: Math.max(2, Math.min(254, this.p.x + Math.cos(a) * r)), z: Math.max(2, Math.min(296, this.p.z + Math.sin(a) * r)) };
  }
  act(a, extra) { this.g.message(this.p.id, { type: 'act', a, x: this.p.x, z: this.p.z, ...(extra || {}) }); }
  witnesses(x, z, r, skip) {
    let w = 0; for (const n of this.g.city.people) { if (n.id === skip || this.g.dead.has(n.id)) continue; const q = npcPos(n, this.g.t); if (Math.abs(q.x - x) < r && Math.abs(q.z - z) < r && Math.hypot(q.x - x, q.z - z) < r) w++; } return w;
  }
  camNear(x, z) { const H = this.g.hunter; return !!H && H.cameras.some((c) => Math.hypot(c.x - x, c.z - z) < CFG.CAMERA_RADIUS + 4); }
  freeCarNear(x, z, r) { return this.g.freeCarNear(x, z, r); }
  tick(dt, t) {
    const p = this.p; if (p.arrested || p.role !== 'voyou') return;
    if (p.mode === 'car') return this.drive(dt, t);
    if (t < this.pauseUntil) return this.sendState(false);
    // humeur : petites pauses et regards autour comme un humain qui réfléchit
    if (t > this.nextMood) {
      this.nextMood = t + rand(4, 9);
      if (chance(this.L.pauseP)) { this.pauseUntil = t + rand(0.6, 2.5); return this.sendState(false); }
      this.speed = rand(...this.L.walk);
    }
    let goal = null, strike = false;
    const c = p.contract;
    if (t < this.fleeUntil && this.fleeGoal) goal = this.fleeGoal;
    else if (this.pettyAt < t && this.wantsPetty(t)) { const car = this.freeCarNear(p.x, p.z, 4); if (car) { this.petty = true; return this.act('enter', { carId: car.id }); } const far = this.freeCarNear(p.x, p.z, 25); if (far) goal = { x: far.x, z: far.z }; else this.pettyAt = t + rand(15, 30); }
    else if (c && !this.g.dead.has(c.target) && !(this.thinkUntil > t) && this.plan && this.plan.kind === 'getCar') {
      // préparer un plongeon : prendre une voiture et la garer près de la cible
      const tq = npcPos(this.g.city.people[c.target], t);
      let car = this.plan.carId != null ? this.g.cars[this.plan.carId] : null;
      if (!car || car.driver != null || car.sinking || car.trunk != null) {
        car = this.freeCarNear(tq.x, tq.z, 60) || this.freeCarNear(p.x, p.z, 45);
        if (!car) this.plan = null; else this.plan.carId = car.id;
      }
      if (car) { if (Math.hypot(car.x - p.x, car.z - p.z) < CFG.ENTER_CAR_RANGE - 0.4) { this.plan = { kind: 'drive' }; return this.act('enter', { carId: car.id }); } goal = { x: car.x, z: car.z }; }
    }
    else if (c && !this.g.dead.has(c.target) && !(this.thinkUntil > t)) {
      const tq = npcPos(this.g.city.people[c.target], t), d = Math.hypot(tq.x - p.x, tq.z - p.z);
      if (d < CFG.KNIFE_RANGE + (this.lv === 'facile' ? 0.6 : -0.2)) strike = this.tryStrike(t, tq, c);
      // viser là où la cible va être, comme un joueur qui lui coupe la route
      const ahead = d > 4 ? npcPos(this.g.city.people[c.target], t + Math.min(6, d / Math.max(1, this.speed))) : tq;
      goal = d > 3 ? ahead : { x: tq.x + (p.x - tq.x) / Math.max(d, 0.1) * 1.4, z: tq.z + (p.z - tq.z) / Math.max(d, 0.1) * 1.4 };
      this.closing = d < 15;
      this.running = d > 50 && chance(this.L.runP * dt * 2) ? true : d < 25 ? false : this.running;
    } else if (!this.loiter || t > this.loiter.until) {
      this.loiter = { x: nearest(LX, p.x + rand(-40, 40)), z: nearest(LZ, p.z + rand(-40, 40)), until: t + rand(8, 20) }; this.path = [];
    }
    if (!goal && this.loiter) goal = this.loiter;
    if (strike || !goal) return this.sendState(false);
    if (!this.path.length || t > this.replanAt) {
      this.path = this.lv === 'facile' && chance(0.5) ? [{ x: goal.x, z: goal.z }] : sidewalkRoute(p, goal); // un débutant coupe souvent tout droit
      this.replanAt = t + rand(0.8, 1.6);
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
  tryStrike(t, tq, c) {
    const L = this.L, p = this.p;
    if (this.readyAt == null) this.readyAt = t + humanDelay(L.react);
    if (t < this.readyAt) return false;
    if (this.waitSince == null) this.waitSince = t;
    const waited = t - this.waitSince;
    if (L.camAvoid && this.camNear(p.x, p.z) && waited < L.patience * 1.5) return false;
    const car = this.freeCarNear(p.x, p.z, CFG.KIDNAP_CAR_RANGE - 0.5);
    const wantPlongeon = car && (c.method === 'plongeon' ? chance(0.9) : chance(L.plongeonP * 0.5));
    const noise = wantPlongeon ? CFG.KIDNAP_NOISE : CFG.METHODS.couteau.noise;
    const w = this.witnesses(tq.x, tq.z, noise, c.target);
    const ok = w <= L.maxWit || (waited > L.patience && w <= L.maxWit + 2) || waited > L.patience * 2.5;
    if (!ok) { this.readyAt = t + rand(0.4, 1); return false; }
    this.readyAt = null; this.waitSince = null;
    if (chance(L.missP)) { this.readyAt = t + rand(1, 3); this.pauseUntil = t + rand(0.5, 1.5); return true; } // hésitation au dernier moment
    if (wantPlongeon) { this.jumpPlan = !chance(L.jumpMiss); this.act('kidnap'); }
    else this.act('knife');
    return true;
  }
  walk(dt, t) {
    const p = this.p; let move = (this.running ? CFG.RUN : this.closing ? Math.max(this.speed, 2.3) : this.speed) * dt;
    while (move > 0 && this.path.length) {
      const w = this.path[0], dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.3) { this.path.shift(); continue; }
      const s = Math.min(move, d), nx = p.x + dx / d * s, nz = p.z + dz / d * s;
      if (walkBlocked(this.g.city, nx, nz)) { this.path = sidewalkRoute(p, this.path[this.path.length - 1]); this.replanAt = t + 1; break; }
      p.x = nx; p.z = nz; p.yaw = Math.atan2(-dz, dx); move -= s;
    }
    // léger balancement latéral : personne ne marche parfaitement droit
    this.sendState(true);
  }
  sendState(moving) {
    const p = this.p;
    this.g.message(p.id, { type: 'state', x: p.x, z: p.z, yaw: p.yaw || 0, running: moving && this.running });
  }
  drive(dt, t) {
    const p = this.p, car = this.g.cars[p.carId]; if (!car || car.sinking) return;
    if (!this.drivePlan) {
      const kz = Math.max(0, Math.min(8, Math.round((car.z + CFG.R / 2) / S))), roadZ = Kf(kz);
      const onH = Math.abs(car.z - roadZ) < 7;
      const c = p.contract;
      if (car.trunk == null && this.plan && this.plan.kind === 'drive' && c && !this.g.dead.has(c.target)) {
        const tq = npcPos(this.g.city.people[c.target], t);
        const xk = Kf(Math.max(0, Math.min(7, Math.round((tq.x + CFG.R / 2) / S)))), zk = Kf(Math.max(0, Math.min(8, Math.round((tq.z + CFG.R / 2) / S))));
        this.drivePlan = { kind: 'joyride', pts: (onH ? [] : [{ x: car.x, z: roadZ + 2.6 }]).concat([{ x: xk, z: roadZ + 2.6 }, { x: xk, z: zk }]), until: t + 40 };
      } else if (car.trunk != null) {
        this.drivePlan = { kind: 'port', pts: (onH ? [] : [{ x: car.x, z: roadZ + 2.6 }]).concat([{ x: 230, z: roadZ + 2.6 }, { x: 300, z: roadZ + 2.6 }]),
          jumpX: (this.lv === 'fort' ? 251 : this.lv === 'moyen' ? rand(244, 252) : rand(236, 262)) };
      } else {
        const kx = Math.max(0, Math.min(7, Math.round((car.x + CFG.R / 2) / S + (chance(0.5) ? 2 : -2))));
        this.drivePlan = { kind: 'joyride', pts: (onH ? [] : [{ x: car.x, z: roadZ + 2.6 }]).concat([{ x: Kf(kx), z: roadZ + 2.6 }]), until: t + rand(8, 16) };
      }
    }
    const P = this.drivePlan, w = P.pts[0];
    if (P.kind === 'port' && car.x > P.jumpX && this.jumpPlan !== false && Math.abs(car.speed) > 6) { this.act('jump'); return; }
    const inp = { throttle: 0, steer: 0 };
    const near = w && Math.hypot(w.x - car.x, w.z - car.z) < 6 && P.pts.length === 1;
    if (P.kind === 'joyride' && (!w || near || t > P.until)) {
      if (Math.abs(car.speed) < 1.5) { this.petty = false; if (!this.plan) this.pettyAt = t + rand(40, 80); return this.act('exit'); }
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

export class HunterBot {
  constructor(game, p, level) {
    this.g = game; this.p = p; this.lv = level; this.L = LV[level];
    this.alerts = []; this.tracks = new Map(); this.reveal = null; this.nextThink = 2; this.pending = null; this.lastRandom = 0; this.lastCamMove = 0;
    this.toolsAt = rand(6, 18); this.toolsDone = 0;
  }
  receive(m) {
    const t = this.g.t;
    if (m.type === 'ev' && m.kind === 'alert') this.alerts.push({ ...m, t, seenAt: t + humanDelay(this.L.hReact) });
    if (m.type === 'ev' && m.kind === 'denounce') this.reveal = { ...m, t, act: chance(this.L.revealP), at: t + humanDelay(this.L.hReact) };
  }
  // ce que l'œil voit : tous les personnages (passants et joueurs, sans savoir qui est qui) et leur façon de bouger
  observe(t) {
    for (const o of this.g.free()) {
      if (o.mode === 'car') continue;
      const tr = this.tracks.get(o.aid) || []; tr.push({ t, x: o.x, z: o.z }); while (tr.length && t - tr[0].t > 2) tr.shift(); this.tracks.set(o.aid, tr);
    }
  }
  anomaly(c, t) {
    if (c.kind === 'npc') return 0; // un passant suit toujours son trottoir à son rythme
    const tr = this.tracks.get(c.id); if (!tr || tr.length < 2) return 0;
    const a = tr[0], b = tr[tr.length - 1], sp = Math.hypot(b.x - a.x, b.z - a.z) / Math.max(0.1, b.t - a.t);
    const off = Math.min(Math.min(...LX.map((x) => Math.abs(x - c.x))), Math.min(...LZ.map((z) => Math.abs(z - c.z))));
    return (sp > 4.5 ? 2.5 : 0) + Math.min(2, Math.max(0, off - 1) * 0.6) + (sp > 2.4 ? 0.6 : 0);
  }
  candidates(t) {
    const out = [];
    for (const n of this.g.city.people) if (!this.g.dead.has(n.id)) { const q = npcPos(n, t); out.push({ kind: 'npc', id: n.id, x: q.x, z: q.z }); }
    for (const o of this.g.free()) if (o.mode !== 'car') out.push({ kind: 'aid', id: o.aid, x: o.x, z: o.z });
    return out;
  }
  arrest(c) { this.g.message(this.p.id, { type: 'arrest', kind: c.kind, id: c.id }); this.nextThink = this.g.t + rand(4, 8); }
  tick(dt, t) {
    const H = this.g.hunter; if (!H) return;
    this.observe(t);
    if (t > this.toolsAt && this.toolsDone < this.L.tools) this.placeTool(t);
    if (t < this.nextThink) return;
    this.nextThink = t + rand(0.7, 1.4);
    if (t < H.lockUntil || H.arrests <= 0) return;
    // 1) dénonciation du Boss : la meilleure occasion
    const R = this.reveal;
    if (R && R.act && t >= R.at && t - R.t < (this.L.track ? 14 : 6)) {
      // on cherche dans le cercle les personnes qui portent le signe distinctif, et on départage au comportement
      const looks = new Map(this.g.voyous().map((o) => [o.aid, o.look]));
      const inZone = this.candidates(t).filter((c) => Math.hypot(c.x - R.x, c.z - R.z) < R.r + 4);
      const match = this.lv === 'facile' ? inZone : inZone.filter((c) => traitKey(c.kind === 'npc' ? this.g.city.people[c.id].look : looks.get(c.id), R.k) === R.key);
      if (match.length) {
        let best = null, bs = -1;
        for (const c of match) { const s = this.anomaly(c, t) + Math.random() * this.L.noise; if (s > bs) { bs = s; best = c; } }
        const sure = match.length === 1 || bs > this.L.thresh || t - R.t > (this.L.smart ? 9 : 5);
        if (sure) { this.reveal = null; return this.arrest(best); }
      }
    }
    // 2) alertes récentes : on cherche le comportement suspect dans le cercle
    this.alerts = this.alerts.filter((a) => t - a.t < 14);
    const ready = this.alerts.filter((a) => t >= a.seenAt);
    if (ready.length) {
      const a = ready[ready.length - 1];
      if (a.exact && a.aid != null && chance(this.lv === 'facile' ? 0.6 : 0.95)) { const o = this.g.free().find((x) => x.aid === a.aid && x.mode !== 'car'); if (o) { this.alerts = []; return this.arrest({ kind: 'aid', id: o.aid }); } }
      const cands = this.candidates(t).filter((c) => Math.hypot(c.x - a.x, c.z - a.z) < a.r * (a.indic ? 1 : 1.2));
      let best = null, bs = -1;
      for (const c of cands) { const s = this.anomaly(c, t) + Math.random() * this.L.noise; if (s > bs) { bs = s; best = c; } }
      if (best && bs > this.L.thresh) { this.alerts = this.alerts.filter((x) => x !== a); return this.arrest(best); }
    }
    // 3) un débutant finit par arrêter quelqu'un au hasard près d'une alerte
    if (this.L.randomArrestEvery && t - this.lastRandom > this.L.randomArrestEvery && this.alerts.length) {
      this.lastRandom = t; const a = this.alerts[0];
      const cands = this.candidates(t).filter((c) => Math.hypot(c.x - a.x, c.z - a.z) < a.r);
      if (cands.length) return this.arrest(cands[Math.floor(Math.random() * cands.length)]);
    }
    // 4) un bon chasseur déplace une caméra vers la dernière zone chaude
    if (this.L.smart && this.alerts.length && t - this.lastCamMove > 45) {
      const a = this.alerts[this.alerts.length - 1]; this.lastCamMove = t;
      this.g.message(this.p.id, { type: 'tool', tool: 'camera', x: a.x + rand(-6, 6), z: a.z + rand(-6, 6) });
    }
  }
  placeTool(t) {
    this.toolsAt = t + rand(3, 9); this.toolsDone++;
    const L = this.L;
    if (this.toolsDone <= Math.min(L.tools, 3)) {
      const a = Math.floor(rand(1, 6)), b = Math.floor(rand(1, 7));
      this.g.message(this.p.id, { type: 'tool', tool: 'camera', x: Kf(a) + 7.4, z: Kf(b) + 7.4 });
    } else {
      const k = Math.floor(rand(1, 8));
      this.g.message(this.p.id, { type: 'tool', tool: 'checkpoint', x: rand(236, 250), z: Kf(k) + 2.6 });
    }
  }
}
