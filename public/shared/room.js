// Yarnbound room: lobby, players and the authoritative game for one room.
// Transport-agnostic: runs in the host's browser (inside a Web Worker) and in tests.
// Each client is { id, send(msg) }; messages are the same JSON objects the client speaks.

import { Game } from './sim.js';
import { EMOTES } from './emotes.js';
import { LEVELS, CHAPTERS, LEVELS_PER_CHAPTER, unlockedCount } from './levels.js';

export const MAX_PLAYERS = 8;
export const NUM_CHARS = 8;   // characters in art.js CHARACTERS
const SNAP_EVERY = 2;   // send a snapshot every 2 ticks (30 Hz); clients interpolate

function cleanCleared(list) {
  const out = new Set();
  if (Array.isArray(list)) for (const i of list.slice(0, 200)) if (Number.isInteger(i) && i >= 0 && i < LEVELS.length) out.add(i);
  return out;
}

export function cleanName(s) {
  s = String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
  return s || '毛球';
}

export class Room {
  constructor(code) {
    this.code = code;
    this.clients = new Map();   // id -> {id, send, name, char, input, ping, joined}
    this.order = [];            // join order = yarn chain order
    this.hostId = null;
    this.game = null;           // null while in the lobby
    this.levelIndex = 0;
    this.finished = false;
    this.ticks = 0;
  }

  get inGame() { return !!this.game; }

  broadcast(msg) { for (const c of this.clients.values()) if (c.joined) c.send(msg); }

  lobbyState() {
    return {
      t: 'lobby', code: this.code, host: this.hostId, inGame: this.inGame,
      level: this.levelIndex, finished: this.finished,
      levels: LEVELS.map(l => l.name),
      chapters: CHAPTERS.map(c => c.name), perChapter: LEVELS_PER_CHAPTER,
      cleared: [...this.cleared()].sort((a, b) => a - b), unlocked: this.unlocked(),
      players: this.order.map(id => {
        const c = this.clients.get(id);
        return { id, name: c.name, char: c.char, ping: c.ping || 0 };
      }),
    };
  }

  sendLobby() { this.broadcast(this.lobbyState()); }

  // Progress: a level is open once the one before it is cleared by anyone in the room.
  cleared() {
    const all = new Set();
    for (const c of this.clients.values()) if (c.joined) for (const i of c.cleared) all.add(i);
    return all;
  }
  unlocked() { return unlockedCount(this.cleared()); }

  freeChar(pref) {
    const taken = new Set([...this.clients.values()].filter(c => c.joined).map(c => c.char));
    if (pref >= 0 && pref < NUM_CHARS && !taken.has(pref)) return pref;
    for (let i = 0; i < NUM_CHARS; i++) if (!taken.has(i)) return i;
    return 0;
  }

  // A transport connected: nothing happens until it sends {t:'join'}.
  connect(id, send) {
    this.clients.set(id, { id, send, name: '', char: 0, input: {}, ping: 0, joined: false, cleared: new Set() });
  }

  disconnect(id) {
    const c = this.clients.get(id);
    if (!c) return;
    this.clients.delete(id);
    if (!c.joined) return;
    this.order = this.order.filter(x => x !== id);
    if (this.game) this.game.removePlayer(id);
    if (this.hostId === id) this.hostId = this.order[0] || null;
    this.broadcast({ t: 'event', e: 'leave', name: c.name });
    this.sendLobby();
  }

  startLevel(index) {
    this.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    this.finished = false;
    this.wonMarked = false;
    this.game = new Game(LEVELS[this.levelIndex], this.levelIndex);
    for (const id of this.order) {
      const c = this.clients.get(id);
      this.game.addPlayer(id, c.name, c.char);
    }
    for (const c of this.clients.values()) if (c.joined) this.sendLevel(c);
    this.sendLobby();
  }

  sendLevel(c) {
    if (!this.game) return;
    c.send({
      t: 'level', index: this.levelIndex, total: LEVELS.length, def: { ...LEVELS[this.levelIndex], routes: undefined },
      players: this.order.map(id => ({ id, name: this.clients.get(id).name, char: this.clients.get(id).char })),
    });
  }

  handle(id, m) {
    const client = this.clients.get(id);
    if (!client || !m || typeof m.t !== 'string') return;
    switch (m.t) {
      case 'join': {
        if (client.joined) return;
        if (this.order.length >= MAX_PLAYERS) { client.send({ t: 'error', msg: `房間已滿（最多 ${MAX_PLAYERS} 人）`, fatal: true }); return; }
        client.name = cleanName(m.name);
        client.char = this.freeChar(Number(m.char));
        client.cleared = cleanCleared(m.cleared);
        client.joined = true;
        this.order.push(id);
        if (!this.hostId) this.hostId = id;
        client.send({ t: 'welcome', id, code: this.code });
        if (this.game) { this.game.addPlayer(id, client.name, client.char); this.sendLevel(client); }
        this.broadcast({ t: 'event', e: 'join', name: client.name });
        this.sendLobby();
        break;
      }
      case 'char': {
        if (!client.joined || this.inGame) return;
        const want = Number(m.char);
        if ([...this.clients.values()].some(c => c !== client && c.joined && c.char === want)) return;
        if (Number.isInteger(want) && want >= 0 && want < NUM_CHARS) client.char = want;
        this.sendLobby();
        break;
      }
      case 'start': {
        if (this.hostId !== id) return;
        const want = Number.isInteger(m.level) ? m.level : 0;
        if (want < 0 || want >= this.unlocked()) return;   // still locked
        this.startLevel(want);
        break;
      }
      case 'restart':
        if (this.hostId === id && this.game) this.startLevel(this.levelIndex);
        break;
      case 'lobby':
        if (this.hostId === id) { this.game = null; this.sendLobby(); }
        break;
      case 'input': {
        const k = m.k || {};
        client.input = { l: !!k.l, r: !!k.r, u: !!k.u, d: !!k.d, j: !!k.j, g: !!k.g };
        break;
      }
      case 'ping': client.send({ t: 'pong', ts: m.ts }); break;
      case 'rtt': client.ping = Math.max(0, Math.min(9999, Number(m.ms) || 0)); break;
      case 'emote':
        if (client.joined && EMOTES.some(x => x.e === m.e)) this.broadcast({ t: 'emote', id, e: m.e });
        break;
    }
  }

  tick() {
    this.ticks++;
    if (!this.game) {
      if (this.ticks % 180 === 0) this.sendLobby();   // refresh pings in the lobby
      return;
    }
    const g = this.game;
    for (const c of this.clients.values()) if (c.joined) g.setInput(c.id, c.input);
    g.step();
    if (g.events.length) {
      this.broadcast({ t: 'events', list: g.events.splice(0) });
    }
    if (g.phase === 'win' && !this.wonMarked) {
      this.wonMarked = true;
      for (const c of this.clients.values()) if (c.joined) c.cleared.add(this.levelIndex);
      this.broadcast({ t: 'cleared', level: this.levelIndex });
    }
    if (g.phase === 'win' && g.phaseTimer <= 0) {
      if (this.levelIndex + 1 < LEVELS.length) this.startLevel(this.levelIndex + 1);
      else {
        this.finished = true; this.game = null;
        this.broadcast({ t: 'finished', deaths: g.deaths });
        this.sendLobby();
      }
      return;
    }
    if (this.ticks % SNAP_EVERY === 0) this.broadcast({ t: 'snap', s: g.snapshot() });
  }
}
