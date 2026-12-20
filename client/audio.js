// Sound design 100 % synthétisé (Web Audio) : musique, bruitages cartoon, ambiance de ville.
// Aucun fichier son : tout est généré dans le navigateur, donc rien à télécharger.
let ctx = null, master, musicBus, sfxBus, ambBus, noiseBuf = null;
let muted = false; try { muted = localStorage.getItem('blendit-mute') === '1'; } catch {}
let listener = null; // () => { x, z, project(x, z) -> pan -1..1 }

function init() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.8; sfxBus.connect(master);
  ambBus = ctx.createGain(); ambBus.gain.value = 0.35; ambBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
// Les navigateurs exigent un geste de l'utilisateur avant de jouer du son.
export function unlock() { if (!init()) return; if (ctx.state === 'suspended') ctx.resume(); }
for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, unlock, { capture: true });

export function isMuted() { return muted; }
export function setMuted(v) { muted = v; try { localStorage.setItem('blendit-mute', v ? '1' : '0'); } catch {} if (master) master.gain.setTargetAtTime(v ? 0 : 0.9, ctx.currentTime, 0.05); }
export function setListener(fn) { listener = fn; }

// ---------- briques ----------
const now = () => ctx.currentTime;
function env(g, t, a, peak, d, end = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d); }
function out(vol = 1, pan = 0, bus = sfxBus) {
  const g = ctx.createGain(); g.gain.value = vol;
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(bus); } else g.connect(bus);
  return g;
}
function tone(type, f0, f1, t, dur, vol, dest, attack = 0.005) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, attack, vol, dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + attack + dur + 0.05); return o;
}
function noise(t, dur, vol, dest, filt = 'lowpass', f0 = 2000, f1 = f0, q = 1, attack = 0.005) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = filt; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = ctx.createGain(); env(g, t, attack, vol, dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + attack + dur + 0.05); return s;
}
const N2F = (n) => 440 * Math.pow(2, (n - 69) / 12);

// ---------- bruitages ----------
const SFX = {
  click(o) { tone('square', 900, 600, now(), 0.05, 0.15, o); },
  hover(o) { tone('sine', 1300, 1500, now(), 0.04, 0.05, o); },
  paf(o) { const t = now(); noise(t, 0.12, 0.9, o, 'bandpass', 1800, 500, 1.5); tone('square', 300, 80, t, 0.12, 0.4, o); },
  splat(o) { const t = now(); noise(t, 0.25, 1, o, 'lowpass', 900, 150); tone('sine', 160, 40, t, 0.3, 0.8, o); tone('square', 600, 200, t + 0.12, 0.15, 0.15, o); }, // pouet
  plouf(o) { const t = now(); tone('sine', 900, 120, t, 0.25, 0.6, o); noise(t + 0.05, 0.9, 0.7, o, 'bandpass', 2500, 400, 0.8, 0.02); for (let k = 0; k < 5; k++) tone('sine', 500 + Math.random() * 900, 1400, t + 0.3 + k * 0.09, 0.05, 0.15, o); },
  boom(o) { const t = now(); tone('sine', 140, 28, t, 1.4, 1, o); noise(t, 1.8, 1, o, 'lowpass', 3000, 80, 0.7); noise(t + 0.02, 0.15, 0.8, o, 'highpass', 4000, 4000); },
  whoosh(o) { const t = now(); noise(t, 1.0, 0.7, o, 'bandpass', 300, 2500, 1.2, 0.15); for (let k = 0; k < 6; k++) noise(t + 0.2 + Math.random() * 0.7, 0.04, 0.25, o, 'highpass', 3000); },
  alarm(o) { const t = now(); for (let k = 0; k < 10; k++) { tone('square', k % 2 ? 880 : 1175, k % 2 ? 880 : 1175, t + k * 0.16, 0.13, 0.25, o, 0.002); } },
  siren(o) { const t = now(); for (let k = 0; k < 3; k++) { const s = ctx.createOscillator(), g = ctx.createGain(); s.type = 'sawtooth'; s.frequency.setValueAtTime(650, t + k * 0.6); s.frequency.linearRampToValueAtTime(1050, t + k * 0.6 + 0.3); s.frequency.linearRampToValueAtTime(650, t + k * 0.6 + 0.6); env(g, t + k * 0.6, 0.02, 0.18, 0.58); const f = ctx.createBiquadFilter(); f.frequency.value = 2200; s.connect(f); f.connect(g); g.connect(o); s.start(t + k * 0.6); s.stop(t + k * 0.6 + 0.65); } },
  trombone(o) { const t = now(); [[392, 0], [370, 0.45], [349, 0.9], [330, 1.35]].forEach(([f, d], k) => { const s = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter(); s.type = 'sawtooth'; fl.type = 'lowpass'; fl.frequency.value = 1200; s.frequency.setValueAtTime(f, t + d); if (k === 3) { s.frequency.linearRampToValueAtTime(f * 0.9, t + d + 1); const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 6; lg.gain.value = 8; lfo.connect(lg); lg.connect(s.frequency); lfo.start(t + d); lfo.stop(t + d + 1.2); } env(g, t + d, 0.04, 0.35, k === 3 ? 1.1 : 0.38); s.connect(fl); fl.connect(g); g.connect(o); s.start(t + d); s.stop(t + d + 1.3); }); },
  coin(o) { const t = now(); tone('square', N2F(83), N2F(83), t, 0.07, 0.18, o); tone('square', N2F(88), N2F(88), t + 0.07, 0.25, 0.18, o); },
  bigcoin(o) { const t = now(); [72, 76, 79, 84].forEach((n, k) => tone('square', N2F(n), N2F(n), t + k * 0.07, 0.18, 0.16, o)); tone('triangle', N2F(60), N2F(60), t, 0.5, 0.3, o); },
  bad(o) { const t = now(); tone('square', 300, 150, t, 0.35, 0.2, o); tone('square', 200, 100, t + 0.15, 0.4, 0.2, o); },
  beep(o) { tone('square', 1900, 1900, now(), 0.06, 0.2, o, 0.002); },
  horn(o) { const t = now(); for (const f of [415, 523]) { const s = ctx.createOscillator(), g = ctx.createGain(); s.type = 'sawtooth'; s.frequency.value = f; env(g, t, 0.01, 0.16, 0.45); const fl = ctx.createBiquadFilter(); fl.frequency.value = 1800; s.connect(fl); fl.connect(g); g.connect(o); s.start(t); s.stop(t + 0.5); } },
  whistle(o) { const t = now(); const s = ctx.createOscillator(), g = ctx.createGain(); s.type = 'sine'; s.frequency.setValueAtTime(1800, t); s.frequency.exponentialRampToValueAtTime(2600, t + 0.15); s.frequency.exponentialRampToValueAtTime(1500, t + 0.5); env(g, t, 0.02, 0.3, 0.5); s.connect(g); g.connect(o); s.start(t); s.stop(t + 0.6); },
  ghost(o) { const t = now(); const s = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); s.type = 'sine'; s.frequency.setValueAtTime(700, t); s.frequency.exponentialRampToValueAtTime(350, t + 1.2); l.frequency.value = 7; lg.gain.value = 25; l.connect(lg); lg.connect(s.frequency); env(g, t, 0.15, 0.12, 1.1); s.connect(g); g.connect(o); s.start(t); l.start(t); s.stop(t + 1.4); l.stop(t + 1.4); },
  gasp(o) { const t = now(); noise(t, 0.18, 0.25, o, 'bandpass', 1400, 2400, 3, 0.04); },
  sting(o) { const t = now(); [[50, 0], [50, 0.22], [53, 0.44], [49, 0.75]].forEach(([n, d]) => { tone('sawtooth', N2F(n), N2F(n), t + d, d > 0.6 ? 1 : 0.18, 0.25, o, 0.01); tone('sawtooth', N2F(n + 12), N2F(n + 12), t + d, d > 0.6 ? 1 : 0.18, 0.12, o, 0.01); }); noise(t + 0.75, 1, 0.3, o, 'highpass', 5000); },
  news(o) { const t = now(); tone('triangle', N2F(79), N2F(79), t, 0.12, 0.25, o); tone('triangle', N2F(84), N2F(84), t + 0.12, 0.3, 0.25, o); },
  event(o) { const t = now(); [67, 71, 74, 79].forEach((n, k) => tone('triangle', N2F(n), N2F(n), t + k * 0.08, 0.2, 0.2, o)); },
  count(o) { tone('square', 880, 880, now(), 0.12, 0.2, o); },
  go(o) { const t = now(); tone('square', 1320, 1320, t, 0.4, 0.25, o); tone('square', 660, 660, t, 0.4, 0.15, o); },
  door(o) { const t = now(); noise(t, 0.08, 0.5, o, 'lowpass', 600); tone('sine', 120, 60, t, 0.12, 0.4, o); noise(t + 0.18, 0.1, 0.25, o, 'bandpass', 2500, 2500, 6); },
  toolate(o) { const t = now(); tone('sawtooth', 500, 120, t, 0.6, 0.25, o); tone('square', 250, 60, t + 0.1, 0.6, 0.12, o); },
  scratch(o) { const t = now(); noise(t, 0.12, 0.7, o, 'bandpass', 3000, 300, 4); noise(t + 0.13, 0.18, 0.7, o, 'bandpass', 300, 2500, 4); },
  fanfare(o) { const t = now(); [[60, 0, 0.15], [64, 0.15, 0.15], [67, 0.3, 0.15], [72, 0.45, 0.6], [67, 1.1, 0.15], [72, 1.25, 0.9]].forEach(([n, d, l]) => { tone('square', N2F(n), N2F(n), t + d, l, 0.18, o); tone('triangle', N2F(n - 12), N2F(n - 12), t + d, l, 0.25, o); }); },
};

// Joue un bruitage. Avec une position (x, z), le volume et le panoramique dépendent de la distance à la caméra.
export function play(name, x, z, vol = 1) {
  if (!ctx || ctx.state !== 'running' || !SFX[name]) return;
  let pan = 0, v = vol;
  if (x != null && listener) {
    const L = listener(); const d = Math.hypot(x - L.x, z - L.z); const range = L.range || 140;
    if (d > range) return; v *= Math.pow(1 - d / range, 1.5); pan = L.pan ? L.pan(x, z) : 0;
    if (v < 0.02) return;
  }
  SFX[name](out(v, pan));
}

// ---------- moteur de la voiture du joueur ----------
let engine = null;
export function setEngine(on, speed = 0) {
  if (!ctx || ctx.state !== 'running') return;
  if (on && !engine) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(sfxBus); o.start(); o2.start(); engine = { o, o2, f, g };
  }
  if (!engine) return;
  if (!on) { engine.g.gain.setTargetAtTime(0, now(), 0.1); const e = engine; engine = null; setTimeout(() => { e.o.stop(); e.o2.stop(); }, 400); return; }
  const s = Math.abs(speed), fr = 38 + s * 5.5;
  engine.o.frequency.setTargetAtTime(fr, now(), 0.08); engine.o2.frequency.setTargetAtTime(fr * 0.5, now(), 0.08);
  engine.f.frequency.setTargetAtTime(350 + s * 60, now(), 0.1); engine.g.gain.setTargetAtTime(0.07 + s * 0.006, now(), 0.1);
}

// ---------- ambiance de la ville (selon l'heure et la météo) ----------
let amb = null;
export function setAmbiance(a) {
  if (!ctx) return;
  stopAmbiance();
  const nodes = [], timers = [];
  const bed = (filt, f, vol) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = filt; fl.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(vol, now(), 1); s.connect(fl); fl.connect(g); g.connect(ambBus); s.start(); nodes.push(s); return g; };
  const murmur = bed('bandpass', 500, a.time === 'nuit' ? 0.05 : 0.14); // brouhaha de la foule
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.3; lg.gain.value = 0.04; lfo.connect(lg); lg.connect(murmur.gain); lfo.start(); nodes.push(lfo);
  bed('lowpass', 180, 0.18); // rumeur du trafic
  if (a.weather === 'pluie') bed('highpass', 2500, 0.22);
  if (a.weather === 'neige' || a.weather === 'brouillard') bed('lowpass', 400, 0.08);
  const every = (ms, fn) => timers.push(setInterval(() => { if (ctx.state === 'running') fn(); }, ms));
  const o = () => out(1, Math.random() * 1.6 - 0.8, ambBus);
  if (a.time === 'nuit') every(700, () => { if (Math.random() < 0.7) { const t = now(), d = o(); for (let k = 0; k < 3; k++) tone('sine', 4200, 4300, t + k * 0.06, 0.03, 0.05, d); } }); // grillons
  else if (a.weather !== 'pluie') every(1600, () => { if (Math.random() < 0.5) { const t = now(), d = o(), b = 2500 + Math.random() * 1500; for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) tone('sine', b, b * 1.3, t + k * 0.11, 0.07, 0.06, d); } }); // oiseaux
  every(4200, () => { if (Math.random() < 0.35) { const d = o(); const t = now(); for (const f of [370, 466]) tone('sawtooth', f, f, t, 0.25, 0.03, d); } }); // klaxons lointains
  every(9000, () => { if (Math.random() < 0.3) noise(now(), 1.5, 0.06, o(), 'bandpass', 800, 300, 2, 0.6); }); // bus qui passe
  amb = { nodes, timers };
}
export function stopAmbiance() { if (!amb) return; for (const n of amb.nodes) try { n.stop(); } catch {} for (const t of amb.timers) clearInterval(t); amb = null; }

// ---------- musique ----------
// Petit séquenceur : une ligne de basse qui marche, batterie aux balais, mélodie en pizzicato. Trois humeurs.
const SONGS = {
  menu: { bpm: 126, root: 45, scale: [0, 2, 4, 7, 9], bass: [0, 7, 9, 7, 5, 7, 9, 12, 0, 4, 7, 4, 5, 9, 12, 9], swing: 0.18, lead: true, bright: true },
  game: { bpm: 104, root: 43, scale: [0, 3, 5, 7, 10], bass: [0, 0, 3, 5, 7, 6, 5, 3, 0, 0, 3, 5, 10, 7, 5, 3], swing: 0.22, lead: true },
  tension: { bpm: 132, root: 43, scale: [0, 1, 3, 6, 7], bass: [0, 0, 12, 0, 1, 1, 13, 1, 0, 0, 12, 0, 6, 7, 6, 3], swing: 0.05, lead: true, tense: true },
};
let seq = null, intensity = 0;
export function setIntensity(v) { intensity = Math.max(0, Math.min(1, v)); }
export function music(name) {
  if (!ctx) { pendingSong = name; return; }
  if (seq && seq.name === name) return;
  stopMusic(); if (!name) return;
  const S = SONGS[name]; const step = 60 / S.bpm / 2; let i = 0, next = now() + 0.1;
  const melody = []; for (let k = 0; k < 32; k++) melody.push(Math.random() < (S.tense ? 0.35 : 0.5) ? S.scale[Math.floor(Math.random() * S.scale.length)] + 12 * (1 + (Math.random() < 0.3)) : null);
  const id = setInterval(() => {
    if (ctx.state !== 'running') { next = now() + 0.1; return; }
    while (next < now() + 0.15) {
      const t = next + (i % 2 ? S.swing * step : 0), b = i % 16, bar = Math.floor(i / 16);
      // basse
      if (i % 2 === 0) { const n = S.root + S.bass[(i / 2) % 16]; tone('triangle', N2F(n), N2F(n), t, step * 1.6, 0.5, musicBus, 0.005); tone('sine', N2F(n - 12), N2F(n - 12), t, step * 1.2, 0.35, musicBus, 0.005); }
      // batterie
      if (b === 0 || b === 8 || (S.bright && b === 10)) tone('sine', 140, 40, t, 0.18, 0.7, musicBus, 0.002);
      if (b === 4 || b === 12) noise(t, 0.16, 0.35, musicBus, 'bandpass', 1800, 1200, 0.8, 0.002);
      noise(t, 0.04, i % 2 ? 0.08 : 0.14, musicBus, 'highpass', 7000, 7000, 1, 0.002);
      if (S.tense || intensity > 0.6) if (i % 2) noise(t, 0.03, 0.1, musicBus, 'highpass', 9000, 9000, 1, 0.002);
      // mélodie en pizzicato (plus présente quand ça chauffe)
      const m = melody[(bar % 2) * 16 + b];
      if (S.lead && m != null && (bar % 4 !== 3 || S.bright) && Math.random() < 0.75 + intensity * 0.25) { const f = N2F(S.root + 12 + m); tone(S.bright ? 'square' : 'triangle', f, f, t, step * 0.9, S.bright ? 0.09 : 0.14, musicBus, 0.003); }
      // accords de vibraphone en début de mesure
      if (b === 0 && bar % 2 === 0) for (const c of [0, 4, 7].map((x) => (S.tense ? x - (x === 4 ? 1 : 0) : x))) tone('sine', N2F(S.root + 24 + c), N2F(S.root + 24 + c), t, step * 6, 0.05, musicBus, 0.02);
      next += step; i++;
    }
  }, 25);
  seq = { name, id };
}
let pendingSong = null;
export function stopMusic() { if (seq) { clearInterval(seq.id); seq = null; } }
addEventListener('pointerdown', () => { if (pendingSong && ctx) { const s = pendingSong; pendingSong = null; music(s); } }, { capture: true });
addEventListener('keydown', () => { if (pendingSong && ctx) { const s = pendingSong; pendingSong = null; music(s); } }, { capture: true });

// ---------- commentateur (synthèse vocale du navigateur) ----------
let frVoice = null;
function pickVoice() { const vs = speechSynthesis.getVoices(); frVoice = vs.find((v) => /fr/i.test(v.lang) && /google|thomas|amelie|audrey/i.test(v.name)) || vs.find((v) => /^fr/i.test(v.lang)) || null; }
if (typeof speechSynthesis !== 'undefined') { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
export function say(text, opts = {}) {
  if (muted || typeof speechSynthesis === 'undefined' || !text) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; if (frVoice) u.voice = frVoice;
    u.rate = opts.rate || 1.12; u.pitch = opts.pitch || 1.15; u.volume = 0.95; speechSynthesis.speak(u);
  } catch {}
}
const LINES = {
  couteau: ['Oh ! Le coup de canif en pleine rue !', 'Discret, précis, efficace. Magnifique !', 'Il ne l’a pas vu venir !'],
  ecraser: ['Et c’est la crêpe !', 'Quel chauffard ! Le code de la route en pleurs !', 'Strike !'],
  pousser: ['Plouf ! Il ne savait pas nager !', 'Une baignade surprise !'],
  plongeon: ['Plongeon olympique, voiture comprise !', 'Il saute au dernier moment !'],
  bombe: ['Boum ! Feu d’artifice !', 'Le service après-vente ne répond plus !'],
  incendie: ['Barbecue de coffre ! Les pompiers sont en route !'],
  arrest: ['Et ce sont les menottes ! Fin de carrière !', 'Pris la main dans le sac !'],
  bavure: ['Oh non ! Mauvaise personne !', 'La grand-mère va porter plainte !'],
  alarme: ['Le propriétaire est rentré ! Dehors !'],
  noye: ['Il a oublié de sauter !'],
};
export function commentate(kind) { const l = LINES[kind]; if (l) say(l[Math.floor(Math.random() * l.length)]); }
