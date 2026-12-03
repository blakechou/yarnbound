// Yarnbound — level design.
//
// Tiles (1 tile = 32 px):  # solid   = one-way platform   ^ spikes   S spawn   C checkpoint
//   G goal zone   J spring   o hook (grab in mid-air)   a..f button   A..F door
//   x paper block that tears 0.55 s after someone stands on it (back 3.5 s later)
//   K scissors (2×2, top-left cell): snap shut on a cycle, deadly while shut
// Doors open while their buttons are pressed: doors: { A: 'a|b' } = a OR b,  'a+b' = a AND b.
// latch: ['A'] = once opened, the door stays open.
// weights: { b: 3 } = plate b needs 3 critters on it (never more than are in the room).
// timers: { A: 2 } = door A stays open 2 s after its plate is let go.
// movers: moving one-way platforms, path in tiles (top-left), w in tiles, speed px/s.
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
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 2. 碎紙小徑 — paper bridges tear under your feet: cross together, don't stop.
function level2() {
  const b = builder(112, 25);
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
  b.rect(95, 9, 111, 24);
  b.rect(102, 5, 108, 8, 'G');
  return {
    name: '碎紙小徑', theme: 'garden',
    hint: '紙塊踩上去一下就會破！全隊要一起衝過去。掉下去的人沿毛線（↑）爬回來。',
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 3. 一起踩 — weight plates (need several critters), timed gates, and an AND gate.
function level3() {
  const b = builder(112, 20);
  b.rect(0, 15, 45, 19);
  b.set(3, 14, 'S');
  // Gate A: timed — step on a, then everyone runs through before it shuts
  b.set(6, 14, 'a');
  b.rect(13, 9, 13, 14, 'A'); b.rect(13, 0, 13, 8);
  // Gate B: plate b needs two critters
  b.set(18, 14, 'b');
  b.rect(22, 9, 22, 14, 'B'); b.rect(22, 0, 22, 8);
  b.set(25, 14, 'C');
  // Gate C: two plates far apart, held at the same time
  b.set(29, 14, 'c');
  b.rect(34, 13, 36, 14);
  b.set(35, 12, 'd');
  b.rect(41, 9, 41, 14, 'F'); b.rect(41, 0, 41, 8);
  b.set(43, 14, 'C');
  // spike pit on a moving platform
  b.rect(46, 19, 65, 19); b.rect(46, 18, 65, 18, '^');
  b.rect(66, 15, 111, 19);
  // Gate D: everybody on plate e
  b.set(68, 14, 'e');
  b.rect(72, 9, 72, 14, 'D'); b.rect(72, 0, 72, 8);
  b.set(75, 14, 'C');
  // Gate E: plate f on a block, a short timer — the presser has to sprint
  b.rect(79, 13, 81, 14);
  b.set(80, 12, 'f');
  b.rect(85, 9, 85, 14, 'E'); b.rect(85, 0, 85, 8);
  b.rect(98, 11, 104, 14, 'G');
  return {
    name: '一起踩', theme: 'rooftop',
    hint: '有數字的按鈕要好幾個人一起踩。有時鐘的門只開幾秒，快跑！F 門要兩個人分頭踩（這關需要 2 人以上）。',
    doors: { A: 'a', B: 'b', F: 'c+d', D: 'e', E: 'f' },
    latch: ['B', 'F', 'D'],
    weights: { b: 2, e: 4 },
    timers: { A: 2.2, E: 1.6 },
    movers: [{ path: [[46, 13], [63, 13]], w: 3, speed: 70 }],
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 4. 剪刀工坊 — snapping scissors: follow the wave, ride past them, run on paper.
function level4() {
  const b = builder(122, 22);
  b.rect(0, 18, 36, 21);
  b.set(3, 17, 'S');
  // A: a low corridor with three scissors that open one after another
  b.rect(8, 0, 30, 15);
  b.set(12, 16, 'K'); b.set(18, 16, 'K'); b.set(24, 16, 'K');
  b.set(33, 17, 'C');
  // B: a moving platform carries the team past a pair of scissors over spikes
  b.rect(37, 21, 58, 21); b.rect(37, 20, 58, 20, '^');
  b.rect(37, 0, 58, 11);
  b.set(47, 14, 'K');
  b.rect(59, 16, 74, 21);
  b.set(61, 15, 'C');
  // C: a paper floor under a low ceiling, two more scissors on it
  b.rect(75, 16, 95, 16, 'x');
  b.rect(75, 0, 95, 12);
  b.rect(75, 21, 95, 21); b.rect(75, 20, 95, 20, '^');
  b.set(81, 14, 'K'); b.set(88, 14, 'K');
  b.rect(96, 16, 121, 21);
  b.rect(110, 12, 116, 15, 'G');
  return {
    name: '剪刀工坊', theme: 'workshop',
    hint: '剪刀合起來的時候碰到就完了！看準它張開再過，一個接一個開，跟著節奏跑。',
    movers: [{ path: [[38, 16], [55, 16]], w: 3, speed: 75 }],
    // reading order (row by row): the platform pair, the paper floor ×2 (a wave), the corridor ×3 (a wave)
    scissors: { period: 2.6, offsets: [0, 0.5, 0.13, 0.64, 0.32, 0] },
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 5. 起風了 — headwinds, an updraft, a tailwind long jump.
function level5() {
  const b = builder(130, 25);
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
  b.rect(120, 5, 126, 7, 'G');
  return {
    name: '起風了', theme: 'garden',
    hint: '逆風跳不遠：風大時按住 Shift 抓地，等隊友。上升氣流會把人吹上去，順風可以跳得很遠。',
    winds: [
      { x0: 15, y0: 8, x1: 40, y1: 21, fx: -1000, fy: 0 },
      { x0: 45, y0: 3, x1: 48, y1: 18, fx: 0, fy: -2700 },
      { x0: 61, y0: 2, x1: 77, y1: 21, fx: -650, fy: 0 },
      { x0: 89, y0: 2, x1: 97, y1: 21, fx: 900, fy: 0 },
    ],
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 6. 染缸高塔 — climb before the dye catches you.
function level6() {
  const W = 30, H = 70;
  const b = builder(W, H);
  b.rect(0, 0, 1, H - 1); b.rect(W - 2, 0, W - 1, H - 1);
  b.rect(0, 67, W - 1, H - 1);
  b.set(4, 66, 'S');
  // stage 1: one-way steps
  b.rect(7, 65, 11, 65, '=');
  b.rect(13, 63, 17, 63, '=');
  b.rect(19, 61, 23, 61, '=');
  b.rect(23, 59, 27, 59, '=');
  b.rect(16, 57, 20, 57, '=');
  b.rect(8, 55, 14, 55);
  b.set(9, 54, 'C');
  // stage 2: spring to a ledge, then paper steps
  b.set(13, 54, 'J');
  b.rect(15, 48, 24, 48);
  b.set(22, 47, 'C');
  b.rect(10, 46, 12, 46, 'x');
  b.rect(5, 44, 7, 44, 'x');
  b.rect(9, 42, 11, 42, 'x');
  b.rect(4, 40, 6, 40, 'x');
  b.rect(9, 38, 20, 38);
  b.set(17, 37, 'C');
  // stage 3: hooks up and left
  b.set(23, 35, 'o'); b.set(20, 33, 'o'); b.set(17, 31, 'o');
  b.rect(2, 31, 14, 31);
  b.set(4, 30, 'C');
  // stage 4: zig-zag, then the last spring
  b.rect(8, 29, 11, 29, '=');
  b.rect(3, 27, 6, 27, '=');
  b.rect(8, 25, 11, 25, '=');
  b.rect(3, 23, 6, 23, '=');
  b.rect(8, 21, 13, 21, '=');
  b.rect(15, 19, 24, 19);
  b.set(22, 18, 'C');
  b.set(17, 18, 'J');
  b.rect(19, 12, 27, 12);
  b.rect(21, 9, 26, 11, 'G');
  return {
    name: '染缸高塔', theme: 'dyeworks',
    hint: '染料一直往上漲，碰到就染成一團！不要停，一路往上。',
    rise: { start: 69, speed: 0.55, delay: 4, gap: 8 },
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 7. 風暴之塔 — the final tower: paper steps, scissors, crosswind, and the dye below.
function level7() {
  const W = 34, H = 64;
  const b = builder(W, H);
  b.rect(0, 0, 1, H - 1);
  b.rect(W - 2, 0, W - 1, H - 1);
  b.rect(0, H - 3, W - 1, H - 1);
  b.set(5, H - 4, 'S');
  // stage 1: steps, some of paper
  b.rect(7, 59, 11, 59, '=');
  b.rect(13, 57, 17, 57, 'x');
  b.rect(19, 55, 23, 55, '=');
  b.rect(25, 53, 29, 53, 'x');
  b.rect(18, 51, 22, 51, '=');
  b.rect(24, 49, 31, 49);
  b.set(29, 48, 'C');
  // stage 2: spring, then a diagonal line of hooks to the left ledge
  b.set(25, 48, 'J');
  b.set(24, 41, 'o');
  b.set(21, 39, 'o');
  b.set(18, 37, 'o');
  b.rect(2, 37, 15, 37);
  b.set(4, 36, 'C');
  // stage 3: zig-zag (paper on the right side), scissors on the block
  b.rect(14, 26, 15, 33);
  b.rect(8, 35, 11, 35, 'x');
  b.rect(3, 33, 6, 33, '=');
  b.rect(8, 31, 11, 31, 'x');
  b.rect(3, 29, 6, 29, '=');
  b.rect(8, 27, 13, 27, '=');
  b.rect(14, 25, 23, 25);
  b.set(17, 23, 'K');
  b.set(22, 24, 'C');
  // stage 4: a lift, then hooks up and left against the wind
  b.set(21, 14, 'o');
  b.set(18, 12, 'o');
  b.set(15, 10, 'o');
  b.rect(2, 12, 12, 12);
  b.set(4, 11, 'C');
  // stage 5: the last spring to the roof
  b.set(9, 11, 'J');
  b.rect(12, 5, 21, 5);
  b.rect(13, 2, 20, 4, 'G');
  return {
    name: '風暴之塔', theme: 'storm',
    hint: '最後一關！紙階、剪刀、側風，還有底下慢慢漲上來的染料。',
    movers: [{ path: [[24, 24], [24, 16]], w: 3, speed: 45 }],
    scissors: { period: 2.4 },
    winds: [{ x0: 13, y0: 7, x1: 23, y1: 15, fx: 450, fy: 0 }],
    rise: { start: 63, speed: 0.3, delay: 6, gap: 9 },
    map: b.map(),
  };
}

export const LEVELS = [level1(), level2(), level3(), level4(), level5(), level6(), level7()];
