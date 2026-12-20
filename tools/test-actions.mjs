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
const tp = (p, x, z) => { p.x = x; p.z = z; };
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
ok(box[2].some((m) => m.kind === 'flee' && m.ids.length > 0), 'la foule part en courant après le meurtre');
// 2. la cible : points (couteau ou poussée selon l'eau), nouvelle cible ensuite
step(MODE.KILL.pousser.cd + 1);
const T = g.target.id; q = npcPos(g.city.people[T], g.t); far(q); tp(a, q.x + 0.4, q.z);
g.message(1, { type: 'act', a: 'kill' });
ok(g.dead.has(T) && a.score > 0, 'cible tuée : ' + a.score + ' pts');
ok(!g.target && box[2].some((m) => m.type === 'target' && m.id === null && m.by === 'Greg'), 'tout le monde apprend qui a eu la cible');
step(MODE.NEXT_TARGET + 0.5); ok(g.target && g.target.id !== T, 'nouvelle cible commune');
// 3. bombe ramassée sur une caisse puis collée : explosion
const cr = g.crates.find((k) => g.t >= k.backAt); far(cr); tp(a, cr.x + 5, cr.z);
g.message(1, { type: 'state', x: cr.x, z: cr.z, yaw: 0 }); ok(a.bomb, 'bombe ramassée sur une caisse');
q = npcPos(g.city.people[g.target.id], g.t); tp(a, q.x + 0.4, q.z); g.message(1, { type: 'act', a: 'kill' });
ok(!a.bomb && g.bombs.length === 1, 'bombe collée sur la cible'); tp(a, q.x + 40, q.z + 40);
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
ok(b.down && c.score === MODE.ARREST_PTS && b.score === 15, 'arrestation : +25 pour la police, moitié des points pour le Voyou');
step(2); n = alive((n) => n.id !== g.target?.id); q = npcPos(n, g.t); far(q); tp(c, q.x + 0.4, q.z); c.cd = {};
g.message(3, { type: 'act', a: 'arrest' });
ok(c.score === MODE.ARREST_PTS - MODE.BAVURE_PTS && c.stuck > g.t, 'bavure : −10 et bloqué');
step(MODE.BAVURE_STUN + MODE.DOWN);
// 6. piège : le Voyou est bloqué et repéré ; fumigène pour s'en sortir
tp(c, 500, 500); tp(a, 503, 500); c.cd = {}; g.message(3, { type: 'tool', tool: 'trap' }); ok(g.traps.length === 1, 'piège posé');
tp(c, 560, 560); g.message(1, { type: 'state', x: 500.3, z: 500, yaw: 0 });
ok(a.stuck > g.t && g.marks.some((k) => k.aid === a.aid), 'Voyou pris au piège : bloqué et repéré');
a.cd = {}; g.message(1, { type: 'tool', tool: 'smoke' });
ok(a.stuck === 0 && !g.marks.some((k) => k.aid === a.aid) && g.smokes.length === 1, 'fumigène : libéré et plus repéré');
// 7. changement de tenue
const look0 = JSON.stringify(a.look); g.message(1, { type: 'tool', tool: 'outfit' });
ok(JSON.stringify(a.look) !== look0 && box[3].some((m) => m.type === 'look' && m.aid === a.aid), 'nouvelle tenue envoyée à tous');
step(MODE.OUTFIT_TIME + 0.5);
// 8. caméra : alerte « action suspecte »
tp(c, 600, 600); c.cd = {}; g.message(3, { type: 'tool', tool: 'cam' }); tp(c, 700, 700); ok(g.cams.length === 1, 'caméra posée');
a.cd = {}; tp(a, 604, 600); g.message(1, { type: 'state', x: 604, z: 600, running: true });
ok(last(3, (m) => m.kind === 'camAlert'), 'la caméra signale quelqu’un qui court');
// 9. gilet : l'attaque sur la cible rate
step(1); if (!g.target) step(MODE.NEXT_TARGET + 0.5);
q = npcPos(g.city.people[g.target.id], g.t); far(q); tp(c, q.x + 1, q.z); c.cd = {}; g.message(3, { type: 'tool', tool: 'vest' });
ok(g.vest && g.vest.npc === g.target.id, 'gilet glissé à la cible');
tp(c, q.x + 50, q.z); tp(a, q.x + 0.4, q.z); a.cd = {}; a.stuck = 0; const Tv = g.target.id; g.message(1, { type: 'act', a: 'kill' });
ok(!g.dead.has(Tv) && a.stuck > g.t, 'le gilet sauve la cible et sonne l’agresseur');
// 10. leurre : attaquer le sosie piège le Voyou
step(MODE.VEST_STUN + 0.5); c.cd = {}; q = npcPos(g.city.people[g.target.id], g.t); tp(c, q.x + 2, q.z); g.message(3, { type: 'tool', tool: 'decoy' });
const dc = g.decoys[0]; ok(!!dc, 'leurre en place'); far(dc); tp(a, dc.x + 0.3, dc.z); a.cd = {}; a.stuck = 0;
g.message(1, { type: 'act', a: 'kill' }); ok(a.stuck > g.t && !g.decoys.length, 'le Voyou tombe dans le leurre');
// 11. pas de Gazette pendant la partie
step(60); ok(!box[1].some((m) => m.type === 'news'), 'plus de Gazette pendant la partie');
console.log(fails ? fails + ' échec(s)' : 'tout est bon');
process.exit(fails ? 1 : 0);
