// Yarnbound — level design.
//
// Tiles (1 tile = 32 px):  # solid   = one-way platform   ^ spikes   S spawn   C checkpoint
//   G goal zone   J spring   o hook (grab in mid-air)   a..f button   A..F door
//   x paper block that tears 0.55 s after someone stands on it (back 3.5 s later)
//   K scissors (2×2, top-left cell): snap shut on a cycle, deadly while shut
//   | glossy wall: solid but can't be grabbed (towers use it so nobody climbs the walls to the top)
//   < > conveyor belt (solid, carries you left / right)    ! pop-up needles (out on a cycle)
// Plates a..n, doors A B D E F H I L M N.
// Doors open while their buttons are pressed: doors: { A: 'a|b' } = a OR b,  'a+b' = a AND b,
//   '!a' = open unless a is pressed (stepping on a shuts it).
// latch: ['A'] = once opened, the door stays open.
// weights: { b: 3 } = plate b needs 3 critters on it (never more than are in the room).
// timers: { A: 2 } = door A stays open 2 s after its plate is let go.
// movers: moving one-way platforms, path in tiles (top-left), w in tiles, speed px/s;
//   when: 'a' makes it a lift that moves toward the path's end only while plate a is held.
// cutters: [{ path, speed }] scissors that patrol a path while snapping.
// needles: { period, out (fraction of the cycle they're out), wave (phase shift per column) }
// scissors: { period, offsets: [fraction of a cycle per scissors, in reading order] }
// winds: [{ x0, y0, x1, y1, fx, fy }] tile rect, push in px/s² (fy < 0 lifts; gravity is 1900)
// rise: { start (row), speed (tiles/s), delay (s), gap (rows below the checkpoint) } rising dye
//
// Physics budget (sim.js), used for every gap and ledge below:
//   jump: 3 tiles high (98 px), 4.5 tiles far      -> ledges ≤ 2 tiles up, gaps ≤ 3 tiles
//   jump off a hook: up 2 / across 3 tiles reaches the next hook
//   yarn between two neighbours: 120 px (3.75 tiles) -> hooks ≤ 3 tiles apart
//   spring: ≈ 8 tiles up                              -> ledges ≤ 7 tiles above a spring
//   wall: grab + jump toward it = climb-hop (2 per landing) -> walls ≤ 5 tiles

import { P, compose } from './parts.js';

function builder(w, h) {
  const g = Array.from({ length: h }, () => Array(w).fill('.'));
  const api = {
    rect(x0, y0, x1, y1, c = '#') {     // inclusive
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (g[y] && x >= 0 && x < w) g[y][x] = c;
      return api;
    },
    set(x, y, c) { if (g[y] && x >= 0 && x < w) g[y][x] = c; return api; },
    map() { return g.map(r => r.join('')); },
  };
  return api;
}

// ---------------------------------------------------------------------------
// 1. 第一個結 — walk, jump, a spring, a drop over spikes. Works solo.
function level1() {
  const b = builder(86, 18);
  b.rect(0, 15, 13, 17);                 // start floor (top y=15)
  b.set(3, 14, 'S');
  b.rect(8, 14, 9, 14);                  // a bump to hop over
  b.rect(14, 13, 25, 17);                // 2-tile step up (top y=13)
  // 3-wide pit 26..28
  b.rect(29, 13, 41, 17);
  b.set(31, 12, 'C');
  // the tall wall (6 tiles): spring in front of it
  b.set(37, 12, 'J');
  b.rect(42, 7, 58, 17);                 // plateau (top y=7)
  b.set(55, 6, 'C');
  // spike valley with one-way stepping stones
  b.rect(59, 16, 70, 17);
  b.rect(59, 15, 70, 15, '^');
  b.rect(60, 11, 63, 11, '=');
  b.rect(66, 11, 68, 11, '=');
  // landing and goal
  b.rect(71, 13, 85, 17);
  b.rect(78, 10, 83, 12, 'G');
  return {
    name: '第一個結', theme: 'yarnroom',
    hint: '←→ 移動　空白鍵 跳　按住 Shift 抓住地面或牆　懸空時 ↑↓ 沿毛線爬',
    touchHint: '左邊方向盤移動　右邊「跳」　按住「抓」抓住地面或牆　懸空時方向盤上下沿毛線爬',
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 2. 碎紙小徑 — paper bridges tear under your feet, pins pop up in a wave, a long swing.
function level2() {
  const b = builder(170, 25);
  b.rect(0, 17, 14, 24);
  b.set(3, 16, 'S');
  // A: a 10-tile paper bridge over a deep spike pit
  b.rect(15, 17, 24, 17, 'x');
  b.rect(15, 23, 26, 24); b.rect(15, 22, 26, 22, '^');
  b.rect(25, 17, 31, 21);
  b.set(28, 16, 'C');
  // B: hook, hook, a 2-tile paper island, hook, hook
  b.rect(32, 23, 50, 24); b.rect(32, 22, 50, 22, '^');
  b.set(35, 14, 'o'); b.set(38, 14, 'o');
  b.rect(41, 17, 42, 17, 'x');
  b.set(45, 14, 'o'); b.set(48, 14, 'o');
  b.rect(51, 17, 58, 21);
  // C: a paper staircase up over spikes
  b.rect(59, 23, 72, 24); b.rect(59, 22, 72, 22, '^');
  b.rect(61, 15, 62, 15, 'x');
  b.rect(65, 13, 66, 13, 'x');
  b.rect(69, 11, 70, 11, 'x');
  b.rect(73, 9, 80, 21);
  b.set(76, 8, 'C');
  // D: the long paper bridge
  b.rect(81, 9, 94, 9, 'x');
  b.rect(81, 23, 94, 24); b.rect(81, 22, 94, 22, '^');
  b.rect(95, 9, 124, 24);
  b.set(97, 8, 'C');
  // E: pins pop up in a wave that runs to the right — run with the gap
  b.rect(102, 8, 117, 8, '!');
  b.set(121, 8, 'C');
  // F: hooks climbing over a pit, one paper island, more hooks
  b.rect(125, 23, 149, 24); b.rect(125, 22, 149, 22, '^');
  b.set(128, 6, 'o'); b.set(131, 6, 'o'); b.set(134, 4, 'o'); b.set(137, 4, 'o'); b.set(140, 4, 'o');
  b.rect(143, 7, 144, 7, 'x');
  b.set(147, 4, 'o');
  b.rect(150, 7, 169, 24);
  b.rect(159, 3, 166, 6, 'G');
  return {
    name: '碎紙小徑', theme: 'garden',
    hint: '紙塊踩上去一下就會破！全隊要一起衝過去。地上的針會一波一波冒出來，跟著空檔跑。',
    needles: { period: 2.2, out: 0.45, wave: -0.06 },
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 3. 一起踩 — weight plates, timed gates, an AND gate, a lift, a plate that shuts a door,
// and a belt full of pins. Needs 2+ players.
function level3() {
  const b = builder(190, 22);
  b.rect(0, 15, 45, 21);
  b.set(3, 14, 'S');
  // gate 1: timed — step on a, then everyone runs through before it shuts
  b.set(6, 14, 'a');
  b.rect(13, 9, 13, 14, 'A'); b.rect(13, 0, 13, 8);
  // gate 2: plate b needs two critters
  b.set(18, 14, 'b');
  b.rect(22, 9, 22, 14, 'B'); b.rect(22, 0, 22, 8);
  b.set(25, 14, 'C');
  // gate 3: two plates far apart, held at the same time
  b.rect(31, 13, 33, 14);
  b.set(30, 14, 'c');
  b.set(32, 12, 'd');
  b.rect(41, 9, 41, 14, 'F'); b.rect(41, 0, 41, 8);
  b.set(43, 14, 'C');
  // spike pit on a moving platform
  b.rect(46, 21, 65, 21); b.rect(46, 20, 65, 20, '^');
  b.rect(66, 15, 111, 21);
  // gate 4: everybody on plate e
  b.set(68, 14, 'e');
  b.rect(72, 9, 72, 14, 'D'); b.rect(72, 0, 72, 8);
  b.set(75, 14, 'C');
  // gate 5: plate f on a block, a short timer — the presser has to sprint
  b.rect(79, 13, 81, 14);
  b.set(80, 12, 'f');
  b.rect(85, 9, 85, 14, 'E'); b.rect(85, 0, 85, 8);
  b.set(88, 14, 'C');
  // a riding lift up a glossy wall: it only rises with the whole team on board
  b.rect(102, 7, 111, 14, '|');
  b.rect(98, 15, 101, 16, '.');          // the lift rests level with the floor over a shallow shaft
  b.rect(112, 7, 135, 21);
  b.set(110, 6, 'C');
  // gate 6 opens with i (or j behind it); gate 7 SHUTS while i is held
  b.set(119, 6, 'i');
  b.rect(121, 1, 121, 6, 'H'); b.rect(121, 0, 121, 0);
  b.set(122, 6, 'j');
  b.rect(126, 1, 126, 6, 'I'); b.rect(126, 0, 126, 0);
  b.set(133, 6, 'C');
  // a belt running backwards, with pins, down to the goal
  b.rect(136, 9, 160, 21);
  b.rect(136, 9, 158, 9, '<');
  b.set(141, 8, '!'); b.set(142, 8, '!'); b.set(147, 8, '!'); b.set(148, 8, '!'); b.set(153, 8, '!'); b.set(154, 8, '!');
  b.rect(161, 11, 189, 21);
  b.rect(176, 7, 183, 10, 'G');
  return {
    name: '一起踩', theme: 'rooftop',
    hint: '按鈕和門用數字和顏色配對。有點點的按鈕要好幾個人一起踩，有時鐘的門只開幾秒，電梯要全隊站上去才會升。',
    doors: { A: 'a', B: 'b', F: 'c+d', D: 'e', E: 'f', H: 'i|j', I: '!i' },
    latch: ['B', 'F', 'D'],
    weights: { b: 2, e: 4 },
    timers: { A: 2.2, E: 1.6 },
    movers: [
      { path: [[46, 13], [63, 13]], w: 3, speed: 70 },
      { path: [[98, 15], [98, 7]], w: 4, speed: 70, riders: 4 },
    ],
    needles: { period: 2.0, out: 0.5, wave: 0 },
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 4. 剪刀工坊 — snapping scissors, a belt with patrolling scissors, pins, a glossy wall,
// hooks past moving blades.
function level4() {
  const b = builder(216, 24);
  b.rect(0, 18, 36, 23);
  b.set(3, 17, 'S');
  // A: a low corridor with three scissors that open one after another
  b.rect(8, 0, 30, 15);
  b.set(12, 16, 'K'); b.set(18, 16, 'K'); b.set(24, 16, 'K');
  b.set(33, 17, 'C');
  // B: a moving platform carries the team past a pair of scissors over spikes
  b.rect(37, 23, 58, 23); b.rect(37, 22, 58, 22, '^');
  b.rect(37, 0, 58, 11);
  b.set(47, 14, 'K');
  b.rect(59, 16, 74, 23);
  b.set(61, 15, 'C');
  // C: a paper floor under a low ceiling, two more scissors on it
  b.rect(75, 16, 95, 16, 'x');
  b.rect(75, 0, 95, 12);
  b.rect(75, 23, 95, 23); b.rect(75, 22, 95, 22, '^');
  b.set(81, 14, 'K'); b.set(88, 14, 'K');
  b.rect(96, 16, 134, 23);
  b.set(98, 15, 'C');
  // D: a fast belt with scissors patrolling along it (jump them or slip past while open)
  b.rect(101, 16, 128, 16, '>');
  // E: a wall to climb, pins on top, down again
  b.rect(135, 12, 146, 23);
  b.rect(137, 11, 144, 11, '!');
  b.rect(147, 16, 159, 23);
  b.set(149, 15, 'C');
  // a glossy wall: no climbing — the spring is the only way up
  b.set(157, 15, 'J');
  b.rect(160, 9, 175, 23);
  b.rect(160, 9, 160, 15, '|');
  b.set(170, 8, 'C');
  // F: hooks over a pit, scissors going up and down between them
  b.rect(176, 23, 195, 23); b.rect(176, 22, 195, 22, '^');
  for (const x of [179, 182, 185, 188, 191, 194]) b.set(x, 6, 'o');
  b.rect(196, 9, 215, 23);
  b.rect(205, 5, 211, 8, 'G');
  return {
    name: '剪刀工坊', theme: 'workshop',
    hint: '剪刀合起來的時候碰到就完了！跟著節奏一個一個過。輸送帶上的剪刀會來回巡邏，亮面的牆抓不住。',
    movers: [{ path: [[38, 16], [55, 16]], w: 3, speed: 75 }],
    // reading order (row by row): the platform pair, the paper floor ×2 (a wave), the corridor ×3 (a wave)
    scissors: { period: 2.6, offsets: [0, 0.5, 0.13, 0.64, 0.32, 0, 0.2, 0.7] },
    cutters: [
      { path: [[106, 14], [124, 14]], speed: 90 },
      { path: [[186, 2], [186, 9]], speed: 55 },
    ],
    needles: { period: 2.0, out: 0.45, wave: -0.07 },
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 5. 起風了 — headwinds, updrafts, a tailwind long jump, paper in a gale.
function level5() {
  const b = builder(200, 25);
  b.rect(0, 19, 14, 24);
  b.set(3, 18, 'S');
  // A: headwind over short spike pits — hold the ground (Shift) when it gusts
  b.rect(15, 19, 40, 24);
  for (const x of [20, 27, 34]) { b.rect(x, 19, x + 1, 21, '.'); b.rect(x, 22, x + 1, 22, '^'); }
  b.rect(41, 19, 48, 24);
  b.set(42, 18, 'C');
  // B: an updraft lifts the team to a high ledge
  b.rect(49, 6, 60, 24);
  b.set(52, 5, 'C');
  // C: hooks into a headwind over a deep pit
  b.rect(61, 23, 77, 24); b.rect(61, 22, 77, 22, '^');
  for (const x of [64, 67, 70, 73, 76]) b.set(x, 8, 'o');
  b.rect(78, 10, 88, 24);
  b.set(80, 9, 'C');
  // D: a tailwind carries a long jump over an 8-tile pit
  b.rect(89, 23, 96, 24); b.rect(89, 22, 96, 22, '^');
  b.rect(97, 10, 110, 24);
  b.rect(111, 8, 129, 24);
  b.set(113, 7, 'C');
  // E: three updrafts over a pit: ride one, drift to the next
  b.rect(130, 23, 149, 24); b.rect(130, 22, 149, 22, '^');
  b.rect(150, 5, 165, 24);
  b.set(154, 4, 'C');
  // F: a paper bridge in a headwind
  b.rect(166, 5, 180, 5, 'x');
  b.rect(166, 23, 180, 24); b.rect(166, 22, 180, 22, '^');
  b.rect(181, 5, 199, 24);
  b.rect(190, 1, 196, 4, 'G');
  return {
    name: '起風了', theme: 'garden',
    hint: '逆風跳不遠：風大時按住 Shift 抓地，等隊友。上升氣流會把人吹上去，順風可以跳得很遠。',
    winds: [
      { x0: 15, y0: 8, x1: 40, y1: 21, fx: -1000, fy: 0 },
      { x0: 45, y0: 3, x1: 48, y1: 18, fx: 0, fy: -2700 },
      { x0: 61, y0: 2, x1: 77, y1: 21, fx: -650, fy: 0 },
      { x0: 89, y0: 2, x1: 96, y1: 21, fx: 900, fy: 0 },
      { x0: 132, y0: 6, x1: 135, y1: 21, fx: 0, fy: -2700 },
      { x0: 138, y0: 4, x1: 141, y1: 21, fx: 0, fy: -2700 },
      { x0: 144, y0: 1, x1: 147, y1: 21, fx: 0, fy: -2700 },
      { x0: 166, y0: 0, x1: 180, y1: 4, fx: -800, fy: 0 },
    ],
    map: b.map(),
  };
}

// a builder whose rows are shifted down by oy (to stack new stages on top of a tower)
function shifted(b, oy) {
  return {
    rect: (x0, y0, x1, y1, c) => b.rect(x0, y0 + oy, x1, y1 + oy, c),
    set: (x, y, c) => b.set(x, y + oy, c),
  };
}

// ---------------------------------------------------------------------------
// 6. 染缸高塔 — climb before the dye catches you. Glossy walls: no climbing the sides.
function level6() {
  const W = 30, H = 100, O = 30;
  const b = builder(W, H);
  const s = shifted(b, O);
  b.rect(0, 0, 1, H - 1, '|'); b.rect(W - 2, 0, W - 1, H - 1, '|');
  s.rect(2, 67, W - 3, 69);
  s.set(4, 66, 'S');
  // stage 1: one-way steps
  s.rect(7, 65, 11, 65, '=');
  s.rect(13, 63, 17, 63, '=');
  s.rect(19, 61, 23, 61, '=');
  s.rect(23, 59, 27, 59, '=');
  s.rect(16, 57, 20, 57, '=');
  s.rect(8, 55, 14, 55);
  s.set(9, 54, 'C');
  // stage 2: spring to a ledge, then paper steps
  s.set(13, 54, 'J');
  s.rect(15, 48, 24, 48);
  s.set(22, 47, 'C');
  s.rect(10, 46, 12, 46, 'x');
  s.rect(5, 44, 7, 44, 'x');
  s.rect(9, 42, 11, 42, 'x');
  s.rect(4, 40, 6, 40, 'x');
  s.rect(9, 38, 20, 38);
  s.set(17, 37, 'C');
  // stage 3: hooks up and left
  s.set(23, 35, 'o'); s.set(20, 33, 'o'); s.set(17, 31, 'o');
  s.rect(2, 31, 14, 31);
  s.set(4, 30, 'C');
  // stage 4: zig-zag, then a spring
  s.rect(8, 29, 11, 29, '=');
  s.rect(3, 27, 6, 27, '=');
  s.rect(8, 25, 11, 25, '=');
  s.rect(3, 23, 6, 23, '=');
  s.rect(8, 21, 13, 21, '=');
  s.rect(15, 19, 24, 19);
  s.set(22, 18, 'C');
  s.set(17, 18, 'J');
  s.rect(19, 12, 27, 12);              // row 42
  // stage 5 (rows above): belts running left, then a ledge
  b.set(25, 41, 'C');
  b.rect(13, 40, 17, 40, '<');
  b.rect(7, 38, 11, 38, '<');
  b.rect(2, 36, 5, 36);
  b.set(3, 35, 'C');
  // stage 6: hooks up and right, scissors patrolling above them
  b.set(9, 33, 'o'); b.set(12, 31, 'o'); b.set(15, 29, 'o'); b.set(18, 27, 'o');
  b.rect(20, 27, 27, 27);
  b.set(25, 26, 'C');
  // stage 7: paper steps up and left, pins on the last ledge, a spring to the top
  b.rect(15, 25, 17, 25, 'x');
  b.rect(10, 23, 12, 23, 'x');
  b.rect(5, 21, 7, 21, 'x');
  b.rect(9, 19, 16, 19);
  b.rect(11, 18, 14, 18, '!');
  b.set(16, 18, 'J');
  b.rect(18, 12, 27, 12);
  b.rect(21, 9, 26, 11, 'G');
  return {
    name: '染缸高塔', theme: 'dyeworks',
    hint: '染料一直往上漲，碰到就染成一團！亮面的牆抓不住，只能照路線一路往上。',
    rise: { start: 99, speed: 0.6, delay: 4, gap: 8 },
    cutters: [{ path: [[8, 24], [21, 24]], speed: 70 }],
    needles: { period: 2.2, out: 0.45, wave: 0 },
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 7. 風暴之塔 — the final tower: paper steps, scissors, belts, crosswind, an updraft, the dye.
function level7() {
  const W = 34, H = 100, O = 36;
  const b = builder(W, H);
  const s = shifted(b, O);
  b.rect(0, 0, 1, H - 1, '|');
  b.rect(W - 2, 0, W - 1, H - 1, '|');
  s.rect(2, 61, W - 3, 63);
  s.set(5, 60, 'S');
  // stage 1: steps, some of paper
  s.rect(7, 59, 11, 59, '=');
  s.rect(13, 57, 17, 57, 'x');
  s.rect(19, 55, 23, 55, '=');
  s.rect(25, 53, 29, 53, 'x');
  s.rect(18, 51, 22, 51, '=');
  s.rect(24, 49, 31, 49);
  s.set(29, 48, 'C');
  // stage 2: spring, then a diagonal line of hooks to the left ledge
  s.set(25, 48, 'J');
  s.set(24, 41, 'o');
  s.set(21, 39, 'o');
  s.set(18, 37, 'o');
  s.rect(2, 37, 15, 37);
  s.set(4, 36, 'C');
  // stage 3: zig-zag (paper on the right side), scissors on the block
  s.rect(14, 26, 15, 33, '|');
  s.rect(8, 35, 11, 35, 'x');
  s.rect(3, 33, 6, 33, '=');
  s.rect(8, 31, 11, 31, 'x');
  s.rect(3, 29, 6, 29, '=');
  s.rect(8, 27, 13, 27, '=');
  s.rect(14, 25, 23, 25);
  s.set(17, 23, 'K');
  s.set(22, 24, 'C');
  // stage 4: a lift, then hooks up and left against the wind
  s.set(21, 14, 'o');
  s.set(18, 12, 'o');
  s.set(15, 10, 'o');
  s.rect(2, 12, 12, 12);
  s.set(4, 11, 'C');
  // stage 5: spring to the roof (row 41)
  s.set(9, 11, 'J');
  s.rect(12, 5, 21, 5);
  // stage 6: pins on the roof, a belt, hooks up and left in a crosswind
  b.rect(18, 40, 20, 40, '!');
  b.rect(24, 39, 29, 39, '>');
  b.set(27, 36, 'o'); b.set(24, 34, 'o'); b.set(21, 32, 'o'); b.set(18, 30, 'o');
  b.rect(2, 30, 15, 30);
  b.set(4, 29, 'C');
  // stage 7: an updraft by the left wall up to a high ledge, scissors over the last gap
  b.rect(5, 10, 14, 10);
  b.set(12, 9, 'C');
  b.rect(17, 8, 29, 8);
  b.rect(20, 5, 27, 7, 'G');
  return {
    name: '風暴之塔', theme: 'storm',
    hint: '最後一關！紙階、剪刀、輸送帶、側風、上升氣流，還有底下漲上來的染料。亮面的牆抓不住。',
    movers: [{ path: [[24, 24 + O], [24, 16 + O]], w: 3, speed: 45 }],
    scissors: { period: 2.4 },
    cutters: [{ path: [[15, 4], [15, 10]], speed: 50 }],
    winds: [
      { x0: 13, y0: 7 + O, x1: 23, y1: 15 + O, fx: 450, fy: 0 },
      { x0: 17, y0: 28, x1: 28, y1: 37, fx: 450, fy: 0 },
      { x0: 2, y0: 6, x1: 4, y1: 29, fx: 0, fy: -2600 },
    ],
    needles: { period: 2.2, out: 0.45, wave: -0.1 },
    rise: { start: 99, speed: 0.35, delay: 6, gap: 9 },
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// The hand-made levels get a key and a locked door too: the key lies a few steps past a
// checkpoint (`cp`, counted from 1), the lock stands `gap` columns before the goal, six tall
// on the goal's floor with wall above it to the ceiling.
function withKey(def, { theme, cp, ahead = 3, gap = 2, shaft = false }) {
  const rows = def.map.map(r => r.split(''));
  const at = (x, y) => (rows[y] && rows[y][x]) || '.';
  const cps = [];
  rows.forEach((r, y) => r.forEach((c, x) => { if (c === 'C') cps.push({ x, y }); }));
  cps.sort((a, b) => a.x - b.x);
  const c = cps[cp - 1];
  if (!c) throw new Error(`${def.name}: no checkpoint ${cp}`);
  const kx = [ahead, ahead + 1, ahead + 2, ahead - 1, ahead + 3, -2, -3].map(d => c.x + d)
    .find(x => at(x, c.y) === '.' && at(x, c.y - 1) === '.' && '#='.includes(at(x, c.y + 1)));
  if (kx === undefined) throw new Error(`${def.name}: no room for the key near checkpoint ${cp}`);
  if (shaft) {
    // hang the key in the first deep shaft ahead, against its wall, two rows under the edge:
    // a friend lowers you on the yarn, or alone you drop in, cling to the wall and climb out
    const fy = c.y + 1;
    let sx = kx;
    while (sx < rows[0].length && !(at(sx, fy) === '#' && at(sx + 1, fy + 1) === '.' && at(sx + 1, fy + 2) === '.'
      && at(sx + 1, fy + 3) === '.' && at(sx, fy + 2) === '#' && at(sx, fy + 4) === '#')) sx++;
    if (sx >= rows[0].length) throw new Error(`${def.name}: no shaft after checkpoint ${cp}`);
    rows[fy + 2][sx + 1] = '*';
  } else rows[c.y][kx] = '*';
  let gx = Infinity, gy = 0;
  rows.forEach((r, y) => r.forEach((ch, x) => { if (ch === 'G') { gx = Math.min(gx, x); gy = Math.max(gy, y); } }));
  const lx = gx - gap;
  for (let y = Math.max(0, gy - 5); y <= gy; y++) {
    if (at(lx, y) !== '.') throw new Error(`${def.name}: lock column ${lx} blocked at row ${y}`);
    rows[y][lx] = '&';
  }
  for (let y = 0; y < gy - 5; y++) rows[y][lx] = '#';
  return { ...def, theme, map: rows.map(r => r.join('')) };
}

// ---------------------------------------------------------------------------
// Levels built from sections (parts.js). Each section lists the moves its route needs;
// the route test plays every one of them.

const NEEDLES = { period: 1.7, out: 0.5, wave: -0.08 };
const CLOUDS = { period: 2.8, on: 0.56, wave: -0.07 };   // the wave runs left to right, the way you go
const KEY = '拿到鑰匙才能打開終點前的鎖門。';

// Chapter 1 — 毛線房間: jumps, paper bridges, hooks, springs, climbing walls, simple plates.
// Chapter 2 — 縫紉工坊: scissors, belts, pop-up needles, ferries, team lifts, team plates.
// Chapter 3 — 風暴之上: winds, gusts that come and go, vanishing clouds.
// Each chapter keeps no more than about a third of its sections from the chapters before.
const NEW = {
  // ---- chapter 1 ----
  hop: compose({ name: '跳跳小路', theme: 'yarnroom',
    hint: `鑰匙藏在懸崖底下的凹洞裡！一個人按住「抓」抓緊崖邊，另一個人跳出去，被毛線吊著盪回崖下拿鑰匙，再按「上」沿毛線爬回來。`,
    parts: [P.start(), P.stairs(2), P.pits([3, 3]), P.cp(), P.stones([1, -1]), P.tower(2), P.swingKey(2), P.drop(4), P.pits([3, 4], [1, -1]), P.goal()] }),
  springs: compose({ name: '彈簧屋', theme: 'yarnroom',
    hint: `踩上彈簧就能彈上高牆；普通的牆可以抓住爬上去。兩面牆中間的窄井：按住抓取貼牆，跳向另一面牆再抓住，左右來回就能一路往上。`,
    height: 32, parts: [P.start(), P.flat(2), P.spring(5), P.cp(), P.paper(5), P.climb(3), P.cp(), P.chimney(6), P.swingKey(3), P.zigzagDown(2),
      P.pits([2, 3], [0, 2]), P.spring(6), P.cp(), P.paper(7), P.goal()] }),
  hooks: compose({ name: '掛勾晾衣', theme: 'yarnroom',
    hint: `鑰匙掛在懸崖下面：一個人按住抓取鍵抓住崖邊，另一個人走下去讓毛線垂降拿鑰匙，按「上」沿著毛線爬回來，爬到頂再跳上去。`,
    height: 32, parts: [P.start(), P.hooks(2), P.cp(), P.hooks(3), P.drop(3), P.stones([1, -1, 1]), P.cp(), P.hooks(3, 2), P.rappelKey(3), P.tower(3), P.cp(),
      P.hooks(4), P.zigzagDown(2), P.cp(), P.paper(6), P.goal()] }),
  buttons: compose({ name: '按鈕初體驗', theme: 'yarnroom',
    hint: `鑰匙關在籠子裡：一個人踩著按鈕，籠門才會開，另一個人進去拿。太早放開，朋友就被關在裡面了！有兩支鑰匙：一支開路上的鎖門，一支開終點的鎖門。踩下按鈕打開同號的門。有計時的門，放開按鈕後幾秒就會關上。鑰匙在小平台上。`,
    parts: [P.start(), P.weight(1), P.cp(), P.timed(2.4), P.stairs(2), P.paper(6), P.cageKey(), P.cp(), P.hooks(3), P.lock(), P.weight(1),
      P.swingKey(2), P.timed(1.7), P.climb(4), P.cp(), P.pits([3, 3], [0, -2]), P.timed(2), P.drop(4), P.goal()] }),
  hills: compose({ name: '毛線山丘', theme: 'yarnroom',
    hint: `有兩支鑰匙：一支開路上的鎖門，一支開終點的鎖門。一路往上又往下：掛勾一個比一個高，紙橋踩了就會破，鑰匙在一面高牆上。`,
    height: 34, parts: [P.start(), P.stairs(3), P.hooks(3, 2), P.rappelKey(3), P.cp(), P.drop(5), P.paper(8), P.lock(), P.chimney(8), P.zigzagDown(2), P.cp(), P.swingKey(3),
      P.drop(4), P.spring(7), P.hooks(3), P.timed(2), P.stones([1, -1, 1]), P.cp(),
      P.pits([3, 3, 3], [-2, 0, 2]), P.drop(3), P.goal()] }),
  cleanup: compose({ name: '大掃除', theme: 'yarnroom',
    hint: `第一章的總複習。拿鑰匙的人倒下時鑰匙會掉在原地，記得撿回來。`,
    height: 36, parts: [P.start(), P.stairs(2), P.hooks(3), P.cageKey(), P.cp(), P.weight(1), P.paper(8), P.lock(), P.climb(4), 
      P.stones([1, -1, 1, -1]), P.chimney(10), P.cp(), P.zigzagDown(2), P.tower(3), P.drop(8), P.hooks(4, 2), P.swingKey(3), P.cp(), P.drop(6), P.timed(1.6),
      P.pits([3, 3, 3], [0, -2, 2]), P.drop(4), P.hooks(4), P.paper(10), P.cp(), P.climb(4),
      P.stones([1, -1, 1]), P.goal()] }),

  // ---- chapter 2 ----
  belts: compose({ name: '輸送帶', theme: 'workshop',
    hint: `輸送帶會把人往前或往後送；地上的針一波一波彈出來，看準空檔再走。${KEY}`,
    height: 30, parts: [P.start(), P.belt(10, 1, false), P.needles(8), P.cp(), P.belt(10, -1, false), P.chimney(6), P.rappelKey(3), P.drop(6),
      P.cp(), P.needles(10), P.belt(12, 1), P.goal()], needles: NEEDLES }),
  gears: compose({ name: '齒輪電梯', theme: 'workshop',
    hint: `有兩支鑰匙：一支開路上的鎖門，一支開終點的鎖門。浮台會載大家過尖刺；電梯要全隊站上去才會升起；點點按鈕要好幾個人一起踩。`,
    height: 32, parts: [P.start(), P.ferry(8), P.cp(), P.lift(6), P.swingKey(3), P.belt(12, -1, false), P.lock(), P.weight(2), P.needles(10),
      P.cageKey(), P.cp(), P.ferry(10), P.wallButton(), P.lift(5), P.chimney(7), P.goal()], needles: NEEDLES }),
  maze: compose({ name: '剪刀迷宮', theme: 'workshop',
    hint: `牆上的按鈕要用身體去碰：把隊友用毛線垂降下去按懸崖壁上的按鈕。一整排剪刀依序開合，跟著節奏一個接一個過去。`,
    parts: [P.start(), P.scissors(2), P.weight(2), P.cp(), P.scissors(4, 0.15), P.both(), P.belt(14, 1),
      P.swingKey(3), P.wallButton(), P.cp(), P.needles(12), P.scissors(3), P.swap(), P.hooks(3), P.goal()], needles: NEEDLES }),
  pins: compose({ name: '針山', theme: 'workshop',
    hint: `有兩支鑰匙：一支開路上的鎖門，一支開終點的鎖門。針一波接一波像海浪；跟在浪後面走。輸送帶上有巡邏的剪刀。`,
    height: 32, parts: [P.start(), P.needles(10), P.cageKey(), P.ferry(8), P.lock(), P.cp(), P.belt(12, -1, false), P.needles(12), P.chimney(9),
      P.swingKey(3), P.scissors(3), P.cp(), P.needles(14), P.paper(6), P.swap(), P.drop(9), P.belt(14, 1),
      P.ferry(10), P.goal()], needles: { period: 1.8, out: 0.5, wave: -0.1 } }),
  night: compose({ name: '工廠夜班', theme: 'workshop',
    hint: `機關一個接一個：誰踩按鈕、誰先過、誰拿鑰匙，要先講好。`,
    height: 34, parts: [P.start(), P.timed(1.6), P.scissors(3), P.cp(), P.both(), P.rappelKey(3), P.belt(14, -1), P.lock(), P.lift(6), P.needles(10),
      P.swingKey(3), P.wallButton(), P.cp(), P.scissors(4, 0.15), P.ferry(12), P.drop(6), P.weight(3), P.belt(16, 1), P.cp(),
      P.swap(), P.needles(12), P.chimney(10), P.goal()], needles: NEEDLES }),
  gate: compose({ name: '工坊大門', theme: 'workshop',
    hint: `第二章的最後一關：剪刀、輸送帶、按鈕和電梯一起考驗默契。`,
    height: 34, parts: [P.start(), P.timed(1.6), P.scissors(3), P.cp(), P.weight(3), P.belt(14, 1), P.cageKey(), P.both(), P.lift(6), P.lock(),
      P.cp(), P.needles(10), P.swap(), P.hooks(4), P.swingKey(3), P.cp(), P.wallButton(), P.chimney(8), P.drop(8), P.scissors(4),
      P.belt(14, -1), P.cp(), P.drop(4), P.weight(4), P.ferry(10), P.goal()], needles: NEEDLES }),

  // ---- chapter 3 ----
  clouds: compose({ name: '雲端小徑', theme: 'storm',
    hint: `站在氣球架旁按「抓」拿氣球，會慢慢往上飄；按「下」把氣球戳破。小心天花板的尖刺！雲會一下出現一下消失，開始閃的時候就快不見了。`,
    height: 30, parts: [P.start(), P.clouds([0, 0]), P.cp(), P.tailwind(), P.cloudBridge(6), P.cp(), P.balloonUp(8), P.swingKey(3), P.drop(8),
      P.clouds([1, -1, 1]), P.hooks(3), P.goal()], clouds: CLOUDS }),
  gusts: compose({ name: '陣風', theme: 'storm',
    hint: `有兩支鑰匙：一支開路上的鎖門，一支開終點的鎖門。風是一陣一陣的：起風前會先有警告，逆風時抓住地面，等風停再走。`,
    height: 30, parts: [P.start(), P.gusts(2), P.rappelKey(3), P.cp(), P.clouds([0, 1, -1]), P.gustJump(), P.lock(), P.balloonUp(9), P.swingKey(3), P.drop(9),
      P.gusts(3), P.cp(), P.cloudBridge(8), P.paper(6), P.goal()], clouds: CLOUDS }),
  updraft: compose({ name: '上升氣流', theme: 'storm',
    hint: `上升氣流只有在吹的時候才會把人送上去。天花板上的按鈕，要坐氣球上去碰。`,
    height: 32, parts: [P.start(), P.updraft(8), P.clouds([0, -1]), P.cageKey(), P.cp(), P.drop(6), P.gustLift(9), P.lock(), P.swingKey(3), 
      P.drop(8), P.tailwind(), P.cloudBridge(8), P.cp(), P.balloonButton(), P.balloonUp(8), P.hooks(3), P.drop(8), P.gusts(3),
      P.belt(12, -1, false), P.goal()], clouds: CLOUDS }),
  thunder: compose({ name: '雷雨橋', theme: 'storm',
    hint: `雲橋、陣風和剪刀一起來。全隊抓好彼此，一個倒下就趕快回去拉他起來。`,
    height: 32, parts: [P.start(), P.cloudBridge(8), P.gusts(3), P.rappelKey(3), P.cp(), P.scissors(3), P.clouds([1, -1, 1, -1]), P.lock(), 
      P.gustJump(), P.paper(10), P.cageKey(), P.cp(), P.balloonUp(9), P.cloudBridge(10), P.drop(9), P.balloonButton(), P.headwind(3),
      P.needles(10), P.cp(), P.gustJump(), P.clouds([0, -1, -2]), P.goal()], clouds: CLOUDS, needles: NEEDLES }),
  finale: compose({ name: '打個大結', theme: 'storm',
    hint: `最後一關！所有學過的機關都在這裡。綁緊彼此，一起到終點。`,
    height: 34, parts: [P.start(), P.timed(1.5), P.gusts(3), P.cp(), P.hooks(4), P.cloudBridge(10), P.rappelKey(3), P.both(),
      P.belt(14, -1), P.lock(), P.cp(), P.gustLift(9), P.clouds([0, -1, 1]), P.drop(9), P.swap(), P.scissors(4),
      P.swingKey(3), P.cp(), P.gustJump(), P.climb(4), P.needles(12), P.drop(4), P.ferry(12),
      P.weight(4), P.cp(), P.lift(7), P.balloonUp(8), P.cloudBridge(8), P.balloonButton(), P.drop(9), P.chimney(8), P.cp(), P.drop(8), P.headwind(3), P.goal()],
    clouds: CLOUDS, needles: NEEDLES }),
};

export const CHAPTERS = [
  { name: '第一章　毛線房間', levels: [
    withKey(level1(), { theme: 'yarnroom', cp: 1 }), NEW.hop, withKey(level2(), { theme: 'yarnroom', cp: 2, shaft: true }),
    NEW.springs, NEW.hooks, NEW.buttons, NEW.hills, NEW.cleanup] },
  { name: '第二章　縫紉工坊', levels: [
    withKey(level4(), { theme: 'workshop', cp: 2, shaft: true }), NEW.belts, withKey(level3(), { theme: 'workshop', cp: 2, shaft: true }),
    NEW.gears, NEW.maze, NEW.pins, NEW.night, NEW.gate] },
  { name: '第三章　風暴之上', levels: [
    withKey(level5(), { theme: 'storm', cp: 2, shaft: true }), NEW.clouds, NEW.gusts, withKey(level6(), { theme: 'storm', cp: 3 }),
    NEW.updraft, NEW.thunder, withKey(level7(), { theme: 'storm', cp: 3 }), NEW.finale] },
];
export const LEVELS = CHAPTERS.flatMap((c, ci) => c.levels.map((l, i) => ({ ...l, chapter: ci, inChapter: i })));
export const LEVELS_PER_CHAPTER = 8;

// Level i is open once level i-1 is cleared.
export function unlockedCount(cleared) {
  let n = 1;
  while (n < LEVELS.length && cleared.has(n - 1)) n++;
  return n;
}
