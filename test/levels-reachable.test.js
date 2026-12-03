// Every move along each level's route must be possible for a single player:
// brute-forces jump timings in the real simulation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, TILE } from '../public/shared/sim.js';
import { LEVELS } from '../public/shared/levels.js';

function fresh(li) { const g = new Game(LEVELS[li], li); const p = g.addPlayer(1, 'bot', 0); return { g, p }; }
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
const onHook = (tx, ty) => (g, p) => p.anchor && p.anchor.hook && p.anchor.hook.x === tx * TILE && p.anchor.hook.y === ty * TILE;
const onGroundIn = (x0, x1, yTop) => (g, p) => p.vy >= 0 && g.standingOn(p) && p.x + 11 >= x0 * TILE && p.x + 11 < (x1 + 1) * TILE && Math.abs(p.y + 26 - yTop * TILE) < 3;

const checks = [
  // [level index, description, fn]
  [1, 'L2 ledge -> hook(24,12)', () => groundTo(1, [19, 15], onHook(24, 12), 1)],
  [1, 'L2 hook(24,12) -> ledge 27', () => hookTo(1, [24, 12], onGroundIn(27, 35, 15), 1)],
  [1, 'L2 climb wall 36..40 (top 11)', () => wallClimb(1, [33, 15], onGroundIn(36, 40, 11), 1)],
  [1, 'L2 wall top -> hook(44,8)', () => groundTo(1, [39, 11], onHook(44, 8), 1)],
  [1, 'L2 hook(44,8) -> hook(47,8)', () => hookTo(1, [44, 8], onHook(47, 8), 1)],
  [1, 'L2 hook(47,8) -> ledge 50', () => hookTo(1, [47, 8], onGroundIn(50, 62, 13), 1)],
  [1, 'L2 ledge -> hook(65,9)', () => groundTo(1, [60, 13], onHook(65, 9), 1)],
  ...[65, 68, 71, 74, 77, 80].map(x => [1, `L2 hook(${x},9) -> hook(${x + 3},9)`, () => hookTo(1, [x, 9], onHook(x + 3, 9), 1)]),
  [1, 'L2 hook(83,9) -> ledge 85', () => hookTo(1, [83, 9], onGroundIn(85, 95, 13), 1)],
  [1, 'L2 ledge 85 -> step 96 (top 11)', () => groundTo(1, [93, 13], onGroundIn(96, 99, 11), 1)],
  [1, 'L2 step -> top 100 (top 9)', () => groundTo(1, [97, 11], onGroundIn(100, 109, 9), 1)],
  [0, 'L1 spring -> plateau', () => groundTo(0, [34, 13], onGroundIn(42, 58, 7), 1)],
  [0, 'L1 plateau -> stone 60', () => groundTo(0, [56, 7], onGroundIn(60, 63, 11), 1)],
  [0, 'L1 stone -> stone 66', () => groundTo(0, [61, 11], onGroundIn(66, 68, 11), 1)],
  [0, 'L1 stone -> landing 71', () => groundTo(0, [66, 11], onGroundIn(71, 85, 13), 1)],
  [2, 'L3 floor -> pedestal c', () => groundTo(2, [23, 15], onGroundIn(26, 28, 13), 1)],
  [2, 'L3 floor -> f block', () => groundTo(2, [75, 15], onGroundIn(78, 81, 13), 1)],
  [3, 'L4 spring -> roof 19', () => groundTo(3, [12, 19], onGroundIn(19, 30, 12), 1)],
  [3, 'L4 ledge -> step 11', () => groundTo(3, [53, 13], onGroundIn(57, 60, 11), 1)],
  [3, 'L4 step 11 -> step 9', () => groundTo(3, [57, 11], onGroundIn(57, 60, 9), 1)],
  [3, 'L4 step 9 -> step 7', () => groundTo(3, [57, 9], onGroundIn(57, 60, 7), 1)],
  [3, 'L4 step 7 -> chimney top', () => groundTo(3, [57, 7], onGroundIn(61, 63, 5), 1)],
  [3, 'L4 ledge 64 -> hook(73,12)', () => groundTo(3, [68, 15], onHook(73, 12), 1)],
  ...[73, 76, 79, 82, 85, 88, 91].map(x => [3, `L4 hook(${x},12) -> hook(${x + 3},12)`, () => hookTo(3, [x, 12], onHook(x + 3, 12), 1)]),
  [3, 'L4 hook(94,12) -> ledge 96', () => hookTo(3, [94, 12], onGroundIn(96, 104, 15), 1)],
  [3, 'L4 spring -> goal roof', () => groundTo(3, [99, 15], onGroundIn(105, 119, 8), 1)],
  [4, 'L5 floor -> step 59', () => groundTo(4, [4, 61], onGroundIn(7, 11, 59), 1)],
  [4, 'L5 59 -> 57', () => groundTo(4, [9, 59], onGroundIn(13, 17, 57), 1)],
  [4, 'L5 57 -> 55', () => groundTo(4, [15, 57], onGroundIn(19, 23, 55), 1)],
  [4, 'L5 55 -> 53', () => groundTo(4, [21, 55], onGroundIn(25, 29, 53), 1)],
  [4, 'L5 53 -> 51', () => groundTo(4, [27, 53], onGroundIn(18, 22, 51), -1)],
  [4, 'L5 51 -> block 49', () => groundTo(4, [20, 51], onGroundIn(24, 31, 49), 1)],
  [4, 'L5 spring -> hook(24,41)', () => groundTo(4, [27, 49], onHook(24, 41), -1)],
  [4, 'L5 hook(24,41) -> hook(21,39)', () => hookTo(4, [24, 41], onHook(21, 39), -1)],
  [4, 'L5 hook(21,39) -> hook(18,37)', () => hookTo(4, [21, 39], onHook(18, 37), -1)],
  [4, 'L5 hook(18,37) -> ledge 37', () => hookTo(4, [18, 37], onGroundIn(2, 15, 37), -1)],
  [4, 'L5 ledge -> 35', () => groundTo(4, [5, 37], onGroundIn(8, 11, 35), 1)],
  [4, 'L5 35 -> 33', () => groundTo(4, [10, 35], onGroundIn(3, 6, 33), -1)],
  [4, 'L5 33 -> 31', () => groundTo(4, [4, 33], onGroundIn(8, 11, 31), 1)],
  [4, 'L5 31 -> 29', () => groundTo(4, [10, 31], onGroundIn(3, 6, 29), -1)],
  [4, 'L5 29 -> 27', () => groundTo(4, [4, 29], onGroundIn(8, 13, 27), 1)],
  [4, 'L5 27 -> block 25', () => groundTo(4, [11, 27], onGroundIn(14, 16, 25), 1)],
  [4, 'L5 block over spikes', () => groundTo(4, [15, 25], onGroundIn(20, 23, 25), 1)],
  [4, 'L5 lift top -> hook(21,14)', () => trySeqLift()],
  [4, 'L5 hook(21,14) -> hook(18,12)', () => hookTo(4, [21, 14], onHook(18, 12), -1)],
  [4, 'L5 hook(18,12) -> hook(15,10)', () => hookTo(4, [18, 12], onHook(15, 10), -1)],
  [4, 'L5 hook(15,10) -> ledge 12', () => hookTo(4, [15, 10], onGroundIn(2, 12, 12), -1)],
  [4, 'L5 spring -> goal', () => groundTo(4, [5, 12], onGroundIn(12, 21, 5), 1)],
];
function trySeqLift() {
  // stand on the lift when it is at the top, jump left
  for (let jf = 0; jf <= 30; jf += 2) for (const holdJ of [6, 12, 25])
    if (trySeq(4, (g, p) => { const m = g.lv.movers[0]; m.s = m.len; m.dir = -1; g.updateMovers(); p.x = m.x + 40; p.y = m.y - 26.5; },
      f => ({ l: true, j: f >= jf && f < jf + holdJ, g: f >= jf + 6 }), onHook(21, 14))) return true;
  return false;
}
for (const [, name, fn] of checks) test(name, () => assert.ok(fn(), `${name} is not reachable`));
