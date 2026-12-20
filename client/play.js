// Une partie côté client. Tout le monde est à pied dans la foule, vu de près :
// les Voyous visent tous la même cible, les policiers infiltrés la protègent et arrêtent les Voyous.
import * as THREE from 'three';
import { CFG, MODE } from '/shared/config.js';
import * as A from './audio.js';
import * as V from './voice.js';
import { busPos, wcNpcBusy, carBlocked, occluded, clearOrbit, lights, generateCity, npcPos, walkBlocked, stepCar, isWater, ambianceText } from '/shared/city.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const lerp = (a, b, k) => a + (b - a) * k;
const angLerp = (a, b, k) => { const d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * k; };
// onomatopées cartoon par méthode
const SFX = { couteau: ['PAF !', 'SHLAK !', 'TCHAK !'], ecraser: ['SPLAT !', 'POUET !', 'CRÊPE !'], pousser: ['PLOUF !', 'SPLASH !'], plongeon: ['PLOUF !', 'GLOU GLOU !'], bombe: ['BOUM !', 'KABOUM !'] };
const sfx = (k) => { const l = SFX[k] || ['PAF !']; return l[Math.floor(Math.random() * l.length)]; };
const ZONE = 16; // à moins de 16 m, on sait seulement que la cible est dans la zone
const METH = { couteau: 'Couteau', pousser: 'Pousser à l’eau', ecraser: 'Pousser sur la route', bombe: 'Bombe à retardement' };
// outils : touche, nom, recharge (clé côté serveur)
const TOOLS = {
  voyou: [], // plus d'outils permanents : on ramasse des objets par terre (F les utilise)
  policier: [],
};
const CD_LABEL = { couteau: 'Couteau', pousser: 'Pousser', ecraser: 'Écraser', arrest: 'Arrestation', smoke: 'Fumigène', outfit: 'Tenue', trap: 'Piège', cam: 'Caméra', decoy: 'Leurre', vest: 'Gilet', flair: 'Flair' };

export class Play {
  constructor(world, start, send, hud) {
    this.world = world; this.send = send; this.hud = hud;
    this.city = generateCity(start.seed, { N: start.N }); world.build(this.city);
    this.myName = start.you;
    if (start.panicAt != null) this.city.warp.at = start.panicAt;
    this.role = start.role === 'policier' ? 'policier' : 'voyou'; this.practice = start.practice; this.duration = start.duration;
    this.looks = new Map(start.looks.map((l) => [l.aid, l.look]));
    this.me = start.me;
    this.x = start.me?.x || 0; this.z = start.me?.z || 0; this.yaw = 0; this.mode = 'foot'; this.carId = null; this.car = null;
    this.offset = start.startIn != null ? -performance.now() / 1000 - start.startIn : 0;
    this.snap = null; this.dead = new Set(); this.contract = null; this.feedItems = []; this.pops = []; this.wit = [];
    this.remote = new Map(); this.keys = new Set(); this.lastSend = 0; this.jumpAnim = -9; this.downUntil = 0; this.stuckUntil = 0;
    this.camPos = new THREE.Vector3(this.x, 40, this.z + 20); this.camLook = new THREE.Vector3(this.x, 0, this.z);
    this.banner = null; this.ended = false;
    this.camH = Math.PI / 2; // vue de dessus inclinée : « haut » de l'écran = nord
    this.buildHud(); this.bind();
    const v = new THREE.Vector3();
    A.setListener(() => ({ x: this.focus?.x ?? this.x, z: this.focus?.z ?? this.z, range: 140, pan: (x, z) => { v.set(x, 1, z).project(world.camera); return Math.max(-1, Math.min(1, v.x)); } }));
    A.setAmbiance(this.city.ambiance); A.music('game');
    this.lastCount = null; this.bombBeep = new Map();
    this.last = performance.now();
    this.raf = requestAnimationFrame((n) => this.loop(n));
  }
  get t() { return performance.now() / 1000 + this.offset; }
  get cop() { return this.role === 'policier'; }

  // ---------- réseau ----------
  on(m) {
    if (m.type === 'snap') {
      const est = m.t - performance.now() / 1000;
      if (this.snap == null || Math.abs(est - this.offset) > 1) this.offset = est; else this.offset += (est - this.offset) * 0.05;
      this.snap = m; this.dead = new Set(m.dead);
      (this.buf = this.buf || []).push({ t: m.t, chars: m.chars, cars: m.cars }); while (this.buf.length && m.t - this.buf[0].t > 8) this.buf.shift();
      if (m.vol) V.setVolumes(m.vol);
      const seen = new Set();
      for (const c of m.chars) {
        seen.add(c[0]);
        let r = this.remote.get(c[0]);
        if (!r) { r = { x: c[1], z: c[2], yaw: c[3], px: c[1], pz: c[2] }; this.remote.set(c[0], r); }
        r.tx = c[1]; r.tz = c[2]; r.tyaw = c[3]; r.carId = c[4]; r.running = !!c[5]; r.ges = c[6] || null; r.seen = performance.now();
      }
      for (const aid of this.remote.keys()) if (!seen.has(aid)) this.remote.delete(aid);
      return;
    }
    if (m.type === 'you') {
      this.mode = m.mode;
      if (m.mode === 'bus') { this.bus = m.bus; this.car = null; this.flash('Dans le bus : personne ne te voit. E pour descendre au prochain arrêt', 'info'); return; }
      if (m.mode === 'wc') { this.wc = m.wc; this.wcUntil = this.t + m.left; this.car = null; this.flash('Caché dans les toilettes… mais quelqu’un peut ouvrir', 'info'); return; }
      this.bus = null; this.wc = null;
      if (m.mode === 'car') { this.carId = m.carId; this.car = { ...m.car }; const R = ['BLENDIT FM · « que des tubes, zéro témoin »', 'RADIO PANIQUE · infos trafic et faits divers', 'JAZZ CAMBRIOLE · pour les braquages tranquilles', 'K-POUET · la radio qui klaxonne']; this.flash('📻 ' + R[Math.floor(Math.random() * R.length)], 'info'); }
      else { this.carId = null; this.car = null; this.x = m.x; this.z = m.z; if (m.jump) this.jumpAnim = this.t; }
      return;
    }
    if (m.type === 'target') {
      if (m.id != null) {
        for (const [id, S] of m.stalk || []) { const n = this.city.people[id]; if (n) n.S = { ...S, tp: this.city.people[S.tid], city: this.city }; } // faux suspects
        this.contract = { target: m.id, method: m.method, label: m.label, mult: m.mult, traits: m.traits, n: m.n };
        this.flash(this.cop ? 'Nouvelle cible à protéger : suis le panneau CIBLE' : `Nouvelle cible : ${m.traits.join(', ')}`, 'info'); A.play('event');
      } else {
        this.contract = null; this.nextTargetAt = this.t + (m.nextIn || 4);
        if (m.by && m.by !== this.myName) this.addFeed(`${m.by} a eu la cible`);
      }
      return;
    }
    if (m.type === 'down') {
      this.downUntil = this.t + m.in; this.mode = 'foot'; this.car = null; this.carId = null; A.setEngine(false); this.world.setArrow(null);
      A.play('trombone'); this.hud.classList.add('wasted');
      this.stamp(m.cam?.method === 'arrest' ? 'ARRÊTÉ' : 'ÉLIMINÉ', 'la moitié de tes points s’envole', 'dead');
      if (m.cam) this.startKillCam(m.cam);
      return;
    }
    if (m.type === 'respawn') { this.hud.classList.remove('wasted'); this.downUntil = 0; this.x = m.x; this.z = m.z; this.stuckUntil = 0; this.flash('De retour en ville !', 'info'); A.play('fanfare'); return; }
    if (m.type === 'stuck') {
      this.stuckUntil = this.t + m.for;
      const T = { trap: ['PRIS AU PIÈGE ! La police sait où tu es', 'bad'], decoy: ['C’ÉTAIT UN LEURRE ! La police t’a repéré', 'bad'], vest: ['Gilet pare-coups ! Tu es sonné', 'bad'], outfit: ['Tu te changes…', 'info'] }[m.why] || [`Bloqué ${Math.ceil(m.for)} s`, 'bad'];
      this.flash(T[0], T[1]); if (m.why === 'trap' || m.why === 'decoy') A.play('siren');
      return;
    }
    if (m.type === 'look') {
      this.looks.set(m.aid, m.look); if (this.me && m.aid === this.me.aid) { this.me.look = m.look; this.flash('Nouvelle tenue : la police ne te reconnaît plus', 'info'); }
      if (m.puff) { this.world.smoke(m.puff[0], m.puff[1], 6); A.play('whoosh', m.puff[0], m.puff[1], 0.5); }
      return;
    }
    if (m.type !== 'ev') return;
    const w = this.world;
    switch (m.kind) {
      case 'feed': this.addFeed(m.text); break;
      case 'act': this.flash(m.text || m.name, m.act === 4 ? 'bad' : 'info'); A.play(m.act === 4 ? 'sting' : 'fanfare'); this.hud.classList.toggle('panic', m.act === 4); break;
      case 'pkill': A.play({ couteau: 'paf', ecraser: 'splat', pousser: 'plouf', bombe: 'boom' }[m.method] || 'paf', m.x, m.z); w.poof(m.x, m.z); setTimeout(() => { w.ghost(m.x, m.z); A.play('ghost', m.x, m.z); }, 400);
        if (m.aid !== this.me?.aid) this.pops.push({ x: m.x, z: m.z, text: 'C’ÉTAIT UN JOUEUR !', until: this.t + 2.5, t0: this.t, bg: '#9B5DE5', big: true, comic: true });
        this.addFeed(m.text, 'alert'); this.remote.delete(m.aid); break;
      case 'arrest': A.play('siren', m.x, m.z); w.poof(m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: 'MENOTTES !', until: this.t + 2.5, t0: this.t, bg: '#3A86FF', big: true, comic: true }); this.addFeed(m.text, 'alert'); this.remote.delete(m.aid); break;
      case 'tooLate': this.flash('TROP TARD !', 'bad'); this.addFeed(m.text); A.play('scratch'); setTimeout(() => A.play('toolate'), 350);
        this.pops.push({ x: m.x, z: m.z, text: 'TROP TARD !', until: this.t + 2.5, t0: this.t, bg: '#FF5A5F', big: true, comic: true }); break;
      case 'sound': if (m.s === 'bus' || m.s === 'door' || m.s === 'flush') { A.play(m.s === 'bus' ? 'horn' : m.s === 'door' ? 'click' : 'whoosh', m.x, m.z, 0.7); if (m.s === 'flush') this.pops.push({ x: m.x, z: m.z, text: 'CHHHHHH !', until: this.t + 1.4, t0: this.t, bg: '#BDE7FF', big: true, comic: true }); break; }
        A.play(m.s, m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: m.s === 'horn' ? 'POUET POUET !' : 'FIIIUUU !', until: this.t + 1.2, t0: this.t, bg: '#F4F1E8', big: true, comic: true }); break;
      case 'points': if (m.big && m.pts > 0) { this.punch = 1; w.shake = Math.max(w.shake, 0.35); this.stamp(/cible éliminée/.test(m.label) ? 'CIBLE ÉLIMINÉE !' : /Arrêté/.test(m.label) ? 'ARRESTATION !' : 'JACKPOT !', '+' + m.pts + ' · ' + m.label.split(' · ')[0], 'win'); }
        A.play(m.pts > 0 ? (m.big ? 'bigcoin' : 'coin') : m.pts < 0 ? 'bad' : 'click'); this.pops.push({ x: m.x, z: m.z, text: (m.pts > 0 ? '+' + m.pts + ' · ' : m.pts < 0 ? m.pts + ' · ' : '') + m.label, until: this.t + 2.6, t0: this.t, big: m.big, bad: m.pts < 0 });
        this.addFeed((m.pts ? (m.pts > 0 ? '+' : '') + m.pts + ' · ' : '') + m.label); break;
      case 'kill': {
        if (m.quiet) { this.dead.add(m.npc); w.slump(m.npc); break; }
        this.dead.add(m.npc); w.kill(m.npc, m.method, m.x, m.z); (this.deathT = this.deathT || new Map()).set(m.npc, this.t);
        const snd = { couteau: 'paf', ecraser: 'splat', pousser: 'plouf' }[m.method];
        if (snd) setTimeout(() => A.play(snd, m.x, m.z), m.method === 'pousser' ? 600 : 0);
        setTimeout(() => A.play('ghost', m.x, m.z, 0.8), 1500);
        if (Math.hypot(m.x - this.x, m.z - this.z) < 90) this.pops.push({ x: m.x, z: m.z, text: sfx(m.method), until: this.t + 1.6, t0: this.t, bg: m.method === 'bombe' ? '#FF9F1C' : '#FFD23F', big: true, comic: true });
        break;
      }
      case 'flee': // la foule détale dans tous les sens
        for (const [id, s, ax, az] of m.ids) { const n = this.city.people[id]; if (n) (n.F || (n.F = [])).push({ t0: m.t0, s, ax, az }); }
        if (m.ids.length > 2) A.play('gasp');
        { const cries = ['AU SECOURS !', 'AAAAH !', 'APPELEZ LA POLICE !', 'MAMAN !', 'COUREZ !', 'IL EST FOU !', 'MON SAC !'];
          for (const [id] of m.ids.slice().sort(() => Math.random() - 0.5).slice(0, 3)) { const n = this.city.people[id]; if (!n) continue; const q = npcPos(n, this.t + 0.5); if (Math.hypot(q.x - this.x, q.z - this.z) < 45) this.pops.push({ x: q.x, z: q.z, text: cries[Math.floor(Math.random() * cries.length)], until: this.t + 1.8, t0: this.t, bg: '#FFF6E6', comic: true }); } }
        break;
      case 'boom': A.play('boom', m.x, m.z, 1.2); w.explosion(m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: sfx('bombe'), until: this.t + 2, t0: this.t, bg: '#FF9F1C', big: true, comic: true }); break;
      case 'splash': w.splash(m.x, m.z); break;
      case 'wcopen': A.play(m.who === 'empty' ? 'click' : 'scratch', m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: m.who === 'player' ? 'OH PARDON !' : m.who === 'npc' ? 'C’EST OCCUPÉ !!' : 'personne…', until: this.t + 2, t0: this.t, bg: '#FFF6E6', big: m.who !== 'empty', comic: true }); break;
      case 'miss': A.play('bad'); this.flash(`Raté : innocent. Menottes indisponibles ${m.left} s (personne ne le sait)`, 'bad'); break;
      case 'scene': if (this.cop) setTimeout(() => { // photo de la scène, gardée à droite de l'écran
          try { const img = w.photo(m.x, m.z); (this.scenes = this.scenes || []).unshift({ img, t: this.t, w: m.w, found: m.found, x: m.x, z: m.z }); this.scenes = this.scenes.slice(0, 3); A.play('click'); } catch (e) { console.error(e); } }, m.found ? 50 : 350);
        break;
      case 'discover': w.unslump(m.npc); A.play('gasp', m.x, m.z); A.play('ghost', m.x, m.z, 0.8);
        this.pops.push({ x: m.x, z: m.z, text: 'UN MORT !!!', until: this.t + 2.4, t0: this.t, bg: '#FFF6E6', big: true, comic: true }); this.addFeed('Un passant découvre un corps', 'alert'); break;
      case 'frisk': A.play('bad', m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: ['HÉ ! LÂCHEZ-MOI !', 'J’AI RIEN FAIT !', 'MAIS ÇA VA PAS ?!'][Math.floor(Math.random() * 3)], until: this.t + 2, t0: this.t, bg: '#FFF6E6', big: true, comic: true }); break;
      case 'smash': { const p = w.breakBarrier(m.b, this.t); if (p) { A.play('splat', p.x, p.z, 0.8); this.pops.push({ x: p.x, z: p.z, text: 'CRAC !', until: this.t + 1.4, t0: this.t, bg: '#FFD600', big: true, comic: true }); } break; }
      case 'smoke': A.play('whoosh', m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: 'PSCHHHH !', until: this.t + 1.6, t0: this.t, bg: '#E4E1EA', big: true, comic: true }); break;
      case 'pickup': A.play('bigcoin'); this.flash(m.text, 'info'); this.punch = 0.5; break;
      case 'cooldown': this.flash(`${CD_LABEL[m.a] || 'Action'} : encore ${Math.ceil(m.left)} s`, 'info'); break;
      case 'cityEvent': A.play('event'); this.addFeed('En ville : ' + m.label); break;
      case 'witness': for (const id of m.ids) this.wit.push({ id, until: this.t + 3 }); w.hop(m.ids); break;
      case 'alert': if (this.cop) { w.addRing(m.x, m.z, m.r, '#FF5A5F', 10, 0.14); this.addFeed('Témoins : ' + m.label, 'alert'); } break;
      case 'camAlert': A.play('alarm', m.x, m.z, 0.8); w.addRing(m.x, m.z, 5, '#FF3B3B', 5, 0.3); this.flash(m.text, 'bad');
        this.pops.push({ x: m.x, z: m.z, text: 'ACTION SUSPECTE !', until: this.t + 3, t0: this.t, bg: '#FF3B3B', big: true, comic: true }); break;
      case 'flair': w.addRing(m.x, m.z, m.r, '#3DDC97', 2.5, 0.08); this.flash(m.n ? `Flair : ${m.n} personne${m.n > 1 ? 's' : ''} louche${m.n > 1 ? 's' : ''} repérée${m.n > 1 ? 's' : ''}` : 'Flair : rien de louche ici', m.n ? 'info' : ''); A.play(m.n ? 'sting' : 'click'); break;
      case 'caught': w.addRing(m.x, m.z, 2.5, '#3A86FF', 3, 0.35); if (this.cop) this.pops.push({ x: m.x, z: m.z, text: m.why === 'decoy' ? 'LEURRE !' : 'PIÉGÉ !', until: this.t + 3, t0: this.t, bg: '#3A86FF', big: true, comic: true }); break;
      case 'decoy': w.poof(m.x, m.z); A.play('trombone', m.x, m.z, 0.6); this.pops.push({ x: m.x, z: m.z, text: 'LEURRE !', until: this.t + 2, t0: this.t, bg: '#3A86FF', big: true, comic: true }); break;
      case 'vestHit': A.play('bad', m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: 'BOING ! GILET !', until: this.t + 2, t0: this.t, bg: '#3A86FF', big: true, comic: true }); break;
      case 'denounce':
        A.play('sting');
        if (this.cop && m.x != null) { w.addRing(m.x, m.z, m.r, '#FF3B3B', 12, 0.2); this.pops.push({ x: m.x, z: m.z - m.r, text: 'Balancé ici · ' + m.trait, until: this.t + 12, t0: this.t, bg: '#FF5A5F', big: true }); this.flash(m.text, 'info'); }
        else if (!this.cop) this.flash(m.text, m.me ? 'bad' : 'info');
        break;
      case 'bavure': A.play('trombone'); this.flash(m.text, 'bad'); this.addFeed(m.text); break;
    }
  }
  // gros tampon au centre de l'écran, façon « MISSION RÉUSSIE » / « WASTED »
  stamp(text, sub, kind) {
    const el = document.createElement('div'); el.className = 'stamp ' + (kind || ''); el.innerHTML = `<div class="st-t">${esc(text)}</div>${sub ? `<div class="st-s">${esc(sub)}</div>` : ''}`;
    this.hud.appendChild(el); setTimeout(() => el.remove(), 2600);
  }
  addFeed(text, kind) { if (this.banner && this.banner.text === text && this.banner.until > performance.now()) return; this.feedItems.push({ text, kind, t: performance.now() }); if (this.feedItems.length > 6) this.feedItems.shift(); }
  flash(text, kind) { this.banner = { text, kind, until: performance.now() + 2400 }; }

  // ---------- entrées ----------
  bind() {
    this.onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.code; if (e.type === 'keydown') { if (!e.repeat) this.keyDown(k); this.keys.add(k); } else { this.keys.delete(k); if (this.holdE && k === this.holdE.key) this.holdE = null; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'F1'].includes(k)) e.preventDefault();
    };
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onKey);
    // souris : clic gauche = E (agir), clic droit = F (objet)
    const C = this.world.renderer.domElement, code = (b) => (b === 0 ? 'KeyE' : b === 2 ? 'KeyF' : null);
    this.onMD = (e) => { const k = code(e.button); if (!k) return; this.keys.add(k); this.keyDown(k); };
    this.onMU = (e) => { const k = code(e.button); if (!k) return; this.keys.delete(k); if (this.holdE && this.holdE.key === k) this.holdE = null; };
    this.onCtx = (e) => e.preventDefault();
    C.addEventListener('mousedown', this.onMD); addEventListener('mouseup', this.onMU); C.addEventListener('contextmenu', this.onCtx);
  }
  unbind() { removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onKey); const C = this.world.renderer.domElement; C.removeEventListener('mousedown', this.onMD); removeEventListener('mouseup', this.onMU); C.removeEventListener('contextmenu', this.onCtx); }
  toggleHelp(v) { const el = document.getElementById('h-helpov'); if (!el) return; el.hidden = v === undefined ? !el.hidden : !v; if (!el.hidden) { el.innerHTML = this.helpHtml(); el.__h = el.innerHTML; } }
  helpHtml() {
    const row = (k, t) => `<div class="hk"><span class="keys">${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}</span><span>${t}</span></div>`;
    const common = [row('Z Q S D', 'Marcher'), row('Maj', 'Courir (rapide, mais ça se voit)'), row('R', 'Faire le passant : vitrine, téléphone, lacets'), row('Tab', 'Cette aide')];
    const extra = `<div class="mut small">Autres : 1 à 6 gestes · H siffler/klaxonner · V micro · M son</div>`;
    const voyou = [row('E', 'Tuer la personne devant toi, d’un coup sec. La façon dépend de l’endroit : pousser à l’eau, pousser sur la route, coller ta bombe, sinon couteau. Sans témoin : ×1,5 et le corps n’est découvert que plus tard. Aussi : clic gauche'), row('F', 'Utiliser ton objet ramassé : fumigène ou déguisement. Aussi : clic droit'), ...common];
    const police = [row('E', `Arrêter la personne devant toi (clic gauche aussi). Voyou : tu lui prends la moitié de ses points (au moins ${MODE.ARREST_MIN}). Tu n’as aucun objet. Innocent : tes menottes sont bloquées ${MODE.MISS_LOCK} s, sans que personne ne le sache`), ...common];
    const tips = this.cop
      ? ['Tu ressembles à un passant : les Voyous ne savent pas qui tu es… mais ils peuvent te tuer.', 'Toi seul sais exactement qui est la CIBLE : les Voyous n’ont que des indices. Reste près d’elle et observe qui la cherche.', 'À droite : les photos des 3 dernières scènes de crime. Compare les têtes avec la foule !', 'Celui qui court, sort de la foule ou fonce vers la cible est suspect.', 'Une erreur coûte cher : bavure = −10 points et bloqué 5 s.']
      : ['Tous les Voyous visent la même CIBLE. La boussole t’y mène, mais une fois dans la zone, à toi de la reconnaître grâce aux indices.', 'Tuer un innocent ne rapporte rien. Un coup sec, puis file avant qu’on découvre le corps !', 'Certains passants courent ou font demi-tour sans raison : la police ne peut pas se fier qu’à ça.', `Méthode bonus ×${MODE.FAVORED_MULT} affichée en haut. Caisses rouges = bombes à ramasser.`, 'Tu peux tuer les autres Voyous et les policiers infiltrés : +30. Mais un passant innocent : 0.', 'Mourir ou se faire arrêter = retour en jeu 8 s plus tard avec la moitié de tes points.', 'Après un meurtre, la foule détale : profites-en pour courir sans te faire remarquer.'];
    const S = this.snap;
    const rank = S ? `<div class="help-s">CLASSEMENT</div>${S.scores.map((x, i) => `<div class="rk ${x[2] ? 'out' : ''}"><span>${i + 1}. ${esc(x[0])}${x[3] ? ' <i>(police)</i>' : ''}</span><b>${x[1]}</b></div>`).join('')}` : '';
    const c = this.contract;
    const tgt = c ? `<div class="help-s">LA CIBLE</div><div>${c.traits.map(esc).join(', ')}</div><div>Méthode bonus : <b>${esc(c.label)} ×${c.mult}</b></div><div class="mut small">${Object.values(MODE.KILL).map((x) => x.label + ' ' + x.pts).join(' · ')}</div>` : '';
    return `<div class="help-card pan"><div class="help-t">${this.cop ? 'POLICIER INFILTRÉ' : 'VOYOU'}</div><div class="help-cols"><div>${tgt}${rank}</div><div><div class="help-s">COMMANDES</div>${(this.cop ? police : voyou).join('')}${extra}</div></div><div class="help-tips">${tips.map((x) => `<div>• ${esc(x)}</div>`).join('')}</div><div class="mut small">Tab ou clic pour fermer</div></div>`;
  }
  keyDown(k) {
    if (this.kc) { this.stopKillCam(); return; }
    if (k === 'Tab' || k === 'F1') { this.toggleHelp(); return; }
    if (k === 'KeyM') A.setMuted(!A.isMuted());
    if (k === 'KeyV') { V.setMic(!V.voiceOn()).then(() => this.flash(V.voiceOn() ? 'Micro allumé : les joueurs proches t’entendent' : 'Micro coupé', 'info')); }
    if (this.t < 0 || (this.downUntil > 0 && this.downUntil > this.t)) return;
    if (k === 'KeyE' || (k === 'Space' && this.mode === 'car')) this.doMain('KeyE');
    const tool = TOOLS[this.role].find((x) => x.code === k); if (tool && this.mode === 'foot') this.send({ type: 'tool', tool: tool.tool });
    if (k === 'KeyF' && this.mode === 'foot') { const it = this.snap?.me?.item; if (it === 'fumi') this.send({ type: 'tool', tool: 'smoke' }); else if (it === 'tenue') this.send({ type: 'tool', tool: 'outfit' }); else if (it === 'bombe') this.flash('La bombe se colle avec E, sur quelqu’un', 'info'); else this.flash('Tu n’as rien : ramasse un objet par terre (cercle jaune)', 'info'); }
    if (k === 'KeyH') this.send({ type: 'act', a: 'honk' });
    if (k === 'KeyR' && this.mode === 'foot') this.routine();
    const G = { Digit1: 'phone', Digit2: 'look', Digit3: 'shoe', Digit4: 'dance', Digit5: 'wave', Digit6: 'sit' }[k]; if (G && this.mode === 'foot') this.ges = this.ges === G ? null : G;
    
  }
  // E : instantané pour la voiture ; pour tuer ou fouiller, il faut maintenir la touche au contact
  // R : faire comme un passant selon l'endroit (vitrine si on longe un immeuble, téléphone sinon)
  routine() {
    if (this.ges) { this.ges = null; return; }
    for (let a = 0; a < 8; a++) { const ang = a * Math.PI / 4, x = this.x + Math.cos(ang) * 1.8, z = this.z - Math.sin(ang) * 1.8; if (walkBlocked(this.city, x, z)) { this.yaw = ang; this.ges = 'look'; this.flash('Tu lèches les vitrines…', 'info'); return; } }
    this.ges = Math.random() < 0.5 ? 'phone' : 'shoe'; this.flash(this.ges === 'phone' ? 'Tu fais semblant de téléphoner…' : 'Tu refais tes lacets…', 'info');
  }
  doMain(key = 'KeyE', useItem = false) {
    const a = this.main; if (!a || a.off) return;
    if (a.a === 'exit') return this.send({ type: 'act', a: this.car && Math.abs(this.car.speed) > 3 ? 'jump' : 'exit' });
    if (a.a === 'enter') return this.send({ type: 'act', a: 'enter', carId: a.carId, x: this.x, z: this.z });
    if (['bus', 'busout', 'wc', 'wcout', 'wcopen'].includes(a.a)) return this.send({ type: 'act', a: a.a, id: a.id });
    if (a.a === 'arrest') return this.send({ type: 'act', a: 'arrest', x: this.x, z: this.z, tx: this.aim?.x, tz: this.aim?.z });
    if (a.a === 'kill') { this.lunge = this.t; return this.send({ type: 'act', a: 'kill', useItem, x: this.x, z: this.z, tx: this.aim?.x, tz: this.aim?.z }); } // un coup sec, puis on file
    this.holdE = { t0: this.t, a: a.a, key, useItem, need: a.a === 'arrest' ? MODE.FRISK_HOLD : MODE.HOLD, aim: this.aim ? { ...this.aim } : null };
    this.send({ type: 'act', a: 'aim' });
  }
  tickHold(t) {
    const H = this.holdE; if (!H) return;
    const a = this.main;
    if (!a || a.a !== H.a || a.off || !this.aim || (H.aim && Math.hypot(this.aim.x - H.aim.x, this.aim.z - H.aim.z) > 2.5)) { this.holdE = null; return; }
    H.aim = { ...this.aim }; H.k = Math.min(1, (t - H.t0) / H.need);
    if (H.k >= 1) { this.send({ type: 'act', a: H.a, useItem: H.useItem, x: this.x, z: this.z, tx: this.aim.x, tz: this.aim.z }); this.holdE = null; }
  }

  // ---------- boucle ----------
  loop(now) {
    if (this.ended) return;
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    try { this.update(dt, this.t); } catch (e) { console.error(e); }
    this.raf = requestAnimationFrame((n) => this.loop(n));
  }
  // ---------- kill cam : les dernières secondes rejouées au ralenti, vues de près ----------
  startKillCam(cam) {
    if (!this.buf || this.buf.length < 4) return;
    this.kc = { ...cam, at: this.t, t0: this.t - 3.4, t1: this.t + 0.8, start: performance.now(), fired: false };
    const el = document.createElement('div'); el.className = 'killcam'; el.innerHTML = `<div class="kc-bars"></div><div class="kc-badge">KILL CAM</div><div class="kc-by">${cam.method === 'arrest' ? 'Arrêté par' : 'Éliminé par'} <b>${esc(cam.by)}</b></div><div class="kc-skip">Une touche pour passer</div>`;
    this.hud.appendChild(el); this.kcEl = el;
    A.music('tension');
  }
  stopKillCam() { if (!this.kc) return; this.kc = null; this.kcEl?.remove(); this.kcEl = null; }
  updateKillCam(dt) {
    const K = this.kc, w = this.world, kt = K.t0 + (performance.now() - K.start) / 1000 * (Math.abs(K.t0 + (performance.now() - K.start) / 1000 * 0.55 - K.at) < 0.8 ? 0.3 : 0.55);
    K.kt = Math.max(K.kt || K.t0, kt);
    if (K.kt > K.t1) { this.stopKillCam(); return false; }
    if (!K.fired && K.kt >= K.at - 0.15) { K.fired = true; A.commentate(K.method === 'arrest' ? 'arrest' : K.method); if (K.method === 'bombe') w.explosion(K.x, K.z); else w.poof(K.x, K.z); this.pops.push({ x: K.x, z: K.z, text: K.method === 'arrest' ? 'MENOTTES !' : 'PAF !', until: this.t + 2, t0: this.t, bg: '#FFD23F', big: true, comic: true }); }
    const B = this.buf; let i = 0; while (i < B.length - 2 && B[i + 1].t <= K.kt) i++;
    const a = B[i], b = B[Math.min(i + 1, B.length - 1)], k = b.t > a.t ? Math.max(0, Math.min(1, (K.kt - a.t) / (b.t - a.t))) : 0;
    const bm = new Map(b.chars.map((c) => [c[0], c])), chars = [];
    for (const c of a.chars) { const d = bm.get(c[0]) || c; const look = this.looks.get(c[0]); if (!look) continue; chars.push({ aid: c[0], look, x: c[1] + (d[1] - c[1]) * k, z: c[2] + (d[2] - c[2]) * k, yaw: c[3], moving: Math.hypot(d[1] - c[1], d[2] - c[2]) > 0.05, hidden: c[4] >= 0, ges: c[6] || null }); }
    const cm = new Map(b.cars.map((c) => [c[0], c]));
    w.syncCars(a.cars.map((c) => { const d = cm.get(c[0]) || c; return { id: c[0], x: c[1] + (d[1] - c[1]) * k, z: c[2] + (d[2] - c[2]) * k, yaw: c[3], sinkT: c[6], state: c[8] }; }), K.kt);
    const dead = new Set([...this.dead].filter((id) => !((this.deathT?.get(id) ?? -1) > K.kt)));
    w.updateCrowd(K.kt, dt * 0.5, dead, chars, null, []);
    const ang = (performance.now() - K.start) / 1000 * 0.35, cp = clearOrbit(this.city, K.x, K.z, ang, 13, 11);
    K.cam = K.cam ? K.cam.lerp(new THREE.Vector3(cp.x, cp.y, cp.z), Math.min(1, dt * 4)) : new THREE.Vector3(cp.x, cp.y, cp.z);
    w.camera.position.copy(K.cam); w.camera.lookAt(K.x, 1.2, K.z);
    const L = []; if (K.byAid != null) { const c = chars.find((x) => x.aid === K.byAid); if (c) L.push({ x: c.x, y: 5, z: c.z, text: K.by, bg: '#FF5A5F', fg: '#fff', big: true }); }
    this.pops = this.pops.filter((p) => p.until > this.t); for (const p of this.pops) L.push({ x: p.x, y: 6 + (this.t - p.t0) * 2.5, z: p.z, text: p.text, bg: p.bg, big: true, comic: p.comic });
    w.setLabels(L);
    w.frame(K.kt, dt, { x: K.x, z: K.z }, 50);
    return true;
  }
  targetPos(t) { const c = this.contract; return c && !this.dead.has(c.target) ? npcPos(this.city.people[c.target], t) : null; }
  update(dt, t) {
    const w = this.world, S = this.snap, down = (this.downUntil > 0 && this.downUntil > t);
    if (this.kc && this.updateKillCam(dt)) return;
    if (t >= 0 && !down) { this.control(dt, t); this.tickHold(t); }
    // personnages des autres joueurs (ils ressemblent à des passants)
    const chars = [];
    for (const [aid, r] of this.remote) {
      if (performance.now() - r.seen > 600) continue;
      const k = 1 - Math.exp(-dt * 12); r.px = r.x; r.pz = r.z;
      r.x = lerp(r.x, r.tx, k); r.z = lerp(r.z, r.tz, k); r.yaw = angLerp(r.yaw, r.tyaw, k);
      const moving = Math.hypot(r.tx - r.x, r.tz - r.z) > 0.05 || Math.hypot(r.x - r.px, r.z - r.pz) > 0.01;
      if (this.me && aid === this.me.aid) continue;
      chars.push({ aid, look: this.looks.get(aid), x: r.x, z: r.z, yaw: r.yaw, moving, running: r.running, hidden: r.carId >= 0, ges: r.ges });
    }
    // les leurres de la police : des sosies de la cible
    const tq = this.targetPos(t), tLook = this.contract ? this.city.people[this.contract.target].look : null;
    this.decoyR = this.decoyR || new Map();
    for (const d of S?.decoys || []) {
      let r = this.decoyR.get(d[0]); if (!r) { r = { x: d[1], z: d[2], yaw: d[3] }; this.decoyR.set(d[0], r); }
      const k = 1 - Math.exp(-dt * 8); r.x = lerp(r.x, d[1], k); r.z = lerp(r.z, d[2], k); r.yaw = angLerp(r.yaw, d[3], k); r.seen = t;
      if (tLook) chars.push({ aid: 'leurre' + d[0], look: tLook, x: r.x, z: r.z, yaw: r.yaw, moving: true, decoy: true });
    }
    if (this.me && !down) {
      const jt = t - this.jumpAnim, jumping = jt >= 0 && jt < 0.7;
      const lg = this.lunge != null && t - this.lunge < 0.25 ? Math.sin((t - this.lunge) / 0.25 * Math.PI) * 0.9 : 0; // petit bond en avant pour le coup de couteau
      chars.push({ aid: this.me.aid, look: this.me.look, x: this.x + Math.cos(this.yaw) * lg, z: this.z - Math.sin(this.yaw) * lg, yaw: this.yaw, moving: this.moving, running: this.running, hidden: this.mode !== 'foot', self: true, ges: this.ges,
        y: jumping ? Math.sin(jt / 0.7 * Math.PI) * 2.2 : 0, roll: jumping ? jt / 0.7 * Math.PI * 2 : 0 });
    }
    if (S) {
      const cars = S.cars.map((c) => ({ id: c[0], x: c[1], z: c[2], yaw: c[3], sinkT: c[6], state: c[8] }));
      if (this.car && this.carId != null) { const c = cars[this.carId]; if (c && c.sinkT < 0) { c.x = this.car.x; c.z = this.car.z; c.yaw = this.car.yaw; } }
      for (const c of cars) { const prev = this.carRender?.get(c.id); if (prev && !(this.car && c.id === this.carId)) { c.x = lerp(prev.x, c.x, 0.35); c.z = lerp(prev.z, c.z, 0.35); c.yaw = angLerp(prev.yaw, c.yaw, 0.35); } }
      this.carRender = new Map(cars.map((c) => [c.id, c]));
      w.syncCars(cars, t, null);
      // barrières : celui qui conduit signale la casse au serveur, qui la montre à tout le monde
      if (this.car && Math.abs(this.car.speed) > 3) for (const b of w.smashBarriers([{ x: this.car.x, z: this.car.z, speed: this.car.speed }], t)) { const k = w.barriers.list.indexOf(b); if (k !== this.lastSmash || t - (this.lastSmashT || 0) > 2) { this.lastSmash = k; this.lastSmashT = t; this.send({ type: 'act', a: 'smash', b: k }); } }
      w.tickProps(t, new Set(S.wc || []));
      w.setProps({ cams: S.cams || [], crates: S.crates || [], traps: S.traps || [], camR: MODE.CAM_R }, this.cop);
      for (const s of S.smokes || []) w.smokeCloud(s[0], s[1], MODE.SMOKE_R * Math.min(1, (MODE.SMOKE_TIME - s[2]) * 3 + 0.3), dt);
    }
    // repères : la police voit les suspects repérés (pièges, caméras, flair)
    const highlight = [];
    if (this.cop && S?.marks) { const set = new Set(S.marks); for (const c of chars) if (set.has(c.aid) && !c.hidden) highlight.push({ x: c.x, z: c.z }); }
    // flèche vers la cible : pour le dernier, en entraînement, et pour la police quand elle est loin
    let arrow = null;
    if (tq && t > 0 && !down) {
      const free = (S?.scores || []).filter((s) => !s[3]), mine = S?.me?.score ?? 0;
      const last = this.practice || free.length < 2 || mine <= Math.min(...free.map((s) => s[1]));
      const px = this.car ? this.car.x : this.x, pz = this.car ? this.car.z : this.z, d = Math.hypot(tq.x - px, tq.z - pz);
      if (this.cop ? d > 2.5 : d > ZONE) arrow = { x: px, z: pz, a: Math.atan2(-(tq.z - pz), tq.x - px), near: d < 25 }; // cercle aux pieds : direction de la cible tant qu'on est hors de la zone
    }
    w.setArrow(arrow, t);
    this.isLast = !!arrow;
    w.updateCrowd(t, dt, this.dead, chars, null, highlight);
    // caméra : vue de dessus inclinée, qui monte si un immeuble cache le joueur
    let fx = this.car ? this.car.x : this.x, fz = this.car ? this.car.z : this.z;
    if (down && tq) { fx = lerp(this.camLook.x, tq.x, 0.02); fz = lerp(this.camLook.z, tq.z, 0.02); }
    const focus = { x: fx, z: fz };
    this.punch = Math.max(0, (this.punch || 0) - dt * 1.8);
    const pzk = 1 - 0.38 * Math.sin(Math.min(1, this.punch) * Math.PI / 2);
    let off = this.car ? [0, 34, 22] : down ? [0, 40, 25] : [0, 21, 15];
    const blocked = occluded(this.city, fx + off[0], off[1], fz + off[2], fx, 1.5, fz) || occluded(this.city, fx + off[0], off[1], fz + off[2], fx, 1.5, fz + 3);
    this.topK = Math.max(0, Math.min(1, (this.topK || 0) + (blocked ? dt * 3 : -dt * 1.2)));
    off = off.map((v, k) => v + ([0, this.car ? 46 : 36, 4][k] - v) * this.topK).map((v) => v * pzk);
    const cp = { x: fx + off[0], y: off[1], z: fz + off[2] };
    this.camPos.lerp(new THREE.Vector3(cp.x, cp.y, cp.z), 1 - Math.exp(-dt * 5));
    this.camLook.lerp(new THREE.Vector3(fx, 1, fz), 1 - Math.exp(-dt * 6));
    w.camera.position.copy(this.camPos); w.camera.lookAt(this.camLook);
    this.focus = focus;
    if (S) { A.music(this.stuckUntil > t || (S.me?.heat || 0) >= 3 ? 'tension' : 'game'); A.setIntensity((S.me?.heat || 0) / 5); }
    if (t < 0) { const c = Math.ceil(-t); if (c !== this.lastCount && c <= 3) A.play('count'); this.lastCount = c; } else if (this.lastCount != null && this.lastCount > 0) { A.play('go'); this.lastCount = 0; }
    this.labels(t, chars, tq);
    w.frame(t, dt, focus, 80);
    this.updateHud(t);
  }
  control(dt, t) {
    const K = this.keys, up = K.has('KeyW') || K.has('KeyZ') || K.has('ArrowUp'), dn = K.has('KeyS') || K.has('ArrowDown');
    const lf = K.has('KeyA') || K.has('KeyQ') || K.has('ArrowLeft'), rt = K.has('KeyD') || K.has('ArrowRight');
    this.running = K.has('ShiftLeft') || K.has('ShiftRight');
    this.moving = false;
    const S = this.snap, cd = S?.me?.cd || {}, stuck = this.stuckUntil > t;
    if (this.mode === 'car' && this.car) {
      const inp = { throttle: (up ? 1 : 0) - (dn ? 1 : 0), steer: (lf ? 1 : 0) - (rt ? 1 : 0) };
      if (!isWater(this.city, this.car.x, this.car.z)) stepCar(this.car, inp, dt, this.city);
      A.setEngine(true, this.car.speed);
      this.x = this.car.x; this.z = this.car.z; this.yaw = this.car.yaw;
    } else {
      A.setEngine(false);
      const fw = (up ? 1 : 0) - (dn ? 1 : 0), st = (rt ? 1 : 0) - (lf ? 1 : 0), h = this.camH;
      let dx = Math.cos(h) * fw + Math.sin(h) * st, dz = -Math.sin(h) * fw + Math.cos(h) * st;
      if (this.mode === 'bus' && this.bus != null) { const q = busPos(this.city.buses[this.bus], t); this.x = q.x; this.z = q.z; dx = dz = 0; }
      if (this.mode === 'wc') dx = dz = 0;
      if ((dx || dz) && !stuck) {
        const l = Math.hypot(dx, dz); dx /= l; dz /= l;
        const sp = this.running ? CFG.RUN : CFG.WALK, nx = this.x + dx * sp * dt, nz = this.z + dz * sp * dt;
        if (!walkBlocked(this.city, nx, nz)) { this.x = nx; this.z = nz; }
        else if (!walkBlocked(this.city, nx, this.z)) this.x = nx;
        else if (!walkBlocked(this.city, this.x, nz)) this.z = nz;
        this.yaw = angLerp(this.yaw, Math.atan2(-dz, dx), Math.min(1, dt * 12)); this.moving = true; this.ges = null;
      }
    }
    if (t - this.lastSend > 1 / 15) {
      this.lastSend = t;
      this.send({ type: 'state', x: this.x, z: this.z, yaw: this.yaw, running: this.running && this.moving, g: this.mode === 'foot' ? this.ges : null, car: this.car ? { x: this.car.x, z: this.car.z, yaw: this.car.yaw, speed: this.car.speed } : null });
    }
    // une seule touche (E) : l'action principale dépend de ce qu'il y a devant soi
    this.main = null; this.aim = null;
    if (this.mode === 'car' && this.car) { this.main = { a: 'exit', label: 'Descendre (ou sauter si tu roules vite)', sub: this.cop ? '' : 'Fonce sur la cible pour l’écraser' }; return; }
    if (!S) return;
    if (this.mode === 'bus' && this.bus != null) { const q = busPos(this.city.buses[this.bus], t); this.main = q.stopX != null ? { a: 'busout', label: 'Descendre du bus', sub: `Le bus repart dans ${Math.ceil(q.leave)} s` } : { a: 'busout', label: 'Dans le bus…', sub: 'Attends le prochain arrêt', off: true }; return; }
    if (this.mode === 'wc') { this.main = { a: 'wcout', label: 'Sortir des toilettes', sub: `Sortie forcée dans ${Math.max(0, Math.ceil(this.wcUntil - t))} s` }; return; }
    const tq = this.targetPos(t), range = (this.cop ? MODE.ARREST_RANGE : MODE.KILL_RANGE) + 1;
    // on vise la personne devant soi (la plus proche dans l'axe du regard)
    let v = null, vs = 1e9; const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    const consider = (x, z, o) => { const d = Math.hypot(x - this.x, z - this.z); if (d > range) return; const dot = d < 0.3 ? 1 : ((x - this.x) * fx + (z - this.z) * fz) / d; if (dot < -0.2) return; const sc = d * (2.2 - dot) - (o.target && this.cop ? 0.4 : 0); if (sc < vs) { vs = sc; v = { x, z, ...o }; } };
    if (tq) consider(tq.x, tq.z, { target: true });
    for (const c of this.world.charPos) if (c.kind === 'npc' || c.kind === 'aid') { if (tq && c.kind === 'npc' && c.id === this.contract.target) continue; consider(c.x, c.z, { target: false, decoy: typeof c.id === 'string' }); }
    this.aim = v;
    if (v && v.decoy) v.target = true; // un leurre ressemble à la cible
    // le décor : prendre le bus à un arrêt, entrer dans les toilettes ou ouvrir la porte
    const occ = new Set(S.wc || []);
    const wc = this.city.toilets.find((w) => Math.hypot(w.dx - this.x, w.dz - this.z) < 2.2);
    const stop = this.city.stops.find((st) => Math.hypot(st.x - this.x, st.z - this.z) < 3.5);
    let deco = null;
    if (wc) deco = occ.has(wc.id) || wcNpcBusy(wc, t) ? { a: 'wcopen', id: wc.id, label: 'Ouvrir la porte', sub: 'OCCUPÉ… mais par qui ?' } : { a: 'wc', id: wc.id, label: 'Se cacher dans les toilettes', sub: 'Personne ne te voit, mais on peut ouvrir la porte' };
    else if (stop) { const here = this.city.buses.some((b) => { const q = busPos(b, t); return q.stopX === stop.x && q.side === stop.side && q.leave > 0.3; }); deco = here ? { a: 'bus', label: 'Monter dans le bus', sub: 'Il t’emmène à l’arrêt suivant, à l’abri des regards' } : { a: 'bus', label: 'Arrêt de bus', sub: 'Attends que le bus arrive', off: true }; }
    if (deco && !(v && v.target && !this.cop)) { this.main = deco; this.aim = null; return; }
    if (v && this.cop) this.main = { a: 'arrest', label: v.target ? 'C’est la cible ! (ne l’arrête pas)' : cd.arrest > 0 ? `Menottes indisponibles (${Math.ceil(cd.arrest)} s)` : 'Arrêter', sub: `Voyou : tu lui prends la moitié de ses points · innocent : menottes bloquées ${MODE.MISS_LOCK} s`, off: v.target || cd.arrest > 0 };
    else if (v) {
      const water = (() => { for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; for (const d of [MODE.PUSH_WATER * 0.5, MODE.PUSH_WATER]) if (isWater(this.city, v.x + Math.cos(a) * d, v.z + Math.sin(a) * d)) return true; } return false; })();
      const road = !water && (() => { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; for (const d of [2.2, 3.4]) { const X = v.x + Math.cos(a) * d, Z = v.z + Math.sin(a) * d; if (!carBlocked(this.city, X, Z) && !isWater(this.city, X, Z)) return true; } } return false; })();
      const meth = S.me?.item === 'bombe' ? 'bombe' : water ? 'pousser' : road ? 'ecraser' : 'couteau', m = MODE.KILL[meth], fav = this.contract?.method === meth;
      const lbl = { bombe: 'Coller la bombe', pousser: 'Pousser à l’eau', ecraser: 'Pousser sur la route', couteau: 'Poignarder' }[meth];
      this.main = { a: 'kill', label: lbl, sub: `Cible : ${m.pts * (fav ? MODE.FAVORED_MULT : 1)} pts${meth === 'couteau' ? ` (×${MODE.STEALTH_MULT} si personne ne voit)` : ''}${meth === 'bombe' ? ` · BOUM dans ${MODE.STICKY} s` : ''} · innocent : 0`, off: meth !== 'bombe' && cd[meth] > 0 };
    } else {
      this.holdE = null;
      const car = S.cars.filter((c) => c[5] === 0 && c[6] < 0 && !c[8]).map((c) => ({ c, d: Math.hypot(c[1] - this.x, c[2] - this.z) })).filter((o) => o.d < CFG.ENTER_CAR_RANGE).sort((a, b) => a.d - b.d)[0];
      if (car && false) this.main = { a: 'enter', carId: car.c[0], label: 'Prendre la voiture', sub: this.cop ? '' : 'Pour écraser la cible (' + MODE.KILL.ecraser.pts + ' pts)' };
    }
  }
  labels(t, chars, tq) {
    const L = [], S = this.snap;
    if (!(this.downUntil > 0 && this.downUntil > t)) { if (this.mode === 'foot') L.push({ x: this.x, y: 4.4, z: this.z, text: this.cop ? 'Toi · police' : 'Toi', bg: this.cop ? '#3A86FF' : '#FFD23F', fg: this.cop ? '#fff' : undefined }); else if (this.car) L.push({ x: this.car.x, y: 4.2, z: this.car.z, text: 'Toi', bg: '#FFD23F' }); else L.push({ x: this.x, y: 5.2, z: this.z, text: this.mode === 'bus' ? 'Toi (dans le bus)' : 'Toi (aux toilettes)', bg: '#FFD23F' }); }
    // la cible, et ses sosies : même panneau pour tout le monde
    if (tq && this.cop) { const d = Math.hypot(tq.x - this.x, tq.z - this.z); L.push({ x: tq.x, y: 8.4 + Math.sin(t * 5) * 0.3, z: tq.z, text: d < 30 ? 'CIBLE' : 'CIBLE · ' + Math.round(d) + ' m', bg: '#FF5A5F', fg: '#FFFFFF', big: true, target: true }); }
    for (const c of chars) if (c.decoy) L.push({ x: c.x, y: 8.4 + Math.sin(t * 5) * 0.3, z: c.z, text: this.cop ? 'LEURRE' : 'CIBLE', bg: this.cop ? '#3A86FF' : '#FF5A5F', fg: '#FFFFFF', big: !this.cop, target: !this.cop });
    // bombes collées : sur un passant ou sur un joueur
    for (const [ty, id, left] of S?.bombs || []) {
      const q = ty === 1 ? (this.dead.has(id) ? null : npcPos(this.city.people[id], t)) : id === this.me?.aid ? { x: this.x, z: this.z } : chars.find((c) => c.aid === id);
      if (!q || Math.hypot(q.x - this.x, q.z - this.z) > 70) continue;
      L.push({ x: q.x, y: 6.6, z: q.z, text: 'BIP · ' + Math.ceil(left), bg: '#FF5A5F', fg: '#fff', big: left < 3 });
      const k = Math.ceil(left * (left < 3 ? 2 : 1)); if (this.bombBeep.get(ty + ':' + id) !== k) { this.bombBeep.set(ty + ':' + id, k); A.play('beep', q.x, q.z, 0.7); }
    }
    if (this.cop && S?.marks) { const set = new Set(S.marks); for (const c of chars) if (set.has(c.aid)) L.push({ x: c.x, y: 5.4, z: c.z, text: 'SUSPECT', bg: '#3A86FF', fg: '#fff' }); }
    if (this.aim && this.main && !this.main.off) { const k = this.holdE?.k || 0, n = Math.round(k * 5); L.push({ x: this.aim.x, y: 5.3, z: this.aim.z, text: k > 0 ? '▰'.repeat(n) + '▱'.repeat(5 - n) : 'E', bg: k > 0 ? '#2FE08C' : '#FF7A1A', fg: '#fff', big: true }); }
    if (S?.me?.item && !(this.downUntil > 0 && this.downUntil > t)) L.push({ x: this.x, y: 5.6, z: this.z, text: { bombe: '💣', fumi: '💨', tenue: '👔' }[S.me.item], bg: '#FFF6E6' });
    this.wit = this.wit.filter((w) => w.until > t);
    for (const w of this.wit) { if (this.dead.has(w.id)) continue; const q = npcPos(this.city.people[w.id], t); if (Math.hypot(q.x - this.x, q.z - this.z) < 60) L.push({ x: q.x, y: 4.6, z: q.z, text: '!', bg: '#FFD23F' }); }
    this.pops = this.pops.filter((p) => p.until > t);
    for (const p of this.pops) L.push({ x: p.x, y: 6 + (t - p.t0) * (p.comic ? 2.5 : 1.2), z: p.z, text: p.text, bg: p.bg || (p.bad ? '#FF5A5F' : '#3DDC97'), big: p.big, comic: p.comic });
    this.world.setLabels(L);
  }

  // ---------- HUD : une info = un endroit, le détail dans l'écran Tab ----------
  buildHud() {
    this.hud.innerHTML = `
      <div class="pill tl2" id="h-me"></div>
      <div class="tc2" id="h-timer"></div><div class="compass" id="h-dir" hidden><div class="cmp-a">▲</div><div class="cmp-t"></div></div>
      <div class="goal" id="h-goal"></div><div class="prompt2" id="h-prompt"></div>
      <div class="feed2" id="h-feed"></div>
      <div class="banner" id="h-banner" hidden></div>
      <div class="rank2" id="h-rank"></div>
      <div class="count" id="h-count" hidden></div>
      <div class="keybar" id="h-keys"></div><div class="scenes" id="h-scenes"></div><button class="help-btn2" id="h-helpbtn" title="Infos et commandes">Tab · infos</button>
      <div class="help-ov" id="h-helpov" hidden></div>`;
    document.getElementById('h-helpbtn').onclick = () => this.toggleHelp();
    document.getElementById('h-helpov').onclick = () => this.toggleHelp(false);
  }
  updateHud(t) {
    const S = this.snap, $ = (id) => document.getElementById(id), set = (id, html) => { const e = $(id); if (e && e.__h !== html) { e.innerHTML = html; e.__h = html; } };
    const cnt = $('h-count');
    if (t < 0) { cnt.hidden = false; set('h-count', `<div class="big">${Math.ceil(-t)}</div><div class="amb">${esc(ambianceText(this.city))}</div><div>${this.cop ? 'Tu es POLICIER INFILTRÉ : protège la cible, arrête les Voyous' : 'Tu es VOYOU : tue la CIBLE avant les autres'}</div>`); }
    else cnt.hidden = true;
    if (!S) return;
    const dir = $('h-dir'), tq2 = this.targetPos(t);
    if (dir) { dir.hidden = !tq2 || (this.downUntil > 0 && this.downUntil > t); if (tq2) { const px = this.car ? this.car.x : this.x, pz = this.car ? this.car.z : this.z, a = Math.atan2(-(tq2.z - pz), tq2.x - px) - this.camH, d = Math.hypot(tq2.x - px, tq2.z - pz);
      const inZone = !this.cop && d < ZONE, tr = this.contract?.traits?.join(' · ') || '';
      dir.querySelector('.cmp-a').style.transform = inZone ? '' : `rotate(${-a}rad)`; dir.querySelector('.cmp-a').textContent = inZone ? '?' : '▲';
      dir.querySelector('.cmp-t').innerHTML = this.cop ? 'CIBLE À PROTÉGER · ' + Math.round(d) + ' m' : inZone ? `<b>LA CIBLE EST DANS LA ZONE</b><span class="cmp-c">${esc(tr)}</span>` : `CIBLE · ${Math.round(d)} m<span class="cmp-c">${esc(tr)}</span>`;
      dir.classList.toggle('near', inZone); } }
    set('h-timer', `<div class="clock ${S.left < 60 ? 'red' : ''}">${fmt(S.left)}</div>`);
    const me = S.me || { score: 0, heat: 0 }, rank = S.scores.findIndex((s) => s[0] === this.myName) + 1 || S.scores.length;
    set('h-me', `<span class="tag ${this.cop ? 'blue' : 'red'}">${this.cop ? 'POLICE' : 'VOYOU'}</span> <b class="num">${me.score}</b> pts <span class="sep">·</span> <b>${rank}<sup>e</sup></b>/${S.scores.length}`);
    const down = (this.downUntil > 0 && this.downUntil > t), c = this.contract;
    if (down) set('h-goal', `<span class="g-t redl">HORS JEU</span><span>Retour en ville dans <b>${Math.ceil(this.downUntil - t)} s</b></span>`);
    else if (!c) set('h-goal', `<span class="mut">Prochaine cible dans ${Math.max(0, Math.ceil(S.nextTargetIn || 0))} s…</span>`);
    else if (this.cop) set('h-goal', `<span class="g-t blue">PROTÈGE LA CIBLE</span><span>Arrête ceux qui l’approchent</span>`);
    else set('h-goal', `<span class="g-t">BONUS ×${c.mult}</span><span>${esc(METH[c.method] || c.label)}</span>`);
    // en bas : la touche E (une seule pour agir) et les outils avec leur recharge
    const a = this.main, cd = me.cd || {};
    const IT = { bombe: ['F', 'Bombe'], fumi: ['F', 'Fumigène'], tenue: ['F', 'Déguisement'] }[me.item];
    const itemChip = false && IT && this.mode === 'foot' && !down ? `<span class="chip2 item"><kbd>${IT[0]}</kbd>${esc(IT[1])}</span>` : '';
    const chips = itemChip + (this.mode === 'foot' && !down ? TOOLS[this.role].map((x) => `<span class="chip2 ${cd[x.tool] > 0 ? 'off' : ''}"><kbd>${x.key}</kbd>${esc(x.label)}${cd[x.tool] > 0 ? ' ' + Math.ceil(cd[x.tool]) + ' s' : ''}</span>`).join('') : '');
    const stuck = this.stuckUntil > t ? `<div class="act off"><span class="key">!</span><div><b>Bloqué ${Math.ceil(this.stuckUntil - t)} s</b>${this.cop ? '' : (me.item === 'fumi' ? '<div class="small">F : fumigène pour te libérer</div>' : '')}</div></div>` : '';
    set('h-prompt', down ? '' : (stuck || (a ? `<div class="act ${a.off ? 'off' : ''}"><span class="key">${a.a === 'exit' ? 'E' : 'E'}</span><div><b>${esc(a.label)}</b>${a.sub ? `<div class="small">${esc(a.sub)}</div>` : ''}</div></div>` : '')) + (chips ? `<div class="chips">${chips}</div>` : ''));
    { const it = me.item, has = (x) => (x ? '' : ' off');
      set('h-keys', this.cop ? `<span class="${(me.cd || {}).arrest > 0 ? 'off' : ''}"><kbd>E</kbd>Arrêter</span><span><kbd>R</kbd>Faire le passant</span><span><kbd>Maj</kbd>Courir</span>`
        : `<span><kbd>E</kbd>Agir</span><span class="${has(it && it !== 'bombe')}"><kbd>F</kbd>${it === 'fumi' ? 'Fumigène' : it === 'tenue' ? 'Déguisement' : 'Objet'}</span>${it === 'bombe' ? '<span><kbd>E</kbd>Bombe prête</span>' : ''}<span><kbd>R</kbd>Faire le passant</span><span><kbd>Maj</kbd>Courir</span>`); }
    if (this.cop) set('h-scenes', (this.scenes || []).map((c) => `<div class="scn"><img src="${c.img}"><div class="scn-t"><b>${c.found ? 'Corps découvert' : 'Meurtre'}</b> · il y a ${Math.round(t - c.t)} s<br>${c.found ? 'Personne n’a rien vu' : c.w ? `${c.w} témoin${c.w > 1 ? 's' : ''}` : 'Aucun témoin'}</div></div>`).join('') || '<div class="scn empty">Les photos des scènes de crime arriveront ici</div>');
    const sc = S.scores, myName = this.myName, top = sc.slice(0, 3), mineI = sc.findIndex((x) => x[0] === myName);
    const rows = top.map((x, i) => [i, x]); if (mineI > 2) rows.push([mineI, sc[mineI]]);
    set('h-rank', rows.map(([i, x]) => `<div class="r2 ${x[2] ? 'out' : ''} ${x[0] === myName ? 'me' : ''}"><span>${i + 1}. ${esc(x[0])}</span><b>${x[1]}</b></div>`).join(''));
    const nowMs = performance.now(), fresh = this.feedItems.filter((f) => nowMs - f.t < 4500).slice(-2);
    set('h-feed', fresh.map((f) => `<div class="fi2 ${f.kind || ''}">${esc(f.text)}</div>`).join(''));
    const b = $('h-banner');
    if (this.banner && this.banner.until > performance.now()) { b.hidden = false; b.className = 'banner ' + this.banner.kind; if (b.__t !== this.banner.text) { b.textContent = this.banner.text; b.__t = this.banner.text; } } else b.hidden = true;
    const ov = $('h-helpov'); if (ov && !ov.hidden && nowMs - (this.helpT || 0) > 500) { this.helpT = nowMs; set('h-helpov', this.helpHtml()); }
  }
  destroy() { this.stopKillCam(); this.world.setArrow(null); A.setEngine(false); A.stopAmbiance(); A.setListener(null); this.ended = true; cancelAnimationFrame(this.raf); this.unbind(); this.hud.innerHTML = ''; this.world.setLabels([]); this.world.setProps({}, false); }
}
