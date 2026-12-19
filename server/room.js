// Un salon : joueurs humains, joueurs IA, hôte, préférences de rôle, lancement d'une partie.
import { CFG } from '../shared/config.js';
import { Game } from './game.js';
import { BOT_NAMES } from './bots.js';

const LEVELS = ['facile', 'moyen', 'fort'];
let botSeq = 1;

export class Room {
  constructor(code, isPublic, onEmpty) {
    this.code = code; this.isPublic = isPublic; this.onEmpty = onEmpty;
    this.clients = new Map(); this.bots = new Map(); this.prefs = new Map();
    this.host = null; this.state = 'lobby'; this.game = null; this.order = []; this.hunterTurn = 0; this.timers = [];
  }
  get size() { return this.clients.size + this.bots.size; }
  join(c) {
    if (this.state !== 'lobby') return 'Une partie est en cours dans ce salon. Réessaie à la fin.';
    if (this.size >= CFG.MAX_PLAYERS) { const b = [...this.bots.keys()].pop(); if (b == null) return 'Salon complet.'; this.removeBot(b); }
    const first = this.clients.size === 0;
    this.clients.set(c.id, c); c.room = this; this.order.push(c.id);
    if (!this.host) this.host = c.id;
    // Partie aléatoire sans personne : des IA arrivent une à une, comme des joueurs qui se connectent
    if (first && this.isPublic) ['moyen', 'facile', 'fort', 'moyen'].forEach((lv, k) => this.timers.push(setTimeout(() => { if (this.state === 'lobby' && this.size < 5) this.addBot(lv); }, 900 + k * 1300 + Math.random() * 900)));
    this.broadcastLobby();
    return null;
  }
  addBot(level) {
    if (this.size >= CFG.MAX_PLAYERS) return;
    const used = new Set([...this.bots.values()].map((b) => b.name).concat([...this.clients.values()].map((c) => c.name)));
    const name = BOT_NAMES.filter((n) => !used.has(n)).sort(() => Math.random() - 0.5)[0] || 'Joueur' + Math.floor(Math.random() * 999);
    const id = -(botSeq++);
    this.bots.set(id, { id, name, bot: LEVELS.includes(level) ? level : 'moyen', send: () => {} });
    this.order.push(id); this.broadcastLobby();
  }
  removeBot(id) { if (!this.bots.delete(id)) return; this.order = this.order.filter((x) => x !== id); this.prefs.delete(id); this.broadcastLobby(); }
  leave(c) {
    this.clients.delete(c.id); this.prefs.delete(c.id); this.order = this.order.filter((id) => id !== c.id); c.room = null;
    if (this.game) this.game.leave(c.id);
    if (this.host === c.id) this.host = this.order.find((id) => id > 0) || null;
    if (!this.clients.size) { this.timers.forEach(clearTimeout); if (this.game) this.game.stop(); this.onEmpty(); return; }
    this.broadcastLobby();
  }
  broadcastLobby() {
    const players = this.order.map((id) => {
      const b = this.bots.get(id);
      return b ? { id, name: b.name, bot: b.bot } : { id, name: this.clients.get(id).name, host: id === this.host, pref: this.prefs.get(id) || 'any' };
    });
    for (const c of this.clients.values()) c.send({ type: 'lobby', code: this.code, isPublic: this.isPublic, players, you: c.id, host: this.host, state: this.state });
  }
  message(c, m) {
    const isHost = c.id === this.host && this.state === 'lobby';
    if (m.type === 'start' && isHost) return this.start();
    if (m.type === 'addBot' && isHost) return this.addBot(m.level);
    if (m.type === 'removeBot' && isHost) return this.removeBot(Number(m.id));
    if (m.type === 'botLevel' && isHost) { const b = this.bots.get(Number(m.id)); if (b) { b.bot = LEVELS[(LEVELS.indexOf(b.bot) + 1) % 3]; this.broadcastLobby(); } return; }
    if (m.type === 'pref' && this.state === 'lobby') { this.prefs.set(c.id, ['any', 'voyou', 'chasseur'].includes(m.role) ? m.role : 'any'); return this.broadcastLobby(); }
    if (m.type === 'back' && this.state === 'lobby') return this.broadcastLobby();
    if (this.game) this.game.message(c.id, m);
  }
  start() {
    const ids = [...this.order];
    let hunter = null;
    if (ids.length >= 2) {
      const wants = ids.filter((id) => this.prefs.get(id) === 'chasseur');
      const pool = wants.length ? wants : ids.filter((id) => this.prefs.get(id) !== 'voyou');
      const list = pool.length ? pool : ids;
      hunter = list[this.hunterTurn % list.length]; this.hunterTurn++;
    }
    this.state = 'game';
    this.game = new Game({
      players: ids.map((id) => this.clients.get(id) || this.bots.get(id)), hunter,
      onEnd: () => { this.state = 'lobby'; this.game = null; this.broadcastLobby(); },
    });
    this.broadcastLobby();
  }
}
