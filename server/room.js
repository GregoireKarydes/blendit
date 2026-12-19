// Un salon : liste des joueurs, hôte, lancement et suivi d'une partie.
import { CFG } from '../shared/config.js';
import { Game } from './game.js';

export class Room {
  constructor(code, isPublic, onEmpty) {
    this.code = code; this.isPublic = isPublic; this.onEmpty = onEmpty;
    this.clients = new Map(); this.host = null; this.state = 'lobby'; this.game = null;
    this.order = []; this.hunterTurn = 0;
  }
  join(c) {
    if (this.clients.size >= CFG.MAX_PLAYERS) return 'Salon complet.';
    if (this.state !== 'lobby') return 'Une partie est en cours dans ce salon. Réessaie à la fin.';
    this.clients.set(c.id, c); c.room = this; this.order.push(c.id);
    if (!this.host) this.host = c.id;
    this.broadcastLobby();
    return null;
  }
  leave(c) {
    this.clients.delete(c.id); this.order = this.order.filter((id) => id !== c.id); c.room = null;
    if (this.game) this.game.leave(c.id);
    if (this.host === c.id) this.host = this.order[0] || null;
    if (!this.clients.size) { if (this.game) this.game.stop(); this.onEmpty(); return; }
    this.broadcastLobby();
  }
  broadcastLobby() {
    const players = this.order.map((id) => ({ id, name: this.clients.get(id).name, host: id === this.host }));
    for (const c of this.clients.values()) c.send({ type: 'lobby', code: this.code, isPublic: this.isPublic, players, you: c.id, host: this.host, state: this.state });
  }
  message(c, m) {
    if (m.type === 'start' && c.id === this.host && this.state === 'lobby') return this.start();
    if (m.type === 'back' && this.state === 'lobby') return this.broadcastLobby();
    if (this.game) this.game.message(c.id, m);
  }
  start() {
    const ids = [...this.order];
    let hunter = null;
    if (ids.length >= 2) { hunter = ids[this.hunterTurn % ids.length]; this.hunterTurn++; }
    this.state = 'game';
    this.game = new Game({
      players: ids.map((id) => this.clients.get(id)), hunter,
      onEnd: () => { this.state = 'lobby'; this.game = null; },
    });
    this.broadcastLobby();
  }
}
