// Révélation de fin « Où étiez-vous ? » : la ville vue du ciel, et le trajet de chaque Voyou qui se dessine.
import * as THREE from 'three';
import * as A from './audio.js';

const COLS = ['#FF5A5F', '#3DDC97', '#FFD23F', '#3A86FF', '#F15BB5', '#9B5DE5', '#FF9F1C', '#06D6A0', '#FFFFFF', '#00BBF9'];

export class Reveal {
  constructor(world, end, el, onDone) {
    this.w = world; this.el = el; this.onDone = onDone; this.stopped = false;
    const C = world.city; this.cx = C.waterX / 2; this.cz = C.N * 19;
    this.g = new THREE.Group(); world.G.add(this.g); this.trails = [];
    (end.trails || []).forEach((tr, k) => {
      const col = COLS[k % COLS.length], segs = []; let cur = [];
      for (const p of tr.pts) { if (p) cur.push(new THREE.Vector3(p[0], 2.5, p[1])); else if (cur.length) { segs.push(cur); cur = []; } }
      if (cur.length) segs.push(cur);
      const meshes = segs.filter((s) => s.length > 1).map((s) => {
        const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(s), s.length * 3, 1.1, 6, false);
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9 })); m.renderOrder = 20; geo.setDrawRange(0, 0); this.g.add(m);
        return { m, n: geo.index ? geo.index.count : geo.attributes.position.count, len: s.length };
      });
      const total = meshes.reduce((a, b) => a + b.len, 0);
      this.trails.push({ name: tr.name, col, meshes, total, last: [...tr.pts].reverse().find(Boolean) });
    });
    el.innerHTML = `<div class="reveal"><div class="rv-title">OÙ ÉTIEZ-VOUS ?</div><div class="rv-leg">${this.trails.map((t) => `<span><i style="background:${t.col}"></i>${t.name.replace(/[<>&]/g, '')}</span>`).join('')}</div><button class="btn rv-skip">Passer</button></div>`;
    el.querySelector('.rv-skip').onclick = () => this.finish();
    A.play('sting'); A.say('Et maintenant, la révélation ! Où étiez-vous pendant toute la partie ?');
    this.t0 = performance.now(); this.last = this.t0; this.raf = requestAnimationFrame((n) => this.loop(n));
  }
  loop(n) {
    if (this.stopped) return;
    const dt = Math.min(0.05, (n - this.last) / 1000); this.last = n;
    const k = Math.min(1, (n - this.t0) / 9000), w = this.w, cam = w.camera, C = w.city;
    cam.position.set(this.cx + Math.sin(k * 0.6) * 30, 300 * C.N / 8, this.cz + 120 + k * 20); cam.lookAt(this.cx, 0, this.cz);
    const L = [];
    for (const t of this.trails) {
      let left = Math.floor(t.total * k), head = null;
      for (const s of t.meshes) { const take = Math.max(0, Math.min(s.len, left)); left -= take; s.m.geometry.setDrawRange(0, Math.floor(s.n * take / s.len)); if (take > 0) { const pos = s.m.geometry.parameters.path.getPoint(Math.max(0, take - 1) / Math.max(1, s.len - 1)); head = pos; } }
      if (head) L.push({ x: head.x, y: 8, z: head.z, text: t.name, bg: t.col, big: true });
    }
    w.setLabels(L);
    w.updateCrowd(30 + k * 60, dt, new Set(), [], null, []);
    w.frame(30 + k * 60, dt, { x: this.cx, z: this.cz }, 220);
    if (k >= 1 && n - this.t0 > 11500) return this.finish();
    this.raf = requestAnimationFrame((m) => this.loop(m));
  }
  finish() { if (this.stopped) return; this.stopped = true; cancelAnimationFrame(this.raf); this.w.G.remove(this.g); this.el.innerHTML = ''; this.w.setLabels([]); this.onDone(); }
}
