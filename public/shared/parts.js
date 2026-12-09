// Yarnbound — level sections. Each later level is a row of hand-made sections laid left to
// right. A section draws itself at the current column on the current floor height and lists
// the moves a single player must be able to make (`routes`); test/levels-reachable.test.js
// runs every one of those moves in the real simulation for every level.
//
// Physics budget (see levels.js): jump 3 tiles up / 4.5 across, hooks 3 apart, spring ≈ 8 up,
// wall climb ≤ 5 up (2 hops), yarn 3.75 tiles between neighbours.

const PLATES = 'abcdefghijklmn';
const DOORS = 'ABDEFHILMN';
const H0 = 26;       // default level height in tiles (tall levels pass `height`)

function grid(H) {
  const rows = Array.from({ length: H }, () => []);
  const g = {
    set(x, y, c) {
      if (y < 0 || y >= H || x < 0) return g;
      const r = rows[y];
      while (r.length <= x) r.push('.');
      r[x] = c;
      return g;
    },
    rect(x0, y0, x1, y1, c = '#') {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g.set(x, y, c);
      return g;
    },
    map(w) { return rows.map(r => { const s = r.join(''); return s + '.'.repeat(Math.max(0, w - s.length)); }); },
  };
  return g;
}

// ---------------------------------------------------------------------------
// The build context handed to every section.
function context(H = H0) {
  const k = {
    b: grid(H), x: 0, F: H - 8, H,
    nextPlate: 0, nextDoor: 0,
    doors: {}, latch: [], weights: {}, timers: {}, movers: [], cutters: [], winds: [], routes: [],
    scissorCells: [], keys: [], locks: 0, team: [], mounts: {}, teamPlates: [], soloPlates: [],
    keyAt(x, y) { k.keys.push([x, y]); },
    plate() { if (k.nextPlate >= PLATES.length) throw new Error('too many plates'); return PLATES[k.nextPlate++]; },
    door() { if (k.nextDoor >= DOORS.length) throw new Error('too many doors'); return DOORS[k.nextDoor++]; },
    ground(x0, x1, top) { k.b.rect(x0, top, x1, H - 1); },
    pit(x0, x1) { k.b.rect(x0, H - 1, x1, H - 1); k.b.rect(x0, H - 2, x1, H - 2, '^'); },
    scissor(x, y, offset) { k.b.set(x, y, 'K'); k.scissorCells.push({ x, y, offset }); },
    route(r) { k.routes.push(r); },
    // a gate: a door 6 tall standing on the floor, wall above it to the ceiling
    gate(x, F, spec, opts = {}) {
      const d = k.door();
      k.b.rect(x, F - 6, x, F - 1, d); k.b.rect(x, 0, x, F - 7);
      k.doors[d] = spec;
      if (opts.latch) k.latch.push(d);
      if (opts.timer) k.timers[d] = opts.timer;
      return d;
    },
  };
  return k;
}

// Route records (interpreted by the test):
//   ['jump', [x, top], [x0, x1, top], dir]       run + jump (+grab) from standing to a landing
//   ['walk', [x, top], [x0, x1, top], dir]       keep walking (belts, paper, drops)
//   ['toHook', [x, top], [hx, hy], dir]           jump from the ground onto a hook
//   ['hook', [hx, hy], [hx2, hy2], dir]           hook to hook
//   ['hookLand', [hx, hy], [x0, x1, top], dir]    hook to the ground
//   ['climb', [x, top], [x0, x1, top], dir]       walk into a wall, grab, climb-hop
//   ['ride', [x, top], [x0, x1, top], waitFrames] stand still on a lift, then walk right
//   ['mover', [x, top], [x0, x1, top], waitFrames] step right onto a platform, wait, walk right

// ---------------------------------------------------------------------------
// Sections. Each takes the context k (k.x = first free column, k.F = floor top) and moves
// k.x / k.F on to where the next section starts.

export const P = {
  start(n = 8) {
    return k => { k.ground(k.x, k.x + n - 1, k.F); k.b.set(k.x + 3, k.F - 1, 'S'); k.x += n; };
  },
  flat(n = 4) {
    return k => { k.ground(k.x, k.x + n - 1, k.F); k.x += n; };
  },
  // a rest stop with a checkpoint
  cp(n = 5) {
    return k => { k.ground(k.x, k.x + n - 1, k.F); k.b.set(k.x + 2, k.F - 1, 'C'); k.x += n; };
  },
  // steps of 2 tiles, each `len` wide; dir -1 = up, +1 = down
  stairs(n, dir = -1, len = 4) {
    return k => {
      for (let i = 0; i < n; i++) {
        const top = k.F + dir * 2, x0 = k.x;
        k.ground(x0, x0 + len - 1, top);
        if (dir < 0) k.route(['jump', [x0 - 2, k.F], [x0, x0 + len - 1, top], 1]);
        else k.route(['walk', [x0 - 2, k.F], [x0, x0 + len - 1, top], 1]);
        k.F = top; k.x += len;
      }
    };
  },
  // spike pits of the given widths with pillars between; rise[i] = height change of pillar i
  pits(widths, rise = [], pillar = 3) {
    return k => {
      widths.forEach((wd, i) => {
        const from = [k.x - 1, k.F];
        k.pit(k.x, k.x + wd - 1);
        k.x += wd;
        const top = k.F + (rise[i] || 0);
        const n = i === widths.length - 1 ? pillar + 1 : pillar;
        k.ground(k.x, k.x + n - 1, top);
        k.route(['jump', from, [k.x, k.x + n - 1, top], 1]);
        k.F = top; k.x += n;
      });
    };
  },
  // one-way stepping stones over spikes
  stones(heights = [1, -1], tile = '=') {
    return k => {
      let from = [k.x - 1, k.F];
      k.pit(k.x, k.x + 4 * heights.length + 1);
      heights.forEach((dh, i) => {
        const x0 = k.x + 2 + 4 * i, top = k.F + dh;
        k.b.rect(x0, top, x0 + 1, top, tile);
        k.route(['jump', from, [x0, x0 + 1, top], 1]);
        from = [x0 + 1, top];
      });
      k.x += 4 * heights.length + 2;
      k.ground(k.x, k.x + 3, k.F);
      k.route(['jump', from, [k.x, k.x + 3, k.F], 1]);
      k.x += 4;
    };
  },
  // a paper bridge over spikes: keep moving
  paper(len) {
    return k => {
      k.pit(k.x, k.x + len - 1);
      k.b.rect(k.x, k.F, k.x + len - 1, k.F, 'x');
      k.ground(k.x + len, k.x + len + 3, k.F);
      k.route(['walk', [k.x - 2, k.F], [k.x + len, k.x + len + 3, k.F], 1]);
      k.x += len + 4;
    };
  },
  // hooks over a pit; climb = rows each hook rises over the previous (0 or 2)
  hooks(n, climb = 0) {
    return k => {
      const xs = [], ys = [];
      for (let i = 0; i < n; i++) { xs.push(k.x + 3 + 3 * i); ys.push(k.F - 3 - climb * i); }
      const end = xs[n - 1] + 3;
      k.pit(k.x, end - 1);
      xs.forEach((x, i) => k.b.set(x, ys[i], 'o'));
      const top = ys[n - 1] + 3;
      k.ground(end, end + 3, top);
      k.route(['toHook', [k.x - 1, k.F], [xs[0], ys[0]], 1]);
      for (let i = 1; i < n; i++) k.route(['hook', [xs[i - 1], ys[i - 1]], [xs[i], ys[i]], 1]);
      k.route(['hookLand', [xs[n - 1], ys[n - 1]], [end, end + 3, top], 1]);
      k.F = top; k.x = end + 4;
    };
  },
  // a spring in front of a wall `h` (≤ 7) tall; glossy walls can't be climbed instead
  spring(h, glossy = true) {
    return k => {
      const x = k.x, top = k.F - h;
      k.ground(x, x + 4, k.F);
      k.b.set(x + 2, k.F - 1, 'J');
      k.ground(x + 5, x + 11, top);
      if (glossy) k.b.rect(x + 5, top, x + 5, k.F - 1, '|');
      k.route(['jump', [x, k.F], [x + 6, x + 11, top], 1]);
      k.F = top; k.x = x + 12;
    };
  },
  // a plain wall `h` (≤ 4) tall to climb
  climb(h) {
    return k => {
      const x = k.x, top = k.F - h;
      k.ground(x, x + 2, k.F);
      k.ground(x + 3, x + 9, top);
      k.route(['climb', [x, k.F], [x + 3, x + 9, top], 1]);
      k.F = top; k.x = x + 10;
    };
  },
  // drop down h tiles
  drop(h) {
    return k => {
      const top = k.F + h;
      k.ground(k.x, k.x + 5, top);
      k.route(['walk', [k.x - 2, k.F], [k.x, k.x + 5, top], 1]);
      k.F = top; k.x += 6;
    };
  },
  // gate: plate, then a door that stays open `t` s after the plate is let go
  timed(t = 2) {
    return k => {
      const x = k.x, p = k.plate();
      k.ground(x, x + 12, k.F);
      k.b.set(x + 2, k.F - 1, p);
      k.gate(x + 8, k.F, p, { timer: t });
      k.route(['walk', [x, k.F], [x + 9, x + 12, k.F], 1]);
      k.x += 13;
    };
  },
  // gate: n critters on the plate at once (never more than are in the room)
  weight(n) {
    return k => {
      const x = k.x, p = k.plate();
      k.ground(x, x + 10, k.F);
      k.b.set(x + 2, k.F - 1, p);
      k.weights[p] = n;
      k.gate(x + 6, k.F, p, { latch: true });
      k.route(['walk', [x, k.F], [x + 7, x + 10, k.F], 1]);
      k.x += 11;
    };
  },
  // gate: two plates held together (one up on a block)
  both() {
    return k => {
      const x = k.x, p1 = k.plate(), p2 = k.plate();
      k.ground(x, x + 13, k.F);
      k.ground(x + 3, x + 5, k.F - 1);
      k.b.set(x + 2, k.F - 1, p1);
      k.b.set(x + 4, k.F - 2, p2);
      k.gate(x + 10, k.F, `${p1}+${p2}`, { latch: true });
      k.route(['jump', [x, k.F], [x + 3, x + 5, k.F - 1], 1]);
      k.route(['jump', [x + 5, k.F - 1], [x + 6, x + 9, k.F], 1]);
      k.route(['walk', [x + 7, k.F], [x + 11, x + 13, k.F], 1]);
      k.x += 14;
    };
  },
  // gate pair: plate p opens door 1 (so does q behind it) but shuts door 2 while held
  swap() {
    return k => {
      const x = k.x, p = k.plate(), q = k.plate();
      k.ground(x, x + 13, k.F);
      k.b.set(x + 2, k.F - 1, p);
      k.gate(x + 4, k.F, `${p}|${q}`);
      k.b.set(x + 6, k.F - 1, q);
      k.gate(x + 9, k.F, `!${p}`);
      k.route(['walk', [x, k.F], [x + 10, x + 13, k.F], 1]);
      k.x += 14;
    };
  },
  // a platform ferrying across a spike pit `len` wide
  ferry(len, speed = 80) {
    return k => {
      const x = k.x;
      k.pit(x, x + len + 2);
      k.movers.push({ path: [[x, k.F], [x + len, k.F]], w: 3, speed });
      k.ground(x + len + 3, x + len + 7, k.F);
      k.route(['mover', [x - 1, k.F], [x + len + 3, x + len + 7, k.F], Math.ceil(len * 32 / speed * 60) - 10]);
      k.x += len + 8;
    };
  },
  // a lift up a glossy wall h (≤ 7) tall that rises only with the whole team on it. It rests
  // level with the floor over a shallow shaft, so you walk on and nobody gets stuck under it.
  lift(h, riders = 4) {
    return k => {
      const x = k.x, top = k.F - h;
      k.ground(x, x, k.F);
      k.ground(x + 1, x + 4, k.F + 2);
      k.movers.push({ path: [[x + 1, k.F], [x + 1, top]], w: 4, speed: 70, riders });
      k.ground(x + 5, x + 12, top);
      k.b.rect(x + 5, top, x + 5, k.F - 1, '|');
      k.route(['walk', [x - 2, k.F], [x + 1, x + 4, k.F], 1]);
      k.route(['ride', [x + 2, k.F], [x + 6, x + 12, top], Math.ceil(h * 32 / 70 * 60) + 60]);
      k.F = top; k.x = x + 13;
    };
  },
  // a low corridor with n scissors snapping in a wave
  scissors(n, phase = 0.22) {
    return k => {
      const x = k.x, w = 6 * n + 3;
      k.ground(x, x + w - 1, k.F);
      k.b.rect(x + 1, 0, x + w - 2, k.F - 3);
      for (let i = 0; i < n; i++) k.scissor(x + 3 + 6 * i, k.F - 2, (i * phase) % 1);
      k.route(['walk', [x, k.F], [x + w - 2, x + w - 1, k.F], 1]);
      k.x += w;
    };
  },
  // a conveyor belt (dir 1 = with you, -1 = against you) with scissors patrolling above it
  belt(len, dir = 1, cutter = true) {
    return k => {
      const x = k.x;
      k.ground(x, x + len + 3, k.F);
      k.b.rect(x + 1, k.F, x + len, k.F, dir > 0 ? '>' : '<');
      if (cutter) k.cutters.push({ path: [[x + 4, k.F - 2], [x + len - 4, k.F - 2]], speed: 80 });
      k.route(['walk', [x, k.F], [x + len + 1, x + len + 3, k.F], 1]);
      k.x += len + 4;
    };
  },
  // pop-up needles along the floor in pairs
  needles(len) {
    return k => {
      const x = k.x;
      k.ground(x, x + len + 3, k.F);
      for (let i = 2; i < len; i += 4) { k.b.set(x + i, k.F - 1, '!'); k.b.set(x + i + 1, k.F - 1, '!'); }
      k.route(['walk', [x, k.F], [x + len + 1, x + len + 3, k.F], 1]);
      k.x += len + 4;
    };
  },
  // a tailwind carries a long jump over a 7-wide pit
  tailwind() {
    return k => {
      const x = k.x;
      k.pit(x, x + 6);
      k.winds.push({ x0: x, y0: 0, x1: x + 6, y1: k.H - 3, fx: 900, fy: 0 });
      k.ground(x + 7, x + 12, k.F);
      k.route(['jump', [x - 2, k.F], [x + 7, x + 12, k.F], 1]);
      k.x += 13;
    };
  },
  // a headwind over holes in the floor (hold on when it gusts)
  headwind(holes = 3) {
    return k => {
      const x = k.x, w = 7 * holes + 3;
      k.ground(x, x + w - 1, k.F);
      const hx = [];
      for (let i = 0; i < holes; i++) {
        const h0 = x + 4 + 7 * i;
        k.b.rect(h0, k.F, h0 + 1, k.F + 2, '.'); k.b.rect(h0, k.F + 3, h0 + 1, k.F + 3, '^');
        hx.push(h0);
      }
      k.winds.push({ x0: x, y0: Math.max(0, k.F - 11), x1: x + w - 1, y1: k.F + 2, fx: -1000, fy: 0 });
      let from = [x + 1, k.F];
      for (const h0 of hx) {
        const nx = h0 + 2, ne = Math.min(h0 + 6, x + w - 1);
        k.route(['jump', from, [nx, ne, k.F], 1]);
        from = [ne - 1, k.F];
      }
      k.x += w;
    };
  },
  // an updraft by a wall lifts the team h (≤ 12) up
  updraft(h) {
    return k => {
      const x = k.x, top = k.F - h;
      k.ground(x, x + 4, k.F);
      k.winds.push({ x0: x + 1, y0: Math.max(0, top - 3), x1: x + 4, y1: k.F - 1, fx: 0, fy: -2700 });
      k.ground(x + 5, x + 12, top);
      k.b.rect(x + 5, top, x + 5, k.F - 1, '|');
      k.route(['jump', [x, k.F], [x + 6, x + 12, top], 1]);
      k.F = top; k.x = x + 13;
    };
  },
  // ---- clouds and gusts (chapter 3) ----
  // clouds that come and go, as stepping stones over a pit
  clouds(heights = [0, 0, 0]) { return P.stones(heights, '~'); },
  // a long cloud bridge over a pit: the clouds vanish in a wave, so keep up with it
  cloudBridge(len) {
    return k => {
      k.pit(k.x, k.x + len - 1);
      k.b.rect(k.x, k.F, k.x + len - 1, k.F, '~');
      k.ground(k.x + len, k.x + len + 3, k.F);
      k.route(['walk', [k.x - 2, k.F], [k.x + len, k.x + len + 3, k.F], 1]);
      k.x += len + 4;
    };
  },
  // a headwind that blows in gusts (wait for the lull, or hold on)
  gusts(holes = 3, period = 2.8) {
    return k => {
      const n = k.winds.length;
      P.headwind(holes)(k);
      for (let i = n; i < k.winds.length; i++) Object.assign(k.winds[i], { period, on: 0.5, offset: (k.x % 7) / 7 });
    };
  },
  // a tailwind that comes and goes: jump while it blows
  gustJump() {
    return k => {
      const n = k.winds.length;
      P.tailwind()(k);
      for (let i = n; i < k.winds.length; i++) Object.assign(k.winds[i], { period: 3, on: 0.55 });
    };
  },
  // an updraft that only lifts while it blows, landing on clouds at the top
  gustLift(h) {
    return k => {
      const n = k.winds.length;
      P.updraft(h)(k);
      for (let i = n; i < k.winds.length; i++) Object.assign(k.winds[i], { period: 3.4, on: 0.6 });
    };
  },

  // ---- keys and the locked door ----
  // a key lying on the way (after something hard: whoever carries it must not fall)
  key(n = 5) {
    return k => { k.ground(k.x, k.x + n - 1, k.F); k.b.set(k.x + 2, k.F - 1, '*'); k.keyAt(k.x + 2, k.F - 1); k.x += n; };
  },
  // a key up on a little ledge h (≤ 2) over the path
  keyHigh(h = 2) {
    return k => {
      const x = k.x;
      k.ground(x, x + 9, k.F);
      k.b.rect(x + 3, k.F - h, x + 5, k.F - h, '=');
      k.b.set(x + 4, k.F - h - 1, '*'); k.keyAt(x + 4, k.F - h - 1);
      k.route(['jump', [x + 1, k.F], [x + 3, x + 5, k.F - h], 1]);
      k.route(['walk', [x + 5, k.F - h], [x + 7, x + 9, k.F], 1]);
      k.x += 10;
    };
  },
  // a key on top of a wall you climb (or get sprung) up to, then drop back down
  keyTower(h = 4, spring = false) {
    return k => {
      const x = k.x, top = k.F - h;
      k.ground(x, x + 4, k.F);
      if (spring) k.b.set(x + 2, k.F - 1, 'J');
      k.ground(x + 5, x + 8, top);
      if (spring) k.b.rect(x + 5, top, x + 5, k.F - 1, '|');
      k.b.set(x + 7, top - 1, '*'); k.keyAt(x + 7, top - 1);
      k.ground(x + 9, x + 13, k.F);
      k.route([spring ? 'jump' : 'climb', [x + (spring ? 0 : 2), k.F], [x + 5, x + 8, top], 1]);
      k.route(['walk', [x + 7, top], [x + 9, x + 13, k.F], 1]);
      k.x += 14;
    };
  },
  // ---- going up and down ----
  // a chimney h tall, 3 wide: grab a wall, jump to the other one, grab, and so on up.
  // The way in is under the left wall; the way out is onto the block on the right at the top.
  chimney(h, spikes = false) {
    return k => {
      const x = k.x, F = k.F, top = F - h;
      k.ground(x - 1, x + 3, F);
      k.b.rect(x, top - 1, x, F - 3);                 // left wall (open at the bottom to walk in)
      k.b.rect(x - 1, top - 1, x, top - 1);
      k.ground(x + 4, x + 10, top);                   // right wall = the block's face; exit on its top
      if (spikes) for (let y = F - 5; y > top + 2; y -= 4) k.b.set(x + 1, y, '^');  // spiky stubs to dodge
      k.route(['chimney', [x + 1, F], [x + 5, x + 10, top], 1]);
      k.F = top; k.x = x + 11;
    };
  },
  // a zigzag of small ledges up a shaft, n ledges (rounded up to even), each 2 higher
  // (one-way: jump up through them); the last one is on the right, next to the exit
  tower(n, solid = false) {
    n += n % 2;
    return k => {
      const x = k.x, F = k.F;
      k.ground(x - 1, x + 8, F);
      let from = [x, F], dir = 1;
      for (let i = 0; i < n; i++) {
        const top = F - 2 * (i + 1), x0 = i % 2 ? x + 5 : x + 1;
        k.b.rect(x0, top, x0 + 2, top, solid ? '#' : '=');
        k.route(['jump', from, [x0, x0 + 2, top], dir]);
        from = [i % 2 ? x0 : x0 + 2, top]; dir = i % 2 ? -1 : 1;
      }
      const top = F - 2 * (n + 1);
      k.ground(x + 9, x + 15, top);
      k.route(['jump', [x + 7, F - 2 * n], [x + 9, x + 15, top], 1]);
      k.F = top; k.x = x + 16;
    };
  },
  // down a shaft by little ledges, left and right (n rounded up to even), spikes at the bottom
  zigzagDown(n) {
    n += n % 2;
    return k => {
      const x = k.x, F = k.F, bottom = F + 3 * (n + 1);
      k.ground(x - 1, x + 1, F);
      k.ground(x + 2, x + 8, bottom + 1);
      k.b.rect(x + 2, bottom, x + 8, bottom, '^');
      let from = [x + 1, F];
      for (let i = 0; i < n; i++) {
        const top = F + 3 * (i + 1), x0 = i % 2 ? x + 5 : x + 2, dir = i % 2 ? 1 : (i ? -1 : 1);
        k.b.rect(x0, top, x0 + 2, top);
        k.route(['walk', from, [x0, x0 + 2, top], dir]);
        from = [i % 2 ? x0 : x0 + 2, top];
      }
      k.ground(x + 9, x + 14, bottom);
      k.route(['walk', [x + 7, F + 3 * n], [x + 9, x + 14, bottom], 1]);
      k.F = bottom; k.x = x + 15;
    };
  },

  // ---- balloons (chapter 3) ----
  // a balloon stand at the bottom, a ledge h (≤ 11) up behind a glossy wall, spikes on the ceiling
  balloonUp(h) {
    return k => {
      const x = k.x, F = k.F, top = F - h;
      k.ground(x, x + 5, F);
      k.b.set(x + 2, F - 1, '%');
      k.ground(x + 6, x + 12, top);
      k.b.rect(x + 6, top, x + 6, F - 1, '|');
      k.b.rect(x, top - 7, x + 12, top - 7);
      k.b.rect(x, top - 6, x + 5, top - 6, 'v');
      k.route(['balloon', [x + 1, F], [x + 7, x + 12, top], 1]);
      k.F = top; k.x = x + 13;
    };
  },
  // a button on the ceiling, only reachable by balloon; it opens the gate ahead for good
  balloonButton(h = 7) {
    return k => {
      const x = k.x, F = k.F, p = k.plate();
      k.ground(x, x + 13, F);
      k.b.set(x + 2, F - 1, '%');
      k.b.rect(x, F - h - 1, x + 7, F - h - 1);
      k.b.set(x + 5, F - h, p); k.mounts[p] = 'ceiling';
      k.b.rect(x + 1, F - h, x + 3, F - h, 'v');
      k.gate(x + 10, F, p, { latch: true });
      k.route(['walk', [x, F], [x + 11, x + 13, F], 1]);
      k.team.push({ type: 'balloonPress', start: [x, F], plate: p });
      k.x += 14;
    };
  },
  // a button on the glossy wall of a spike pit: lower a friend on the yarn to press it
  // (alone: little ledges). It opens the gate after the pit for good.
  wallButton(depth = 2) {
    return k => {
      const x = k.x, F = k.F, p = k.plate();
      k.ground(x, x + 4, F);
      k.pit(x + 5, x + 7);
      k.ground(x + 8, x + 17, F);
      k.b.rect(x + 4, F + 1, x + 4, k.H - 3, '|'); k.b.rect(x + 8, F + 1, x + 8, k.H - 3, '|');
      k.b.set(x + 5, F + depth, p); k.mounts[p] = 'left';
      k.b.rect(x + 5, F + depth + 1, x + 6, F + depth + 1, ':');
      k.b.set(x + 7, F + 1, ':');
      k.gate(x + 13, F, p, { latch: true });
      k.route(['jump', [x + 3, F], [x + 5, x + 6, F + depth + 1], 1]);
      k.route(['jump', [x + 5, F + depth + 1], [x + 7, x + 7, F + 1], 1]);
      k.route(['jump', [x + 7, F + 1], [x + 8, x + 12, F], 1]);
      k.route(['jump', [x + 3, F], [x + 8, x + 12, F], 1]);
      k.route(['walk', [x + 10, F], [x + 14, x + 17, F], 1]);
      k.team.push({ type: 'rappel', edge: [x + 4, F], plate: p });
      k.x += 18;
    };
  },

  // ---- teamwork ----
  // a key hanging under the cliff edge over a spike pit with glossy walls: one critter grabs
  // the edge, the other is lowered on the yarn to fetch it, then climbs the yarn back up.
  // Alone, little ledges (there only for a lone player) lead down and back out.
  rappelKey(depth = 2) {
    return k => {
      const x = k.x, F = k.F;
      k.ground(x, x + 4, F);
      k.pit(x + 5, x + 7);
      k.ground(x + 8, x + 13, F);
      k.b.rect(x + 4, F + 1, x + 4, k.H - 3, '|'); k.b.rect(x + 8, F + 1, x + 8, k.H - 3, '|');
      k.b.set(x + 5, F + depth, '*'); k.keyAt(x + 5, F + depth);
      k.b.rect(x + 5, F + depth + 1, x + 6, F + depth + 1, ':');
      k.b.set(x + 7, F + depth - 1, ':');
      k.route(['jump', [x + 3, F], [x + 5, x + 6, F + depth + 1], 1]);
      k.route(['jump', [x + 5, F + depth + 1], [x + 7, x + 7, F + depth - 1], 1]);
      k.route(['jump', [x + 7, F + depth - 1], [x + 8, x + 13, F], 1]);
      k.route(['jump', [x + 3, F], [x + 8, x + 13, F], 1]);
      k.team.push({ type: 'rappel', edge: [x + 4, F], key: [x + 5, F + depth], far: [x + 8, x + 13, F] });
      k.x += 14;
    };
  },
  // a key in a cave under the ledge you stand on, over a deep spike pit: one holds the edge,
  // the other jumps off and swings back in under the ledge on the yarn to reach it, then
  // climbs the yarn back up. Alone, little ledges lead in and back out.
  swingKey(reach = 2) {
    return k => {
      const x = k.x, F = k.F, kx = x + 4 - reach;
      k.ground(x - 1, x - 1, F);
      k.b.rect(x - 1, F + 1, x - 1, k.H - 3, '|');          // the cave's back wall: can't climb it
      k.b.rect(x, F, x + 4, F);                              // a thin ledge with the cave under it
      k.pit(x, x + 7);
      k.ground(x + 8, x + 14, F);
      k.b.rect(x + 8, F + 1, x + 8, k.H - 3, '|');
      k.b.set(kx, F + 2, '*'); k.keyAt(kx, F + 2);
      k.b.rect(kx - 1, F + 3, x + 3, F + 3, ':');
      k.b.rect(x + 5, F + 2, x + 7, F + 2, ':');
      k.route(['walk', [x + 4, F], [x + 5, x + 7, F + 2], 1]);
      k.route(['walk', [x + 5, F + 2], [kx - 1, x + 3, F + 3], -1]);
      k.route(['jump', [x + 3, F + 3], [x + 5, x + 7, F + 2], 1]);
      k.route(['jump', [x + 6, F + 2], [x + 8, x + 14, F], 1]);
      k.route(['jump', [x + 3, F], [x + 8, x + 14, F], 1]);
      k.team.push({ type: 'swing', edge: [x + 4, F], key: [kx, F + 2], far: [x + 8, x + 14, F] });
      k.x += 15;
    };
  },
  // a key in a little cage: its door is open only while someone stands on the plate by it, and
  // that plate works only for a team (one holds it, the other goes in). Alone, the plate far
  // back opens it for a moment: sprint over the spikes, grab the key, get out before it shuts.
  cageKey() {
    return k => {
      const x = k.x, F = k.F, p = k.plate(), q = k.plate(), d = k.door();
      k.ground(x, x + 2, F);
      k.pit(x + 3, x + 5);
      k.ground(x + 6, x + 15, F);
      k.b.set(x, F - 1, q); k.soloPlates.push(q);
      k.b.set(x + 8, F - 1, p); k.teamPlates.push(p);
      k.b.rect(x + 10, F - 2, x + 12, F - 2); k.b.set(x + 12, F - 1, '#');
      k.b.set(x + 10, F - 1, d); k.doors[d] = `${p}|${q}`;
      k.b.set(x + 11, F - 1, '*'); k.keyAt(x + 11, F - 1);
      k.route(['jump', [x + 2, F], [x + 6, x + 9, F], 1]);
      k.route(['walk', [x + 6, F], [x + 11, x + 11, F], 1]);
      k.route(['jump', [x + 9, F], [x + 10, x + 12, F - 2], 1]);
      k.route(['walk', [x + 11, F - 2], [x + 13, x + 15, F], 1]);
      k.team.push({ type: 'cage', plate: [x + 8, F], key: [x + 11, F - 1], door: [x + 10, F - 1], solo: [x, F] });
      k.x += 16;
    };
  },
  // a floating platform over a spike pit, the key hanging in the air under it: one stands at
  // the platform's edge and holds on, the other jumps off and swings in under it on the yarn.
  // Alone, little ledges in the pit.
  hangKey() {
    return k => {
      const x = k.x, F = k.F;
      k.ground(x, x + 4, F);
      k.pit(x + 5, x + 15);
      k.b.rect(x + 7, F, x + 13, F);
      k.ground(x + 16, x + 20, F);
      k.b.rect(x + 4, F + 1, x + 4, k.H - 3, '|'); k.b.rect(x + 16, F + 1, x + 16, k.H - 3, '|');
      k.b.set(x + 11, F + 2, '*'); k.keyAt(x + 11, F + 2);
      k.b.rect(x + 10, F + 3, x + 15, F + 3, ':');
      k.b.set(x + 15, F + 1, ':');
      k.route(['jump', [x + 4, F], [x + 7, x + 13, F], 1]);
      k.route(['walk', [x + 13, F], [x + 15, x + 15, F + 1], 1]);
      k.route(['walk', [x + 15, F + 1], [x + 10, x + 14, F + 3], -1]);
      k.route(['jump', [x + 14, F + 3], [x + 15, x + 15, F + 1], 1]);
      k.route(['jump', [x + 15, F + 1], [x + 16, x + 20, F], 1]);
      k.route(['jump', [x + 13, F], [x + 16, x + 20, F], 1]);
      k.team.push({ type: 'swing', edge: [x + 13, F], key: [x + 11, F + 2], far: [x + 16, x + 20, F] });
      k.x += 21;
    };
  },
  // a locked door across the path (needs a key found earlier)
  lock() {
    return k => {
      const x = k.x;
      k.ground(x, x + 6, k.F);
      k.b.rect(x + 3, k.F - 6, x + 3, k.F - 1, '&'); k.b.rect(x + 3, 0, x + 3, k.F - 7);
      k.locks++;
      k.route(['walk', [x, k.F], [x + 5, x + 6, k.F], 1]);
      k.x += 7;
    };
  },
  // the goal, behind a locked door
  goal() {
    return k => {
      const x = k.x;
      k.ground(x, x + 15, k.F);
      k.b.rect(x + 3, k.F - 6, x + 3, k.F - 1, '&'); k.b.rect(x + 3, 0, x + 3, k.F - 7);
      k.locks++;
      k.b.rect(x + 7, k.F - 4, x + 12, k.F - 1, 'G');
      k.route(['walk', [x, k.F], [x + 4, x + 6, k.F], 1]);   // through the lock, up to the goal
      k.x += 16;
    };
  },
};

// Build a level from sections.
export function compose({ name, theme, hint, parts, needles, scissorPeriod, beltSpeed, clouds, height }) {
  const k = context(height);
  for (const part of parts) {
    part(k);
    if (k.F < 4 || k.F > k.H - 4) throw new Error(`${name}: floor out of range (${k.F})`);
  }
  // scissors offsets go in reading order (row by row), then the patrolling cutters
  const cells = k.scissorCells.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const offsets = [...cells.map(c => c.offset), ...k.cutters.map((_, i) => (i * 0.31) % 1)];
  const def = {
    name, theme, hint,
    map: k.b.map(k.x),
    routes: k.routes,
    keys: k.keys,
    team: k.team,
  };
  if (k.keys.length < k.locks) throw new Error(`${name}: ${k.locks} locks but ${k.keys.length} keys`);
  if (Object.keys(k.doors).length) def.doors = k.doors;
  if (k.latch.length) def.latch = k.latch;
  if (Object.keys(k.weights).length) def.weights = k.weights;
  if (Object.keys(k.timers).length) def.timers = k.timers;
  if (k.movers.length) def.movers = k.movers;
  if (k.cutters.length) def.cutters = k.cutters;
  if (k.winds.length) def.winds = k.winds;
  if (offsets.length) def.scissors = { period: scissorPeriod || 2.6, offsets };
  if (needles) def.needles = needles;
  if (beltSpeed) def.beltSpeed = beltSpeed;
  if (clouds) def.clouds = clouds;
  if (Object.keys(k.mounts).length) def.mounts = k.mounts;
  if (k.teamPlates.length) def.teamPlates = k.teamPlates;
  if (k.soloPlates.length) def.soloPlates = k.soloPlates;
  return def;
}
