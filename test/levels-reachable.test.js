// Every move along each level's route must be possible for a single player:
// brute-forces jump timings in the real simulation. Wind and paper blocks are live;
// scissors and the rising dye are timing hazards (tested in mechanics.test.js), so they are
// switched off here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, TILE } from '../public/shared/sim.js';
import { LEVELS, CHAPTERS, unlockedCount } from '../public/shared/levels.js';

function fresh(li) {
  const g = new Game(LEVELS[li], li); const p = g.addPlayer(1, 'bot', 0);
  g.lv.scissors = []; g.lv.needles = []; g.lv.rise = null; g.dyeY = null;
  // section-built levels: gates are checked by the co-op guards below, so walk through them here
  if (LEVELS[li].routes) for (const d of g.lv.doors) { d.latched = true; d.latch = true; d.open = 1; }
  // clouds and gusts are timing puzzles: here the clouds always stay and the gusts always blow
  for (const c of g.lv.clouds) c.onFrac = 2;
  for (const wz of g.lv.winds) wz.period = 0;
  return { g, p };
}
function hookAt(g, tx, ty) { return g.lv.hooks.find(h => h.x === tx * TILE && h.y === ty * TILE); }
function anchorAt(g, p, h) { p.x = h.cx - 11; p.y = h.cy - 13 + 4; p.anchor = { x: p.x, y: p.y, hook: h }; p.vx = p.vy = 0; p.input.g = true; p.prevInput.g = true; }
function standAt(g, p, tx, tyTop) { p.x = tx * TILE + 5; p.y = tyTop * TILE - 26 - 0.01; p.vx = p.vy = 0; p.anchor = null; for (let i = 0; i < 5; i++) { g.setInput(1, {}); g.step(); } }

// goal(g,p) -> true when reached
function trySeq(li, setup, plan, goal, frames = 150) {
  const { g, p } = fresh(li);
  setup(g, p);
  for (let f = 0; f < frames; f++) {
    g.setInput(1, plan(f, g, p));
    g.step();
    if (g.phase !== 'play') return false;
    if (goal(g, p)) return true;
  }
  return false;
}
const dirKey = d => d > 0 ? 'r' : 'l';

// from a hook: jump toward dir, holding grab, maybe holding up
function hookTo(li, from, goal, dir) {
  for (const holdJ of [4, 10, 20]) for (const lateGrab of [0, 10, 20, 30]) for (const dirFrames of [5, 15, 30, 200])
    if (trySeq(li, (g, p) => anchorAt(g, p, hookAt(g, ...from)),
      f => ({ [dirKey(dir)]: f < dirFrames, j: f < holdJ, g: f === 0 || f > lateGrab }), goal)) return true;
  return false;
}
// from standing at tile x on ground top y: run toward dir, jump at frame jf, grab later
function groundTo(li, from, goal, dir) {
  for (let jf = 0; jf <= 40; jf += 2) for (const holdJ of [6, 12, 25]) for (const gAt of [8, 15, 999]) for (const dirFrames of [10, 25, 200])
    if (trySeq(li, (g, p) => standAt(g, p, ...from),
      f => ({ [dirKey(dir)]: f < dirFrames, j: f >= jf && f < jf + holdJ, g: f >= jf + gAt }), goal)) return true;
  return false;
}
// climb a wall: walk into it, grab, climb-hop up to 2 times
function wallClimb(li, from, goal, dir) {
  for (let jf = 0; jf <= 30; jf += 3) for (const h1 of [14, 20, 26, 32]) for (const h2 of [14, 20, 26, 32])
    if (trySeq(li, (g, p) => standAt(g, p, ...from),
      f => { const t = f - jf; return { [dirKey(dir)]: true, u: t > 6, j: (t >= 0 && t < 8) || (t >= 8 + h1 && t < 8 + h1 + 4) || (t >= 12 + h1 + h2 && t < 16 + h1 + h2), g: t > 6 }; }, goal, 200)) return true;
  return false;
}
// keep running toward dir (paper bridges: never stop)
function walkTo(li, from, goal, dir) {
  return trySeq(li, (g, p) => standAt(g, p, ...from), () => ({ [dirKey(dir)]: true }), goal, 900);
}
const onHook = (tx, ty) => (g, p) => p.anchor && p.anchor.hook && p.anchor.hook.x === tx * TILE && p.anchor.hook.y === ty * TILE;
const onGroundIn = (x0, x1, yTop) => (g, p) => p.vy >= 0 && g.standingOn(p) && p.x + 11 >= x0 * TILE && p.x + 11 < (x1 + 1) * TILE && Math.abs(p.y + 26 - yTop * TILE) < 3;

// the original seven levels by their old number -> index in the chaptered list
const OLD = ['第一個結', '碎紙小徑', '一起踩', '剪刀工坊', '起風了', '染缸高塔', '風暴之塔'];
const L = n => LEVELS.findIndex(l => l.name === OLD[n - 1]);
const chain = (li, steps) => steps.map(([from, to, dir, x0, x1]) =>
  [li, `L${li + 1} [${from}] -> ${x0}..${x1} top ${to}`, () => groundTo(li, from, onGroundIn(x0, x1, to), dir)]);
const hookLine = (li, xs, y, dir) => xs.slice(0, -1).map((x, i) =>
  [li, `L${li + 1} hook(${x},${y}) -> hook(${xs[i + 1]},${y})`, () => hookTo(li, [x, y], onHook(xs[i + 1], y), dir)]);

const checks = [
  // 1 第一個結
  [0, 'L1 spring -> plateau', () => groundTo(0, [34, 13], onGroundIn(42, 58, 7), 1)],
  [0, 'L1 plateau -> stone 60', () => groundTo(0, [56, 7], onGroundIn(60, 63, 11), 1)],
  [0, 'L1 stone -> stone 66', () => groundTo(0, [61, 11], onGroundIn(66, 68, 11), 1)],
  [0, 'L1 stone -> landing 71', () => groundTo(0, [66, 11], onGroundIn(71, 85, 13), 1)],
  // 2 碎紙小徑
  [L(2), 'L2 paper bridge A', () => walkTo(L(2), [12, 17], onGroundIn(25, 31, 17), 1)],
  [L(2), 'L2 ledge -> hook(35,14)', () => groundTo(L(2), [30, 17], onHook(35, 14), 1)],
  ...hookLine(L(2), [35, 38], 14, 1),
  [L(2), 'L2 hook(38,14) -> paper island', () => hookTo(L(2), [38, 14], onGroundIn(41, 42, 17), 1)],
  [L(2), 'L2 paper island -> hook(45,14)', () => groundTo(L(2), [41, 17], onHook(45, 14), 1)],
  ...hookLine(L(2), [45, 48], 14, 1),
  [L(2), 'L2 hook(48,14) -> ledge 51', () => hookTo(L(2), [48, 14], onGroundIn(51, 58, 17), 1)],
  ...chain(L(2), [[[57, 17], 15, 1, 61, 62], [[61, 15], 13, 1, 65, 66], [[65, 13], 11, 1, 69, 70], [[69, 11], 9, 1, 73, 80]]),
  [L(2), 'L2 paper bridge D', () => walkTo(L(2), [79, 9], onGroundIn(95, 124, 9), 1)],
  [L(2), 'L2 ledge -> hook(128,6)', () => groundTo(L(2), [123, 9], onHook(128, 6), 1)],
  ...hookLine(L(2), [128, 131], 6, 1),
  [L(2), 'L2 hook(131,6) -> hook(134,4)', () => hookTo(L(2), [131, 6], onHook(134, 4), 1)],
  ...hookLine(L(2), [134, 137, 140], 4, 1),
  [L(2), 'L2 hook(140,4) -> paper island', () => hookTo(L(2), [140, 4], onGroundIn(143, 144, 7), 1)],
  [L(2), 'L2 paper island -> hook(147,4)', () => groundTo(L(2), [143, 7], onHook(147, 4), 1)],
  [L(2), 'L2 hook(147,4) -> goal ledge', () => hookTo(L(2), [147, 4], onGroundIn(150, 169, 7), 1)],
  // 3 一起踩
  ...chain(L(3), [[[28, 15], 13, 1, 31, 33], [[76, 15], 13, 1, 79, 81]]),
  [L(3), 'L3 walk onto the lift', () => walkTo(L(3), [95, 15], (g, p) => !!g.standingOn(p) && g.standingOn(p).mover === g.lv.movers[1], 1)],
  [L(3), 'L3 riding lift -> roof', () => trySeq(L(3), (g, p) => standAt(g, p, 99, 15), f => (f < 280 ? {} : { r: true }), onGroundIn(102, 135, 7), 500)],
  [L(3), 'L3 roof -> backwards belt -> goal floor', () => walkTo(L(3), [134, 7], onGroundIn(161, 189, 11), 1)],
  // 4 剪刀工坊
  [L(4), 'L4 paper floor', () => walkTo(L(4), [72, 16], onGroundIn(96, 134, 16), 1)],
  [L(4), 'L4 belt', () => walkTo(L(4), [99, 16], onGroundIn(129, 134, 16), 1)],
  [L(4), 'L4 climb wall (top 12)', () => wallClimb(L(4), [132, 16], onGroundIn(135, 146, 12), 1)],
  [L(4), 'L4 over the pins and down', () => walkTo(L(4), [145, 12], onGroundIn(147, 159, 16), 1)],
  [L(4), 'L4 spring past the glossy wall', () => groundTo(L(4), [154, 16], onGroundIn(161, 175, 9), 1)],
  [L(4), 'L4 ledge -> hook(179,6)', () => groundTo(L(4), [174, 9], onHook(179, 6), 1)],
  ...hookLine(L(4), [179, 182, 185, 188, 191, 194], 6, 1),
  [L(4), 'L4 hook(194,6) -> goal ledge', () => hookTo(L(4), [194, 6], onGroundIn(196, 215, 9), 1)],
  // 5 起風了
  ...chain(L(5), [[[18, 19], 19, 1, 22, 26], [[25, 19], 19, 1, 29, 33], [[32, 19], 19, 1, 36, 40], [[39, 19], 19, 1, 41, 48]]),
  [L(5), 'L5 updraft -> high ledge', () => groundTo(L(5), [44, 19], onGroundIn(49, 60, 6), 1)],
  [L(5), 'L5 ledge -> hook(64,8)', () => groundTo(L(5), [59, 6], onHook(64, 8), 1)],
  ...hookLine(L(5), [64, 67, 70, 73, 76], 8, 1),
  [L(5), 'L5 hook(76,8) -> ledge 78', () => hookTo(L(5), [76, 8], onGroundIn(78, 88, 10), 1)],
  [L(5), 'L5 tailwind long jump', () => groundTo(L(5), [86, 10], onGroundIn(97, 110, 10), 1)],
  ...chain(L(5), [[[108, 10], 8, 1, 111, 129]]),
  [L(5), 'L5 three updrafts', () => rideUpdrafts(L(5), [127, 8], onGroundIn(150, 165, 5))],
  [L(5), 'L5 paper bridge in the gale', () => walkTo(L(5), [164, 5], onGroundIn(181, 199, 5), 1)],
  // 6 染缸高塔 (rows +30)
  ...chain(L(6), [
    [[4, 97], 95, 1, 7, 11], [[9, 95], 93, 1, 13, 17], [[15, 93], 91, 1, 19, 23], [[21, 91], 89, 1, 23, 27],
    [[25, 89], 87, -1, 16, 20], [[18, 87], 85, -1, 8, 14],
    [[11, 85], 78, 1, 15, 24],                                   // spring
    [[16, 78], 76, -1, 10, 12], [[11, 76], 74, -1, 5, 7], [[6, 74], 72, 1, 9, 11], [[10, 72], 70, -1, 4, 6], [[5, 70], 68, 1, 9, 20],
  ]),
  [L(6), 'L6 ledge -> hook(23,65)', () => groundTo(L(6), [19, 68], onHook(23, 65), 1)],
  [L(6), 'L6 hook(23,65) -> hook(20,63)', () => hookTo(L(6), [23, 65], onHook(20, 63), -1)],
  [L(6), 'L6 hook(20,63) -> hook(17,61)', () => hookTo(L(6), [20, 63], onHook(17, 61), -1)],
  [L(6), 'L6 hook(17,61) -> ledge 61', () => hookTo(L(6), [17, 61], onGroundIn(2, 14, 61), -1)],
  ...chain(L(6), [
    [[5, 61], 59, 1, 8, 11], [[10, 59], 57, -1, 3, 6], [[4, 57], 55, 1, 8, 11], [[10, 55], 53, -1, 3, 6], [[4, 53], 51, 1, 8, 13],
    [[11, 51], 49, 1, 15, 24], [[15, 49], 42, 1, 19, 27],      // last: spring
    [[20, 42], 40, -1, 13, 17], [[14, 40], 38, -1, 7, 11], [[8, 38], 36, -1, 2, 5],   // belts
  ]),
  [L(6), 'L6 ledge -> hook(9,33)', () => groundTo(L(6), [4, 36], onHook(9, 33), 1)],
  [L(6), 'L6 hook(9,33) -> hook(12,31)', () => hookTo(L(6), [9, 33], onHook(12, 31), 1)],
  [L(6), 'L6 hook(12,31) -> hook(15,29)', () => hookTo(L(6), [12, 31], onHook(15, 29), 1)],
  [L(6), 'L6 hook(15,29) -> hook(18,27)', () => hookTo(L(6), [15, 29], onHook(18, 27), 1)],
  [L(6), 'L6 hook(18,27) -> ledge 27', () => hookTo(L(6), [18, 27], onGroundIn(20, 27, 27), 1)],
  ...chain(L(6), [
    [[21, 27], 25, -1, 15, 17], [[16, 25], 23, -1, 10, 12], [[11, 23], 21, -1, 5, 7], [[6, 21], 19, 1, 9, 16],
    [[13, 19], 12, 1, 18, 27],                                   // spring to the goal
  ]),
  // 7 風暴之塔 (rows +36)
  ...chain(L(7), [
    [[4, 97], 95, 1, 7, 11], [[9, 95], 93, 1, 13, 17], [[15, 93], 91, 1, 19, 23], [[21, 91], 89, 1, 25, 29],
    [[27, 89], 87, -1, 18, 22], [[20, 87], 85, 1, 24, 31],
  ]),
  [L(7), 'L7 spring -> hook(24,77)', () => groundTo(L(7), [27, 85], onHook(24, 77), -1)],
  [L(7), 'L7 hook(24,77) -> hook(21,75)', () => hookTo(L(7), [24, 77], onHook(21, 75), -1)],
  [L(7), 'L7 hook(21,75) -> hook(18,73)', () => hookTo(L(7), [21, 75], onHook(18, 73), -1)],
  [L(7), 'L7 hook(18,73) -> ledge 73', () => hookTo(L(7), [18, 73], onGroundIn(2, 15, 73), -1)],
  ...chain(L(7), [
    [[5, 73], 71, 1, 8, 11], [[10, 71], 69, -1, 3, 6], [[4, 69], 67, 1, 8, 11], [[10, 67], 65, -1, 3, 6], [[4, 65], 63, 1, 8, 13],
    [[11, 63], 61, 1, 14, 16], [[15, 61], 61, 1, 20, 23],
  ]),
  [L(7), 'L7 lift top -> hook(21,50)', () => trySeqLift(L(7))],
  [L(7), 'L7 hook(21,50) -> hook(18,48) in wind', () => hookTo(L(7), [21, 50], onHook(18, 48), -1)],
  [L(7), 'L7 hook(18,48) -> hook(15,46) in wind', () => hookTo(L(7), [18, 48], onHook(15, 46), -1)],
  [L(7), 'L7 hook(15,46) -> ledge 48', () => hookTo(L(7), [15, 46], onGroundIn(2, 12, 48), -1)],
  ...chain(L(7), [[[5, 48], 41, 1, 12, 21], [[20, 41], 39, 1, 24, 29]]),
  [L(7), 'L7 belt -> hook(27,36)', () => groundTo(L(7), [26, 39], onHook(27, 36), 1)],
  [L(7), 'L7 hook(27,36) -> hook(24,34) in wind', () => hookTo(L(7), [27, 36], onHook(24, 34), -1)],
  [L(7), 'L7 hook(24,34) -> hook(21,32) in wind', () => hookTo(L(7), [24, 34], onHook(21, 32), -1)],
  [L(7), 'L7 hook(21,32) -> hook(18,30) in wind', () => hookTo(L(7), [21, 32], onHook(18, 30), -1)],
  [L(7), 'L7 hook(18,30) -> ledge 30', () => hookTo(L(7), [18, 30], onGroundIn(2, 15, 30), -1)],
  [L(7), 'L7 updraft -> high ledge', () => updraftTo(L(7), [6, 30], onGroundIn(5, 14, 10))],
  ...chain(L(7), [[[13, 10], 8, 1, 17, 29]]),
];
// cross a row of updrafts: move right in bursts, pausing to rise in each column
function rideUpdrafts(li, from, goal) {
  for (const go of [14, 18, 22, 26]) for (const pause of [20, 35, 50, 70])
    if (trySeq(li, (g, p) => standAt(g, p, ...from), f => ({ r: f % (go + pause) < go }), goal, 900)) return true;
  return false;
}
// walk left into an updraft by the left wall, ride it up, then steer right
function updraftTo(li, from, goal) {
  for (const wait of [40, 60, 80, 100, 120, 150]) for (const back of [10, 20, 40])
    if (trySeq(li, (g, p) => standAt(g, p, ...from), f => (f < back ? { l: true } : f < back + wait ? {} : { r: true }), goal, 400)) return true;
  return false;
}
function trySeqLift(li) {
  // stand on the lift when it is at the top, jump left
  for (let jf = 0; jf <= 30; jf += 2) for (const holdJ of [6, 12, 25])
    if (trySeq(li, (g, p) => { const m = g.lv.movers[0]; m.s = m.len; m.dir = -1; g.updateMovers(); p.x = m.x + 40; p.y = m.y - 26.5; },
      f => ({ l: true, j: f >= jf && f < jf + holdJ, g: f >= jf + 6 }), onHook(21, li === L(7) ? 50 : 14))) return true;
  return false;
}
for (const [, name, fn] of checks) test(name, () => assert.ok(fn(), `${name} is not reachable`));

// up a chimney: run to the far wall, then grab and wall-jump from side to side; near the top,
// climb-hop toward the exit and step onto it
function chimneyTo(li, from, goal, top) {
  for (const T of [16, 20, 24, 28]) for (const hold of [8, 14]) {
    let start;
    if (trySeq(li, (g, p) => standAt(g, p, ...from), (f, g, p) => {
      const wall = g.touchingWall(p);
      if (start === undefined && wall === 1) start = f;
      if (start === undefined) return { r: true };
      const t = (f - start) % T, nearTop = p.y + 26 < (top + 1.5) * TILE;
      if (nearTop && wall === 1) return { g: true, j: t < hold, r: true, u: true };
      if (nearTop && !p.anchor) return { r: true, j: t < hold };
      return { g: true, j: t < hold };
    }, goal, 900)) return true;
    start = undefined;
  }
  return false;
}
// by balloon: walk into the stand, float up, steer over the ledge, pop the balloon
function balloonTo(li, from, goal, [x0, , top]) {
  for (const margin of [0.4, 1, 1.8]) for (const popIn of [0.5, 1.5, 3]) {
    if (trySeq(li, (g, p) => standAt(g, p, ...from), (f, g, p) => {
      if (!p.balloon) {   // walk to the stand, then press grab there
        const st = g.lv.balloons.find(b => Math.abs(b.x + 16 - (p.x + 11)) < 60 && Math.abs(b.y - p.y) < 40);
        const at = st && Math.abs(st.x + 16 - (p.x + 11)) < 10;
        return at ? { g: f % 2 === 0 } : { r: true };
      }
      const high = p.y + 26 < (top - margin) * TILE;
      return { r: true, d: high && p.x + 11 > (x0 + popIn) * TILE };
    }, goal, 900)) return true;
  }
  return false;
}

// section-built levels list their own moves (parts.js)
function runRoute(li, r) {
  const [type, from, to, arg] = r;
  const land = () => onGroundIn(to[0], to[1], to[2]);
  switch (type) {
    case 'jump': return groundTo(li, from, land(), arg);
    case 'walk': return walkTo(li, from, land(), arg);
    case 'toHook': return groundTo(li, from, onHook(...to), arg);
    case 'hook': return hookTo(li, from, onHook(...to), arg);
    case 'hookLand': return hookTo(li, from, land(), arg);
    case 'climb': return wallClimb(li, from, land(), arg);
    case 'chimney': return chimneyTo(li, from, land(), to[2]);
    case 'balloon': return balloonTo(li, from, land(), to);
    case 'ride': return trySeq(li, (g, p) => standAt(g, p, ...from), f => (f < arg ? {} : { r: true }), land(), arg + 300);
    case 'mover':   // step on, ride, then run off the far end with a hop
      for (const early of [0, 20, 40]) for (let jf = 0; jf <= 30; jf += 3)
        if (trySeq(li, (g, p) => standAt(g, p, ...from), f => {
          const go = f < 12 || f >= arg - early, t = f - (arg - early);
          return { r: go, j: t >= jf && t < jf + 10 };
        }, land(), arg + 300)) return true;
      return false;
  }
  throw new Error('unknown route ' + type);
}
LEVELS.forEach((def, li) => {
  if (!def.routes) return;
  def.routes.forEach((r, ri) => {
    const name = `${li + 1} ${def.name} #${ri} ${r[0]} ${JSON.stringify(r[1])} -> ${JSON.stringify(r[2])}`;
    test(name, () => assert.ok(runRoute(li, r), `${name} is not reachable`));
  });
});

test('three chapters of eight levels, unlocked one after another', () => {
  assert.equal(CHAPTERS.length, 3);
  for (const c of CHAPTERS) assert.equal(c.levels.length, 8);
  assert.equal(LEVELS.length, 24);
  assert.equal(new Set(LEVELS.map(l => l.name)).size, 24);
  assert.equal(unlockedCount(new Set()), 1);
  assert.equal(unlockedCount(new Set([0, 1, 2])), 4);
  assert.equal(unlockedCount(new Set([0, 2, 3])), 2);
});

// two players on one strand of yarn (120 px) must be able to hold every AND pair of plates
test('every AND gate can be held by two players', () => {
  LEVELS.forEach((def, li) => {
    const g = new Game(def, li);
    for (const d of g.lv.doors) for (const group of d.needs) {
      const ids = group.filter(t => t[0] !== '!');
      for (const a of ids) for (const c of ids) {
        const A = g.lv.buttons.find(b => b.id === a), B = g.lv.buttons.find(b => b.id === c);
        assert.ok(A && B, `L${li + 1} door ${d.id}: plate ${a}/${c} missing`);
        assert.ok(Math.hypot(A.x - B.x, A.y - B.y) <= 3.2 * TILE, `L${li + 1} door ${d.id}: plates ${a} and ${c} too far apart`);
      }
    }
    for (const b of g.lv.buttons)
      assert.ok(g.lv.doors.some(d => d.needs.some(gr => gr.some(t => t.replace('!', '') === b.id))) || g.lv.movers.some(m => m.when && m.when.includes(b.id)),
        `L${li + 1} plate ${b.id} opens nothing`);
  });
});

test('tower walls are glossy (no climbing the sides to the top)', () => {
  for (const li of [L(6), L(7)]) {
    const g = new Game(LEVELS[li], li), lv = g.lv;
    for (let y = 0; y < lv.h; y++) for (const x of [0, 1, lv.w - 2, lv.w - 1])
      assert.equal(lv.slick[y * lv.w + x], 1, `L${li + 1} wall (${x},${y})`);
  }
});

test('every level has a key lying on solid ground and a locked door before the goal', () => {
  LEVELS.forEach((def, li) => {
    const g = new Game(def, li);
    const locks = g.lv.doors.filter(d => d.lock);
    assert.ok(g.lv.keys.length >= 1, `${def.name}: no key`);
    assert.ok(locks.length >= 1, `${def.name}: no lock`);
    for (const k of g.lv.keys) {
      const kx = k.x / TILE, ky = k.y / TILE, below = g.tileAt(kx, ky + 1);
      // on the floor, or hanging against a shaft wall (lowered on the yarn, or cling to the wall)
      assert.ok(below === 1 || below === 2 || g.tileAt(kx - 1, ky) === 1, `${def.name}: key at ${kx},${ky} floats`);
    }
    const goal = g.lv.goal;
    assert.ok(locks.some(d => d.x < goal.x && d.y + d.h >= goal.y + goal.h - 1), `${def.name}: the lock does not guard the goal`);
  });
});

test('keys come before the locks they open (left to right), at most two per level', () => {
  LEVELS.forEach((def, li) => {
    const g = new Game(def, li);
    const locks = g.lv.doors.filter(d => d.lock).sort((a, b) => a.x - b.x);
    assert.ok(g.lv.keys.length <= 2, `${def.name}: too many keys`);
    locks.forEach((d, i) => assert.ok(g.lv.keys.filter(k => k.x < d.x).length >= i + 1, `${def.name}: lock ${i + 1} has no key before it`));
  });
  assert.ok(LEVELS.filter(l => l.keys && l.keys.length === 2).length >= 8, 'several levels use two keys');
});

// keys hung in a shaft: alone, drop in past the key, cling to the wall and climb back out
test('shaft keys can be fetched alone by clinging to the wall', () => {
  let n = 0;
  LEVELS.forEach((def, li) => {
    if (def.routes) return;
    const { g } = fresh(li);
    for (const k of g.lv.keys) {
      const kx = k.x / TILE, ky = k.y / TILE;
      if (g.tileAt(kx, ky + 1) !== 0) continue;
      n++;
      const sx = kx - 1, fy = ky - 2;
      let ok = false;
      for (const wait of [0, 20, 40]) for (const h1 of [14, 20, 26]) for (const gap of [10, 16, 24]) {
        if (ok) break;
        let t0 = -1;
        ok = trySeq(li, (g, p) => standAt(g, p, sx - 1, fy), (f, g, p) => {
          if (!p.keys) return (p.x + 11) / TILE < sx + 1.2 ? { r: true } : f > wait ? { l: true } : {};
          if (t0 < 0) t0 = f;
          return { l: true, g: true, u: true, j: (f - t0) % (h1 + gap) < h1 * 0.5 };
        }, (g, p) => p.keys > 0 && g.standingOn(p) && p.y + 26 <= fy * TILE + 2, 600);
      }
      assert.ok(ok, `${def.name}: shaft key at ${kx},${ky}`);
    }
  });
  assert.ok(n >= 4);
});
