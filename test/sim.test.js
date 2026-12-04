import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, LINK_MAX, TILE } from '../public/shared/sim.js';
import { LEVELS } from '../public/shared/levels.js';

const flat = (extra = {}) => ({
  name: 't', theme: 'yarnroom',
  map: [
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '.S............................',
    '##############################',
  ],
  ...extra,
});

function run(g, n, inputs = {}) {
  for (let i = 0; i < n; i++) {
    for (const [id, k] of Object.entries(inputs)) g.setInput(Number(id), typeof k === 'function' ? k(i) : k);
    g.step();
  }
}
const center = p => ({ x: p.x + 11, y: p.y + 13 });
const dist = (a, b) => Math.hypot(center(a).x - center(b).x, center(a).y - center(b).y);

test('every level parses with a spawn, a goal and sane sizes', () => {
  for (const def of LEVELS) {
    const g = new Game(def);
    assert.ok(g.lv.goal, `${def.name} has a goal`);
    assert.ok(g.lv.w > 10 && g.lv.h > 8);
    for (let i = 1; i <= 4; i++) g.addPlayer(i, 'p' + i, i - 1);
    run(g, 60);
    assert.equal(g.phase, 'play', `${def.name}: nobody dies standing at spawn`);
    for (const p of g.players) assert.ok(p.onGround, `${def.name}: players land at spawn`);
  }
});

test('players fall and stand on the floor', () => {
  const g = new Game(flat());
  const p = g.addPlayer(1, 'a', 0);
  run(g, 60);
  assert.ok(p.onGround);
  assert.ok(Math.abs(p.y + 26 - 7 * TILE) < 1);
});

test('running and jumping', () => {
  const g = new Game(flat());
  const p = g.addPlayer(1, 'a', 0);
  run(g, 30);
  const x0 = p.x;
  run(g, 30, { 1: { r: true } });
  assert.ok(p.x > x0 + 80, 'moved right');
  let minY = p.y;
  run(g, 40, { 1: i => ({ j: true }) });
  for (let i = 0; i < 40; i++) { g.step(); minY = Math.min(minY, p.y); }
  assert.ok(p.onGround);
});

test('the yarn never stretches past its length', () => {
  const g = new Game(flat());
  const a = g.addPlayer(1, 'a', 0), b = g.addPlayer(2, 'b', 1);
  run(g, 30);
  run(g, 120, { 1: { l: true }, 2: { r: true } });
  assert.ok(dist(a, b) <= LINK_MAX + 1, `dist ${dist(a, b)}`);
});

test('a grabbing player anchors a teammate hanging over a pit', () => {
  const def = {
    name: 'pit', map: [
      '....................',
      '....................',
      '.....S..............',
      '#######.............',
      '#######.............',
      '#######.............',
      '#######.............',
      '#######.............',
    ],
  };
  const g = new Game(def);
  const a = g.addPlayer(1, 'a', 0), b = g.addPlayer(2, 'b', 1);
  run(g, 30);
  // a holds on, b walks off the edge
  run(g, 180, { 1: { g: true }, 2: { r: true } });
  assert.equal(g.phase, 'play');
  assert.equal(a.state, 'grab');
  assert.ok(b.y > a.y + 40, 'b hangs below the ledge');
  assert.ok(dist(a, b) <= LINK_MAX + 1);
  // climbing the yarn shortens the link
  const before = g.links[0].len;
  run(g, 30, { 1: { g: true }, 2: { u: true } });
  assert.ok(g.links[0].len < before - 30);
});

test('without anyone holding on, the whole team falls and respawns', () => {
  const def = {
    name: 'pit', map: [
      '....................',
      '.S..................',
      '#####...............',
    ],
  };
  const g = new Game(def);
  g.addPlayer(1, 'a', 0);
  run(g, 20);
  run(g, 200, { 1: { r: true } });
  assert.ok(g.deaths >= 1);
});

test('spikes kill, then everyone respawns at the checkpoint', () => {
  const g = new Game({ name: 's', map: ['..........', '.S....C.^.', '##########'] });
  const p = g.addPlayer(1, 'a', 0);
  run(g, 20);
  for (let i = 0; i < 200 && !g.deaths; i++) { g.setInput(1, { r: true }); g.step(); }
  assert.ok(g.deaths >= 1);
  assert.equal(g.checkpoint, 1);
  run(g, 150, { 1: {} });
  assert.equal(g.phase, 'play');
  assert.ok(Math.abs(p.x + 11 - (6 * TILE + 16)) < 20, 'respawned at the checkpoint');
});

test('doors: OR / AND / latch', () => {
  const def = {
    name: 'd',
    map: [
      '....A...B.....',
      '....A...B.....',
      '.Sa.A.bcB.d...',
      '##############',
    ],
    doors: { A: 'a|b', B: 'c+d' },
    latch: ['B'],
  };
  const g = new Game(def);
  const p = g.addPlayer(1, 'a', 0);
  run(g, 20);
  const doorA = g.lv.doors.find(d => d.id === 'A');
  const doorB = g.lv.doors.find(d => d.id === 'B');
  run(g, 15, { 1: { r: true } });     // onto plate a
  run(g, 30, { 1: {} });
  assert.ok(g.lv.buttons.find(b => b.id === 'a').pressed);
  assert.equal(doorA.open, 1);
  assert.equal(doorB.open, 0);
  // AND: both c and d
  g.lv.buttons.find(b => b.id === 'c').pressed = true;
  g.lv.buttons.find(b => b.id === 'd').pressed = true;
  g.updateObjects = g.updateObjects.bind(g);
  // simulate the plates being held via fake players standing there
  const c = g.lv.buttons.find(b => b.id === 'c'), d = g.lv.buttons.find(b => b.id === 'd');
  const q1 = g.addPlayer(2, 'b', 1), q2 = g.addPlayer(3, 'c', 2);
  q1.x = c.x; q1.y = c.y - 26 + 4; q2.x = d.x; q2.y = d.y - 26 + 4;
  g.updateObjects();
  assert.ok(doorB.latched, 'B latches once c and d are held together');
});

test('springs launch upward', () => {
  const g = new Game({ name: 'j', map: ['..........', '..........', '.S.J......', '##########'] });
  const p = g.addPlayer(1, 'a', 0);
  run(g, 20);
  let minY = p.y;
  for (let i = 0; i < 60; i++) { g.setInput(1, { r: i < 12 }); g.step(); minY = Math.min(minY, p.y); }
  assert.ok(p.y - minY > 0 || minY < 2 * TILE - 100, 'went up high');
  assert.ok(minY < 0, `reached above the map top: ${minY}`);
});

test('goal: everyone must be inside', () => {
  const g = new Game({ name: 'g', map: ['..........', '.S....GGGG', '##########'] });
  const a = g.addPlayer(1, 'a', 0), b = g.addPlayer(2, 'b', 1);
  run(g, 20);
  run(g, 200, { 1: { r: true }, 2: { g: true } });   // 2 holds on at the start
  assert.equal(g.phase, 'play', 'one player alone is not enough');
  run(g, 200, { 1: { r: true }, 2: { r: true } });
  assert.equal(g.phase, 'win');
});

test('eight players spawn out of walls in every level and the chain holds', () => {
  for (const def of LEVELS) {
    const g = new Game(def);
    for (let id = 1; id <= 8; id++) g.addPlayer(id, 'p' + id, id - 1);
    for (const p of g.players) assert.ok(!g.overlapsSolid(p.x, p.y, p.w, p.h), `${def.name}: player ${p.id} spawned in a wall`);
    run(g, 60);
    for (let i = 0; i + 1 < g.players.length; i++) assert.ok(dist(g.players[i], g.players[i + 1]) <= LINK_MAX + 4, `${def.name}: link ${i} overstretched`);
  }
});

test('a chain of eight hanging from one anchored player does not stretch', () => {
  const g = new Game({ ...flat(), map: ['..............................', ...Array(40).fill('..............................'), '.S............................', '##############################'] });
  for (let id = 1; id <= 8; id++) g.addPlayer(id, 'p' + id, id - 1);
  const top = g.players[0];
  top.x = 400; top.y = 40; top.anchor = { x: top.x, y: top.y };
  g.players.slice(1).forEach((p, i) => { p.x = 400 + (i % 2 ? 60 : -60); p.y = 40 + (i + 1) * 30; p.vx = p.vy = 0; });
  run(g, 240, { 1: { g: true } });
  let worst = 0;
  for (let i = 0; i + 1 < g.players.length; i++) worst = Math.max(worst, dist(g.players[i], g.players[i + 1]));
  assert.ok(worst <= LINK_MAX + 3, `worst link ${worst.toFixed(1)}`);
});
