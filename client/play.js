// Une partie côté client : contrôles et HUD du Voyou, du Chasseur et des indics.
import * as THREE from 'three';
import { CFG } from '/shared/config.js';
import { generateCity, npcPos, walkBlocked, stepCar, traitText, traitKey, DISTRICT_NAMES, CITY_BOUNDS } from '/shared/city.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const lerp = (a, b, k) => a + (b - a) * k;
const angLerp = (a, b, k) => { const d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * k; };
const npcDistrictKey = (city, n) => { const i = Math.round(n.x0 / CFG.S), j = Math.round(n.z0 / CFG.S); return city.land[i + ',' + j] === 'parc' ? 'parc' : city.type[i][j]; };

export class Play {
  constructor(world, start, send, hud) {
    this.world = world; this.send = send; this.hud = hud;
    this.city = generateCity(start.seed); world.build(this.city);
    this.role = start.role; this.practice = start.practice; this.duration = start.duration;
    this.looks = new Map(start.looks.map((l) => [l.aid, l.look]));
    this.me = start.me; // { aid, look, x, z } pour un Voyou
    this.x = start.me?.x || 0; this.z = start.me?.z || 0; this.yaw = 0; this.mode = 'foot'; this.carId = null; this.car = null;
    this.offset = start.startIn != null ? -performance.now() / 1000 - start.startIn : 0;
    this.snap = null; this.dead = new Set(); this.contract = null; this.clues = new Map(); this.feedItems = []; this.pops = []; this.wit = [];
    this.remote = new Map(); this.keys = new Set(); this.lastSend = 0; this.jumpAnim = -9; this.lidOpen = new Map();
    this.cpPassed = new Set(); this.cpHold = 0;
    this.camPos = new THREE.Vector3(CFG.WATER_X / 2, 300, 200); this.camLook = new THREE.Vector3(130, 0, 146);
    this.hc = { x: 127, z: 146, h: 330 }; this.tool = 'select'; this.sel = null; this.reveal = null; this.banner = null;
    this.ended = false;
    this.buildHud();
    this.bind();
    this.last = performance.now();
    this.raf = requestAnimationFrame((n) => this.loop(n));
  }
  get t() { return performance.now() / 1000 + this.offset; }

  // ---------- réseau ----------
  on(m) {
    if (m.type === 'snap') {
      const est = m.t - performance.now() / 1000;
      if (this.snap == null || Math.abs(est - this.offset) > 1) this.offset = est; else this.offset += (est - this.offset) * 0.05;
      this.snap = m; this.dead = new Set(m.dead);
      for (const c of m.chars) {
        let r = this.remote.get(c[0]);
        if (!r) { r = { x: c[1], z: c[2], yaw: c[3], px: c[1], pz: c[2] }; this.remote.set(c[0], r); }
        r.tx = c[1]; r.tz = c[2]; r.tyaw = c[3]; r.carId = c[4]; r.running = !!c[5]; r.seen = performance.now();
      }
      return;
    }
    if (m.type === 'you') {
      this.mode = m.mode;
      if (m.mode === 'car') { this.carId = m.carId; this.car = { ...m.car }; this.cpPassed.clear(); }
      else { this.carId = null; this.car = null; this.x = m.x; this.z = m.z; if (m.jump) this.jumpAnim = this.t; if (m.drowned) this.flash('Noyé ! Il fallait sauter avant l’eau', 'bad'); }
      return;
    }
    if (m.type === 'contract') { this.contract = m.contract; if (m.contract) this.flash('Nouveau contrat : ' + m.contract.traits.join(', '), 'info'); return; }
    if (m.type === 'role') { this.role = m.role; this.mode = 'foot'; this.buildHud(); this.flash('Arrêté ! Tu deviens indic : signale des zones au Chasseur', 'bad'); return; }
    if (m.type === 'clue') { const l = this.clues.get(m.cid) || []; l.push(m.item); this.clues.set(m.cid, l); this.addFeed('Indice : ' + m.item.text, 'clue'); return; }
    if (m.type === 'clueDone') { this.clues.delete(m.cid); return; }
    if (m.type !== 'ev') return;
    const w = this.world;
    switch (m.kind) {
      case 'feed': this.addFeed(m.text); break;
      case 'points': this.pops.push({ x: m.x, z: m.z, text: (m.pts > 0 ? '+' + m.pts + ' · ' : m.pts < 0 ? m.pts + ' · ' : '') + m.label, until: this.t + 2.6, t0: this.t, big: m.big, bad: m.pts < 0 });
        this.addFeed((m.pts ? (m.pts > 0 ? '+' : '') + m.pts + ' · ' : '') + m.label + (m.witnesses ? ` (${m.witnesses} témoin${m.witnesses > 1 ? 's' : ''})` : '')); break;
      case 'kill': this.dead.add(m.npc); if (m.method === 'plongeon') w.splash(m.x, m.z); else w.poof(m.x, m.z); break;
      case 'kidnap': this.dead.add(m.npc); this.lidOpen.set(m.carId, this.t + 1.2); break;
      case 'rescue': this.dead.delete(m.npc); break;
      case 'witness': for (const id of m.ids) this.wit.push({ id, until: this.t + 3 }); break;
      case 'alert': {
        const col = m.indic ? '#FFD23F' : m.exact ? '#FF3B3B' : '#FF5A5F';
        w.addRing(m.x, m.z, m.r, col, m.exact ? 8 : 14, m.exact ? 0.35 : 0.14);
        this.pops.push({ x: m.x, z: m.z - m.r, text: m.label, until: this.t + 6, t0: this.t, bg: col });
        this.addFeed('Alerte : ' + m.label, 'alert'); break;
      }
      case 'denounce':
        if (this.role === 'chasseur') { this.reveal = { aid: m.aid, until: this.t + CFG.DENOUNCE_REVEAL }; this.addFeed(m.text, 'clue'); this.flash(m.text, 'info'); }
        else this.flash(m.text, m.me ? 'bad' : 'info');
        break;
      case 'arrest': this.flash(m.text, 'bad'); this.addFeed(m.text); if (this.sel && this.sel.id === m.aid) this.sel = null; break;
      case 'bavure': this.flash(m.text, 'bad'); this.addFeed(m.text); this.sel = null; break;
    }
  }
  addFeed(text, kind) { this.feedItems.push({ text, kind, t: performance.now() }); if (this.feedItems.length > 5) this.feedItems.shift(); this.feedDirty = true; }
  flash(text, kind) { this.banner = { text, kind, until: performance.now() + 3200 }; }

  // ---------- entrées ----------
  bind() {
    const C = this.world.renderer.domElement;
    this.onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.code; if (e.type === 'keydown') { this.keys.add(k); this.keyDown(k); } else this.keys.delete(k);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    };
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onKey);
    let down = null;
    this.onDown = (e) => { down = { x: e.clientX, y: e.clientY, hx: this.hc.x, hz: this.hc.z, moved: false }; };
    this.onMove = (e) => {
      if (!down || this.role === 'voyou') return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 6) down.moved = true;
      if (down.moved) { const k = this.hc.h / this.world.h * 0.85; this.hc.x = down.hx - dx * k; this.hc.z = down.hz - dy * k; }
    };
    this.onUp = (e) => { if (down && !down.moved && this.role !== 'voyou') this.click(e.clientX, e.clientY); down = null; };
    this.onWheel = (e) => { if (this.role === 'voyou') return; e.preventDefault(); this.hc.h = Math.max(60, Math.min(430, this.hc.h * (e.deltaY > 0 ? 1.12 : 0.89))); };
    C.addEventListener('pointerdown', this.onDown); addEventListener('pointermove', this.onMove); addEventListener('pointerup', this.onUp); C.addEventListener('wheel', this.onWheel, { passive: false });
  }
  unbind() {
    removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onKey); removeEventListener('pointermove', this.onMove); removeEventListener('pointerup', this.onUp);
    const C = this.world.renderer.domElement; C.removeEventListener('pointerdown', this.onDown); C.removeEventListener('wheel', this.onWheel);
  }
  keyDown(k) {
    if (this.role !== 'voyou' || this.t < 0) return;
    if (k === 'KeyE') this.doAct(0); if (k === 'KeyF') this.doAct(1);
    if (k === 'Space' && this.mode === 'car') this.send({ type: 'act', a: Math.abs(this.car.speed) > 3 ? 'jump' : 'exit' });
  }
  doAct(i) { const a = this.actions?.[i]; if (a) this.send({ type: 'act', a: a.a, carId: a.carId, x: this.x, z: this.z }); }
  click(x, y) {
    const w = this.world;
    if (this.role === 'indic') { if (this.tool === 'ping') { const p = w.groundAt(x, y); if (p) { this.send({ type: 'ping', x: p.x, z: p.z }); this.tool = 'select'; this.renderTools(); } } return; }
    if (this.tool === 'camera' || this.tool === 'checkpoint') { const p = w.groundAt(x, y); if (p) this.send({ type: 'tool', tool: this.tool, x: p.x, z: p.z }); this.tool = 'select'; this.renderTools(); return; }
    const c = w.pick(x, y); this.sel = c ? { kind: c.kind, id: c.id, look: c.look } : null; this.renderSel();
  }

  // ---------- boucle ----------
  loop(now) {
    if (this.ended) return;
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const t = this.t;
    try { this.update(dt, t); } catch (e) { console.error(e); }
    this.raf = requestAnimationFrame((n) => this.loop(n));
  }
  update(dt, t) {
    const w = this.world, S = this.snap;
    if (this.role === 'voyou' && t >= 0) this.controlVoyou(dt, t);
    // personnages des autres joueurs
    const chars = [];
    for (const [aid, r] of this.remote) {
      if (performance.now() - r.seen > 600) continue;
      const k = 1 - Math.exp(-dt * 12); r.px = r.x; r.pz = r.z;
      r.x = lerp(r.x, r.tx, k); r.z = lerp(r.z, r.tz, k); r.yaw = angLerp(r.yaw, r.tyaw, k);
      const moving = Math.hypot(r.tx - r.x, r.tz - r.z) > 0.05 || Math.hypot(r.x - r.px, r.z - r.pz) > 0.01;
      if (this.me && aid === this.me.aid) continue;
      chars.push({ aid, look: this.looks.get(aid), x: r.x, z: r.z, yaw: r.yaw, moving, running: r.running, hidden: r.carId >= 0 });
    }
    if (this.role === 'voyou' && this.me) {
      const jt = t - this.jumpAnim, jumping = jt >= 0 && jt < 0.7;
      chars.push({ aid: this.me.aid, look: this.me.look, x: this.x, z: this.z, yaw: this.yaw, moving: this.moving, running: this.running, hidden: this.mode === 'car', self: true,
        y: jumping ? Math.sin(jt / 0.7 * Math.PI) * 2.2 : 0, roll: jumping ? jt / 0.7 * Math.PI * 2 : 0 });
    }
    // voitures
    if (S) {
      const cars = S.cars.map((c) => ({ id: c[0], x: c[1], z: c[2], yaw: c[3], sinkT: c[6], lidOpen: (this.lidOpen.get(c[0]) || 0) > t }));
      if (this.car && this.carId != null) { const c = cars[this.carId]; if (c && c.sinkT < 0) { c.x = this.car.x; c.z = this.car.z; c.yaw = this.car.yaw; } }
      for (const c of cars) { const prev = this.carRender?.get(c.id); if (prev && !(this.car && c.id === this.carId)) { c.x = lerp(prev.x, c.x, 0.35); c.z = lerp(prev.z, c.z, 0.35); c.yaw = angLerp(prev.yaw, c.yaw, 0.35); } }
      this.carRender = new Map(cars.map((c) => [c.id, c]));
      w.syncCars(cars, t);
      w.setTools(S.cams, S.cps, this.role !== 'voyou');
    }
    // repères
    let markerFn = null; const highlight = [];
    if (this.role === 'chasseur' || this.role === 'indic') {
      if (this.role === 'chasseur' && this.clues.size) {
        const sets = [...this.clues.values()];
        markerFn = (look, i) => i < this.city.people.length && sets.some((items) => items.every((it) => it.k === 'district' ? npcDistrictKey(this.city, this.city.people[i]) === it.key : traitKey(look, it.k) === it.key));
      }
      const H = S?.hunter;
      const aids = new Set([...(H?.marks || []), ...(this.reveal && this.reveal.until > t ? [this.reveal.aid] : [])]);
      for (const c of chars) if (aids.has(c.aid) && !c.hidden) highlight.push({ x: c.x, z: c.z });
      if (this.sel) { const c = this.selPos(); if (c) highlight.push(c); else this.sel = null; }
    } else if (this.contract && !this.dead.has(this.contract.target)) {
      const q = npcPos(this.city.people[this.contract.target], t);
      if (Math.hypot(q.x - this.x, q.z - this.z) < CFG.TARGET_MARKER_RANGE) highlight.push(q);
    }
    w.updateCrowd(t, dt, this.dead, chars, markerFn, highlight);
    // caméra
    let focus;
    if (this.role === 'voyou') {
      const fx = this.car ? this.car.x : this.x, fz = this.car ? this.car.z : this.z;
      focus = { x: fx, z: fz };
      const off = this.car ? [0, 40, 22] : [0, 30, 13];
      this.camPos.lerp(new THREE.Vector3(fx + off[0], off[1], fz + off[2]), 1 - Math.exp(-dt * 5));
      this.camLook.lerp(new THREE.Vector3(fx, 1, fz), 1 - Math.exp(-dt * 6));
      w.scene.fog = w.fog;
    } else {
      const sp = this.hc.h * 0.9 * dt, K = this.keys;
      if (K.has('KeyW') || K.has('KeyZ') || K.has('ArrowUp')) this.hc.z -= sp; if (K.has('KeyS') || K.has('ArrowDown')) this.hc.z += sp;
      if (K.has('KeyA') || K.has('KeyQ') || K.has('ArrowLeft')) this.hc.x -= sp; if (K.has('KeyD') || K.has('ArrowRight')) this.hc.x += sp;
      this.hc.x = Math.max(-60, Math.min(320, this.hc.x)); this.hc.z = Math.max(-60, Math.min(360, this.hc.z));
      focus = { x: this.hc.x, z: this.hc.z };
      this.camPos.lerp(new THREE.Vector3(this.hc.x, this.hc.h, this.hc.z + this.hc.h * 0.16), 1 - Math.exp(-dt * 8));
      this.camLook.lerp(new THREE.Vector3(this.hc.x, 0, this.hc.z), 1 - Math.exp(-dt * 8));
      w.scene.fog = null;
    }
    w.camera.position.copy(this.camPos); w.camera.lookAt(this.camLook);
    this.labels(t, chars);
    w.frame(t, dt, focus, this.role === 'voyou' ? 80 : Math.min(220, this.hc.h * 0.6));
    this.updateHud(t);
  }
  selPos() {
    if (!this.sel) return null;
    if (this.sel.kind === 'npc') { if (this.dead.has(this.sel.id)) return null; return npcPos(this.city.people[this.sel.id], this.t); }
    const r = this.remote.get(this.sel.id); return r && r.carId < 0 && performance.now() - r.seen < 600 ? { x: r.x, z: r.z } : null;
  }
  controlVoyou(dt, t) {
    const K = this.keys, up = K.has('KeyW') || K.has('KeyZ') || K.has('ArrowUp'), dn = K.has('KeyS') || K.has('ArrowDown');
    const lf = K.has('KeyA') || K.has('KeyQ') || K.has('ArrowLeft'), rt = K.has('KeyD') || K.has('ArrowRight');
    this.running = K.has('ShiftLeft') || K.has('ShiftRight');
    this.moving = false;
    if (this.mode === 'car' && this.car) {
      const inp = { throttle: (up ? 1 : 0) - (dn ? 1 : 0), steer: (lf ? 1 : 0) - (rt ? 1 : 0) };
      if (this.cpHold > t) { inp.throttle = 0; this.car.speed = 0; }
      for (const cp of this.snap?.cps || []) {
        const key = cp.x + ',' + cp.z, d = Math.hypot(cp.x - this.car.x, cp.z - this.car.z);
        if (d < CFG.CHECKPOINT_RADIUS + 1 && !this.cpPassed.has(key)) { this.cpPassed.add(key); this.cpHold = t + CFG.CHECKPOINT_STOP; this.flash('Contrôle de police : arrêt obligatoire', 'info'); }
        else if (d > CFG.CHECKPOINT_RADIUS + 8) this.cpPassed.delete(key);
      }
      if (this.car.x < CFG.WATER_X + 0.5) stepCar(this.car, inp, dt, this.city);
      this.x = this.car.x; this.z = this.car.z; this.yaw = this.car.yaw;
    } else {
      let dx = (rt ? 1 : 0) - (lf ? 1 : 0), dz = (dn ? 1 : 0) - (up ? 1 : 0);
      if (dx || dz) {
        const l = Math.hypot(dx, dz); dx /= l; dz /= l;
        const sp = this.running ? CFG.RUN : CFG.WALK, nx = this.x + dx * sp * dt, nz = this.z + dz * sp * dt;
        if (!walkBlocked(this.city, nx, nz)) { this.x = nx; this.z = nz; }
        else if (!walkBlocked(this.city, nx, this.z)) this.x = nx;
        else if (!walkBlocked(this.city, this.x, nz)) this.z = nz;
        this.yaw = angLerp(this.yaw, Math.atan2(-dz, dx), Math.min(1, dt * 12)); this.moving = true;
      }
    }
    if (t - this.lastSend > 1 / 15) {
      this.lastSend = t;
      this.send({ type: 'state', x: this.x, z: this.z, yaw: this.yaw, running: this.running && this.moving, car: this.car ? { x: this.car.x, z: this.car.z, yaw: this.car.yaw, speed: this.car.speed } : null });
    }
    // actions possibles
    const acts = []; const S = this.snap;
    if (this.mode === 'foot' && S) {
      let tgtD = 1e9, tq = null;
      if (this.contract && !this.dead.has(this.contract.target)) { tq = npcPos(this.city.people[this.contract.target], t); tgtD = Math.hypot(tq.x - this.x, tq.z - this.z); }
      const freeCars = S.cars.filter((c) => c[5] === 0 && c[6] < 0 && c[7] === 0);
      const near = (r) => freeCars.map((c) => ({ c, d: Math.hypot(c[1] - this.x, c[2] - this.z) })).filter((o) => o.d < r).sort((a, b) => a.d - b.d)[0];
      const kidCar = near(CFG.KIDNAP_CAR_RANGE), m = this.contract && this.contract.method, mult = (k) => (m === k ? ' ×' + CFG.CONTRACT_MULT : '');
      if (tgtD <= CFG.KIDNAP_RANGE && kidCar) acts.push({ a: 'kidnap', label: 'Kidnapper la cible', sub: 'puis plongeon au port : ' + CFG.METHODS.plongeon.pts + ' pts' + mult('plongeon') });
      if (tgtD <= CFG.KNIFE_RANGE) acts.push({ a: 'knife', label: 'Couteau', sub: CFG.METHODS.couteau.pts + ' pts' + mult('couteau') + ' · bruit faible' });
      if (!acts.length) { const c = near(CFG.ENTER_CAR_RANGE); if (c) acts.push({ a: 'enter', carId: c.c[0], label: 'Voler la voiture', sub: '+' + CFG.CRIMES.vol.pts + ' pts · délit' }); }
      this.hint = tq ? (tgtD < CFG.TARGET_MARKER_RANGE ? `Cible à ${Math.round(tgtD)} m` : 'Trouve ta cible : ' + this.contract.traits.join(', ') + ' · ' + this.contract.district) : null;
    } else if (this.mode === 'car' && this.car) {
      const trunk = S?.cars[this.carId]?.[7];
      acts.push({ a: 'exit', label: 'Descendre', key: 'E' });
      if (Math.abs(this.car.speed) > 3) acts.push({ a: 'jump', label: 'Sauter en marche', key: 'Espace' });
      this.hint = trunk ? 'Cible dans le coffre : fonce au port (à l’est) et saute avant l’eau !' : this.contract?.method === 'ecraser' ? 'Écrase ta cible à plus de 20 km/h' : null;
    }
    this.actions = acts;
  }
  labels(t, chars) {
    const L = [];
    if (this.role === 'voyou') {
      if (this.mode === 'foot') L.push({ x: this.x, y: 4.4, z: this.z, text: 'Toi', bg: '#FFD23F' });
      else if (this.car) L.push({ x: this.car.x, y: 4.2, z: this.car.z, text: 'Toi', bg: '#FFD23F' });
      if (this.contract && !this.dead.has(this.contract.target)) { const q = npcPos(this.city.people[this.contract.target], t); if (Math.hypot(q.x - this.x, q.z - this.z) < CFG.TARGET_MARKER_RANGE) L.push({ x: q.x, y: 5.6, z: q.z, text: 'Cible', bg: '#FF5A5F' }); }
      this.wit = this.wit.filter((w) => w.until > t);
      for (const w of this.wit) { if (this.dead.has(w.id)) continue; const q = npcPos(this.city.people[w.id], t); if (Math.hypot(q.x - this.x, q.z - this.z) < 60) L.push({ x: q.x, y: 4.6, z: q.z, text: '!', bg: '#FFD23F' }); }
    } else {
      if (this.sel) { const c = this.selPos(); if (c) L.push({ x: c.x, y: 7, z: c.z, text: 'Sélection', bg: '#F4F1E8' }); }
      if (this.reveal && this.reveal.until > t) { const r = this.remote.get(this.reveal.aid); if (r) L.push({ x: r.x, y: 9, z: r.z, text: 'DÉNONCÉ', bg: '#FF5A5F', big: true }); }
    }
    this.pops = this.pops.filter((p) => p.until > t);
    for (const p of this.pops) L.push({ x: p.x, y: 6 + (t - p.t0) * 1.2, z: p.z, text: p.text, bg: p.bg || (p.bad ? '#FF5A5F' : '#3DDC97'), big: p.big });
    this.world.setLabels(L);
  }

  // ---------- HUD ----------
  buildHud() {
    const h = this.hud, R = this.role;
    const badge = R === 'voyou' ? '<span class="tag red">VOYOU</span>' : R === 'chasseur' ? '<span class="tag green">CHASSEUR</span>' : '<span class="tag yellow">INDIC</span>';
    h.innerHTML = `
      <div class="pan tl" id="h-me">${badge} <b id="h-title"></b><div id="h-main"></div></div>
      ${R === 'voyou' ? '<div class="pan contract" id="h-contract"></div>' : ''}
      ${R === 'chasseur' ? '<div class="pan clues" id="h-clues"></div>' : ''}
      <div class="pan tc" id="h-timer"></div>
      <div class="pan tr" id="h-rank"></div>
      <div class="feed" id="h-feed"></div>
      ${R === 'voyou' ? '<div class="prompt" id="h-prompt"></div>' : ''}
      ${R !== 'voyou' ? '<div class="pan tools" id="h-tools"></div><div class="pan sel" id="h-sel" hidden></div>' : ''}
      <div class="banner" id="h-banner" hidden></div>
      <div class="count" id="h-count" hidden></div>
      <div class="help" id="h-help">${R === 'voyou' ? 'ZQSD / flèches : marcher · Maj : courir (suspect !) · E / F : actions · Espace : sauter de la voiture' : 'Glisser ou ZQSD : déplacer la vue · Molette : zoom · Clic : sélectionner'}</div>`;
    this.renderTools(); this.feedDirty = true;
  }
  renderTools() {
    const el = document.getElementById('h-tools'); if (!el) return;
    if (this.role === 'indic') {
      el.innerHTML = `<span class="lbl2 yellow">TU ES INDIC</span><button class="btn ${this.tool === 'ping' ? 'on' : ''}" id="t-ping">Signaler une zone</button><span id="t-pingin" class="mut"></span>`;
      document.getElementById('t-ping').onclick = () => { this.tool = this.tool === 'ping' ? 'select' : 'ping'; this.renderTools(); };
      return;
    }
    const S = this.snap, cams = S?.cams.length || 0, cps = S?.cps.length || 0;
    el.innerHTML = `<span class="lbl2 green">GESTION DE LA VILLE</span>
      <button class="btn ${this.tool === 'select' ? 'on' : ''}" data-t="select">Sélection</button>
      <button class="btn ${this.tool === 'camera' ? 'on' : ''}" data-t="camera">Caméra ${cams}/${CFG.CAMERAS}</button>
      <button class="btn ${this.tool === 'checkpoint' ? 'on' : ''}" data-t="checkpoint">Contrôle ${cps}/${CFG.CHECKPOINTS}</button>
      <span class="mut" id="t-info"></span>`;
    el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { this.tool = b.dataset.t; this.renderTools(); }));
    this.toolCount = cams + ',' + cps;
  }
  renderSel() {
    const el = document.getElementById('h-sel'); if (!el) return;
    if (!this.sel || this.role !== 'chasseur') { el.hidden = true; return; }
    const l = this.sel.look; el.hidden = false;
    el.innerHTML = `<div class="lbl2">PERSONNAGE SÉLECTIONNÉ</div>
      <div class="traits">${['hat', 'out', 'acc'].map((k) => `<span>${esc(traitText(l, k))}</span>`).join('')}</div>
      <button class="btn red big" id="sel-arrest">Arrêter</button><button class="btn" id="sel-cancel">Annuler</button>
      <div class="mut small">Un innocent arrêté bloque tes outils ${CFG.INNOCENT_PENALTY} s.</div>`;
    document.getElementById('sel-arrest').onclick = () => { if (this.sel) this.send({ type: 'arrest', kind: this.sel.kind, id: this.sel.id }); this.sel = null; this.renderSel(); };
    document.getElementById('sel-cancel').onclick = () => { this.sel = null; this.renderSel(); };
  }
  updateHud(t) {
    const S = this.snap, $ = (id) => document.getElementById(id), set = (id, html) => { const e = $(id); if (e && e.__h !== html) { e.innerHTML = html; e.__h = html; } };
    const cnt = $('h-count');
    if (t < 0) { cnt.hidden = false; set('h-count', `<div class="big">${Math.ceil(-t)}</div><div>${this.role === 'voyou' ? 'Fonds-toi dans la foule et remplis ton contrat' : 'Trouve les Voyous cachés dans la foule'}</div>`); }
    else cnt.hidden = true;
    if (!S) return;
    if (this.role === 'voyou') {
      const me = S.me || { score: 0, heat: 0 };
      set('h-title', 'Toi');
      set('h-main', `<div class="score"><span class="num">${me.score}</span> pts</div><div class="mut">Chaleur <span class="stars">${'<b>★</b>'.repeat(me.heat)}${'<i>★</i>'.repeat(CFG.HEAT_MAX - me.heat)}</span></div>`);
      const c = this.contract;
      set('h-contract', c ? `<div class="row2"><b>CONTRAT</b><b>${fmt(c.until - t)}</b></div><div class="ttl">Cible : ${c.traits.map(esc).join(', ')}</div><div class="small">Quartier : ${esc(c.district)}</div><div class="small">Méthode demandée : <b>${esc(c.methodLabel)} ×${c.mult}</b></div><div class="small mut2">Couteau ${CFG.METHODS.couteau.pts} · Écraser ${CFG.METHODS.ecraser.pts} · Plongeon ${CFG.METHODS.plongeon.pts}</div>`
        : '<div class="row2"><b>CONTRAT</b></div><div class="small">Le Boss prépare ton prochain contrat…</div>');
      const a = this.actions || [];
      set('h-prompt', (a.length ? a.map((x, i) => `<div class="act ${i ? 'sec' : ''}"><span class="key">${x.key || (i ? 'F' : 'E')}</span><div><b>${esc(x.label)}</b>${x.sub ? `<div class="small">${esc(x.sub)}</div>` : ''}</div></div>`).join('') : '') + (this.hint ? `<div class="hint">${esc(this.hint)}</div>` : ''));
    } else if (this.role === 'chasseur') {
      const H = S.hunter || {};
      set('h-title', '');
      const free = S.scores.filter((s) => !s[2]).length, total = S.scores.length;
      set('h-main', `<div class="row3"><span class="mut">Voyous libres</span><b class="num">${free} / ${total}</b><span class="mut">Arrestations</span><b class="num">${H.arrests}</b><span class="mut small">${H.arrests < CFG.ARRESTS_MAX ? '+1 dans ' + fmt(H.regenIn) : ''}</span></div>${H.lockIn > 0 ? `<div class="lock">Bavure : outils bloqués ${Math.ceil(H.lockIn)} s</div>` : ''}`);
      const items = [...this.clues.entries()].map(([cid, list], i) => {
        const n = this.world.charPos.filter((c) => c.kind === 'npc' && list.every((it) => it.k === 'district' ? npcDistrictKey(this.city, this.city.people[c.id]) === it.key : traitKey(c.look, it.k) === it.key)).length;
        return `<div class="clue"><b>Victime n°${i + 1}</b> · ${list.map((it) => esc(it.text)).join(' · ')}<div class="small"><b class="y">${n}</b> passant${n > 1 ? 's' : ''} correspond${n > 1 ? 'ent' : ''} (marqués en jaune)</div></div>`;
      }).join('');
      set('h-clues', `<div class="lbl2 yellow">ENQUÊTE</div>${items || '<div class="small mut">Un indice sur une victime arrive toutes les 30 s.</div>'}`);
      if (this.toolCount !== S.cams.length + ',' + S.cps.length) this.renderTools();
      const info = $('t-info'); if (info) info.textContent = this.tool === 'camera' ? 'Clique sur la carte pour poser une caméra' : this.tool === 'checkpoint' ? 'Clique sur une rue pour poser un contrôle' : 'Clique sur un personnage pour le sélectionner';
    } else {
      set('h-title', '');
      set('h-main', '<div class="small">Arrêté. Aide le Chasseur… ou mens-lui.</div>');
      const pi = $('t-pingin'); if (pi) pi.textContent = S.pingIn > 0 ? 'Prochain signalement dans ' + Math.ceil(S.pingIn) + ' s' : 'Signalement prêt';
    }
    set('h-timer', `<div class="mut small">${this.practice ? 'Entraînement · fin dans' : 'Fin de partie dans'} ${fmt(S.left)}</div>` + (S.denounceIn != null ? `<div class="mut small">Le Boss dénonce le plus sage dans</div><div class="num big2">${fmt(S.denounceIn)}</div>` : `<div class="num big2">${fmt(S.left)}</div>`) + this.rankMsg(S));
    set('h-rank', `<div class="lbl2">CLASSEMENT</div>` + S.scores.map((s, i) => `<div class="rk ${s[2] ? 'out' : ''}"><span>${i + 1}. ${esc(s[0])}${s[2] ? ' <i>(arrêté)</i>' : ''}</span><b>${s[1]}</b></div>`).join(''));
    if (this.feedDirty) { this.feedDirty = false; set('h-feed', this.feedItems.map((f) => `<div class="pan fi ${f.kind || ''}">${esc(f.text)}</div>`).join('')); }
    const b = $('h-banner');
    if (this.banner && this.banner.until > performance.now()) { b.hidden = false; b.className = 'banner ' + this.banner.kind; if (b.__t !== this.banner.text) { b.textContent = this.banner.text; b.__t = this.banner.text; } } else b.hidden = true;
  }
  rankMsg(S) {
    if (this.role !== 'voyou' || S.denounceIn == null) return '';
    const free = S.scores.filter((s) => !s[2]); if (free.length < 2) return '';
    const mine = S.me?.score ?? 0; const lowest = Math.min(...free.map((s) => s[1]));
    return mine <= lowest ? '<div class="warn">Tu es le plus sage : le Boss va te balancer !</div>' : '';
  }
  destroy() { this.ended = true; cancelAnimationFrame(this.raf); this.unbind(); this.hud.innerHTML = ''; this.world.setLabels([]); }
}
