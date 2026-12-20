// Replay de fin de partie : les meilleurs moments rejoués dans la ville, au ralenti, avec commentaires.
import * as THREE from 'three';
import { npcPos, clearOrbit } from '/shared/city.js';
import * as A from './audio.js';
const SND = { couteau: 'paf', ecraser: 'splat', pousser: 'plouf', plongeon: 'plouf', bombe: 'boom', incendie: 'whoosh', noye: 'plouf', alarme: 'alarm', arrest: 'siren', bavure: 'trombone' };

const JOKES = {
  couteau: ['Un geste précis. Le jury apprécie.', 'Personne n’a rien vu. Sauf le replay.', 'Le couteau à fromage n’a jamais servi à ça.'],
  ecraser: ['Code de la route : article « non ».', 'La victime est désormais un tapis.', 'Il roulait vite, mais avec élégance.'],
  pousser: ['Baignade surprise. Note artistique : 10.', 'Il ne savait pas nager. Maintenant non plus.'],
  plongeon: ['Plongeon olympique, voiture comprise.', 'Le saut au dernier moment : du grand art.'],
  bombe: ['Le service après-vente ne répond plus.', 'Il y avait marqué « fragile » pourtant.'],
  incendie: ['Barbecue de coffre : à ne pas reproduire.', 'Les pompiers arrivent. Dans une heure.'],
  noye: ['Il a oublié une étape : sauter.', 'Capitaine jusqu’au bout. Malheureusement.'],
  alarme: ['« Je cherchais les toilettes », a-t-il déclaré.', 'Le propriétaire rentrait pour son fromage.'],
  arrest: ['Les menottes, c’est tendance cette saison.', 'Fin de carrière en direct.'],
  bavure: ['Mauvaise personne. Très mauvaise personne.', 'La grand-mère portera plainte.'],
};
const SFX = { couteau: 'PAF !', ecraser: 'SPLAT !', pousser: 'PLOUF !', plongeon: 'PLOUF !', bombe: 'BOUM !', incendie: 'FWOOSH !', noye: 'GLOU GLOU !', alarme: 'DRIIING !', arrest: 'MENOTTES !', bavure: 'OUPS !' };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lerp = (a, b, k) => a + (b - a) * k;

export class Replay {
  constructor(world, end, el, onDone) {
    this.w = world; this.el = el; this.onDone = onDone; this.list = end.replay || [];
    this.looks = new Map((end.looks || []).map((l) => [l.aid, l.look]));
    this.k = -1; this.stopped = false;
    A.setListener(() => ({ x: this.h?.x ?? 0, z: this.h?.z ?? 0, range: 300 })); A.music('tension');
    el.innerHTML = `<div class="replay-hud"><div class="rp-bars"></div><div class="rp-badge">● REPLAY</div><div class="rp-title" id="rp-title"></div><div class="rp-joke" id="rp-joke"></div><button class="btn rp-skip" id="rp-skip">Passer</button><div class="react-row rp-react" id="rp-react"></div></div>`;
    window.__reactButtons?.(el.querySelector('#rp-react'));
    el.querySelector('#rp-skip').onclick = () => this.finish();
    this.next();
    this.last = performance.now(); this.raf = requestAnimationFrame((n) => this.loop(n));
  }
  next() {
    this.k++;
    if (this.k >= this.list.length) return this.finish();
    const h = this.list[this.k]; this.h = h; this.gt = h.t0; this.fired = false; this.ang = Math.random() * 6.28;
    this.dead = new Set(h.dead); this.seenNd = new Set();
    this.w.dying.clear();
    this.el.querySelector('#rp-title').textContent = `${this.k + 1}/${this.list.length} · ${h.title}`;
    this.el.querySelector('#rp-joke').textContent = pick(JOKES[h.kind] || ['Moment d’anthologie.']);
  }
  finish() { if (this.stopped) return; this.stopped = true; cancelAnimationFrame(this.raf); this.el.innerHTML = ''; this.w.setLabels([]); this.onDone(this.photo, this.photoH); }
  frameAt(t) {
    const F = this.h.frames; if (!F.length) return null;
    let i = 0; while (i < F.length - 1 && F[i + 1].t <= t) i++;
    const a = F[i], b = F[Math.min(i + 1, F.length - 1)], k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    for (let j = 0; j <= i; j++) for (const id of F[j].nd) if (!this.seenNd.has(id)) { this.seenNd.add(id); this.dead.add(id); if (j > 0 || F[j].t > this.h.t0) this.w.kill(id, ['couteau', 'ecraser', 'pousser', 'plongeon', 'bombe', 'incendie'].includes(this.h.kind) ? this.h.kind : 'couteau', 0, 0); }
    return { a, b, k };
  }
  loop(now) {
    if (this.stopped) return;
    const dt = Math.min(0.12, (now - this.last) / 1000); this.last = now;
    const h = this.h, w = this.w;
    const slow = this.gt > h.t - 1.6 && this.gt < h.t + 1.2 ? 0.35 : 1;
    this.gt += dt * slow;
    if (!this.fired && this.gt >= h.t) { this.fired = true; this.effect(h); }
    const f = this.frameAt(this.gt);
    const chars = [], cars = new Map();
    if (f) {
      const B = new Map(f.b.chars.map((c) => [c[0], c]));
      for (const c of f.a.chars) { const d = B.get(c[0]) || c; const look = this.looks.get(c[0]); if (!look) continue;
        const x = lerp(c[1], d[1], f.k), z = lerp(c[2], d[2], f.k);
        chars.push({ aid: c[0], look, x, z, yaw: c[3], moving: Math.hypot(d[1] - c[1], d[2] - c[2]) > 0.05, running: Math.hypot(d[1] - c[1], d[2] - c[2]) > 1.6, hidden: c[4] >= 0 || c[5] === 1 }); }
      const BC = new Map(f.b.cars.map((c) => [c[0], c]));
      for (const c of f.a.cars) { const d = BC.get(c[0]) || c; cars.set(c[0], { id: c[0], x: lerp(c[1], d[1], f.k), z: lerp(c[2], d[2], f.k), yaw: c[3], sinkT: c[4], state: c[5], trunkShake: c[6] === 1 }); }
    }
    const list = w.city.parked.map((p) => cars.get(p.id) || { id: p.id, x: p.x, z: p.z, yaw: p.yaw, sinkT: -1, state: 0 });
    w.syncCars(list, this.gt);
    w.updateCrowd(this.gt, dt * slow, this.dead, chars, null, []);
    this.ang += dt * 0.18;
    const cam = w.camera, cp = clearOrbit(w.city, h.x, h.z, this.ang, 28, 22);
    this.cam = this.cam && this.camK === this.k ? this.cam.lerp(new THREE.Vector3(cp.x, cp.y, cp.z), Math.min(1, dt * 3)) : new THREE.Vector3(cp.x, cp.y, cp.z); this.camK = this.k;
    cam.position.copy(this.cam); cam.lookAt(new THREE.Vector3(h.x, 1, h.z));
    this.labels = (this.labels || []).filter((l) => l.until > now);
    w.setLabels(this.labels.map((l) => ({ x: l.x, y: 6 + (now - l.t0) / 1000 * 2, z: l.z, text: l.text, bg: l.bg, big: true, comic: true })));
    w.frame(this.gt, dt, { x: h.x, z: h.z }, 70);
    if (this.gt > h.t1) return this.next(), (this.raf = requestAnimationFrame((n) => this.loop(n)));
    this.raf = requestAnimationFrame((n) => this.loop(n));
  }
  effect(h) {
    const w = this.w;
    if (h.kind === 'bombe') w.explosion(h.x, h.z);
    else if (h.kind === 'pousser' || h.kind === 'plongeon' || h.kind === 'noye') w.splash(h.x, h.z);
    else if (h.kind === 'incendie') { for (let k = 0; k < 20; k++) w.flame(h.x + (Math.random() - 0.5) * 3, h.z + (Math.random() - 0.5) * 3); }
    else if (h.kind === 'alarme') w.alarm(h.x, h.z);
    else if (h.kind === 'arrest') { w.addRing(h.x, h.z, 4, '#3A86FF', 2, 0.3); w.confetti(h.x, h.z, 16); }
    else if (h.kind === 'bavure') w.addRing(h.x, h.z, 4, '#FF5A5F', 2, 0.3);
    else w.poof(h.x, h.z);
    A.play(SND[h.kind] || 'paf', h.x, h.z, 1); A.commentate(h.kind);
    if (!this.photo || h.w > this.photoW) setTimeout(() => { if (this.stopped) return; const p = this.w.capture(); if (p) { this.photo = p; this.photoW = h.w; this.photoH = h; } }, 350);
    const now = performance.now();
    this.labels.push({ x: h.x, z: h.z, text: SFX[h.kind] || 'PAF !', bg: h.kind === 'bombe' ? '#FF9F1C' : '#FFD23F', t0: now, until: now + 2200 });
  }
}
