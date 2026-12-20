// Test des règles « même cible pour tous » : une seule touche pour tuer, bombe, poussée, police, outils.  node tools/test-actions.mjs
let now = 1e12; Date.now = () => now;
const { Game } = await import('../server/game.js');
const { npcPos } = await import('../shared/city.js');
const { MODE } = await import('../shared/config.js');
const box = { 1: [], 2: [], 3: [] }; const mk = (id, name) => ({ id, name, send: (m) => box[id].push(m) });
const g = new Game({ players: [mk(1, 'Greg'), mk(2, 'Alice'), mk(3, 'Flic')], hunter: 3, onEnd: () => {} }); clearInterval(g.timer);
const step = (s) => { for (let k = 0; k < s * 20; k++) { now += 50; g.tick(); } };
let fails = 0; const ok = (c, t) => { if (!c) fails++; console.log(c ? 'OK  ' : 'FAIL', t); };
const P = (id) => g.players.get(id), last = (id, f) => [...box[id]].reverse().find(f);
const tp = (p, x, z) => { p.x = x; p.z = z; p.aim = { t: g.t - 2, px: x, pz: z }; }; // touche E déjà maintenue
const far = (q) => [...g.players.values()].forEach((o, i) => tp(o, q.x + 60 + i * 15, q.z + 60));
const alive = (pred) => g.city.people.find((n) => !g.dead.has(n.id) && !npcPos(n, g.t).hidden && pred(n));
step(5);
const a = P(1), b = P(2), c = P(3);
ok(g.target && box[1].some((m) => m.type === 'target' && m.id === g.target.id) && box[3].some((m) => m.type === 'target' && m.id === g.target.id), 'tout le monde (police comprise) connaît la même cible');
// 1. une seule touche sur un innocent : 0 point, et la foule fuit
let n = alive((n) => n.id !== g.target.id && Math.hypot(npcPos(n, g.t).x - npcPos(g.city.people[g.target.id], g.t).x, npcPos(n, g.t).z - npcPos(g.city.people[g.target.id], g.t).z) > 10);
let q = npcPos(n, g.t); far(q); tp(a, q.x + 0.4, q.z); a.cd = {};
g.message(1, { type: 'act', a: 'kill' });
ok(a.score === 0 && a.stats.innocents === 1, 'innocent tué avec E : 0 point');
ok(box[2].some((m) => (m.kind === 'flee' && m.ids.length > 0) || (m.kind === 'kill' && m.quiet)), 'la foule fuit (ou le meurtre passe inaperçu)');
// 2. la cible : points (couteau ou poussée selon l'eau), nouvelle cible ensuite
step(MODE.KILL.pousser.cd + 1);
const T = g.target.id; q = npcPos(g.city.people[T], g.t); far(q); tp(a, q.x + 0.4, q.z);
g.message(1, { type: 'act', a: 'kill' });
ok(g.dead.has(T) && a.score > 0, 'cible tuée : ' + a.score + ' pts');
ok(!g.target && box[2].some((m) => m.type === 'target' && m.id === null && m.by === 'Greg'), 'tout le monde apprend qui a eu la cible');
step(MODE.NEXT_TARGET + 0.5); ok(g.target && g.target.id !== T, 'nouvelle cible commune');
// 3. bombe ramassée sur une caisse puis collée : explosion
const cr = g.crates.find((k) => g.t >= k.backAt && k.type === 'bombe'); a.item = null; far(cr); tp(a, cr.x + 5, cr.z);
g.message(1, { type: 'state', x: cr.x, z: cr.z, yaw: 0 }); ok(a.item === 'bombe', 'bombe ramassée par terre');
q = npcPos(g.city.people[g.target.id], g.t); tp(a, q.x + 0.4, q.z); g.message(1, { type: 'act', a: 'kill', useItem: true });
ok(!a.item && g.bombs.length === 1, 'bombe collée sur la cible'); tp(a, q.x + 40, q.z + 40);
const s1 = a.score; step(MODE.STICKY + 0.5); ok(a.score > s1, 'BOUM : la cible saute (' + (a.score - s1) + ' pts)');
step(MODE.NEXT_TARGET + 0.5);
// 4. tuer un autre joueur : +30, et lui revient avec la moitié de ses points
b.score = 40; a.cd = {}; tp(b, 300, 300); tp(c, 330, 300); tp(a, 300.6, 300);
const s2 = a.score; g.message(1, { type: 'act', a: 'kill' });
ok(a.score === s2 + MODE.PLAYER_KILL && b.down && b.score === 20, 'Voyou tué par un Voyou : +30, victime à moitié de ses points');
ok(last(2, (m) => m.type === 'down'), 'la victime reçoit sa kill cam');
step(MODE.DOWN + 0.3); ok(!b.down && last(2, (m) => m.type === 'respawn'), 'retour en jeu après ' + MODE.DOWN + ' s');
// 5. police : arrêter un Voyou, bavure sur un innocent
step(2); tp(b, 400, 400); tp(c, 400.6, 400); tp(a, 450, 450); b.score = 30;
g.message(3, { type: 'act', a: 'kill' });
ok(b.down && c.score === 15 && b.score === 15, 'arrestation : le policier prend la moitié des points du Voyou');
step(2); n = alive((n) => n.id !== g.target?.id); q = npcPos(n, g.t); far(q); tp(c, q.x + 0.4, q.z); c.cd = {};
g.message(3, { type: 'act', a: 'arrest' });
ok(c.score === 15 && c.cd.arrest > g.t + MODE.MISS_LOCK - 1 && !box[1].some((m) => m.kind === 'miss'), 'arrestation ratée : menottes bloquées en secret');
step(MODE.DOWN + 1);
// 6. fumigène et changement de tenue ; la police n'a plus d'outils
tp(a, 503, 500); a.cd = {}; a.stuck = g.t + 3; g.mark(a, 5);
a.item = 'fumi'; g.message(1, { type: 'tool', tool: 'smoke' });
ok(a.stuck === 0 && !g.marks.some((k) => k.aid === a.aid) && g.smokes.length === 1, 'fumigène : libéré et plus repéré');
const look0 = JSON.stringify(a.look); a.item = 'tenue'; g.message(1, { type: 'tool', tool: 'outfit' });
ok(JSON.stringify(a.look) !== look0 && box[3].some((m) => m.type === 'look' && m.aid === a.aid), 'nouvelle tenue envoyée à tous');
c.cd = {}; tp(c, 600, 600); for (const tool of ['trap', 'cam', 'decoy', 'vest', 'flair']) g.message(3, { type: 'tool', tool });
ok(!g.traps.length && !g.cams.length && !g.decoys.length && !g.vest, 'la police n’a plus que l’observation et E');
// 10. il faut maintenir E : un clic sec ne tue pas
step(2); if (!g.target) step(MODE.NEXT_TARGET + 0.5);
q = npcPos(g.city.people[g.target.id], g.t); far(q); tp(a, q.x + 0.4, q.z); a.aim = null; a.cd = {}; a.stuck = 0;
const before = g.dead.size; g.message(1, { type: 'act', a: 'kill' }); ok(g.dead.size === before + 1, 'un coup sec sur E suffit (façon Among Us)'); step(MODE.KILL.couteau.cd + 0.5); if (!g.target) step(MODE.NEXT_TARGET + 0.5);
// 10b. meurtre sans témoin : corps découvert plus tard, bonus discret
const sx = 2000, sz = 2000; // loin de tout le monde : on place la cible artificiellement
q = npcPos(g.city.people[g.target.id], g.t); const witnesses = g.city.people.filter((n) => n.id !== g.target.id && !g.dead.has(n.id) && Math.hypot(npcPos(n, g.t).x - q.x, npcPos(n, g.t).z - q.z) < MODE.KILL.couteau.noise).length;
if (!witnesses && !g.nearWater(q.x, q.z, MODE.PUSH_WATER)) { tp(a, q.x + 0.4, q.z); box[3].length = 0; g.message(1, { type: 'act', a: 'kill' });
  ok(box[3].some((m) => m.kind === 'kill' && m.quiet) && !box[3].some((m) => m.kind === 'alert'), 'meurtre discret : pas d’alerte tout de suite');
  step(MODE.DISCOVER + 0.3); ok(box[3].some((m) => m.kind === 'discover'), 'le corps est découvert ' + MODE.DISCOVER + ' s plus tard'); }
else console.log('--   (cible entourée de témoins : test du meurtre discret sauté)');
// 12. bus : monter à un arrêt quand le bus est là, descendre au suivant
{ const { busPos } = await import('../shared/city.js'); a.stuck = 0; a.down = null; a.mode = 'foot';
  let st = null, tries = 0; while (!st && tries++ < 400) { step(0.5); for (const s2 of g.city.stops) if (g.city.buses.some((b) => { const q = busPos(b, g.t); return q.stopX === s2.x && q.side === s2.side && q.leave > 1; })) { st = s2; break; } }
  tp(a, st.x, st.z); g.message(1, { type: 'act', a: 'bus' }); ok(a.mode === 'bus', 'monter dans le bus à l’arrêt');
  const x0 = a.x; step(12); ok(Math.abs(a.x - x0) > 5, 'le bus emmène le joueur (' + Math.round(Math.abs(a.x - x0)) + ' m)');
  let k = 0; while (a.mode === 'bus' && k++ < 120) { step(0.5); g.message(1, { type: 'act', a: 'busout' }); } ok(a.mode === 'foot', 'descendre à l’arrêt suivant'); }
// 13. toilettes : se cacher, puis quelqu'un ouvre la porte
{ const { wcNpcBusy } = await import('../shared/city.js'); const w = g.city.toilets.find((w2) => !wcNpcBusy(w2, g.t) && !wcNpcBusy(w2, g.t + 2)) || g.city.toilets[0];
  let k = 0; while (wcNpcBusy(w, g.t) && k++ < 200) step(0.5);
  tp(a, w.dx, w.dz); g.message(1, { type: 'act', a: 'wc', id: w.id }); ok(a.mode === 'wc', 'se cacher dans les toilettes');
  tp(b, w.dx + 0.5, w.dz); b.down = null; b.mode = 'foot'; b.stuck = 0; g.message(2, { type: 'act', a: 'wcopen', id: w.id });
  ok(a.mode === 'foot' && box[1].some((m) => m.kind === 'wcopen' && m.who === 'player'), 'un autre ouvre la porte : démasqué et sorti'); }
// 11. pas de Gazette pendant la partie
step(60); ok(!box[1].some((m) => m.type === 'news'), 'plus de Gazette pendant la partie');
console.log(fails ? fails + ' échec(s)' : 'tout est bon');
process.exit(fails ? 1 : 0);
