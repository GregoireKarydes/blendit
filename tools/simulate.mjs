// Simule une partie complète entre IA, en accéléré et sans navigateur : node tools/simulate.mjs [facile|moyen|fort]
// Simulation accélérée d'une partie avec des IA (sans navigateur).
let now = 1e12; const realNow = Date.now; Date.now = () => now;
const { Room } = await import('../server/room.js');
const hunterLevel = process.argv[2] || 'moyen';
const LOG = []; let END = null; const NEWS = [];
const fake = { id: 1, name: 'Greg', room: null, send: (m) => { if (m.type === 'end') END = m; if (m.type === 'news') NEWS.push(m.text); if (m.type === 'ev' && ['arrest', 'bavure', 'denounce', 'pkill', 'camAlert'].includes(m.kind)) LOG.push(`${(room.game?.t || 0).toFixed(0)}s ${m.text}`); } };
const room = new Room('TEST', false, () => {});
room.join(fake); room.prefs.set(1, 'voyou');
room.addBot(hunterLevel); for (const l of ['fort', 'moyen', 'facile', 'moyen', 'fort']) room.addBot(l);
room.start(); const g = room.game; clearInterval(g.timer);
const t0 = realNow();
for (let i = 0; i < 20000 && !g.ended; i++) { now += 50; g.tick(); }
console.log('hunter level', hunterLevel, '| sim time', g.t.toFixed(0), 's | real', ((realNow() - t0) / 1000).toFixed(1), 's');
for (const p of g.players.values()) console.log(p.role.padEnd(8), (p.bot || 'humain').padEnd(7), p.name.padEnd(16), 'score', String(p.score).padStart(4), JSON.stringify(p.stats));
console.log(LOG.slice(0, 14).join('\n'));
console.log('END', JSON.stringify({ winner: END?.winner, hunter: END?.hunter, titles: END?.titles?.map((x) => x.title), replay: END?.replay?.map((r) => r.title + ' ' + r.frames.length) }));
console.log('ambiance', JSON.stringify(g.city.ambiance), 'N', g.city.N, 'river', !!g.city.river, 'NEWS', NEWS.length); console.log(NEWS.slice(0, 12).join('\n'));
process.exit(0);
