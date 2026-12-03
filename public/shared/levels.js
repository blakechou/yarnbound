// Yarnbound — level design.
//
// Tiles (1 tile = 32 px):  # solid   = one-way platform   ^ spikes   S spawn   C checkpoint
//   G goal zone   J spring   o hook (grab in mid-air)   a..f button   A..F door
// Doors open while their buttons are pressed: doors: { A: 'a|b' } = a OR b,  'a+b' = a AND b.
// latch: ['A'] = once opened, the door stays open.
// movers: moving one-way platforms, path in tiles (top-left), w in tiles, speed px/s.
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
// 2. 盪過去 — hooks over pits: one holds a hook, the others swing across.
function level2() {
  const b = builder(110, 20);
  b.rect(0, 15, 20, 19);
  b.set(3, 14, 'S');
  // gap 1: 21..26 (6 wide, too far to jump) — one hook
  b.set(24, 12, 'o');
  b.rect(27, 15, 40, 19);
  b.set(30, 14, 'C');
  // a 4-tile wall: grab it and climb-hop up
  b.rect(36, 11, 40, 14);
  // gap 2: 41..49 — two hooks, then a lower ledge
  b.set(44, 8, 'o');
  b.set(47, 8, 'o');
  b.rect(50, 13, 62, 19);
  b.set(53, 12, 'C');
  // spike gutter under a line of hooks, low ceiling
  b.rect(63, 18, 84, 19);
  b.rect(63, 17, 84, 17, '^');
  for (const [x, y] of [[65, 9], [68, 9], [71, 9], [74, 9], [77, 9], [80, 9], [83, 9]]) b.set(x, y, 'o');
  b.rect(63, 2, 84, 3);
  b.rect(85, 13, 95, 19);
  b.set(87, 12, 'C');
  // stairs up to the goal
  b.rect(96, 11, 99, 19);
  b.rect(100, 9, 109, 19);
  b.rect(103, 6, 108, 8, 'G');
  return {
    name: '盪過去', theme: 'garden',
    hint: '跳起來按住 Shift 抓住掛勾，隊友就能盪過去。貼牆按住 Shift 再按 ↑ 可以往上爬。有人掉下去，全隊重來！',
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 3. 按住別放 — pressure plates and gates. Gates A and B need 2+ players.
function level3() {
  const b = builder(104, 20);
  b.rect(0, 15, 43, 19);                 // floor (top y=15)
  b.set(3, 14, 'S');
  // Gate A: plate a just before it, plate b just after — hold one, walk through, hold the other
  b.set(13, 14, 'a');
  b.rect(15, 9, 15, 14, 'A');
  b.rect(15, 0, 15, 8);
  b.set(16, 14, 'b');
  b.set(21, 14, 'C');
  // Gate B: two plates on pedestals, held together (latches open)
  b.rect(26, 13, 28, 14);
  b.set(27, 12, 'c');
  b.rect(30, 13, 32, 14);
  b.set(30, 12, 'd');
  b.rect(36, 9, 36, 14, 'B');
  b.rect(36, 0, 36, 8);
  b.set(39, 14, 'C');
  // spike pit 44..63 crossed on a moving platform; dangling teammates stay above the spikes
  b.rect(44, 19, 63, 19);
  b.rect(44, 18, 63, 18, '^');
  b.rect(64, 15, 103, 19);
  // Gate D: plate e opens it for good
  b.set(66, 14, 'e');
  b.rect(69, 9, 69, 14, 'D');
  b.rect(69, 0, 69, 8);
  b.set(73, 14, 'C');
  // Gate E: plate f on a low block
  b.rect(78, 13, 81, 14);
  b.set(80, 12, 'f');
  b.rect(85, 9, 85, 14, 'E');
  b.rect(85, 0, 85, 8);
  b.rect(95, 11, 101, 14, 'G');
  return {
    name: '按住別放', theme: 'rooftop',
    hint: '踩住按鈕門才會開，有人得留下來按住。B 門要兩個按鈕同時踩住（這關需要 2 人以上）。',
    doors: { A: 'a|b', B: 'c+d', D: 'e', E: 'f' },
    latch: ['B', 'D', 'E'],
    movers: [{ path: [[44, 13], [61, 13]], w: 3, speed: 55 }],
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 4. 晾衣繩上 — springs, a moving platform, a chimney and a long line of hooks.
function level4() {
  const b = builder(120, 24);
  b.rect(0, 19, 18, 23);
  b.set(3, 18, 'S');
  b.set(15, 18, 'J');                    // spring up to the first roof (7 tiles)
  b.rect(19, 12, 30, 23);
  b.set(22, 11, 'C');
  // spike gutter 31..50 crossed on a moving platform
  b.rect(31, 23, 50, 23);
  b.rect(31, 22, 50, 22, '^');
  b.rect(51, 13, 60, 23);
  b.set(53, 12, 'C');
  // the chimney: one-way steps up its side (or climb-hop the wall)
  b.rect(61, 5, 63, 23);
  b.rect(57, 11, 60, 11, '=');
  b.rect(57, 9, 60, 9, '=');
  b.rect(57, 7, 60, 7, '=');
  // down the far side, then hooks over a long gutter
  b.rect(64, 15, 70, 23);
  b.set(66, 14, 'C');
  b.rect(71, 23, 95, 23);
  b.rect(71, 22, 95, 22, '^');
  for (const [x, y] of [[73, 12], [76, 12], [79, 12], [82, 12], [85, 12], [88, 12], [91, 12], [94, 12]]) b.set(x, y, 'o');
  b.rect(96, 15, 104, 23);
  b.set(98, 14, 'C');
  b.set(102, 14, 'J');                   // spring up to the goal roof (7 tiles)
  b.rect(105, 8, 119, 23);
  b.rect(111, 5, 118, 7, 'G');
  return {
    name: '晾衣繩上', theme: 'rooftop',
    hint: '彈簧會把整串人帶上去。一長排掛勾：輪流抓、輪流盪！',
    movers: [{ path: [[32, 12], [47, 12]], w: 3, speed: 70 }],
    map: b.map(),
  };
}

// ---------------------------------------------------------------------------
// 5. 風暴之塔 — a tall climb to the top of the tower.
function level5() {
  const W = 34, H = 64;
  const b = builder(W, H);
  b.rect(0, 0, 1, H - 1);                // tower walls
  b.rect(W - 2, 0, W - 1, H - 1);
  b.rect(0, H - 3, W - 1, H - 1);        // floor (top y=61)
  b.set(5, H - 4, 'S');
  // stage 1: one-way steps, 2 rows apart
  b.rect(7, 59, 11, 59, '=');
  b.rect(13, 57, 17, 57, '=');
  b.rect(19, 55, 23, 55, '=');
  b.rect(25, 53, 29, 53, '=');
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
  // stage 3: zig-zag one-way steps, over the pillar, spikes on the block
  b.rect(14, 26, 15, 33);                // pillar (walk under it from the ledge)
  b.rect(8, 35, 11, 35, '=');
  b.rect(3, 33, 6, 33, '=');
  b.rect(8, 31, 11, 31, '=');
  b.rect(3, 29, 6, 29, '=');
  b.rect(8, 27, 13, 27, '=');
  b.rect(14, 25, 23, 25);
  b.rect(17, 24, 19, 24, '^');
  b.set(22, 24, 'C');
  // stage 4: a lift, then hooks up and left to a ledge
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
    hint: '一路往上！抓住掛勾、互相拉一把。',
    movers: [{ path: [[24, 24], [24, 16]], w: 3, speed: 45 }],
    map: b.map(),
  };
}

export const LEVELS = [level1(), level2(), level3(), level4(), level5()];
