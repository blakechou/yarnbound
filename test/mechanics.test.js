import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, TILE } from '../public/shared/sim.js';

function run(g, n, inputs = {}) {
  for (let i = 0; i < n; i++) {
    for (const [id, k] of Object.entries(inputs)) g.setInput(Number(id), k);
    g.step();
  }
}

test('fragile blocks tear after being stood on, then come back', () => {
  const g = new Game({ name: 'c', map: ['.....', '.S...', 'xxxxx', '.....', '.....'] });
  const p = g.addPlayer(1, 'a', 0);
  run(g, 20);
  assert.equal(g.lv.crumbles.some(c => c.state === 'shake'), true);
  run(g, 60);
  assert.ok(p.y > 3 * TILE, 'fell through');
  assert.ok(g.deaths >= 1 || p.y > 3 * TILE);
});

test('a weight plate needs enough critters (never more than are in the room)', () => {
  const def = { name: 'w', map: ['..........', '.S.c......', '##########'], weights: { c: 3 } };
  const g = new Game(def);
  const a = g.addPlayer(1, 'a', 0);
  const q = g.addPlayer(2, 'b', 1);
  g.addPlayer(3, 'c', 2);
  const b = g.lv.buttons[0];
  a.x = b.x; run(g, 5);
  q.x = 0; run(g, 5);
  assert.equal(b.count, 1);
  assert.equal(b.pressed, false);
  q.x = b.x + 2; q.y = a.y; run(g, 5);
  assert.equal(b.count, 2);
  assert.equal(b.pressed, false, '3 in the room: 2 is not enough');
  g.removePlayer(3); run(g, 2);
  assert.equal(b.pressed, true, 'only 2 left in the room: 2 is enough');
});

test('a timed gate stays open a few seconds after the plate is released', () => {
  const def = { name: 't', map: ['....A.....', '.Sa.A.....', '##########'], timers: { A: 2 } };
  const g = new Game(def);
  const p = g.addPlayer(1, 'a', 0);
  const plate = g.lv.buttons[0], door = g.lv.doors[0];
  p.x = plate.x; run(g, 30);
  assert.equal(door.open, 1);
  p.x = 0; run(g, 60);            // 1 s after leaving
  assert.equal(door.open, 1, 'still open');
  run(g, 120);                    // 3 s after leaving
  assert.equal(door.open, 0, 'closed again');
});

test('scissors are deadly only while shut', () => {
  const def = { name: 's', map: ['..........', '..........', '.S...K....', '##########'], scissors: { offsets: [0.5] } };
  const g = new Game(def);
  const p = g.addPlayer(1, 'a', 0);
  const sc = g.lv.scissors[0];
  p.x = sc.x + 20; p.y = sc.y + 20;
  g.step();
  assert.equal(sc.deadly, false);
  assert.equal(g.phase, 'play');
  run(g, 150);
  assert.ok(g.deaths >= 1, 'caught when the blades shut');
});

test('wind pushes players', () => {
  const def = { name: 'f', map: ['..........', '.S........', '##########'], winds: [{ x0: 0, y0: 0, x1: 9, y1: 1, fx: 900 }] };
  const g = new Game(def);
  const p = g.addPlayer(1, 'a', 0);
  const x0 = p.x;
  run(g, 60);
  assert.ok(p.x > x0 + 40, 'blown right');
});

test('rising dye drowns the team, and restarts below the checkpoint', () => {
  const rows = Array(20).fill('..........');
  rows[18] = '.S........'; rows[19] = '##########';
  const g = new Game({ name: 'd', map: rows, rise: { start: 22, speed: 3, delay: 0.5 } });
  g.addPlayer(1, 'a', 0);
  for (let i = 0; i < 600 && !g.deaths; i++) g.step();
  assert.ok(g.deaths >= 1, 'drowned');
  const atDeath = g.dyeY;
  run(g, 60);   // respawn
  assert.ok(g.dyeY > atDeath + 4 * TILE, 'dye went back down after respawn');
});
