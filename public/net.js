// P2P networking (PeerJS / WebRTC), the same approach as the mahjong game:
// the host opens the room with the room code as its Peer ID and runs the game in a Web
// Worker; friends connect to that ID. PeerJS's public server only introduces the two
// browsers — game data flows directly between players (WebRTC is encrypted).
import { Peer } from 'peerjs';

const PREFIX = 'yarnbound-v1-';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TIMEOUT = 15000;
const HOST_ID = 1;

export function randomCode(n = 4) {
  let s = '';
  for (const x of crypto.getRandomValues(new Uint8Array(n))) s += ALPHA[x % ALPHA.length];
  return s;
}
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const peerId = code => PREFIX + code.toLowerCase();

function withTimeout(p, ms, msg) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
}

function openPeer(id) {
  return withTimeout(new Promise((resolve, reject) => {
    const p = id ? new Peer(id) : new Peer();
    p.on('open', () => resolve(p));
    p.on('error', e => { p.destroy(); reject(e); });
  }), TIMEOUT, '連不上配對伺服器，請檢查網路');
}

/** Host a room. Returns { code, send, close }. */
export async function hostRoom(onMessage, onClose) {
  let peer = null, code = '';
  for (let attempt = 0; attempt < 5 && !peer; attempt++) {
    code = randomCode();
    try { peer = await openPeer(peerId(code)); }
    catch (e) { if (e.type !== 'unavailable-id') throw e; }
  }
  if (!peer) throw new Error('開房失敗，請再試一次');

  const worker = new Worker(new URL('./host-worker.js', import.meta.url), { type: 'module' });
  const conns = new Map();   // id -> DataConnection
  let nextId = HOST_ID + 1;
  let closed = false;

  worker.onmessage = ({ data }) => {
    if (data.type !== 'send') return;
    if (data.id === HOST_ID) { onMessage(data.m); return; }
    const c = conns.get(data.id);
    if (!c || !c.open) return;
    try { c.send(data.m); } catch { /* channel closing */ }
    if (data.m.fatal) setTimeout(() => c.close(), 500);
  };
  worker.onerror = e => console.error('host worker', e);
  worker.postMessage({ type: 'init', code });
  worker.postMessage({ type: 'connect', id: HOST_ID });

  peer.on('connection', conn => {
    const id = nextId++;
    const drop = () => {
      if (!conns.has(id)) return;
      conns.delete(id);
      worker.postMessage({ type: 'disconnect', id });
    };
    conn.on('open', () => {
      conns.set(id, conn);
      worker.postMessage({ type: 'connect', id });
    });
    conn.on('data', m => worker.postMessage({ type: 'msg', id, m }));
    conn.on('close', drop);
    conn.on('error', drop);
  });
  // losing the signalling server doesn't drop players already connected; reconnect so new ones can join
  peer.on('disconnected', () => { if (!closed) setTimeout(() => !closed && peer.reconnect(), 1000); });
  peer.on('error', e => console.warn('peer', e.type));

  return {
    code,
    send: m => worker.postMessage({ type: 'msg', id: HOST_ID, m }),
    close() {
      if (closed) return;
      closed = true;
      worker.terminate();
      peer.destroy();
      onClose && onClose('closed');
    },
  };
}

/** Join a friend's room. Returns { code, send, close }. */
export async function joinRoom(rawCode, onMessage, onClose) {
  const code = cleanCode(rawCode);
  const peer = await openPeer();
  let closed = false;
  const conn = await withTimeout(new Promise((resolve, reject) => {
    const c = peer.connect(peerId(code), { reliable: true, serialization: 'json' });
    c.on('open', () => resolve(c));
    c.on('error', reject);
    peer.on('error', e => reject(e.type === 'peer-unavailable' ? new Error('找不到這個房間，代碼對嗎？') : e));
  }), TIMEOUT, '連不上房主，代碼對嗎？').catch(e => { peer.destroy(); throw e; });

  conn.on('data', m => onMessage(m));
  const end = why => {
    if (closed) return;
    closed = true;
    peer.destroy();
    onClose && onClose(why);
  };
  conn.on('close', () => end('host-left'));
  conn.on('error', () => end('host-left'));

  return {
    code,
    send: m => { if (conn.open) try { conn.send(m); } catch { /* closing */ } },
    close: () => end('closed'),
  };
}
