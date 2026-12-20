// Une partie côté client : contrôles et HUD du Voyou, du Chasseur et des indics.
import * as THREE from 'three';
import { CFG, actAt, ACT_NAMES } from '/shared/config.js';
import * as A from './audio.js';
import * as V from './voice.js';
import { occluded, clearOrbit } from '/shared/city.js';
import { lights } from '/shared/city.js';
import { generateCity, npcPos, walkBlocked, stepCar, traitText, traitKey, isWater, ambianceText } from '/shared/city.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const lerp = (a, b, k) => a + (b - a) * k;
const angLerp = (a, b, k) => { const d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * k; };
const npcDistrictKey = (city, n) => { const i = Math.max(0, Math.min(city.N - 1, Math.round(n.x0 / CFG.S))), j = Math.max(0, Math.min(city.N - 1, Math.round(n.z0 / CFG.S))); return city.land[i + ',' + j] === 'parc' ? 'parc' : city.type[i][j]; };
// onomatopées cartoon par méthode
const SFX = { couteau: ['PAF !', 'SHLAK !', 'TCHAK !'], ecraser: ['SPLAT !', 'POUET !', 'CRÊPE !'], pousser: ['PLOUF !', 'SPLASH !'], plongeon: ['PLOUF !', 'GLOU GLOU !'], bombe: ['BOUM !', 'KABOUM !'], incendie: ['FLAMBÉ !', 'BARBECUE !'] };
const sfx = (k) => { const l = SFX[k] || ['PAF !']; return l[Math.floor(Math.random() * l.length)]; };
const KEYS = ['E', 'F', 'R', 'C'], CODES = ['KeyE', 'KeyF', 'KeyR', 'KeyC'];
const CD_LABEL = { couteau: 'Couteau', pousser: 'Pousser', kidnap: 'Kidnapping', bombe: 'Bombe', incendie: 'Incendie', ecraser: 'Écraser' };

export class Play {
  constructor(world, start, send, hud) {
    this.world = world; this.send = send; this.hud = hud;
    this.city = generateCity(start.seed, { N: start.N }); world.build(this.city);
    this.news = []; this.hidden = null; this.myName = start.you;
    if (start.panicAt != null) this.city.warp.at = start.panicAt;
    this.role = start.role; this.practice = start.practice; this.duration = start.duration;
    this.looks = new Map(start.looks.map((l) => [l.aid, l.look]));
    this.me = start.me; // { aid, look, x, z } pour un Voyou
    this.x = start.me?.x || 0; this.z = start.me?.z || 0; this.yaw = 0; this.mode = 'foot'; this.carId = null; this.car = null;
    this.offset = start.startIn != null ? -performance.now() / 1000 - start.startIn : 0;
    this.snap = null; this.dead = new Set(); this.contract = null; this.clues = new Map(); this.feedItems = []; this.pops = []; this.wit = [];
    this.remote = new Map(); this.keys = new Set(); this.lastSend = 0; this.jumpAnim = -9; this.lidOpen = new Map();
    this.cpPassed = new Set(); this.cpHold = 0;
    const W = this.city.waterX, H2 = this.city.N * CFG.S / 2;
    this.camPos = new THREE.Vector3(W / 2, 300, H2 + 60); this.camLook = new THREE.Vector3(W / 2, 0, H2);
    this.hc = { x: W / 2, z: H2, h: 330 * this.city.N / 8 }; this.tool = 'select'; this.sel = null; this.reveal = null; this.banner = null;
    this.ended = false;
    this.buildHud();
    this.bind();
    // son : la caméra écoute, les bruits lointains sont plus faibles et placés à gauche ou à droite
    const v = new THREE.Vector3();
    A.setListener(() => ({ x: this.focus?.x ?? this.x, z: this.focus?.z ?? this.z, range: this.role === 'voyou' ? 140 : 90 + this.hc.h * 0.6, pan: (x, z) => { v.set(x, 1, z).project(world.camera); return Math.max(-1, Math.min(1, v.x)); } }));
    A.setAmbiance(this.city.ambiance); A.music('game');
    this.lastCount = null; this.bombBeep = new Map();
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
      (this.buf = this.buf || []).push({ t: m.t, chars: m.chars, cars: m.cars }); while (this.buf.length && m.t - this.buf[0].t > 8) this.buf.shift();
      if (m.vol) V.setVolumes(m.vol);
      if (m.me) this.hidden = m.me.hidden;
      for (const c of m.chars) {
        let r = this.remote.get(c[0]);
        if (!r) { r = { x: c[1], z: c[2], yaw: c[3], px: c[1], pz: c[2] }; this.remote.set(c[0], r); }
        r.tx = c[1]; r.tz = c[2]; r.tyaw = c[3]; r.carId = c[4]; r.running = !!c[5]; r.ges = c[6] || null; r.seen = performance.now();
      }
      return;
    }
    if (m.type === 'you') {
      this.mode = m.mode;
      if (m.mode === 'car') { this.carId = m.carId; this.car = { ...m.car }; this.cpPassed.clear(); }
      else { this.carId = null; this.car = null; this.x = m.x; this.z = m.z; if (m.jump || m.kicked || m.blown) this.jumpAnim = this.t; if (m.drowned) this.flash('Noyé ! Il fallait sauter avant l’eau', 'bad'); }
      if (m.hidden === true || m.hidden === false) A.play('door');
      if (m.hidden === true) { this.hidden = { house: m.house, for: 0, risk: 0 }; this.flash('Caché ! Le propriétaire peut rentrer à tout moment…', 'info'); }
      if (m.hidden === false) this.hidden = null;
      if (m.kicked) { this.pops.push({ x: this.x, z: this.z, text: 'DEHORS !', until: this.t + 2, t0: this.t, bg: '#FF5A5F', big: true, comic: true }); }
      if (m.blown) this.flash('BOUM ! Ta voiture était piégée', 'bad');
      return;
    }
    if (m.type === 'contract') {
      this.contract = m.contract;
      if (m.contract) { if (m.contract.rivals || m.contract.bonus) this.flash(m.contract.rivals ? 'COURSE ! Un autre Voyou vise la même cible' : 'Nouveau contrat · bonus ×' + m.contract.bonus, 'info'); else this.addFeed('Nouveau contrat : suis le panneau CIBLE'); A.play('event'); }
      return;
    }
    if (m.type === 'role') {
      this.role = m.role; this.mode = 'foot'; this.hidden = null; this.car = null; this.carId = null; A.setEngine(false); this.world.setArrow(null);
      this.respawnAt = m.respawnIn ? this.t + m.respawnIn : null;
      if (m.role !== 'voyou') { this.hc = { x: this.x || this.hc.x, z: this.z || this.hc.z, h: m.role === 'chasseur' ? 260 : 140 }; this.tool = 'select'; }
      this.buildHud();
      if (m.cam) this.startKillCam(m.cam);
      if (m.respawn) { this.flash('De retour en ville ! (avec la moitié de tes points)', 'info'); A.play('fanfare'); }
      else this.flash(m.role === 'chasseur' ? (m.killed ? 'Éliminé ! Tu rejoins la police : attrape les autres' : 'Arrêté ! Tu rejoins la police : à toi d’attraper les autres') : 'Éliminé par un autre Voyou ! Retour en jeu dans ' + m.respawnIn + ' s', 'bad');
      if (m.killed) A.play('trombone'); return;
    }
    if (m.type === 'clue') { const l = this.clues.get(m.cid) || []; l.push(m.item); this.clues.set(m.cid, l); A.play('news'); const el = document.getElementById('h-clues'); if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } return; }
    if (m.type === 'clueDone') { this.clues.delete(m.cid); return; }
    if (m.type === 'news' && m.tv) this.showTV(m.tv, m.text);
    if (m.type === 'news') { if (!m.tv) this.addFeed(m.text, 'news'); return; }
    if (m.type !== 'ev') return;
    const w = this.world;
    switch (m.kind) {
      case 'feed': this.addFeed(m.text); break;
      case 'poop': A.play('splat', m.x, m.z, 0.5); w.poop(m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: 'SPLOTCH !', until: this.t + 1.5, t0: this.t, bg: '#F4F1E8', big: true, comic: true }); break;
      case 'answer': this.pops.push({ x: m.x, z: m.z, text: m.good ? 'Il a vu quelque chose !' : 'Rien vu…', until: this.t + 3, t0: this.t, bg: m.good ? '#3DDC97' : '#F4F1E8', big: true }); this.addFeed(m.text, m.good ? 'clue' : ''); if (m.good) this.flash(m.text, 'info'); A.play(m.good ? 'coin' : 'click'); break;
      case 'bino': w.addRing(m.x, m.z, m.r, '#3DDC97', CFG.BINO_TIME, 0.08); this.addFeed(m.n ? `Jumelles : ${m.n} personne${m.n > 1 ? 's' : ''} presse${m.n > 1 ? 'nt' : ''} le pas` : 'Jumelles : rien de suspect', 'clue'); break;
      case 'mark': (this.marks = this.marks || []).push({ kind: m.mk, id: m.id, until: this.t + m.until }); this.addFeed(m.text, 'clue'); A.play('news'); break;
      case 'act': this.flash(m.name + (m.text ? ' — ' + m.text : ''), m.act === 4 ? 'bad' : 'info'); this.addFeed(m.text || m.name, 'clue'); A.play(m.act === 4 ? 'sting' : 'fanfare');
        this.hud.classList.toggle('panic', m.act === 4); break;
      case 'pkill': A.play({ couteau: 'paf', ecraser: 'splat', pousser: 'plouf', bombe: 'boom' }[m.method] || 'paf', m.x, m.z); w.poof(m.x, m.z); setTimeout(() => { w.ghost(m.x, m.z); A.play('ghost', m.x, m.z); }, 400);
        this.pops.push({ x: m.x, z: m.z, text: 'RÈGLEMENT DE COMPTES !', until: this.t + 2.5, t0: this.t, bg: '#9B5DE5', big: true, comic: true }); this.addFeed(m.text, 'alert'); this.remote.delete(m.aid); break;
      case 'rival': this.flash(m.text, 'info'); A.play('sting'); break;
      case 'tooLate': this.flash(m.rival ? 'TROP TARD !' : m.text, 'bad'); this.addFeed(m.text); A.play('scratch'); setTimeout(() => A.play('toolate'), 350);
        if (m.rival) this.pops.push({ x: m.x, z: m.z, text: 'TROP TARD !', until: this.t + 2.5, t0: this.t, bg: '#FF5A5F', big: true, comic: true }); break;
      case 'sound': A.play(m.s, m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: m.s === 'horn' ? 'POUET POUET !' : 'FIIIUUU !', until: this.t + 1.2, t0: this.t, bg: '#F4F1E8', big: true, comic: true }); break;
      case 'points': if (m.big && m.pts > 0) { this.punch = 1; this.world.shake = Math.max(this.world.shake, 0.35); }
        A.play(m.pts > 0 ? (m.big ? 'bigcoin' : 'coin') : m.pts < 0 ? 'bad' : 'click'); this.pops.push({ x: m.x, z: m.z, text: (m.pts > 0 ? '+' + m.pts + ' · ' : m.pts < 0 ? m.pts + ' · ' : '') + m.label, until: this.t + 2.6, t0: this.t, big: m.big, bad: m.pts < 0 });
        this.addFeed((m.pts ? (m.pts > 0 ? '+' : '') + m.pts + ' · ' : '') + m.label + (m.witnesses ? ` (${m.witnesses} témoin${m.witnesses > 1 ? 's' : ''})` : '')); break;
      case 'kill': {
        this.dead.add(m.npc); w.kill(m.npc, m.method, m.x, m.z); (this.deathT = this.deathT || new Map()).set(m.npc, this.t);
        const snd = { couteau: 'paf', ecraser: 'splat', pousser: 'plouf', plongeon: 'plouf', incendie: 'whoosh' }[m.method];
        if (snd) setTimeout(() => A.play(snd, m.x, m.z), m.method === 'pousser' ? 600 : 0);
        if (m.method !== 'plongeon' && m.method !== 'incendie') setTimeout(() => A.play('ghost', m.x, m.z, 0.8), 1500);
        const near = this.role !== 'voyou' || Math.hypot(m.x - this.x, m.z - this.z) < 90;
        if (near) this.pops.push({ x: m.x, z: m.z, text: sfx(m.method), until: this.t + 1.6, t0: this.t, bg: m.method === 'bombe' ? '#FF9F1C' : '#FFD23F', big: true, comic: true });
        break;
      }
      case 'boom': A.play('boom', m.x, m.z, 1.2); w.explosion(m.x, m.z); if (this.role !== 'voyou' || Math.hypot(m.x - this.x, m.z - this.z) < 120) this.pops.push({ x: m.x, z: m.z, text: sfx('bombe'), until: this.t + 2, t0: this.t, bg: '#FF9F1C', big: true, comic: true }); break;
      case 'fire': A.play('whoosh', m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: 'FWOOSH !', until: this.t + 1.6, t0: this.t, bg: '#FF9F1C', big: true, comic: true }); break;
      case 'wreck': w.smoke(m.x, m.z, 5); break;
      case 'splash': w.splash(m.x, m.z); break;
      case 'kidnap': A.play('door', this.snap?.cars[m.carId]?.[1], this.snap?.cars[m.carId]?.[2]); this.dead.add(m.npc); this.lidOpen.set(m.carId, this.t + 1.2); break;
      case 'alarm': A.play('alarm', m.x, m.z, 1.2); w.alarm(m.x, m.z); this.pops.push({ x: m.x, z: m.z, text: 'DRIIIING !', until: this.t + 2.2, t0: this.t, bg: '#FF5A5F', big: true, comic: true }); break;
      case 'cooldown': this.flash(`${CD_LABEL[m.a] || 'Action'} : encore ${Math.ceil(m.left)} s`, 'info'); break;
      case 'cityEvent': A.play('event'); this.addFeed('En ville : ' + m.label, 'clue'); break;
      case 'rescue': this.dead.delete(m.npc); break;
      case 'witness': for (const id of m.ids) this.wit.push({ id, until: this.t + 3 }); w.hop(m.ids); A.play('gasp'); break;
      case 'alert': {
        const col = m.indic ? '#FFD23F' : m.exact ? '#FF3B3B' : '#FF5A5F';
        w.addRing(m.x, m.z, m.r, col, m.exact ? 8 : 14, m.exact ? 0.35 : 0.14);
        this.pops.push({ x: m.x, z: m.z - m.r, text: m.label, until: this.t + 6, t0: this.t, bg: col });
        this.addFeed('Alerte : ' + m.label, 'alert'); break;
      }
      case 'denounce':
        A.play('sting');
        if (this.role === 'chasseur') {
          w.addRing(m.x, m.z, m.r, '#FF3B3B', 12, 0.28);
          this.pops.push({ x: m.x, z: m.z - m.r, text: 'Dénoncé ici · ' + m.trait, until: this.t + 12, t0: this.t, bg: '#FF5A5F', big: true });
          this.addFeed(m.text, 'clue'); this.flash(m.text, 'info');
        }
        else this.flash(m.text, m.me ? 'bad' : 'info');
        break;
      case 'arrest': A.play('siren'); this.flash(m.text, 'bad'); this.addFeed(m.text); if (this.sel && this.sel.id === m.aid) this.sel = null; break;
      case 'bavure': A.play('trombone'); this.flash(m.text, 'bad'); this.addFeed(m.text); this.sel = null; break;
    }
  }
  // flash info télé : la scène du crime filmée en direct dans un coin de l'écran
  showTV(tv, text) {
    const el = document.getElementById('h-tv'); if (!el) return;
    el.hidden = false; this.hud.classList.add('tv-on');
    el.querySelector('.tv-cap span').textContent = text;
    const scr = el.querySelector('.tv-screen'); scr.classList.remove('static'); void scr.offsetWidth; scr.classList.add('static');
    this.world.startTV(tv.x, tv.z, tv.kind, scr);
    clearTimeout(this.tvTimer); this.tvTimer = setTimeout(() => { el.hidden = true; this.hud.classList.remove('tv-on'); this.world.stopTV(); }, 9000);
  }
  addFeed(text, kind) { if (this.banner && this.banner.text === text && this.banner.until > performance.now()) return; this.feedItems.push({ text, kind, t: performance.now() }); if (this.feedItems.length > 6) this.feedItems.shift(); }
  flash(text, kind) { this.banner = { text, kind, until: performance.now() + 2400 }; }

  // ---------- entrées ----------
  bind() {
    const C = this.world.renderer.domElement;
    this.onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.code; if (e.type === 'keydown') { this.keys.add(k); this.keyDown(k); } else this.keys.delete(k);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'F1'].includes(k)) e.preventDefault();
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
  toggleHelp(v) { const el = document.getElementById('h-helpov'); if (!el) return; el.hidden = v === undefined ? !el.hidden : !v; if (!el.hidden) { el.innerHTML = this.helpHtml(); el.__h = el.innerHTML; } }
  helpHtml() {
    const row = (k, t) => `<div class="hk"><span class="keys">${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join('')}</span><span>${t}</span></div>`;
    const voyou = [row('Z Q S D', 'Marcher (ou les flèches)'), row('Maj', 'Courir : rapide mais suspect'), row('E F R C', 'Actions affichées en bas de l’écran (couteau, pousser, kidnapper, voler, bombe, incendie, se cacher, sortir)'),
      row('Espace', 'Sauter de la voiture en marche'), row('H', 'Klaxonner (en voiture) ou siffler (à pied) : tout le monde l’entend'), row('1 2 3', 'Gestes de passant : téléphoner, regarder autour, refaire son lacet (comme la foule)'), row('4', 'Danser (à tes risques et périls)'), row('M', 'Couper / remettre le son'), row('V', 'Micro : les Voyous à moins de 40 m t’entendent'), row('Tab', 'Afficher / cacher cette aide')];
    const chasseur = [row('Glisser', 'Déplacer la vue (ou Z Q S D)'), row('Molette', 'Zoomer'), row('Clic', 'Sélectionner un personnage, puis Arrêter'), row('Barre du bas', 'Caméras et contrôles de police : clique puis pose sur la carte'), row('Interroger', 'Clique sur un passant qui a vu un crime : il donne un signe du coupable'), row('Jumelles', 'Surligne ceux qui pressent le pas dans une zone'), row('M', 'Couper / remettre le son'), row('Tab', 'Afficher / cacher cette aide')];
    const tips = this.role === 'voyou'
      ? ['Ta cible a un panneau rouge « CIBLE » au-dessus de la tête.', 'Tuer un passant qui n’est pas ta cible : 0 point, mais ça fait diversion.', 'Un autre Voyou vise peut-être la même cible… et il peut te tuer aussi.', 'Le plus sage est balancé au Chasseur toutes les 90 s : marque des points !', 'Maison vide = cachette. Plus tu restes, plus le proprio risque de rentrer.']
      : this.role === 'chasseur' ? ['Les cercles rouges sont les alertes des témoins.', 'Les indices réduisent les victimes possibles (marquées en jaune).', 'Le Boss te donne une zone et un signe distinctif toutes les 90 s.', 'Arrêter un innocent bloque tes outils 20 s.']
      : ['Tu es indic : clique « Signaler une zone » pour aider le Chasseur… ou l’envoyer sur une fausse piste.'];
    const S = this.snap, c = this.contract;
    const rank = S ? `<div class="help-s">CLASSEMENT</div>${S.scores.map((x, i) => `<div class="rk ${x[2] ? 'out' : ''}"><span>${i + 1}. ${esc(x[0])}${x[2] ? ' <i>(hors jeu)</i>' : ''}${S.bounty === x[0] ? ' <span class="tag red">PRIME</span>' : ''}</span><b>${x[1]}</b></div>`).join('')}` : '';
    const contract = this.role === 'voyou' && c ? `<div class="help-s">TON CONTRAT</div><div>Cible : ${c.traits.map(esc).join(', ')} · ${esc(c.district)}</div><div>Méthode demandée : <b>${esc(c.methodLabel)} ×${c.mult}</b>${c.bonus ? ` · bonus ×${c.bonus}` : ''}${c.rivals ? ' · <b class="y">un autre Voyou la vise aussi</b>' : ''}</div><div class="mut small">${Object.values(CFG.METHODS).map((x) => x.label + ' ' + x.pts).join(' · ')} · un passant qui n’est pas ta cible : 0</div>` : '';
    const clues = this.role === 'chasseur' && this.clues.size ? `<div class="help-s">ENQUÊTE</div>${[...this.clues.values()].map((l, i) => `<div>Victime ${i + 1} : ${l.map((it) => esc(it.text)).join(' · ')}</div>`).join('')}` : '';
    return `<div class="help-card pan"><div class="help-t">${this.role === 'voyou' ? 'VOYOU' : this.role === 'chasseur' ? 'CHASSEUR' : 'PIGEON INDIC'} · ${esc(ACT_NAMES[actAt(Math.max(0, this.t), this.duration)])}</div><div class="help-cols"><div>${contract}${clues}${rank}</div><div><div class="help-s">COMMANDES</div>${(this.role === 'voyou' ? voyou : chasseur).join('')}</div></div><div class="help-tips">${tips.map((x) => `<div>• ${esc(x)}</div>`).join('')}</div><div class="mut small">Tab ou clic pour fermer</div></div>`;
  }
  keyDown(k) {
    if (this.kc) { this.stopKillCam(); return; }
    if (k === 'Tab' || k === 'F1') { this.toggleHelp(); return; }
    if (k === 'KeyM') { A.setMuted(!A.isMuted()); this.renderMute?.(); }
    if (k === 'KeyV') { V.setMic(!V.voiceOn()).then(() => this.flash(V.voiceOn() ? 'Micro allumé : les Voyous proches t’entendent' : 'Micro coupé', 'info')); }
    if (this.role !== 'voyou' || this.t < 0) return;
    const i = CODES.indexOf(k); if (i >= 0) this.doAct(i);
    if (k === 'KeyH') this.send({ type: 'act', a: 'honk' });
    // gestes de passant : on s'arrête et on fait comme tout le monde
    const G = { Digit1: 'phone', Digit2: 'look', Digit3: 'shoe', Digit4: 'dance' }[k]; if (G && this.mode === 'foot') this.ges = this.ges === G ? null : G;
    if (k === 'Space' && this.mode === 'car') this.send({ type: 'act', a: Math.abs(this.car.speed) > 3 ? 'jump' : 'exit' });
  }
  doAct(i) { const a = this.actions?.[i]; if (a && !a.off) this.send({ type: 'act', a: a.a, carId: a.carId, house: a.house, x: this.x, z: this.z }); }
  click(x, y) {
    const w = this.world;
    if (this.role === 'indic') {
      if (this.tool === 'ping') { const p = w.groundAt(x, y); if (p) { this.send({ type: 'ping', x: p.x, z: p.z }); this.tool = 'poop'; this.renderTools(); } }
      else { const c = w.pick(x, y); if (c) this.send({ type: 'poop', kind: c.kind, id: c.id }); }
      return;
    }
    if (this.tool === 'ask') { const c = w.pick(x, y); if (c && c.kind === 'npc') { this.send({ type: 'ask', id: c.id }); this.tool = 'select'; this.renderTools(); } return; }
    if (this.tool === 'bino') { const p = w.groundAt(x, y); if (p) this.send({ type: 'bino', x: p.x, z: p.z }); this.tool = 'select'; this.renderTools(); return; }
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
  // feu rouge devant la voiture du joueur (dans les 28 m, sur son axe)
  redAhead(t) {
    const c = this.car; if (!c || Math.abs(c.speed) < 2) return false;
    const L = lights(t), fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw), ew = Math.abs(fx) > Math.abs(fz);
    if (ew ? L.ew : L.ns) return false;
    for (let d = 6; d < 28; d += 2) { const x = c.x + fx * d, z = c.z + fz * d, a = Math.round((x + CFG.R / 2) / CFG.S), b = Math.round((z + CFG.R / 2) / CFG.S); if (Math.abs(x - (a * CFG.S - CFG.R / 2)) < CFG.R / 2 && Math.abs(z - (b * CFG.S - CFG.R / 2)) < CFG.R / 2) return true; }
    return false;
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
    // positions des joueurs et des voitures dans le tampon des dernières secondes
    const B = this.buf; let i = 0; while (i < B.length - 2 && B[i + 1].t <= K.kt) i++;
    const a = B[i], b = B[Math.min(i + 1, B.length - 1)], k = b.t > a.t ? Math.max(0, Math.min(1, (K.kt - a.t) / (b.t - a.t))) : 0;
    const bm = new Map(b.chars.map((c) => [c[0], c])), chars = [];
    for (const c of a.chars) { const d = bm.get(c[0]) || c; const look = c[0] === this.me?.aid ? this.me.look : this.looks.get(c[0]); if (!look) continue; chars.push({ aid: c[0], look, x: c[1] + (d[1] - c[1]) * k, z: c[2] + (d[2] - c[2]) * k, yaw: c[3], moving: Math.hypot(d[1] - c[1], d[2] - c[2]) > 0.05, hidden: c[4] >= 0, ges: c[6] || null }); }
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
  update(dt, t) {
    const w = this.world, S = this.snap;
    if (this.kc && this.updateKillCam(dt)) return;
    if (this.role === 'voyou' && t >= 0) this.controlVoyou(dt, t);
    // personnages des autres joueurs
    const chars = [];
    for (const [aid, r] of this.remote) {
      if (performance.now() - r.seen > 600) continue;
      const k = 1 - Math.exp(-dt * 12); r.px = r.x; r.pz = r.z;
      r.x = lerp(r.x, r.tx, k); r.z = lerp(r.z, r.tz, k); r.yaw = angLerp(r.yaw, r.tyaw, k);
      const moving = Math.hypot(r.tx - r.x, r.tz - r.z) > 0.05 || Math.hypot(r.x - r.px, r.z - r.pz) > 0.01;
      if (this.me && aid === this.me.aid) continue;
      chars.push({ aid, look: this.looks.get(aid), x: r.x, z: r.z, yaw: r.yaw, moving, running: r.running, hidden: r.carId >= 0, ges: r.ges });
    }
    if (this.role === 'voyou' && this.me) {
      const jt = t - this.jumpAnim, jumping = jt >= 0 && jt < 0.7;
      chars.push({ aid: this.me.aid, look: this.me.look, x: this.x, z: this.z, yaw: this.yaw, moving: this.moving, running: this.running, hidden: this.mode === 'car' || !!this.hidden, self: true, ges: this.ges,
        y: jumping ? Math.sin(jt / 0.7 * Math.PI) * 2.2 : 0, roll: jumping ? jt / 0.7 * Math.PI * 2 : 0 });
    }
    // voitures
    if (S) {
      const cars = S.cars.map((c) => ({ id: c[0], x: c[1], z: c[2], yaw: c[3], sinkT: c[6], state: c[8], trunkShake: c[7] === 1, lidOpen: (this.lidOpen.get(c[0]) || 0) > t }));
      if (this.car && this.carId != null) { const c = cars[this.carId]; if (c && c.sinkT < 0) { c.x = this.car.x; c.z = this.car.z; c.yaw = this.car.yaw; } }
      for (const c of cars) { const prev = this.carRender?.get(c.id); if (prev && !(this.car && c.id === this.carId)) { c.x = lerp(prev.x, c.x, 0.35); c.z = lerp(prev.z, c.z, 0.35); c.yaw = angLerp(prev.yaw, c.yaw, 0.35); } }
      this.carRender = new Map(cars.map((c) => [c.id, c]));
      w.syncCars(cars, t, this.role === 'voyou' ? (S.bombs || []).filter((b) => b[0] === 0).map((b) => [b[1], b[2]]) : null);
      w.setTools(S.cams, S.cps, this.role !== 'voyou');
      w.setPigeons(S.pigeons || [], t);

    }
    // repères
    let markerFn = null; const highlight = [];
    if (this.role === 'chasseur' || this.role === 'indic') {
      if (this.role === 'chasseur' && this.clues.size) {
        const sets = [...this.clues.values()];
        markerFn = (look, i) => i < this.city.people.length && sets.some((items) => items.every((it) => it.k === 'district' ? npcDistrictKey(this.city, this.city.people[i]) === it.key : traitKey(look, it.k) === it.key));
      }
      const H = S?.hunter;
      const aids = new Set(H?.marks || []);
      for (const c of chars) if (aids.has(c.aid) && !c.hidden) highlight.push({ x: c.x, z: c.z });
      if (this.sel) { const c = this.selPos(); if (c) highlight.push(c); else this.sel = null; }
      this.marks = (this.marks || []).filter((k) => k.until > t);
      if (this.role === 'chasseur') for (const k of this.marks) { const q = k.kind === 'npc' ? (this.dead.has(k.id) ? null : npcPos(this.city.people[k.id], t)) : (() => { const r = this.remote.get(k.id); return r && r.carId < 0 ? r : null; })(); if (q) highlight.push({ x: q.x, z: q.z }); }
    } else if (this.contract && !this.dead.has(this.contract.target)) {
      highlight.push(npcPos(this.city.people[this.contract.target], t));
    }
    // flèche vers la cible pour le dernier du classement (et en entraînement)
    let arrow = null;
    const trunk = this.car && S?.cars[this.carId]?.[7];
    if (this.role === 'voyou' && trunk) { // quelqu'un dans le coffre : la flèche montre l'eau la plus proche
      const c = this.car, wx = this.city.waterX + 3, rv = this.city.river, rz = rv ? rv.j * CFG.S + CFG.B / 2 : null;
      const goal = rz != null && Math.abs(rz - c.z) < wx - c.x ? { x: c.x, z: rz } : { x: wx, z: c.z };
      arrow = { x: c.x, z: c.z, a: Math.atan2(-(goal.z - c.z), goal.x - c.x) };
    } else if (this.role === 'voyou' && !this.hidden && this.contract && !this.dead.has(this.contract.target) && t > 0) {
      const free = (S?.scores || []).filter((s) => !s[2]), mine = S?.me?.score ?? 0;
      const last = this.practice || free.length < 2 || mine <= Math.min(...free.map((s) => s[1]));
      const q = npcPos(this.city.people[this.contract.target], t), px = this.car ? this.car.x : this.x, pz = this.car ? this.car.z : this.z;
      if (last && Math.hypot(q.x - px, q.z - pz) > 6) arrow = { x: px, z: pz, a: Math.atan2(-(q.z - pz), q.x - px) };
    }
    w.setArrow(arrow, t);
    this.isLast = !!arrow;
    w.updateCrowd(t, dt, this.dead, chars, markerFn, highlight);
    // caméra
    let focus;
    if (this.role === 'voyou') {
      const fx = this.car ? this.car.x : this.x, fz = this.car ? this.car.z : this.z;
      focus = { x: fx, z: fz };
      this.punch = Math.max(0, (this.punch || 0) - dt * 1.8);
      const pz = 1 - 0.38 * Math.sin(Math.min(1, this.punch) * Math.PI / 2);
      // si un immeuble cache le joueur, la caméra passe au-dessus (vue presque verticale)
      let off = this.car ? [0, 40, 22] : [0, 30, 13];
      const blocked = occluded(this.city, fx + off[0], off[1], fz + off[2], fx, 1.5, fz) || occluded(this.city, fx + off[0], off[1], fz + off[2], fx, 1.5, fz + 3);
      this.topK = Math.max(0, Math.min(1, (this.topK || 0) + (blocked ? dt * 3 : -dt * 1.2)));
      off = off.map((v, k) => v + ([0, this.car ? 50 : 42, 3][k] - v) * this.topK).map((v) => v * pz);
      this.camPos.lerp(new THREE.Vector3(fx + off[0], off[1], fz + off[2]), 1 - Math.exp(-dt * 5));
      this.camLook.lerp(new THREE.Vector3(fx, 1, fz), 1 - Math.exp(-dt * 6));
    } else {
      const sp = this.hc.h * 0.9 * dt, K = this.keys;
      if (K.has('KeyW') || K.has('KeyZ') || K.has('ArrowUp')) this.hc.z -= sp; if (K.has('KeyS') || K.has('ArrowDown')) this.hc.z += sp;
      if (K.has('KeyA') || K.has('KeyQ') || K.has('ArrowLeft')) this.hc.x -= sp; if (K.has('KeyD') || K.has('ArrowRight')) this.hc.x += sp;
      this.hc.x = Math.max(-60, Math.min(this.city.waterX + 50, this.hc.x)); this.hc.z = Math.max(-60, Math.min(this.city.N * CFG.S + 50, this.hc.z));
      focus = { x: this.hc.x, z: this.hc.z };
      this.camPos.lerp(new THREE.Vector3(this.hc.x, this.hc.h, this.hc.z + this.hc.h * 0.16), 1 - Math.exp(-dt * 8));
      this.camLook.lerp(new THREE.Vector3(this.hc.x, 0, this.hc.z), 1 - Math.exp(-dt * 8));
    }
    w.camera.position.copy(this.camPos); w.camera.lookAt(this.camLook);
    this.focus = focus;
    if (S) { const danger = this.role === 'voyou' && ((S.me?.heat || 0) >= 3 || (S.denounceIn != null && S.denounceIn < 15 && this.isLast)); A.music(danger ? 'tension' : 'game'); A.setIntensity((S.me?.heat || 0) / 5); }
    if (t < 0) { const c = Math.ceil(-t); if (c !== this.lastCount && c <= 3) A.play('count'); this.lastCount = c; } else if (this.lastCount != null && this.lastCount > 0) { A.play('go'); this.lastCount = 0; }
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
    const S0 = this.snap, cd = S0?.me?.cd || {};
    if (this.hidden) {
      this.actions = [{ a: 'exit', label: 'Sortir discrètement', sub: 'Stop ou encore ? Plus tu restes, plus le propriétaire risque de rentrer' }];
      this.hint = null; return;
    }
    if (this.mode === 'car' && this.car) {
      const inp = { throttle: (up ? 1 : 0) - (dn ? 1 : 0), steer: (lf ? 1 : 0) - (rt ? 1 : 0) };
      if (this.cpHold > t) { inp.throttle = 0; this.car.speed = 0; }
      for (const cp of this.snap?.cps || []) {
        const key = cp.x + ',' + cp.z, d = Math.hypot(cp.x - this.car.x, cp.z - this.car.z);
        if (d < CFG.CHECKPOINT_RADIUS + 1 && !this.cpPassed.has(key)) { this.cpPassed.add(key); this.cpHold = t + CFG.CHECKPOINT_STOP; this.flash('Contrôle de police : arrêt obligatoire', 'info'); }
        else if (d > CFG.CHECKPOINT_RADIUS + 8) this.cpPassed.delete(key);
      }
      if (!isWater(this.city, this.car.x, this.car.z)) stepCar(this.car, inp, dt, this.city);
      A.setEngine(true, this.car.speed);
      this.x = this.car.x; this.z = this.car.z; this.yaw = this.car.yaw;
    } else {
      A.setEngine(false);
      let dx = (rt ? 1 : 0) - (lf ? 1 : 0), dz = (dn ? 1 : 0) - (up ? 1 : 0);
      if (dx || dz) {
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
    // actions possibles (4 au maximum : E, F, R, C)
    const acts = []; const S = this.snap;
    const cdTxt = (k) => (cd[k] > 0 ? ` · recharge ${Math.ceil(cd[k])} s` : '');
    if (this.mode === 'foot' && S) {
      let tgtD = 1e9, tq = null;
      if (this.contract && !this.dead.has(this.contract.target)) { tq = npcPos(this.city.people[this.contract.target], t); tgtD = Math.hypot(tq.x - this.x, tq.z - this.z); }
      // passant le plus proche (hors cible)
      let other = null, od = 1e9;
      for (const c of this.world.charPos) if ((c.kind === 'aid' || c.kind === 'npc') && !(c.kind === 'npc' && this.contract && c.id === this.contract.target)) { const d = Math.hypot(c.x - this.x, c.z - this.z); if (d < od) { od = d; other = c; } }
      const freeCars = S.cars.filter((c) => c[5] === 0 && c[6] < 0 && c[7] === 0 && !c[8]);
      const near = (r, list = freeCars) => list.map((c) => ({ c, d: Math.hypot(c[1] - this.x, c[2] - this.z) })).filter((o) => o.d < r).sort((a, b) => a.d - b.d)[0];
      const kidCar = near(CFG.KIDNAP_CAR_RANGE), m = this.contract && this.contract.method, P = (k) => CFG.METHODS[k].pts + ' pts' + (m === k ? ' ×' + CFG.CONTRACT_MULT : '');
      const waterNear = (q) => { for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; for (const d of [2.5, 5]) if (isWater(this.city, q.x + Math.cos(a) * d, q.z + Math.sin(a) * d)) return true; } return false; };
      const victim = tgtD <= CFG.KNIFE_RANGE ? { q: tq, target: true, d: tgtD } : od <= CFG.KNIFE_RANGE ? { q: other, target: false, d: od } : null;
      if (victim) {
        if (waterNear(victim.q)) acts.push({ a: 'push', label: victim.target ? 'Pousser la cible à l’eau' : 'Pousser ce passant à l’eau', sub: (victim.target ? P('pousser') : '0 pt · diversion') + cdTxt('pousser'), off: cd.pousser > 0 });
        if (kidCar) acts.push({ a: 'kidnap', label: victim.target ? 'Kidnapper la cible' : 'Kidnapper ce passant', sub: (victim.target ? 'puis l’eau (' + P('plongeon') + ') ou le feu (' + P('incendie') + ')' : '0 pt · diversion') + cdTxt('kidnap'), off: cd.kidnap > 0 });
        acts.push({ a: 'knife', label: victim.target ? 'Couteau' : 'Couteau sur ce passant', sub: (victim.target ? P('couteau') + ' · bruit faible' : '0 pt · fait diversion') + cdTxt('couteau'), off: cd.couteau > 0 });
        if (victim.target) acts.splice(acts.length - 1, 0, { a: 'bomb', label: 'Coller une bombe sur la cible', sub: `BOUM dans ${CFG.STICKY_TIMER} s (éloigne-toi !) · ${P('bombe')}` + cdTxt('bombe'), off: cd.bombe > 0 });
      }
      const carNear = near(CFG.ACT_RANGE);
      const trunkCar = near(CFG.ACT_RANGE, S.cars.filter((c) => c[5] === 0 && c[6] < 0 && c[7] === 1 && !c[8]));
      if (trunkCar) acts.unshift({ a: 'burn', carId: trunkCar.c[0], label: 'Mettre le feu (victime dans le coffre)', sub: P('incendie') + ' si c’est ta cible' + cdTxt('incendie'), off: cd.incendie > 0 });
      if (carNear && acts.length < 4) acts.push({ a: 'enter', carId: carNear.c[0], label: 'Voler la voiture', sub: '+' + CFG.CRIMES.vol.pts + ' pts · délit' });
      if (carNear && acts.length < 4 && !(S.bombs || []).some((b) => b[0] === carNear.c[0])) acts.push({ a: 'bomb', carId: carNear.c[0], label: 'Poser une bombe', sub: `BOUM dans ${CFG.BOMB_TIMER} s · ${P('bombe')} si la cible est à côté` + cdTxt('bombe'), off: cd.bombe > 0 });
      if (carNear && acts.length < 4) acts.push({ a: 'burn', carId: carNear.c[0], label: 'Incendier la voiture', sub: '+' + CFG.CRIMES.incendie.pts + ' pts · grosse diversion' });
      const house = this.city.houses.find((h) => Math.hypot(h.x - this.x, h.z - this.z) < CFG.HOUSE_RANGE);
      if (house && acts.length < 4) acts.push({ a: 'hide', house: house.id, label: 'Se cacher dans la maison', sub: 'Si quelqu’un est là : alarme ! Sinon, invisible…' });
      this.hint = tq ? (tgtD < 4 ? 'Ta cible est là !' : `Ta cible a « CIBLE » au-dessus de la tête · ${Math.round(tgtD)} m` + (this.isLast ? ' · suis la flèche jaune' : '')) : null;
    } else if (this.mode === 'car' && this.car) {
      const trunk = S?.cars[this.carId]?.[7], P2 = (k) => CFG.METHODS[k].pts + ' pts' + (this.contract?.method === k ? ' ×' + CFG.CONTRACT_MULT : '');
      if (trunk) acts.push({ a: 'burn', label: 'Sauter et mettre le feu', sub: P2('incendie') + cdTxt('incendie'), key: 'E', off: cd.incendie > 0 });
      acts.push({ a: 'exit', label: 'Descendre', key: trunk ? 'F' : 'E' });
      if (Math.abs(this.car.speed) > 3) acts.push({ a: 'jump', label: 'Sauter en marche', key: 'Espace' });
      this.hint = trunk ? 'Quelqu’un dans le coffre : fonce à l’eau et saute avant… ou gare-toi et mets le feu' : this.contract?.method === 'ecraser' ? 'Écrase ta cible à plus de 20 km/h' : null;
    }
    const act = actAt(Math.max(0, t), this.duration);
    this.actions = acts.filter((x) => (CFG.UNLOCK[x.a] || 1) <= act).slice(0, 4);
  }
  labels(t, chars) {
    const L = [];
    if (this.role === 'voyou') {
      if (this.hidden) L.push({ x: this.x, y: 6, z: this.z, text: 'Caché…', bg: '#3DDC97' });
      else if (this.mode === 'foot') L.push({ x: this.x, y: 4.4, z: this.z, text: 'Toi', bg: '#FFD23F' });
      else if (this.car) L.push({ x: this.car.x, y: 4.2, z: this.car.z, text: 'Toi', bg: '#FFD23F' });
      for (const [ty, id, left] of this.snap?.bombs || []) { const c = ty === 0 ? this.snap.cars[id] : null, q = ty === 1 ? npcPos(this.city.people[id], t) : c ? { x: c[1], z: c[2] } : null; if (q && Math.hypot(q.x - this.x, q.z - this.z) < 70) L.push({ x: q.x, y: ty ? 6.6 : 4.6, z: q.z, text: 'BIP · ' + Math.ceil(left), bg: '#FF5A5F', fg: '#fff', big: left < 3 }); }
      if (this.contract && !this.dead.has(this.contract.target)) { const q = npcPos(this.city.people[this.contract.target], t), d = Math.hypot(q.x - this.x, q.z - this.z); L.push({ x: q.x, y: 8.4 + Math.sin(t * 5) * 0.3, z: q.z, text: d < 30 ? 'CIBLE' : 'CIBLE · ' + Math.round(d) + ' m', bg: '#FF5A5F', fg: '#FFFFFF', big: true, target: true }); }
      for (const [ty, id, left] of this.snap?.bombs || []) { const q = ty === 1 ? npcPos(this.city.people[id], t) : this.snap.cars[id] ? { x: this.snap.cars[id][1], z: this.snap.cars[id][2] } : null; if (!q) continue; const k = Math.ceil(left * (left < 3 ? 2 : 1)); if (this.bombBeep.get(ty + ':' + id) !== k) { this.bombBeep.set(ty + ':' + id, k); A.play('beep', q.x, q.z, 0.7); } }
      this.wit = this.wit.filter((w) => w.until > t);
      for (const w of this.wit) { if (this.dead.has(w.id)) continue; const q = npcPos(this.city.people[w.id], t); if (Math.hypot(q.x - this.x, q.z - this.z) < 60) L.push({ x: q.x, y: 4.6, z: q.z, text: '!', bg: '#FFD23F' }); }
    } else {
      if (this.sel) { const c = this.selPos(); if (c) L.push({ x: c.x, y: 7, z: c.z, text: 'Sélection', bg: '#F4F1E8' }); }
    }
    this.pops = this.pops.filter((p) => p.until > t);
    for (const p of this.pops) L.push({ x: p.x, y: 6 + (t - p.t0) * (p.comic ? 2.5 : 1.2), z: p.z, text: p.text, bg: p.bg || (p.bad ? '#FF5A5F' : '#3DDC97'), big: p.big, comic: p.comic });
    this.world.setLabels(L);
  }

  // ---------- HUD ----------
  // Principe : une info = un endroit, et seulement quand elle sert. Le détail est dans l'écran Tab.
  buildHud() {
    const h = this.hud, R = this.role;
    h.innerHTML = `
      <div class="pill tl2" id="h-me"></div>
      <div class="tc2" id="h-timer"></div>
      ${R === 'voyou' ? '<div class="goal" id="h-goal"></div><div class="prompt2" id="h-prompt"></div><div class="pan hide-meter" id="h-hide" hidden></div>' : ''}
      ${R === 'chasseur' ? '<div class="clue-c" id="h-clues"></div>' : ''}
      ${R !== 'voyou' ? '<div class="tools2" id="h-tools"></div><div class="pan sel" id="h-sel" hidden></div>' : ''}
      <div class="feed2" id="h-feed"></div>
      <div class="banner" id="h-banner" hidden></div>
      <div class="tv" id="h-tv" hidden><div class="tv-top"><b>BLENDIT TV</b><span class="tv-live">● EN DIRECT</span></div><div class="tv-screen"></div><div class="tv-flash">FLASH INFO</div><div class="tv-cap"><span></span></div></div>
      <div class="rank2" id="h-rank"></div>
      <div class="count" id="h-count" hidden></div>
      <button class="help-btn2" id="h-helpbtn" title="Infos et commandes">Tab · infos</button>
      <div class="help-ov" id="h-helpov" hidden></div>`;
    document.getElementById('h-helpbtn').onclick = () => this.toggleHelp();
    document.getElementById('h-helpov').onclick = () => this.toggleHelp(false);
    this.renderTools(); this.feedDirty = true;
  }
  renderTools() {
    const el = document.getElementById('h-tools'); if (!el) return;
    if (this.role === 'indic') { el.innerHTML = ''; return; }
    const S = this.snap, cams = S?.cams.length || 0, cps = S?.cps.length || 0;
    el.innerHTML = `<button class="btn ${this.tool === 'select' ? 'on' : ''}" data-t="select">Sélection</button>
      <button class="btn ${this.tool === 'camera' ? 'on' : ''}" data-t="camera">Caméra ${cams}/${CFG.CAMERAS}</button>
      <button class="btn ${this.tool === 'checkpoint' ? 'on' : ''}" data-t="checkpoint">Contrôle ${cps}/${CFG.CHECKPOINTS}</button>
      <button class="btn ${this.tool === 'ask' ? 'on' : ''}" data-t="ask">Interroger</button>
      <button class="btn ${this.tool === 'bino' ? 'on' : ''}" data-t="bino">Jumelles</button>
      <div class="tip" id="t-info"></div>`;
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
    if (t < 0) { cnt.hidden = false; set('h-count', `<div class="big">${Math.ceil(-t)}</div><div class="amb">${esc(ambianceText(this.city))}</div><div>${this.role === 'voyou' ? 'Va vers le panneau rouge CIBLE, sans courir' : 'Trouve les Voyous cachés dans la foule'}</div>`); }
    else cnt.hidden = true;
    if (!S) return;
    const free = S.scores.filter((s) => !s[2]);
    // en haut au centre : le temps, et l'alerte du Boss seulement si elle te concerne
    const lowest = free.length >= 2 && (S.me?.score ?? 1e9) <= Math.min(...free.map((s) => s[1]));
    const bossSoon = this.role === 'voyou' && S.denounceIn != null && S.denounceIn < 20 && lowest;
    set('h-timer', `<div class="clock ${S.left < 60 ? 'red' : ''}">${fmt(S.left)}</div>${bossSoon ? `<div class="boss">Le Boss te balance dans ${Math.ceil(S.denounceIn)} s : marque des points !</div>` : ''}`);
    if (this.role === 'voyou') {
      const me = S.me || { score: 0, heat: 0 }, rank = S.scores.findIndex((s) => s[1] <= me.score) + 1 || S.scores.length;
      set('h-me', `<span class="stars" title="Chaleur">${'<b>★</b>'.repeat(me.heat)}${'<i>★</i>'.repeat(CFG.HEAT_MAX - me.heat)}</span><b class="num">${me.score}</b> pts <span class="sep">·</span> <b>${rank}<sup>e</sup></b>/${S.scores.length}${S.bounty && me.score >= Math.max(...free.map((s) => s[1])) ? ' <span class="tag red">PRIME</span>' : ''}`);
      const c = this.contract;
      const red = this.redAhead(t);
      if (this.mode === 'car' && red) set('h-goal', `<span class="g-t redl">FEU ROUGE</span><span>Arrête-toi… ou grille-le (+1 pt, mais des témoins)</span>`); else
      if (this.mode === 'car' && this.hint) set('h-goal', `<span class="g-t">AU VOLANT</span><span>${esc(this.hint)}</span>`); else
      set('h-goal', c ? `<span class="g-t">CIBLE</span>${c.rivals ? '<span class="race2">COURSE</span>' : ''}<span>${esc(c.methodLabel.replace('Kidnapping + ', ''))} ×${c.mult * (c.bonus || 1)}</span><span class="mut">${fmt(c.until - t)}</span>` : '<span class="mut">Le Boss prépare ton prochain contrat…</span>');
      const a = this.actions || [];
      set('h-prompt', a.length ? `<div class="act ${a[0].off ? 'off' : ''}"><span class="key">${a[0].key || KEYS[0]}</span><div><b>${esc(a[0].label)}</b>${a[0].sub ? `<div class="small">${esc(a[0].sub)}</div>` : ''}</div></div>${a.length > 1 ? `<div class="chips">${a.slice(1).map((x, i) => `<span class="chip2 ${x.off ? 'off' : ''}"><kbd>${x.key || KEYS[i + 1]}</kbd>${esc(x.label)}</span>`).join('')}</div>` : ''}` : '');
      const hm = $('h-hide');
      if (hm) { const H = this.hidden; hm.hidden = !H; if (H) { const r = Math.min(100, (H.risk || 0) * 8); set('h-hide', `<div class="lbl2 green">CACHÉ · ${Math.floor(H.for || 0)} s</div><div class="riskbar"><i style="width:${r}%"></i></div><div class="small">Le proprio peut rentrer… stop ou encore ?</div>`); } }
    } else if (this.role === 'chasseur') {
      const H = S.hunter || {};
      set('h-me', `<span class="cuffs">${'<b>●</b>'.repeat(H.arrests)}${'<i>●</i>'.repeat(Math.max(0, CFG.ARRESTS_MAX - H.arrests))}</span> arrestations <span class="sep">·</span> <b>${free.length}</b> Voyou${free.length > 1 ? 's' : ''} libre${free.length > 1 ? 's' : ''}${H.lockIn > 0 ? ` <span class="tag red">BAVURE ${Math.ceil(H.lockIn)} s</span>` : ''}`);
      // un seul indice affiché : la dernière victime en danger
      const list = [...this.clues.values()].pop();
      const n = list ? this.world.charPos.filter((c) => c.kind === 'npc' && list.every((it) => it.k === 'district' ? npcDistrictKey(this.city, this.city.people[c.id]) === it.key : traitKey(c.look, it.k) === it.key)).length : 0;
      // l'enquête au centre de l'écran : la prochaine victime, ses signes, et combien de passants y ressemblent
      set('h-clues', list ? `<div class="cc-t">PROCHAINE VICTIME</div><div class="cc-traits">${list.map((it) => `<span class="${it === list[list.length - 1] ? 'new' : ''}">${esc(it.text.replace('Quartier : ', ''))}</span>`).join('')}</div><div class="cc-n"><b>${n}</b> passant${n > 1 ? 's' : ''} correspond${n > 1 ? 'ent' : ''} · cerclés de jaune</div>` : '<div class="cc-t">PROCHAINE VICTIME</div><div class="cc-n">Premier indice dans quelques secondes…</div>');
      if (this.toolCount !== S.cams.length + ',' + S.cps.length) this.renderTools();
      set('t-info', this.tool === 'camera' ? 'Clique sur la carte pour poser une caméra' : this.tool === 'checkpoint' ? 'Clique sur une rue pour poser un contrôle' : this.tool === 'ask' ? 'Clique sur un passant près d’un crime' : this.tool === 'bino' ? 'Clique sur une zone à observer' : '');
    } else {
      set('h-me', `Hors jeu · retour en ville dans <b>${Math.max(0, Math.ceil((this.respawnAt || t) - t))} s</b> · regarde la partie en attendant`);
    }
    // classement compact : le podium, et toi si tu n'y es pas
    const sc = S.scores, myName = this.myName, top = sc.slice(0, 3), mineI = sc.findIndex((x) => x[0] === myName);
    const rows = top.map((x, i) => [i, x]); if (mineI > 2) rows.push([mineI, sc[mineI]]);
    set('h-rank', rows.map(([i, x]) => `<div class="r2 ${x[2] ? 'out' : ''} ${x[0] === myName ? 'me' : ''}"><span>${i + 1}. ${esc(x[0])}${S.bounty === x[0] ? ' <span class="tag red">PRIME</span>' : ''}</span><b>${x[1]}</b></div>`).join(''));
    // fil d'événements : les 2 derniers, qui s'effacent seuls
    const nowMs = performance.now(), fresh = this.feedItems.filter((f) => nowMs - f.t < 4500).slice(-2);
    set('h-feed', fresh.map((f) => `<div class="fi2 ${f.kind || ''}">${esc(f.text)}</div>`).join(''));
    const b = $('h-banner');
    if (this.banner && this.banner.until > performance.now()) { b.hidden = false; b.className = 'banner ' + this.banner.kind; if (b.__t !== this.banner.text) { b.textContent = this.banner.text; b.__t = this.banner.text; } } else b.hidden = true;
    const ov = $('h-helpov'); if (ov && !ov.hidden && nowMs - (this.helpT || 0) > 500) { this.helpT = nowMs; set('h-helpov', this.helpHtml()); }
  }
  destroy() { this.stopKillCam(); clearTimeout(this.tvTimer); this.world.stopTV(); this.world.setArrow(null); this.hud.classList.remove('tv-on'); A.setEngine(false); A.stopAmbiance(); A.setListener(null); this.ended = true; cancelAnimationFrame(this.raf); this.unbind(); this.hud.innerHTML = ''; this.world.setLabels([]); }
}
