// Écrans (accueil, salon, jeu, fin) et connexion au serveur.
import { World } from './render.js';
import { Play } from './play.js';
import { Replay } from './replay.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let ws = null, ready = false, queue = [], lobby = null, play = null, world = null, myId = null, lastEnd = null, replay = null;

function show(id) { for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; }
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

function handle(m) {
  if (m.type === 'welcome') { myId = m.id; return; }
  if (m.type === 'error') { $('home-err').textContent = m.text; toast(m.text); return; }
  if (m.type === 'lobby') { lobby = m; renderLobby(); if (!play && !replay && $('end').hidden) show('lobby'); history.replaceState(null, '', '?room=' + m.code); return; }
  if (m.type === 'start') {
    if (play) play.destroy();
    show('game');
    if (!world) world = new World($('view')); else world.resize();
    play = new Play(world, m, send, $('hud'));
    window.BL = play;
    return;
  }
  if (m.type === 'end') {
    if (play) { play.destroy(); play = null; }
    lastEnd = m; renderEnd(m);
    if (m.replay && m.replay.length && world) startReplay(); else show('end');
    return;
  }
  if (play) play.on(m);
}

function startReplay() {
  show('game'); if (replay) replay.finish();
  replay = new Replay(world, lastEnd, $('hud'), () => { replay = null; show('end'); });
}
function renderLobby() {
  const L = lobby; $('l-code').textContent = L.code;
  const host = L.you === L.host;
  const LV = { facile: 'Facile', moyen: 'Moyen', fort: 'Fort' }, PREF = { voyou: 'veut être Voyou', chasseur: 'veut être Chasseur' };
  $('l-players').innerHTML = L.players.map((p) => p.bot
    ? `<div class="pl bot"><span class="dot"></span>${esc(p.name)} <span class="tag ${p.bot === 'fort' ? 'red' : p.bot === 'moyen' ? 'yellow' : 'green'}">IA · ${LV[p.bot]}</span>${host ? `<span class="pl-act"><button class="mini" data-lvl="${p.id}" title="Changer le niveau">niveau</button><button class="mini" data-rm="${p.id}" aria-label="Retirer ${esc(p.name)}">×</button></span>` : ''}</div>`
    : `<div class="pl"><span class="dot"></span>${esc(p.name)}${p.host ? ' <span class="tag yellow">Hôte</span>' : ''}${p.id === L.you ? ' <span class="mut">(toi)</span>' : ''}${PREF[p.pref] ? ` <span class="mut small">${PREF[p.pref]}</span>` : ''}</div>`).join('')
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
  $('e-rank').innerHTML = m.ranking.map((v, i) => `<div class="rk ${v.arrested ? 'out' : ''}"><span>${i + 1}. ${esc(v.name)}${v.arrested ? ' <i>(arrêté)</i>' : ''}</span><b>${v.score} pts</b></div>`).join('') || '<div class="mut">Aucun Voyou</div>';
  $('btn-replay').hidden = !(m.replay && m.replay.length);
  $('e-gazette').innerHTML = m.headlines && m.headlines.length ? `<h2>La Gazette du lendemain</h2>${m.headlines.map((h) => `<div class="gz">${esc(h)}</div>`).join('')}` : '';
  $('e-titles').innerHTML = m.titles.map((t) => `<div class="title-card"><div class="disp">${esc(t.title)}</div><b>${esc(t.name)}</b><div class="mut">${esc(t.why)}</div></div>`).join('') || '<div class="mut">Partie trop sage pour décerner des titres.</div>';
}

$('name').value = store('blendit-name') || '';
$('btn-create').onclick = () => send({ type: 'create' });
$('btn-quick').onclick = () => send({ type: 'quick' });
$('btn-join').onclick = () => { const c = $('code').value.trim().toUpperCase(); if (c.length !== 4) return toast('Le code fait 4 lettres.'); send({ type: 'join', code: c }); };
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });
$('btn-start').onclick = () => send({ type: 'start' });
document.querySelectorAll('[data-bot]').forEach((b) => (b.onclick = () => send({ type: 'addBot', level: b.dataset.bot })));
$('l-pref').onchange = () => send({ type: 'pref', role: $('l-pref').value });
$('btn-leave').onclick = () => { location.href = '/'; };
$('btn-copy').onclick = async () => { const url = location.origin + '/?room=' + lobby.code; try { await navigator.clipboard.writeText(url); toast('Lien copié'); } catch { toast(url); } };
$('btn-back').onclick = () => { if (replay) replay.finish(); show('lobby'); send({ type: 'back' }); };
$('btn-replay').onclick = () => { if (lastEnd) startReplay(); };
const room = new URLSearchParams(location.search).get('room');
if (room) { $('code').value = room.toUpperCase(); if (store('blendit-name')) send({ type: 'join', code: room.toUpperCase() }); }
