import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room, MAX_PLAYERS } from '../public/shared/room.js';

function setup(n) {
  const room = new Room('ABCD');
  const inbox = {};
  for (let id = 1; id <= n; id++) {
    inbox[id] = [];
    room.connect(id, m => inbox[id].push(m));
    room.handle(id, { t: 'join', name: 'p' + id, char: 0 });
  }
  return { room, inbox };
}
const last = (box, t) => [...box].reverse().find(m => m.t === t);

test('players join with distinct characters; the first is host', () => {
  const { room, inbox } = setup(3);
  const lobby = last(inbox[1], 'lobby');
  assert.equal(lobby.host, 1);
  assert.deepEqual(lobby.players.map(p => p.char).sort(), [0, 1, 2]);
  assert.equal(last(inbox[2], 'welcome').code, 'ABCD');
});

test('a fifth player is refused', () => {
  const { room, inbox } = setup(MAX_PLAYERS);
  inbox[9] = [];
  room.connect(9, m => inbox[9].push(m));
  room.handle(9, { t: 'join', name: 'late' });
  assert.equal(last(inbox[9], 'error').fatal, true);
  assert.equal(room.order.length, MAX_PLAYERS);
});

test('only the host can start; everyone gets the level and snapshots', () => {
  const { room, inbox } = setup(2);
  room.handle(2, { t: 'start', level: 0 });
  assert.equal(room.inGame, false);
  room.handle(1, { t: 'start', level: 0 });
  assert.ok(last(inbox[2], 'level'));
  for (let i = 0; i < 4; i++) room.tick();
  const snap = last(inbox[2], 'snap');
  assert.equal(snap.s.players.length, 2);
});

test('inputs move players; leaving removes them; host passes on', () => {
  const { room, inbox } = setup(2);
  room.handle(1, { t: 'start', level: 0 });
  for (let i = 0; i < 30; i++) room.tick();
  const x0 = room.game.players[0].x;
  room.handle(1, { t: 'input', k: { r: true } });
  for (let i = 0; i < 30; i++) room.tick();
  assert.ok(room.game.players[0].x > x0 + 20);
  room.disconnect(1);
  assert.equal(room.hostId, 2);
  assert.equal(room.game.players.length, 1);
});

test('joining mid-game puts the newcomer into the level', () => {
  const { room, inbox } = setup(1);
  room.handle(1, { t: 'start', level: 1 });
  inbox[5] = [];
  room.connect(5, m => inbox[5].push(m));
  room.handle(5, { t: 'join', name: 'late' });
  assert.equal(last(inbox[5], 'level').index, 1);
  assert.equal(room.game.players.length, 2);
});
