// Chat vocal de proximité (WebRTC, de pair à pair). Le serveur ne fait que relayer la mise en relation
// et dit à chacun à quel volume entendre les autres (selon la distance en jeu, plein volume au salon).
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
let send = null, myId = null, stream = null, on = false, peers = new Map(), vols = null;

export function initVoice(sendFn) { send = sendFn; }
export function voiceOn() { return on; }
export async function setMic(v) {
  if (v && !stream) {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { return false; }
  }
  on = v;
  if (stream) for (const t of stream.getAudioTracks()) t.enabled = v;
  // micro activé après coup : on ajoute la piste aux connexions existantes (renégociation)
  if (v && stream) for (const P of peers.values()) if (!P.sending) { P.sending = true; for (const t of stream.getTracks()) P.pc.addTrack(t, stream); }
  send({ type: 'mic', on: v });
  return true;
}
// Appelé à chaque mise à jour du salon : on se connecte aux joueurs humains qui ont un micro (ou qui écoutent)
export function syncPeers(lobby) {
  myId = lobby.you;
  const others = lobby.players.filter((p) => !p.bot && p.id !== myId && (p.mic || on));
  const ids = new Set(others.map((p) => p.id));
  for (const [id, P] of peers) if (!ids.has(id)) { P.pc.close(); P.audio.remove(); peers.delete(id); }
  for (const p of others) if (!peers.has(p.id) && (on || p.mic) && myId < p.id) connect(p.id, true); // le plus petit identifiant appelle
}
function connect(id, initiator) {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const audio = document.createElement('audio'); audio.autoplay = true; document.body.appendChild(audio);
  const P = { pc, audio, ready: initiator, sending: !!stream }; peers.set(id, P);
  if (stream) for (const t of stream.getTracks()) pc.addTrack(t, stream);
  else if (initiator) pc.addTransceiver('audio', { direction: 'recvonly' });
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'connected') P.ready = true; };
  pc.ontrack = (e) => { audio.srcObject = e.streams[0] || new MediaStream([e.track]); applyVol(id); };
  pc.onicecandidate = (e) => { if (e.candidate) send({ type: 'rtc', to: id, data: { ice: e.candidate } }); };
  pc.onnegotiationneeded = async () => { if (!P.ready || pc.signalingState !== 'stable') return; await pc.setLocalDescription(await pc.createOffer()); send({ type: 'rtc', to: id, data: { sdp: pc.localDescription } }); };
  return P;
}
export async function onSignal(m) {
  let P = peers.get(m.from);
  if (!P) P = connect(m.from, false);
  const { pc } = P, d = m.data || {};
  try {
    if (d.sdp) {
      await pc.setRemoteDescription(d.sdp);
      if (d.sdp.type === 'offer') { await pc.setLocalDescription(await pc.createAnswer()); send({ type: 'rtc', to: m.from, data: { sdp: pc.localDescription } }); }
    } else if (d.ice) await pc.addIceCandidate(d.ice);
  } catch (e) { console.warn('voix', e); }
}
// volumes envoyés par le serveur pendant la partie ; null = tout le monde à plein volume (salon, fin)
export function setVolumes(v) { vols = v || null; for (const id of peers.keys()) applyVol(id); }
function applyVol(id) { const P = peers.get(id); if (P) P.audio.volume = vols ? Math.max(0, Math.min(1, vols[id] ?? 0)) : 1; }
export function peerStates() { return [...peers.entries()].map(([id, P]) => [id, P.pc.connectionState]); }
