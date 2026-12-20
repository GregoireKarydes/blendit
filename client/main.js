// Écrans (accueil, salon, jeu, fin) et connexion au serveur.
import { World } from './render.js';
import { loadKit } from './assets.js';
import { Play } from './play.js';
import { Replay } from './replay.js';
import { MenuScene } from './menu.js';
import { Reveal } from './reveal.js';
import { makeUne } from './une.js';
import * as A from './audio.js';
import * as V from './voice.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let ws = null, ready = false, queue = [], lobby = null, play = null, world = null, myId = null, lastEnd = null, replay = null;

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  $('btn-sound').hidden = id === 'game';
  if (id === 'home' || id === 'lobby') { const amb = menu.start(); if (amb) $('h-amb').textContent = 'Ce soir à Blendit : ' + amb; }
  if (id === 'end') A.music('menu');
}
function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 3500); }
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } }

function connect() {
  if (ws) return;
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => { ready = true; ws.send(JSON.stringify({ type: 'hello', name: name() })); for (const m of queue) ws.send(JSON.stringify(m)); queue = []; };
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = () => { ws = null; ready = false; if (play) { play.destroy(); play = null; } show('home'); $('home-err').textContent = 'Connexion au serveur perdue. Recharge la page.'; };
}
function send(m) { if (ready) ws.send(JSON.stringify(m)); else { queue.push(m); connect(); } }
function name() { const n = $('name').value.trim() || 'Anonyme'; store('blendit-name', n); return n; }

// réactions : bulles qui montent pendant le replay et à l'écran de fin
const REACTS = ['MDR', 'NOOON', 'GG', 'BRAVO', 'OUPS', 'PFFF'];
export function reactButtons(el) { el.innerHTML = REACTS.map((r) => `<button class="btn react" data-r="${r}">${r}</button>`).join(''); el.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => send({ type: 'react', r: b.dataset.r }))); }
window.__reactButtons = reactButtons;
function showReact(m) {
  const b = document.createElement('div'); b.className = 'rbub'; b.textContent = `${m.r} · ${m.name}`; b.style.left = (10 + Math.random() * 75) + '%';
  $('reacts').appendChild(b); setTimeout(() => b.remove(), 2600); A.play('hover');
}
// expérience et tenues à débloquer (gardées dans le navigateur)
const COSM = [['', 'Aucun', 0], ['stache', 'Moustache', 0], ['monocle', 'Monocle', 150], ['tophat', 'Haut-de-forme', 300], ['crown', 'Couronne (très voyant !)', 600]];
const xp = () => Number(store('blendit-xp') || 0);
function renderCosm() {
  const x = xp(), sel = $('l-cosm'), cur = store('blendit-cosm') || '';
  sel.innerHTML = COSM.map(([k, n, need]) => `<option value="${k}" ${x < need ? 'disabled' : ''} ${k === cur ? 'selected' : ''}>${n}${x < need ? ` (${need} XP)` : ''}</option>`).join('');
  const next = COSM.find(([, , need]) => need > x);
  $('l-xp').innerHTML = `<b>${x} XP</b>${next ? `<div class="xpbar"><i style="width:${Math.min(100, x / next[2] * 100)}%"></i></div><span class="small mut">Prochain : ${next[1]}</span>` : '<div class="small y">Tout est débloqué !</div>'}`;
}
function gainXp(m) {
  const me = name(), v = m.ranking.find((r) => r.name === me), hunterMe = m.hunter && m.hunter.name.split(' et ').includes(me);
  const gain = 10 + (v ? Math.max(0, Math.round(v.score / 2)) : 0) + (m.winner === me || (hunterMe && m.hunter.win) ? 25 : 0);
  const before = xp(); store('blendit-xp', String(before + gain));
  const unlocked = COSM.find(([, , need]) => need > before && need <= before + gain);
  setTimeout(() => toast(`+${gain} XP` + (unlocked ? ` · débloqué : ${unlocked[1]} !` : '')), 1200);
}
function handle(m) {
  if (m.type === 'react') return showReact(m);
  if (m.type === 'rematch') { $('e-rematch').textContent = `${m.names.join(', ')} ${m.votes > 1 ? 'veulent' : 'veut'} la revanche (${m.votes}/${m.total}) · l’hôte peut lancer directement`; $('btn-rematch').textContent = `REVANCHE ! (${m.votes}/${m.total})`; return; }
  if (m.type === 'rtc') return V.onSignal(m);
  if (m.type === 'lobby' && !lobby) A.play('event');
  if (m.type === 'welcome') { myId = m.id; return; }
  if (m.type === 'error') { $('home-err').textContent = m.text; toast(m.text); return; }
  if (m.type === 'lobby') { lobby = m; renderLobby(); V.syncPeers(m); if (!play && !replay && !reveal && $('end').hidden) show('lobby'); history.replaceState(null, '', '?room=' + m.code); return; }
  if (m.type === 'start') {
    if (play) play.destroy(); if (replay) { const r = replay; replay = null; r.onDone = () => {}; r.finish(); } if (reveal) { const r = reveal; reveal = null; r.onDone = () => {}; r.finish(); }
    menu.stop(); show('game'); world.resize();
    play = new Play(world, m, send, $('hud'));
    window.BL = play;
    return;
  }
  if (m.type === 'end') {
    if (play) { play.destroy(); play = null; }
    lastEnd = m; renderEnd(m); gainXp(m); V.setVolumes(null);
    A.play('fanfare');
    $('btn-rematch').textContent = 'REVANCHE !'; $('e-rematch').textContent = ''; $('e-une').hidden = true;
    if (m.replay && m.replay.length && world) startReplay(); else startReveal(null, null);
    return;
  }
  if (play) play.on(m);
}

// fin de partie : replay des meilleurs moments, puis révélation des trajets, puis la une et l'écran de fin
let reveal = null;
function startReplay() {
  menu.stop(); show('game'); if (replay) replay.finish();
  replay = new Replay(world, lastEnd, $('hud'), (photo, best) => { replay = null; startReveal(photo, best); });
}
function startReveal(photo, best) {
  if (!lastEnd || !(lastEnd.trails || []).length) return finishEnd(photo, best);
  menu.stop(); show('game');
  reveal = new Reveal(world, lastEnd, $('hud'), () => { reveal = null; finishEnd(photo || world.capture(), best); });
}
async function finishEnd(photo, best) {
  show('end');
  best = best || [...(lastEnd.replay || [])].sort((a, b) => b.w - a.w)[0];
  try {
    const url = await makeUne(lastEnd, photo, best);
    $('e-une-img').src = url; $('btn-une-dl').href = url; $('e-une').hidden = false;
    $('btn-une-share').onclick = async () => {
      try { const blob = await (await fetch(url)).blob(), file = new File([blob], 'blendit-gazette.jpg', { type: 'image/jpeg' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'La Gazette de Blendit', text: 'Ce soir à Blendit…' });
        else { await navigator.clipboard.writeText(location.origin); toast('Lien du jeu copié : télécharge la une pour la poster'); } } catch {}
    };
  } catch (e) { console.warn(e); }
}
function renderLobby() {
  const L = lobby;
  renderCosm(); if (!renderLobby.sent) { renderLobby.sent = true; if (store('blendit-cosm')) send({ type: 'cosm', c: store('blendit-cosm') }); } $('l-code').textContent = L.code;
  const host = L.you === L.host;
  const LV = { facile: 'Facile', moyen: 'Moyen', fort: 'Fort' }, PREF = { voyou: 'veut être Voyou', chasseur: 'veut être policier' };
  $('l-players').innerHTML = L.players.map((p) => p.bot
    ? `<div class="pl bot"><span class="dot"></span>${esc(p.name)} <span class="tag ${p.bot === 'fort' ? 'red' : p.bot === 'moyen' ? 'yellow' : 'green'}">IA · ${LV[p.bot]}</span>${host ? `<span class="pl-act"><button class="mini" data-lvl="${p.id}" title="Changer le niveau">niveau</button><button class="mini" data-rm="${p.id}" aria-label="Retirer ${esc(p.name)}">×</button></span>` : ''}</div>`
    : `<div class="pl"><span class="dot"></span>${esc(p.name)}${p.mic ? ' <span class="tag green">MICRO</span>' : ''}${p.host ? ' <span class="tag yellow">Hôte</span>' : ''}${p.id === L.you ? ' <span class="mut">(toi)</span>' : ''}${PREF[p.pref] ? ` <span class="mut small">${PREF[p.pref]}</span>` : ''}</div>`).join('')
    + Array.from({ length: Math.max(0, 4 - L.players.length) }, () => '<div class="pl empty">En attente…</div>').join('');
  $('l-players').querySelectorAll('[data-lvl]').forEach((b) => (b.onclick = () => send({ type: 'botLevel', id: b.dataset.lvl })));
  $('l-players').querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => send({ type: 'removeBot', id: b.dataset.rm })));
  $('l-host-tools').hidden = !host;
  const me = L.players.find((p) => p.id === L.you); if (me) $('l-pref').value = me.pref || 'any';
  $('btn-start').hidden = !host;
  $('btn-start').textContent = L.players.length < 2 ? 'Lancer un entraînement' : 'Lancer la partie';
  $('l-info').textContent = L.state === 'game' ? 'Partie en cours…' : host ? (L.players.length < 2 ? 'Seul, tu lances un entraînement de 5 min. Partage le lien pour jouer à plusieurs.' : (L.players.some((p) => p.bot) ? 'Les IA cèdent leur place quand des joueurs arrivent. ' : '') + 'Le Chasseur tourne à chaque partie, en priorité parmi ceux qui le souhaitent.') : 'En attente du lancement par l’hôte…';
}
function renderEnd(m) {
  $('e-kicker').textContent = m.practice ? 'FIN DE L’ENTRAÎNEMENT' : 'FIN DE PARTIE';
  $('e-title').textContent = m.winner ? `${m.winner} gagne !` : 'Tous les Voyous sont tombés';
  const H = m.hunter;
  $('e-hunter').innerHTML = H ? `<div class="pan hres ${H.win ? 'win' : ''}">Chasseur <b>${esc(H.name)}</b> : ${H.arrested} arrestation${H.arrested > 1 ? 's' : ''} (il en fallait ${H.needed}) · <b>${H.win ? 'victoire du Chasseur' : 'le Chasseur a perdu'}</b>${H.innocents ? ` · ${H.innocents} bavure${H.innocents > 1 ? 's' : ''}` : ''}</div>` : '';
  $('e-rank').innerHTML = m.ranking.map((v, i) => `<div class="rk ${v.arrested ? 'out' : ''}"><span>${i + 1}. ${esc(v.name)}${v.killed ? ' <i>(éliminé par un rival)</i>' : v.arrested ? ' <i>(arrêté)</i>' : ''}</span><b>${v.score} pts</b></div>`).join('') || '<div class="mut">Aucun Voyou</div>';
  $('btn-replay').hidden = !(m.replay && m.replay.length);
  reactButtons($('e-react'));
  $('e-gazette').innerHTML = m.headlines && m.headlines.length ? `<h2>La Gazette du lendemain</h2>${m.headlines.map((h) => `<div class="gz">${esc(h)}</div>`).join('')}` : '';
  $('e-titles').innerHTML = m.titles.map((t) => `<div class="title-card"><div class="disp">${esc(t.title)}</div><b>${esc(t.name)}</b><div class="mut">${esc(t.why)}</div></div>`).join('') || '<div class="mut">Partie trop sage pour décerner des titres.</div>';
}

world = new World($('view'));
await Promise.race([loadKit(), new Promise((r) => setTimeout(r, 8000))]); // modèles 3D (immeubles, voitures…) ; sinon formes simples
const menu = new MenuScene(world);
show('home');
// accroches qui défilent, pseudo au hasard, Gazette de l'accueil, bouton son
const TAGS = ['Fonds-toi dans la foule.', 'Tue ta cible. Pas la grand-mère.', 'Saute AVANT l’eau.', 'Le Boss balance les plus sages.', 'Un placard, c’est une cachette. Jusqu’à ce que le proprio rentre.', 'BOUM dans 10 secondes.', 'Arrive avant l’autre Voyou.'];
let tagI = 0; setInterval(() => { const el = $('tagline'); if (!el || $('home').hidden) return; tagI = (tagI + 1) % TAGS.length; el.textContent = TAGS[tagI]; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }, 3200);
const NEWS = ['Le maire assure que « la ville est parfaitement sûre ». Il ne sort plus sans casque.', 'Sondage : 87 % des habitants trouvent leurs voisins « un peu louches ».', 'Petite annonce : vends coffre de voiture, très spacieux, quelques taches.', 'Insolite : un chat élu « habitant le plus suspect » de l’année.', 'La boulangerie lance la baguette « anti-kidnapping ». Personne ne sait ce que c’est.', 'Record : 3 jours sans incident. Ah non, pardon, 3 minutes.', 'Le port signale encore 12 voitures au fond de l’eau. « Une mode », selon la capitainerie.'];
let newsI = 0; const nextNews = () => { const el = $('home-news'); el.textContent = NEWS[newsI++ % NEWS.length]; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }; nextNews(); setInterval(nextNews, 24000);
const N1 = ['Captain', 'Ninja', 'Grand', 'Petit', 'Mister', 'Super', 'Lord', 'Tonton'], N2 = ['Paupiette', 'Raton', 'Saucisson', 'Croissant', 'Moustache', 'Fromage', 'Pigeon', 'Bigoudi'];
$('btn-dice').onclick = () => { $('name').value = N1[Math.floor(Math.random() * N1.length)] + N2[Math.floor(Math.random() * N2.length)]; A.play('click'); };
const renderSound = () => { const b = $('btn-sound'); b.textContent = A.isMuted() ? 'SON ✕' : 'SON'; b.classList.toggle('off', A.isMuted()); };
$('btn-sound').onclick = () => { A.setMuted(!A.isMuted()); renderSound(); }; renderSound();
document.addEventListener('click', (e) => { if (e.target.closest('.btn,.mini')) A.play('click'); });
$('name').value = store('blendit-name') || '';
$('btn-create').onclick = () => send({ type: 'create' });
$('btn-quick').onclick = () => send({ type: 'quick' });
$('btn-join').onclick = () => { const c = $('code').value.trim().toUpperCase(); if (c.length !== 4) return toast('Le code fait 4 lettres.'); send({ type: 'join', code: c }); };
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });
$('btn-start').onclick = () => send({ type: 'start' });
document.querySelectorAll('[data-bot]').forEach((b) => (b.onclick = () => send({ type: 'addBot', level: b.dataset.bot })));
$('l-pref').onchange = () => send({ type: 'pref', role: $('l-pref').value });
$('l-cosm').onchange = () => { store('blendit-cosm', $('l-cosm').value); send({ type: 'cosm', c: $('l-cosm').value }); };
V.initVoice(send);
$('btn-mic').onclick = async () => { const ok = await V.setMic(!V.voiceOn()); if (!ok) toast('Micro refusé par le navigateur'); $('btn-mic').textContent = V.voiceOn() ? 'Micro : allumé' : 'Micro : coupé'; $('btn-mic').classList.toggle('on', V.voiceOn()); };
$('btn-leave').onclick = () => { location.href = '/'; };
$('btn-copy').onclick = async () => { const url = location.origin + '/?room=' + lobby.code; try { await navigator.clipboard.writeText(url); toast('Lien copié'); } catch { toast(url); } };
$('btn-back').onclick = () => { if (replay) replay.finish(); show('lobby'); send({ type: 'back' }); };
$('btn-replay').onclick = () => { if (lastEnd) startReplay(); };
$('btn-rematch').onclick = () => { send({ type: 'rematch' }); A.play('event'); };
const room = new URLSearchParams(location.search).get('room');
if (room) { $('code').value = room.toUpperCase(); if (store('blendit-name')) send({ type: 'join', code: room.toUpperCase() }); }
