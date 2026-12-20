// Test des actions : innocent, temps de recharge, bombe, incendie, poussée à l'eau, cachette.  node tools/test-actions.mjs
let now = 1e12; Date.now = () => now;
const { Game } = await import('../server/game.js');
const { npcPos, isWater } = await import('../shared/city.js');
const { CFG } = await import('../shared/config.js');
const msgs = []; const me = { id: 1, name: 'Greg', send: (m) => msgs.push(m) };
const g = new Game({ players: [me], hunter: null, onEnd: () => {} }); clearInterval(g.timer);
const step = (s) => { for (let k = 0; k < s * 20; k++) { now += 50; g.tick(); } };
step(5); g.forceAct = 3; g.act = 3; // tout débloquer pour tester
const p = g.players.get(1); const ok = (c, t) => console.log(c ? 'OK  ' : 'FAIL', t);
const last = (f) => [...msgs].reverse().find(f);
const teleport = (x, z) => { p.x = x; p.z = z; };
const alive = (pred) => g.city.people.find((n) => !g.dead.has(n.id) && !npcPos(n, g.t).hidden && pred(n));
// 1. couteau sur un innocent : 0 point
let n = alive((n) => n.id !== p.contract.target); let q = npcPos(n, g.t); teleport(q.x + 0.5, q.z);
const s0 = p.score; g.message(1, { type: 'act', a: 'knife', x: p.x, z: p.z });
ok(g.dead.size >= 1 && p.score === s0 && p.stats.innocents === 1, 'innocent tué, 0 point');
// 2. temps de recharge
n = alive((n) => true); q = npcPos(n, g.t); teleport(q.x + 0.5, q.z); const d0 = g.dead.size;
g.message(1, { type: 'act', a: 'knife', x: p.x, z: p.z });
ok(g.dead.size === d0 && last((m) => m.kind === 'cooldown'), 'couteau en recharge');
step(9);
// 3. couteau sur la cible : points
const T = g.city.people[p.contract.target]; q = npcPos(T, g.t); teleport(q.x + 0.5, q.z);
g.message(1, { type: 'act', a: 'knife', x: p.x, z: p.z }); ok(p.score > s0, 'cible tuée au couteau : ' + p.score + ' pts');
// 4. bombe : explosion après le compte à rebours, voiture détruite
step(11);
const car = g.cars.find((c) => !c.wreck && !c.sinking); teleport(car.x + 2, car.z);
g.message(1, { type: 'act', a: 'bomb', carId: car.id, x: p.x, z: p.z });
ok(g.bombs.length === 1, 'bombe posée'); step(CFG.BOMB_TIMER + 1);
ok(car.wreck && msgs.some((m) => m.kind === 'boom'), 'BOUM, voiture détruite');
// 5. incendie d'une voiture avec quelqu'un dans le coffre
const car2 = g.cars.find((c) => !c.wreck && !c.sinking && c.id !== car.id);
n = alive(() => true); car2.trunk = n.id; g.dead.add(n.id); teleport(car2.x + 2, car2.z);
g.message(1, { type: 'act', a: 'burn', carId: car2.id, x: p.x, z: p.z }); ok(car2.burnT >= 0, 'voiture en feu'); step(CFG.BURN_TIME + 1);
ok(car2.wreck && g.dead.has(n.id) && msgs.some((m) => m.kind === 'kill' && m.method === 'incendie'), 'victime du coffre brûlée');
// 6. pousser à l'eau
n = alive((n) => { const q = npcPos(n, g.t); return g.nearWater(q.x, q.z, CFG.PUSH_WATER); });
if (n) { q = npcPos(n, g.t); teleport(q.x + 0.5, q.z); g.message(1, { type: 'act', a: 'push', x: p.x, z: p.z }); ok(g.dead.has(n.id), 'passant poussé à l’eau'); } else console.log('--   aucun passant au bord de l’eau');
// 7. cachette : maison vide, puis propriétaire qui rentre
const h = g.houses.find((h) => !h.occ); teleport(h.x, h.z);
g.message(1, { type: 'act', a: 'hide', house: h.id, x: p.x, z: p.z }); ok(!!p.hidden, 'caché dans une maison vide');
let k = 0; while (p.hidden && k++ < 2400) step(0.05);
ok(!p.hidden && msgs.some((m) => m.kind === 'alarm'), `propriétaire rentré au bout de ${(k * 0.05).toFixed(1)} s : alarme`);
const h2 = g.houses.find((h) => h.occ && h.guest == null); teleport(h2.x, h2.z); const a0 = p.stats.alarmes;
g.message(1, { type: 'act', a: 'hide', house: h2.id, x: p.x, z: p.z }); ok(!p.hidden && p.stats.alarmes === a0 + 1, 'maison occupée : dehors avec alarme');
// 8. probabilité de se faire surprendre selon la durée
let surv = [10, 20, 30].map((s) => Math.exp(-(CFG.HOUSE_RISK_BASE * s + CFG.HOUSE_RISK_GROWTH * s * s / 2)));
console.log('chance de rester tranquille 10/20/30 s :', surv.map((v) => Math.round(v * 100) + '%').join(' / '));
console.log('Gazette :', msgs.filter((m) => m.type === 'news').length, 'brèves ; ex :', msgs.filter((m) => m.type === 'news').slice(-2).map((m) => m.text).join(' | '));
// 9. un Voyou en élimine un autre
const m2 = []; const a = { id: 11, name: 'A', send: (m) => m2.push(m) }, bb = { id: 12, name: 'B', send: () => {} };
const g2 = new Game({ players: [a, bb], hunter: null, onEnd: () => {} }); clearInterval(g2.timer);
for (let k = 0; k < 100; k++) { now += 50; g2.tick(); }
const pa = g2.players.get(11), pb = g2.players.get(12);
pb.x = pa.x + 0.8; pb.z = pa.z; // B juste à côté de A, loin des passants ? on vide les passants proches pour le test
for (const n of g2.city.people) { const q = npcPos(n, g2.t); if (Math.hypot(q.x - pa.x, q.z - pa.z) < 5) g2.dead.add(n.id); }
g2.message(11, { type: 'act', a: 'knife', x: pa.x, z: pa.z });
ok(pb.arrested && pb.killed && pa.score === CFG.PLAYER_KILL_PTS, 'Voyou éliminé par un autre : +' + pa.score + ' pts, la victime devient indic');
g2.stop();
process.exit(0);
