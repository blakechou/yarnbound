// Team moves: two critters on one strand of yarn really can do them (and one alone can't
// take the shortcut). Every team section in every level is played here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, TILE } from '../public/shared/sim.js';
import { LEVELS } from '../public/shared/levels.js';
import { P, compose } from '../public/shared/parts.js';

function pair(def) {
  const g = new Game(def, 0);
  const a = g.addPlayer(1, 'a', 0), b = g.addPlayer(2, 'b', 1);
  g.lv.scissors = []; g.lv.needles = []; g.lv.rise = null; g.dyeY = null;
  for (const c of g.lv.clouds) c.onFrac = 2;
  for (const wz of g.lv.winds) wz.period = 0;
  return { g, a, b };
}
const stand = (p, tx, top) => { p.x = tx * TILE + 5; p.y = top * TILE - 26 - 0.01; p.vx = p.vy = 0; p.anchor = null; };
function play(g, frames, inputs, until) {
  for (let f = 0; f < frames; f++) {
    for (const [id, fn] of Object.entries(inputs)) g.setInput(Number(id), fn(f));
    g.step();
    if (until && until()) return true;
  }
  return false;
}

// A grabs the edge; B walks off, is lowered, grabs the key, climbs the yarn; A walks back.
export function rappel(def, t) {
  const [ex, F] = t.edge;
  for (const climb of [40, 70, 100]) for (const back of [60, 120]) {
    const { g, a, b } = pair(def);
    stand(a, ex, F); stand(b, ex - 1, F);
    play(g, 5, { 1: () => ({ g: true }), 2: () => ({}) });
    const done = () => t.plate ? g.lv.doors.some(d => d.latched && d.needs.some(gr => gr.includes(t.plate))) : b.keys > 0;
    const got = play(g, 200, { 1: () => ({ g: true }), 2: f => ({ r: f < 30, u: false }) }, done);
    if (!got || b.dead) continue;
    // B climbs to the top of the yarn and jumps off it onto the edge, A still holding on
    play(g, climb, { 1: () => ({ g: true }), 2: () => ({ u: true }) });
    const up = play(g, back + 60, { 1: () => ({ g: true }), 2: f => ({ j: f < 14, l: f > 6 }) },
      () => !b.dead && done() && b.onGround && b.y + 26 <= F * TILE + 1);
    if (up && !a.dead && !b.dead) return true;
  }
  return false;
}
// A holds the plate; B walks into the cage, takes the key and comes back out.
export function cage(def, t) {
  const { g, a, b } = pair(def);
  const [px, F] = t.plate;
  stand(a, px, F); stand(b, px + 1, F);
  const got = play(g, 120, { 1: () => ({}), 2: () => ({ r: true }) }, () => b.keys > 0);
  if (!got) return false;
  return play(g, 120, { 1: () => ({}), 2: () => ({ l: true }) }, () => b.x < t.door[0] * TILE - 26) && !b.dead;
}
// both take a balloon from the stand, float up, and the ceiling button gets pressed
export function balloonPress(def, t) {
  for (const gap of [10, 30, 60]) {
    const { g, a, b } = pair(def);
    const [sx, F] = t.start;
    stand(a, sx + 1, F); stand(b, sx, F);
    const pressed = () => g.lv.buttons.some(bt => bt.id === t.plate && bt.pressed);
    const steer = p => ({ r: p.x + 11 < (sx + 5.5) * TILE, l: p.x + 11 > (sx + 5.8) * TILE });
    // walk to the stand (x + 2) and press grab until a balloon comes
    const take = (p, f, wait) => {
      if (f < wait) return {};
      const dx = (sx + 2.5) * TILE - (p.x + 11);
      return Math.abs(dx) < 8 ? { g: f % 2 === 0 } : { r: dx > 0, l: dx < 0 };
    };
    const ok = play(g, 700, { 1: f => (a.balloon ? steer(a) : take(a, f, 0)),
      2: f => (b.balloon ? steer(b) : take(b, f, gap)) }, pressed);
    if (ok && !a.dead && !b.dead) return true;
  }
  return false;
}
// A grabs the edge; B runs off, swings back in under the ledge to the key, then moves out
// from under the ledge, climbs the yarn and jumps up onto the edge.
export function swing(def, t) {
  const [ex, F] = t.edge;
  for (const run of [20, 14, 26]) {
    const { g, a, b } = pair(def);
    stand(a, ex, F); stand(b, ex - 1, F);
    play(g, 5, { 1: () => ({ g: true }), 2: () => ({}) });
    const rel = () => [(b.x + 11) / TILE - ex, (b.y + 13) / TILE - F];
    const got = play(g, 300, { 1: () => ({ g: true }), 2: f => {
      const [, by] = rel();
      return f < run ? { r: true } : { l: by > 0.5, r: by <= 0.5 && f < run + 40 };
    } }, () => b.keys > 0);
    if (!got || b.dead) continue;
    const up = play(g, 400, { 1: () => ({ g: true }), 2: f => {
      const [bx, by] = rel();
      return { u: bx > 0.9, r: bx < 1.3 || by < 0.2, j: by < 0.2 && f % 20 < 10 };
    } }, () => !b.dead && b.keys > 0 && b.onGround && b.y + 26 <= F * TILE + 1);
    if (up && !a.dead && !b.dead) return true;
  }
  return false;
}
// alone: the plate by the cage does nothing; from the far plate, sprint over the spikes,
// grab the key and get back out before the door shuts
export function soloCage(def, t) {
  const solo = () => { const g = new Game(def, 0); const p = g.addPlayer(1, 'a', 0);
    g.lv.scissors = []; g.lv.needles = []; g.lv.rise = null; g.dyeY = null; return { g, p }; };
  const door = g => g.lv.doors.find(d => d.x === t.door[0] * TILE && d.y === t.door[1] * TILE);
  { // the team plate is dead weight alone
    const { g, p } = solo(); stand(p, t.plate[0], t.plate[1]);
    play(g, 60, { 1: () => ({}) });
    if (door(g).open > 0) return false;
  }
  for (const jx of [0.4, 0.7, 1.0]) {
    const { g, p } = solo(); stand(p, t.solo[0], t.solo[1]);
    play(g, 3, { 1: () => ({}) });
    const got = play(g, 200, { 1: () => { const x = (p.x + 11) / TILE - t.solo[0]; return { r: true, j: x > 1.5 + jx && x < 2.5 + jx }; } }, () => p.keys > 0);
    if (!got) continue;
    const out = play(g, 200, { 1: () => ({ l: true }) }, () => p.x + 22 < t.door[0] * TILE - 2);
    play(g, 200, { 1: () => ({}) });
    if (out && !p.dead && p.keys > 0 && door(g).open === 0) return true;
  }
  return false;
}
const RUN = { rappel, cage, balloonPress, swing };

test('the test level: rappel and cage work for two', () => {
  const def = compose({ name: 'team', theme: 'yarnroom', parts: [P.start(), P.rappelKey(), P.cageKey(), P.lock(), P.goal()] });
  for (const t of def.team) assert.ok(RUN[t.type](def, t), t.type);
});

test('the test level: wall button, balloon button, chimney, tower, zigzag, balloon ledge', () => {
  const def = compose({ name: 'team2', theme: 'storm', height: 40, parts: [P.start(), P.wallButton(), P.balloonButton(),
    P.chimney(10), P.tower(4), P.zigzagDown(3), P.balloonUp(9), P.swingKey(2), P.swingKey(3), P.goal()] });
  for (const t of def.team) assert.ok(RUN[t.type](def, t), t.type);
});

test('two players cannot jump down for the rappel key and climb out alone', () => {
  const def = compose({ name: 'team', theme: 'yarnroom', parts: [P.start(), P.rappelKey(), P.goal()] });
  const t = def.team[0];
  const { g, a, b } = pair(def);
  // A is far away (yarn slack ignored by sending A along); B jumps off the edge in every way
  let escaped = false;
  for (const jf of [0, 5, 10]) for (const hold of [0, 1]) {
    const { g, a, b } = pair(def);
    stand(b, t.edge[0], t.edge[1]); stand(a, t.edge[0] - 3, t.edge[1]);
    play(g, 200, { 1: () => ({ r: true, j: true }), 2: f => ({ r: true, j: f >= jf && f < jf + 12, g: !!hold && f > 20, u: true }) });
    if (b.keys > 0 && !b.dead) escaped = true;
  }
  assert.equal(escaped, false);
  void g; void a; void b;
});

LEVELS.forEach((def, li) => (def.team || []).forEach((t, i) => {
  test(`${li + 1} ${def.name}: team ${t.type} #${i}`, () => assert.ok(RUN[t.type](def, t)));
}));
LEVELS.forEach((def, li) => (def.team || []).forEach((t, i) => {
  if (t.type === 'cage') test(`${li + 1} ${def.name}: cage alone #${i}`, () => assert.ok(soloCage(def, t)));
}));

test('the hanging key under a floating platform: two can, nobody alone without the ledges', () => {
  const def = compose({ name: 'team', theme: 'yarnroom', parts: [P.start(), P.hangKey(), P.cageKey(), P.goal()] });
  const [hang, cg] = def.team;
  assert.ok(RUN.swing(def, hang));
  assert.ok(RUN.cage(def, cg));
  assert.ok(soloCage(def, cg));
  let escaped = false;
  for (const run of [10, 20, 30]) {
    const { g, a, b } = pair(def);
    stand(a, hang.edge[0] - 1, hang.edge[1]); stand(b, hang.edge[0], hang.edge[1]);
    play(g, 300, { 1: f => ({ r: f < run + 10 }), 2: f => ({ r: f < run, l: f >= run, u: true }) });
    if (b.keys > 0 && !b.dead && !a.dead) escaped = true;
  }
  assert.equal(escaped, false);
});

test('the swing key needs someone holding the edge', () => {
  const def = compose({ name: 'team', theme: 'yarnroom', parts: [P.start(), P.swingKey(3), P.goal()] });
  const t = def.team[0];
  let escaped = false;
  for (const run of [10, 20, 30]) for (const jf of [-1, 0, 6]) {
    const { g, a, b } = pair(def);
    stand(a, t.edge[0] - 1, t.edge[1]); stand(b, t.edge[0], t.edge[1]);
    // nobody grabs: A follows B, B goes for the key and tries every way back
    play(g, 300, { 1: f => ({ r: f < run + 10, j: f > run }), 2: f => ({ r: f < run, l: f >= run, j: f === jf, u: true }) });
    if (b.keys > 0 && !b.dead && !a.dead) escaped = true;
  }
  assert.equal(escaped, false);
  assert.ok(RUN.swing(def, t));
});
