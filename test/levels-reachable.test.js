// Every move along each level's route must be possible for a single player:
// brute-forces jump timings in the real simulation. Wind and paper blocks are live;
// scissors and the rising dye are timing hazards (tested in mechanics.test.js), so they are
// switched off here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, TILE } from '../public/shared/sim.js';
import { LEVELS } from '../public/shared/levels.js';

function fresh(li) {
  const g = new Game(LEVELS[li], li); const p = g.addPlayer(1, 'bot', 0);
  g.lv.scissors = []; g.lv.rise = null; g.dyeY = null;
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
    g.setInput(1, plan(f));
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
  return trySeq(li, (g, p) => standAt(g, p, ...from), () => ({ [dirKey(dir)]: true }), goal, 400);
}
const onHook = (tx, ty) => (g, p) => p.anchor && p.anchor.hook && p.anchor.hook.x === tx * TILE && p.anchor.hook.y === ty * TILE;
const onGroundIn = (x0, x1, yTop) => (g, p) => p.vy >= 0 && g.standingOn(p) && p.x + 11 >= x0 * TILE && p.x + 11 < (x1 + 1) * TILE && Math.abs(p.y + 26 - yTop * TILE) < 3;

const L = n => n - 1;   // level number -> index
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
  [L(2), 'L2 paper bridge D', () => walkTo(L(2), [79, 9], onGroundIn(95, 111, 9), 1)],
  // 3 一起踩
  ...chain(L(3), [[[32, 15], 13, 1, 34, 36], [[76, 15], 13, 1, 79, 81]]),
  // 4 剪刀工坊
  [L(4), 'L4 paper floor', () => walkTo(L(4), [72, 16], onGroundIn(96, 121, 16), 1)],
  // 5 起風了
  ...chain(L(5), [[[18, 19], 19, 1, 22, 26], [[25, 19], 19, 1, 29, 33], [[32, 19], 19, 1, 36, 40], [[39, 19], 19, 1, 41, 48]]),
  [L(5), 'L5 updraft -> high ledge', () => groundTo(L(5), [44, 19], onGroundIn(49, 60, 6), 1)],
  [L(5), 'L5 ledge -> hook(64,8)', () => groundTo(L(5), [59, 6], onHook(64, 8), 1)],
  ...hookLine(L(5), [64, 67, 70, 73, 76], 8, 1),
  [L(5), 'L5 hook(76,8) -> ledge 78', () => hookTo(L(5), [76, 8], onGroundIn(78, 88, 10), 1)],
  [L(5), 'L5 tailwind long jump', () => groundTo(L(5), [86, 10], onGroundIn(97, 110, 10), 1)],
  ...chain(L(5), [[[108, 10], 8, 1, 111, 129]]),
  // 6 染缸高塔
  ...chain(L(6), [
    [[4, 67], 65, 1, 7, 11], [[9, 65], 63, 1, 13, 17], [[15, 63], 61, 1, 19, 23], [[21, 61], 59, 1, 23, 27],
    [[25, 59], 57, -1, 16, 20], [[18, 57], 55, -1, 8, 14],
    [[11, 55], 48, 1, 15, 24],                                   // spring
    [[16, 48], 46, -1, 10, 12], [[11, 46], 44, -1, 5, 7], [[6, 44], 42, 1, 9, 11], [[10, 42], 40, -1, 4, 6], [[5, 40], 38, 1, 9, 20],
  ]),
  [L(6), 'L6 ledge -> hook(23,35)', () => groundTo(L(6), [19, 38], onHook(23, 35), 1)],
  [L(6), 'L6 hook(23,35) -> hook(20,33)', () => hookTo(L(6), [23, 35], onHook(20, 33), -1)],
  [L(6), 'L6 hook(20,33) -> hook(17,31)', () => hookTo(L(6), [20, 33], onHook(17, 31), -1)],
  [L(6), 'L6 hook(17,31) -> ledge 31', () => hookTo(L(6), [17, 31], onGroundIn(2, 14, 31), -1)],
  ...chain(L(6), [
    [[5, 31], 29, 1, 8, 11], [[10, 29], 27, -1, 3, 6], [[4, 27], 25, 1, 8, 11], [[10, 25], 23, -1, 3, 6], [[4, 23], 21, 1, 8, 13],
    [[11, 21], 19, 1, 15, 24], [[15, 19], 12, 1, 19, 27],      // last: spring
  ]),
  // 7 風暴之塔
  ...chain(L(7), [
    [[4, 61], 59, 1, 7, 11], [[9, 59], 57, 1, 13, 17], [[15, 57], 55, 1, 19, 23], [[21, 55], 53, 1, 25, 29],
    [[27, 53], 51, -1, 18, 22], [[20, 51], 49, 1, 24, 31],
  ]),
  [L(7), 'L7 spring -> hook(24,41)', () => groundTo(L(7), [27, 49], onHook(24, 41), -1)],
  [L(7), 'L7 hook(24,41) -> hook(21,39)', () => hookTo(L(7), [24, 41], onHook(21, 39), -1)],
  [L(7), 'L7 hook(21,39) -> hook(18,37)', () => hookTo(L(7), [21, 39], onHook(18, 37), -1)],
  [L(7), 'L7 hook(18,37) -> ledge 37', () => hookTo(L(7), [18, 37], onGroundIn(2, 15, 37), -1)],
  ...chain(L(7), [
    [[5, 37], 35, 1, 8, 11], [[10, 35], 33, -1, 3, 6], [[4, 33], 31, 1, 8, 11], [[10, 31], 29, -1, 3, 6], [[4, 29], 27, 1, 8, 13],
    [[11, 27], 25, 1, 14, 16], [[15, 25], 25, 1, 20, 23],
  ]),
  [L(7), 'L7 lift top -> hook(21,14)', () => trySeqLift(L(7))],
  [L(7), 'L7 hook(21,14) -> hook(18,12) in wind', () => hookTo(L(7), [21, 14], onHook(18, 12), -1)],
  [L(7), 'L7 hook(18,12) -> hook(15,10) in wind', () => hookTo(L(7), [18, 12], onHook(15, 10), -1)],
  [L(7), 'L7 hook(15,10) -> ledge 12', () => hookTo(L(7), [15, 10], onGroundIn(2, 12, 12), -1)],
  [L(7), 'L7 spring -> goal', () => groundTo(L(7), [5, 12], onGroundIn(12, 21, 5), 1)],
];
function trySeqLift(li) {
  // stand on the lift when it is at the top, jump left
  for (let jf = 0; jf <= 30; jf += 2) for (const holdJ of [6, 12, 25])
    if (trySeq(li, (g, p) => { const m = g.lv.movers[0]; m.s = m.len; m.dir = -1; g.updateMovers(); p.x = m.x + 40; p.y = m.y - 26.5; },
      f => ({ l: true, j: f >= jf && f < jf + holdJ, g: f >= jf + 6 }), onHook(21, 14))) return true;
  return false;
}
for (const [, name, fn] of checks) test(name, () => assert.ok(fn(), `${name} is not reachable`));
