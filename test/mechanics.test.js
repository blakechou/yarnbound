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

test('glossy walls cannot be grabbed, plain walls can', () => {
  const mk = wall => {
    const g = new Game({ name: 'g', map: ['......', '......', `.S..${wall}.`, `....${wall}.`, '######'] });
    const p = g.addPlayer(1, 'a', 0);
    p.x = 4 * TILE - 22 - 0.5; p.y = 2 * TILE + 10; p.vy = 0;   // in the air, touching the wall
    g.setInput(1, { g: true }); g.step();
    return !!p.anchor;
  };
  assert.equal(mk('#'), true);
  assert.equal(mk('|'), false);
});

test('a conveyor belt carries you, holding on keeps you put', () => {
  const g = new Game({ name: 'b', map: ['..........', '.S........', '>>>>>>>>>>'] });
  const p = g.addPlayer(1, 'a', 0);
  run(g, 5);
  const x0 = p.x;
  run(g, 30);
  assert.ok(p.x > x0 + 40, 'carried right');
  const x1 = p.x;
  run(g, 30, { 1: { g: true } });
  assert.ok(Math.abs(p.x - x1) < 3, 'holding the belt');
});

test('pop-up needles kill only while out', () => {
  const g = new Game({ name: 'n', map: ['.....', '.S.!.', '#####'], needles: { period: 2, out: 0.5 } });
  const p = g.addPlayer(1, 'a', 0);
  p.x = 3 * TILE + 5;
  g.time = 1.2;  run(g, 10);           // in the "in" half of the cycle
  assert.equal(g.phase, 'play');
  run(g, 60);                          // cycle comes round: out
  assert.equal(g.phase, 'dead');
});

test("'!a' doors shut while the plate is held", () => {
  const g = new Game({ name: 'x', map: ['....A.', '.Sa.A.', '######'], doors: { A: '!a' } });
  const p = g.addPlayer(1, 'a', 0);
  const d = g.lv.doors[0];
  run(g, 5);
  assert.equal(d.open, 1);
  p.x = g.lv.buttons[0].x; run(g, 30);
  assert.equal(d.open, 0);
});

test('a lift rises only while its plate is held and comes back down', () => {
  const g = new Game({ name: 'l', map: ['..........', '..........', '..........', '.Sa.......', '##########'],
    movers: [{ path: [[6, 3], [6, 0]], w: 2, speed: 100, when: 'a' }] });
  const p = g.addPlayer(1, 'a', 0);
  const m = g.lv.movers[0];
  run(g, 30);
  assert.equal(m.y, 3 * TILE);
  p.x = g.lv.buttons[0].x; run(g, 40);
  assert.ok(m.y < 2 * TILE, 'went up');
  p.x = 0; run(g, 80);
  assert.equal(m.y, 3 * TILE, 'came back');
});

test('moving scissors patrol their path', () => {
  const g = new Game({ name: 'm', map: ['..........', '..........', '.S........', '##########'],
    cutters: [{ path: [[2, 0], [7, 0]], speed: 100 }] });
  g.addPlayer(1, 'a', 0);
  const sc = g.lv.scissors[0];
  run(g, 60);
  assert.ok(sc.x > 2 * TILE + 50);
  assert.ok(g.snapshot().cutters[0][0] > 2 * TILE);
});

test('a two-plate door needs both plates, unless you are alone in the room', () => {
  const def = { name: 'x', map: ['......A.', '.Sa.b.A.', '########'], doors: { A: 'a+b' } };
  const solo = new Game(def); const p = solo.addPlayer(1, 'a', 0);
  p.x = solo.lv.buttons[0].x; run(solo, 30);
  assert.equal(solo.lv.doors[0].open, 1);
  const duo = new Game(def); const a = duo.addPlayer(1, 'a', 0); const b = duo.addPlayer(2, 'b', 1);
  a.x = duo.lv.buttons[0].x; b.x = a.x - 40; run(duo, 30);
  assert.equal(duo.lv.doors[0].open, 0);
  b.x = duo.lv.buttons[1].x; run(duo, 30);
  assert.equal(duo.lv.doors[0].open, 1);
});

test('a team lift counts riders who hold on to it', () => {
  const def = { name: 'x', map: ['......', '......', '......', '.S....', '#....#', '#....#', '######'],
    movers: [{ path: [[1, 4], [1, 1]], w: 4, speed: 70, riders: 4 }] };
  const g = new Game(def); const a = g.addPlayer(1, 'a', 0), b = g.addPlayer(2, 'b', 1);
  const m = g.lv.movers[0];
  a.x = m.x + 10; b.x = m.x + 60; a.y = b.y = m.y - 26.01;
  run(g, 20, { 1: { g: true }, 2: {} });
  assert.ok(a.anchor && a.anchor.mover === m, 'a holds on to the lift');
  assert.equal(m.load, 2);
  assert.ok(m.y < 4 * TILE - 10, 'the lift is rising');
});
