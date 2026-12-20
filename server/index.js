// Serveur HTTP (fichiers du client) + WebSocket (salons et parties).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';
import { CFG } from '../shared/config.js';

// Mode test : intervalles raccourcis (BLENDIT_FAST=1).
if (process.env.BLENDIT_FAST) Object.assign(CFG, { CLUE_EVERY: 6, DENOUNCE_EVERY: 12, CONTRACT_COOLDOWN: 3, PRACTICE_DURATION: Number(process.env.BLENDIT_PRACTICE) || 300, GAME_DURATION: Number(process.env.BLENDIT_GAME) || 480 });

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream' };

function serve(req, res) {
  let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') url = '/client/index.html';
  else if (url === '/demo' || url === '/demo.html') url = '/demo.html';
  else if (url.startsWith('/vendor/three/') && process.env.LOCAL_THREE) url = '/node_modules/three/' + url.slice('/vendor/three/'.length);
  else if (!url.startsWith('/shared/') && !url.startsWith('/client/') && !url.startsWith('/docs/')) url = '/client' + url;
  const file = path.join(ROOT, path.normalize(url));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Introuvable'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    // Hors ligne (LOCAL_THREE=1) : Three.js est servi depuis node_modules au lieu du CDN.
    if (process.env.LOCAL_THREE && /\.html$/.test(file)) data = String(data).replaceAll('https://cdn.jsdelivr.net/npm/three@0.170.0/', '/vendor/three/');
    res.end(data);
  });
}

const server = http.createServer(serve);
const wss = new WebSocketServer({ server });
const rooms = new Map();
let nextId = 1;

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function newCode() {
  let c; do { c = Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join(''); } while (rooms.has(c));
  return c;
}
const cleanName = (n) => String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Anonyme';

wss.on('connection', (ws) => {
  const client = { id: nextId++, ws, name: 'Anonyme', room: null, send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); } };
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'hello') { client.name = cleanName(m.name); return client.send({ type: 'welcome', id: client.id }); }
    if (m.type === 'create' || m.type === 'join' || m.type === 'quick') {
      if (client.room) client.room.leave(client);
      let room = null;
      if (m.type === 'join') { room = rooms.get(String(m.code || '').toUpperCase()); if (!room) return client.send({ type: 'error', text: 'Salon introuvable.' }); }
      if (m.type === 'quick') room = [...rooms.values()].find((r) => r.isPublic && r.state === 'lobby' && r.clients.size < 11) || null;
      if (!room) { const code = newCode(); room = new Room(code, m.type === 'quick' || !!m.public, () => rooms.delete(code)); rooms.set(code, room); }
      const err = room.join(client);
      if (err) client.send({ type: 'error', text: err });
      return;
    }
    if (client.room) client.room.message(client, m);
  });
  ws.on('close', () => { if (client.room) client.room.leave(client); });
});

server.listen(PORT, () => console.log(`BLENDIT sur http://localhost:${PORT}`));
