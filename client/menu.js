// Décor animé de l'accueil et du salon : une ville au hasard survolée par la caméra, avec des gags en boucle.
import * as THREE from 'three';
import { generateCity, npcPos, ambianceText } from '/shared/city.js';
import * as A from './audio.js';

const GAGS = [
  { kind: 'couteau', text: 'PAF !', snd: 'paf' }, { kind: 'ecraser', text: 'SPLAT !', snd: 'splat' }, { kind: 'bombe', text: 'BOUM !', snd: 'boom' },
  { kind: 'couteau', text: 'TCHAK !', snd: 'paf' }, { kind: 'confetti', text: 'YOUPI !', snd: 'event' }, { kind: 'alarm', text: 'DRIIING !', snd: 'alarm' },
  { kind: 'bavure', text: 'OUPS !', snd: 'trombone' }, { kind: 'horn', text: 'POUET POUET !', snd: 'horn' },
];

export class MenuScene {
  constructor(world) { this.w = world; this.running = false; }
  start() {
    if (this.running) return;
    this.running = true;
    const seed = 1 + Math.floor(Math.random() * 1e9);
    this.city = generateCity(seed, { N: 8 }); this.w.build(this.city);
    this.dead = new Set(); this.labels = []; this.t0 = performance.now(); this.nextGag = 2.5; this.ang = Math.random() * 6.28;
    this.cars = this.city.parked.map((p) => ({ id: p.id, x: p.x, z: p.z, yaw: p.yaw, sinkT: -1, state: 0 }));
    A.setListener(() => ({ x: this.focus.x, z: this.focus.z, range: 400 }));
    A.setAmbiance(this.city.ambiance); A.music('menu');
    this.last = performance.now(); this.raf = requestAnimationFrame((n) => this.loop(n));
    return ambianceText(this.city);
  }
  stop() { if (!this.running) return; this.running = false; cancelAnimationFrame(this.raf); this.w.setLabels([]); A.stopAmbiance(); }
  loop(n) {
    if (!this.running) return;
    const dt = Math.min(0.05, (n - this.last) / 1000); this.last = n;
    const t = (n - this.t0) / 1000 + 30, w = this.w, C = this.city;
    const cx = C.waterX * 0.55, cz = C.N * 19;
    this.ang += dt * 0.045;
    const r = 120 + Math.sin(t * 0.05) * 30, h = 70 + Math.sin(t * 0.07) * 18;
    this.focus = { x: cx + Math.cos(this.ang + 0.6) * 40, z: cz + Math.sin(this.ang + 0.6) * 40 };
    w.camera.position.set(cx + Math.cos(this.ang) * r, h, cz + Math.sin(this.ang) * r); w.camera.lookAt(this.focus.x, 0, this.focus.z);
    if (t > this.nextGag) { this.nextGag = t + 2.6 + Math.random() * 2.5; this.gag(t); }
    w.syncCars(this.cars, t);
    w.updateCrowd(t, dt, this.dead, [], null, []);
    const now = performance.now(); this.labels = this.labels.filter((l) => l.until > now);
    w.setLabels(this.labels.map((l) => ({ x: l.x, y: 7 + (now - l.t0) / 400, z: l.z, text: l.text, bg: l.bg, big: true, comic: true })));
    w.frame(t, dt, this.focus, 160);
    this.raf = requestAnimationFrame((m) => this.loop(m));
  }
  // un gag au hasard, près de ce que regarde la caméra
  gag(t) {
    const w = this.w, G = GAGS[Math.floor(Math.random() * GAGS.length)], cam = w.camera, v = new THREE.Vector3();
    const visible = (x, z) => { v.set(x, 1, z).project(cam); return Math.abs(v.x) < 0.7 && Math.abs(v.y) < 0.6 && v.z < 1; };
    const ppl = this.city.people.filter((p) => { if (this.dead.has(p.id)) return false; const q = npcPos(p, t); return !q.hidden && visible(q.x, q.z); });
    if (!ppl.length) return;
    const p = ppl[Math.floor(Math.random() * ppl.length)], q = npcPos(p, t);
    let x = q.x, z = q.z;
    if (G.kind === 'bombe') {
      const car = this.cars.filter((c) => c.state === 0 && visible(c.x, c.z))[0]; if (!car) return;
      x = car.x; z = car.z; car.state = 2; w.explosion(x, z);
      for (const o of this.city.people) { if (this.dead.has(o.id)) continue; const oq = npcPos(o, t); if (Math.hypot(oq.x - x, oq.z - z) < 7) { this.dead.add(o.id); w.kill(o.id, 'bombe', oq.x, oq.z); } }
    } else if (G.kind === 'couteau' || G.kind === 'ecraser') { this.dead.add(p.id); w.kill(p.id, G.kind, x, z); setTimeout(() => A.play('ghost', x, z, 0.6), 1500); }
    else if (G.kind === 'confetti') w.confetti(x, z, 30);
    else if (G.kind === 'alarm') w.alarm(x, z);
    else if (G.kind === 'bavure') w.addRing(x, z, 3, '#FF5A5F', 1.5, 0.3);
    A.play(G.snd, x, z, 0.8);
    const now = performance.now();
    this.labels.push({ x, z, text: G.text, bg: G.kind === 'bombe' ? '#FF9F1C' : G.kind === 'confetti' ? '#3DDC97' : '#FFD23F', t0: now, until: now + 1800 });
    if (this.dead.size > 60) this.dead.clear();
  }
}
