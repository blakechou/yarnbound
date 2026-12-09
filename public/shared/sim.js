// Yarnbound — authoritative game simulation. Runs on the server (Node) at a fixed 60 Hz.
// Pure logic, no DOM: also imported by tests.

export const TILE = 32;
export const DT = 1 / 60;

export const T_EMPTY = 0, T_SOLID = 1, T_ONEWAY = 2, T_SPIKES = 3;

const PW = 22, PH = 26;
const GRAVITY = 1900;
const MAX_FALL = 950;
const RUN_SPEED = 230;
const ACC_GROUND = 2400;
const ACC_AIR = 1300;
const FRICTION = 2800;
const JUMP_V = 610;
const JUMP_CUT = 0.45;          // release jump early -> shorter hop
const COYOTE = 0.1;
const JUMP_BUFFER = 0.12;
const WALL_JUMP_VX = 260;
const SPRING_V = 1000;
export const LINK_MAX = 120;    // yarn length between two neighbours (px)
export const LINK_MIN = 30;
const CLIMB_SPEED = 150;
const REEL_BACK = 220;
const HOOK_RANGE = 40;
const MAX_WALL_HOPS = 2;     // climb-hops up a wall before you must land
const DEATH_DELAY = 0.9;
const REVIVE_GRACE = 1.2;        // seconds a revived critter can't be knocked out again
const DOWN_MIN = 1.0;            // a knocked-out critter stays down at least this long
const SOLO_HOLD = 2.5;           // alone: plate-held doors stay open this long after you step off
const BALLOON_TIME = 9;          // seconds a balloon lasts
const BALLOON_RISE = 150;        // px/s a balloon carries you up
const BALLOON_RESPAWN = 0.8;     // seconds before a stand has a new balloon
const DOWN_WEIGHT = 0.35;        // a knocked-out critter is dragged: the yarn pulls the living back
const DRAG_SPEED = 0.62;         // running speed while dragging a knocked-out neighbour
const CLOUD_PERIOD = 3.2, CLOUD_ON = 0.62;   // vanishing clouds: cycle, fraction of it they are there
const WIN_DELAY = 3.5;
const DOOR_SPEED = 3;
const CRUMBLE_DELAY = 0.55;     // seconds a fragile block shakes before it tears
const CRUMBLE_RESPAWN = 3.5;
const SCISSORS_PERIOD = 2.4;    // one open-shut cycle
const SCISSORS_SHUT = 0.32;     // fraction of the cycle the blades are shut (deadly)
const WIND_MAX_VX = 420, WIND_MAX_UP = 520;
// door letters (C, G, J, K, S are other tiles)
const DOOR_LETTERS = 'ABDEFHILMN';
const BELT_SPEED = 120;          // px/s a conveyor belt carries whoever stands on it
const NEEDLE_PERIOD = 2.2, NEEDLE_OUT = 0.45;   // pop-up needles: cycle, fraction of it they are out

// ---------------------------------------------------------------------------
// Level parsing

export function parseLevel(def) {
  const rows = def.map;
  const h = rows.length;
  const w = Math.max(...rows.map(r => r.length));
  const tiles = new Uint8Array(w * h);
  const lv = {
    name: def.name, theme: def.theme || 'yarnroom', hint: def.hint || '',
    w, h, tiles,
    spawns: [], checkpoints: [], goal: null, buttons: [], doors: [], springs: [], hooks: [],
    movers: [], crumbles: [], crumbleAt: new Map(), scissors: [], winds: [], rise: null,
    slick: new Uint8Array(w * h), belt: new Int8Array(w * h), needles: [],
    keys: [], clouds: [], cloudAt: new Set(), soloAt: new Set(), spikeDown: new Set(), balloons: [],
  };
  const doorCells = {};
  let goalMinX = Infinity, goalMinY = Infinity, goalMaxX = -Infinity, goalMaxY = -Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = rows[y][x] || ' ';
      const i = y * w + x;
      switch (c) {
        case '#': tiles[i] = T_SOLID; break;
        case '=': tiles[i] = T_ONEWAY; break;
        case '^': tiles[i] = T_SPIKES; break;
        case 'v': tiles[i] = T_SPIKES; lv.spikeDown.add(i); break;      // spikes hanging from a ceiling
        case '%': lv.balloons.push({ x: x * TILE, y: y * TILE, w: TILE, h: TILE, ready: 1, timer: 0 }); break;
        case 'S': lv.spawns.push({ x: x * TILE + TILE / 2, y: (y + 1) * TILE }); break;
        case 'C': lv.checkpoints.push({ x: x * TILE, y: (y - 1) * TILE, w: TILE, h: TILE * 2,
          sx: x * TILE + TILE / 2, sy: (y + 1) * TILE }); break;
        case 'G':
          goalMinX = Math.min(goalMinX, x); goalMinY = Math.min(goalMinY, y);
          goalMaxX = Math.max(goalMaxX, x); goalMaxY = Math.max(goalMaxY, y); break;
        case '|': tiles[i] = T_SOLID; lv.slick[i] = 1; break;            // glossy: can't be grabbed
        case '<': tiles[i] = T_SOLID; lv.belt[i] = -1; break;            // conveyor belts
        case '>': tiles[i] = T_SOLID; lv.belt[i] = 1; break;
        case '*': lv.keys.push({ x: x * TILE, y: y * TILE, hx: x * TILE, hy: y * TILE, w: TILE, h: TILE, holder: null, used: false }); break;
        case '&': (doorCells['&'] ||= []).push({ x, y }); break;
        case ':':   // a ledge that is only there when someone plays alone (team moves need a partner)
          tiles[i] = T_ONEWAY; lv.soloAt.add(i); break;
        case '~':   // a cloud: stand on it from above; it comes and goes on a cycle
          tiles[i] = T_ONEWAY; lv.cloudAt.add(i);
          lv.clouds.push({ i, x: x * TILE, y: y * TILE, tx: x, solid: 1, warn: 0 });
          break;
        case '!': lv.needles.push({ x: x * TILE, y: y * TILE, tx: x, out: 0, deadly: false }); break;
        case 'x':
          tiles[i] = T_SOLID;
          lv.crumbleAt.set(i, lv.crumbles.length);
          lv.crumbles.push({ i, x: x * TILE, y: y * TILE, state: 'idle', timer: 0 });
          break;
        case 'K': lv.scissors.push({ x: x * TILE, y: y * TILE, w: 2 * TILE, h: 2 * TILE, open: 1, deadly: false }); break;
        case 'J': lv.springs.push({ x: x * TILE, y: y * TILE + 16, w: TILE, h: 16, squash: 0 }); break;
        case 'o': lv.hooks.push({ x: x * TILE, y: y * TILE, w: TILE, h: TILE,
          cx: x * TILE + TILE / 2, cy: y * TILE + TILE / 2, used: false }); break;
        default:
          if (c >= 'a' && c <= 'n') {
            const mount = def.mounts && def.mounts[c];   // 'left' / 'right' wall, or 'ceiling'
            lv.buttons.push(mount
              ? { id: c, mount, x: x * TILE, y: y * TILE, w: TILE, h: TILE, pressed: false }
              : { id: c, x: x * TILE + 2, y: y * TILE + 24, w: TILE - 4, h: 8, pressed: false });
          } else if (DOOR_LETTERS.includes(c)) {
            (doorCells[c] ||= []).push({ x, y });
          }
      }
    }
  }
  // Doors: each contiguous vertical run of a door letter is one door.
  for (const [id, cells] of Object.entries(doorCells)) {
    cells.sort((a, b) => a.x - b.x || a.y - b.y);
    let cur = null;
    for (const c of cells) {
      if (cur && cur.cx === c.x && cur.cy + cur.n === c.y) { cur.n++; continue; }
      cur = { cx: c.x, cy: c.y, n: 1 };
      lv.doors.push(cur);
      cur.id = id;
    }
  }
  lv.doors = lv.doors.map(d => {
    // a locked door: opens for good when someone carrying a key touches it
    if (d.id === '&') return { id: '&', lock: true, x: d.cx * TILE, y: d.cy * TILE, w: TILE, h: d.n * TILE, open: 0, needs: [],
      latch: true, latched: false, timer: 0, holdLeft: 0 };
    // 'a|b' = a OR b, 'a+b' = a AND b  ->  [[a], [b]] / [[a, b]]
    const spec = (def.doors && def.doors[d.id]) || d.id.toLowerCase();
    // '!a' = while a is NOT pressed (stepping on a shuts it)
    const needs = spec.split('|').map(g => g.split('+').map(t => t.trim()).filter(Boolean));
    const openAtStart = needs.some(g => g.every(t => t[0] === '!'));
    return { id: d.id, x: d.cx * TILE, y: d.cy * TILE, w: TILE, h: d.n * TILE, open: openAtStart ? 1 : 0, needs,
      latch: !!(def.latch && def.latch.includes(d.id)), latched: false,
      timer: (def.timers && def.timers[d.id]) || 0, holdLeft: 0 };
  });
  for (const b of lv.buttons) {
    b.need = (def.weights && def.weights[b.id]) || 1; b.count = 0;
    // plates only for a team (2+) or only for someone playing alone
    if (def.teamPlates && def.teamPlates.includes(b.id)) b.only = 'team';
    if (def.soloPlates && def.soloPlates.includes(b.id)) b.only = 'solo';
  }
  if (goalMinX !== Infinity) {
    lv.goal = { x: goalMinX * TILE, y: goalMinY * TILE,
      w: (goalMaxX - goalMinX + 1) * TILE, h: (goalMaxY - goalMinY + 1) * TILE };
  }
  for (const m of def.movers || []) {
    const pts = m.path.map(([px, py]) => ({ x: px * TILE, y: py * TILE }));
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    lv.movers.push({ x: pts[0].x, y: pts[0].y, w: (m.w || 3) * TILE, h: 12, pts, len,
      speed: m.speed || 70, s: 0, dir: 1, dx: 0, dy: 0, when: m.when || null, riders: m.riders || 0, load: 0 });
  }
  // moving scissors: patrol a path while snapping
  for (const c of def.cutters || []) {
    const pts = c.path.map(([px, py]) => ({ x: px * TILE, y: py * TILE }));
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    lv.scissors.push({ x: pts[0].x, y: pts[0].y, w: 2 * TILE, h: 2 * TILE, open: 1, deadly: false,
      path: { pts, len, speed: c.speed || 60, s: 0, dir: 1 } });
  }
  // scissors: staggered cycles unless the level gives offsets (fractions of a cycle)
  lv.scissors.forEach((sc, k) => {
    sc.period = (def.scissors && def.scissors.period) || SCISSORS_PERIOD;
    sc.offset = def.scissors && def.scissors.offsets ? (def.scissors.offsets[k] || 0) : (k * 0.37) % 1;
  });
  // needles: one cycle for the level; wave = phase shift per tile column (a ripple)
  const nd = def.needles || {};
  for (const n of lv.needles) {
    n.period = nd.period || NEEDLE_PERIOD; n.outFrac = nd.out || NEEDLE_OUT;
    n.offset = ((n.tx * (nd.wave || 0)) % 1 + 1) % 1;
  }
  lv.beltSpeed = def.beltSpeed || BELT_SPEED;
  for (const wz of def.winds || []) {
    // gusts: period (s), on (fraction of it blowing), offset (fraction); no period = always on
    lv.winds.push({ x: wz.x0 * TILE, y: wz.y0 * TILE, w: (wz.x1 - wz.x0 + 1) * TILE, h: (wz.y1 - wz.y0 + 1) * TILE,
      fx: wz.fx || 0, fy: wz.fy || 0, period: wz.period || 0, onFrac: wz.on || 0.5, offset: wz.offset || 0,
      active: true, on: 1, warn: 0 });
  }
  lv.keys.sort((a, b) => a.x - b.x);   // left to right, the order you find them
  const cd = def.clouds || {};
  for (const c of lv.clouds) {
    c.period = cd.period || CLOUD_PERIOD; c.onFrac = cd.on || CLOUD_ON;
    c.offset = ((c.tx * (cd.wave || 0)) % 1 + 1) % 1;
  }
  if (def.rise) lv.rise = { start: def.rise.start * TILE, speed: def.rise.speed * TILE, delay: def.rise.delay ?? 2, gap: (def.rise.gap ?? 7) * TILE };
  if (!lv.spawns.length) lv.spawns.push({ x: 2 * TILE, y: 2 * TILE });
  // Spawn point 0 is the start "checkpoint".
  lv.checkpoints.unshift({ x: lv.spawns[0].x - 16, y: lv.spawns[0].y - 64, w: 32, h: 64,
    sx: lv.spawns[0].x, sy: lv.spawns[0].y, start: true });
  return lv;
}

// ---------------------------------------------------------------------------
// Game

export function newInput() {
  return { l: false, r: false, u: false, d: false, j: false, g: false };
}

export class Game {
  constructor(levelDef, levelIndex = 0) {
    this.levelIndex = levelIndex;
    this.def = levelDef;
    this.lv = parseLevel(levelDef);
    this.players = [];      // chain order
    this.links = [];        // links[i] joins players[i] and players[i+1]
    this.checkpoint = 0;
    this.phase = 'play';    // play | dead | win
    this.phaseTimer = 0;
    this.deaths = 0;
    this.time = 0;
    this.tick = 0;
    this.events = [];       // {e, x, y, id} drained by the server each tick
    this.resetRise();
  }

  resetRise() {
    const r = this.lv.rise;
    if (!r) { this.dyeY = null; return; }
    const cp = this.lv.checkpoints[this.checkpoint];
    this.dyeY = Math.max(r.start, cp.sy + r.gap);
    this.riseDelay = r.delay;
  }

  // --- players -------------------------------------------------------------

  addPlayer(id, name, char) {
    const p = {
      id, name, char,
      x: 0, y: 0, vx: 0, vy: 0, w: PW, h: PH, facing: 1,
      onGround: false, wasGround: false, coyote: 0, jumpBuf: 0, jumpHeld: false,
      anchor: null,        // {x, y} fixed position while grabbing
      grabLock: 0,         // seconds before grab can re-attach (after a wall jump)
      wallHops: 0,         // climb-hops used since last landing
      climbing: 0, state: 'idle', dead: false,
      input: newInput(), prevInput: newInput(),
      ground: null,        // mover the player stands on
      keys: 0,             // keys carried
      grace: 0,            // seconds of protection after being revived
    };
    this.players.push(p);
    this.rebuildLinks();
    this.placeAtCheckpoint(p, this.players.length - 1);
    return p;
  }

  removePlayer(id) {
    const gone = this.players.find(p => p.id === id);
    if (gone) this.dropKeys(gone);
    this.players = this.players.filter(p => p.id !== id);
    this.rebuildLinks();
  }

  rebuildLinks() {
    const old = this.links;
    this.links = [];
    for (let i = 0; i + 1 < this.players.length; i++) {
      this.links.push({ len: old[i] ? old[i].len : LINK_MAX });
    }
  }

  placeAtCheckpoint(p, i) {
    const cp = this.lv.checkpoints[this.checkpoint];
    const n = this.players.length;
    const gap = n > 1 ? Math.min(24, 84 / (n - 1)) : 0;   // up to 8 players squeeze into ~4 tiles
    const off = (i - (n - 1) / 2) * gap;
    p.x = cp.sx + off - PW / 2;
    p.y = cp.sy - PH - 1;
    p.vx = p.vy = 0;
    p.anchor = null;
    p.dead = false;
    p.ground = null;
    // never spawn inside a wall
    if (this.overlapsSolid(p.x, p.y, PW, PH)) p.x = cp.sx - PW / 2;
  }

  setInput(id, input) {
    const p = this.players.find(q => q.id === id);
    if (!p) return;
    for (const k of ['l', 'r', 'u', 'd', 'j', 'g']) p.input[k] = !!input[k];
  }

  // --- collision -----------------------------------------------------------

  tileAt(tx, ty) {
    const lv = this.lv;
    if (tx < 0 || tx >= lv.w) return T_SOLID;      // side walls
    if (ty < 0) return T_EMPTY;
    if (ty >= lv.h) return T_EMPTY;                // bottom is open: fall = death
    return lv.tiles[ty * lv.w + tx];
  }

  doorSolid(d) { return d.open < 0.9; }

  overlapsSolid(x, y, w, h) {
    const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 0.001) / TILE);
    const y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 0.001) / TILE);
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++)
        if (this.tileAt(tx, ty) === T_SOLID) return true;
    for (const d of this.lv.doors)
      if (this.doorSolid(d) && rectsOverlap(x, y, w, h, d.x, d.y, d.w, d.h)) return true;
    return false;
  }

  // Platforms you can stand on from above (one-way tiles, movers). Returns the top y
  // of the first such surface crossed when the feet go from yOld to yNew, or null.
  landingSurface(p, x, feetOld, feetNew) {
    let best = null, mover = null;
    const x0 = Math.floor(x / TILE), x1 = Math.floor((x + PW - 0.001) / TILE);
    const ty0 = Math.floor(feetOld / TILE), ty1 = Math.floor((feetNew - 0.001) / TILE);
    for (let ty = Math.max(ty0, 0); ty <= ty1; ty++) {
      const top = ty * TILE;
      if (top < feetOld - 0.01 || top > feetNew) continue;
      for (let tx = x0; tx <= x1; tx++) {
        if (this.tileAt(tx, ty) === T_ONEWAY && (best === null || top < best)) best = top;
      }
    }
    if (!p.input.d || p.anchor) {
      for (const m of this.lv.movers) {
        if (x + PW <= m.x || x >= m.x + m.w) continue;
        if (m.y >= feetOld - 0.01 - Math.abs(m.dy) && m.y <= feetNew + Math.max(0, -m.dy)) {   // a rising lift may pass the feet this frame
          if (best === null || m.y <= best) { best = m.y; mover = m; }
        }
      }
    } else {
      // holding down drops through one-way tiles
      best = null;
    }
    return best === null ? null : { y: best, mover };
  }

  // Move with collision, in small sub-steps so nothing tunnels. Returns hit flags.
  moveBy(p, dx, dy) {
    const hit = { l: false, r: false, u: false, d: false, mover: null };
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 8));
    const sx = dx / steps, sy = dy / steps;
    for (let s = 0; s < steps; s++) {
      if (sx !== 0) {
        const nx = p.x + sx;
        if (this.overlapsSolid(nx, p.y, PW, PH)) {
          // slide to contact
          if (sx > 0) { p.x = Math.floor((nx + PW) / TILE) * TILE - PW - 0.001; hit.r = true; }
          else { p.x = Math.ceil(nx / TILE) * TILE + 0.001; hit.l = true; }
          if (this.overlapsSolid(p.x, p.y, PW, PH)) p.x = nx - sx; // door edge etc.
          if (this.overlapsSolid(p.x, p.y, PW, PH)) p.x -= 0; // give up quietly
        } else p.x = nx;
      }
      if (sy !== 0) {
        const ny = p.y + sy;
        if (this.overlapsSolid(p.x, ny, PW, PH)) {
          if (sy > 0) { p.y = Math.floor((ny + PH) / TILE) * TILE - PH - 0.001; hit.d = true; }
          else { p.y = Math.ceil(ny / TILE) * TILE + 0.001; hit.u = true; }
          if (this.overlapsSolid(p.x, p.y, PW, PH)) { p.y = ny - sy; }
        } else if (sy > 0) {
          const surf = this.landingSurface(p, p.x, p.y + PH, ny + PH);
          if (surf) { p.y = surf.y - PH - 0.001; hit.d = true; hit.mover = surf.mover; }
          else p.y = ny;
        } else p.y = ny;
      }
      if ((hit.l || hit.r) && (hit.u || hit.d)) { /* keep going: other axis may still move */ }
    }
    return hit;
  }

  standingOn(p) {
    if (this.overlapsSolid(p.x, p.y + 1.5, PW, PH)) return { mover: null };
    const feet = p.y + PH;
    const x0 = Math.floor(p.x / TILE), x1 = Math.floor((p.x + PW - 0.001) / TILE);
    const ty = Math.floor((feet + 1) / TILE);
    if (Math.abs(ty * TILE - feet) < 1.5 && !p.input.d)
      for (let tx = x0; tx <= x1; tx++) if (this.tileAt(tx, ty) === T_ONEWAY) return { mover: null };
    for (const m of this.lv.movers) {
      if (p.x + PW > m.x && p.x < m.x + m.w && Math.abs(m.y - feet) < 2.5 && !p.input.d) return { mover: m };
    }
    return null;
  }

  touchingWall(p) {
    if (this.overlapsSolid(p.x - 1.5, p.y, PW, PH)) return -1;
    if (this.overlapsSolid(p.x + 1.5, p.y, PW, PH)) return 1;
    return 0;
  }

  // something you can hold on to in this rect: a non-glossy tile inside the level, or a door
  gripIn(x, y, w, h) {
    const lv = this.lv;
    const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w - 0.001) / TILE);
    const y0 = Math.floor(y / TILE), y1 = Math.floor((y + h - 0.001) / TILE);
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) {
        if (tx < 0 || tx >= lv.w || ty < 0 || ty >= lv.h) continue;   // the level's edges are glossy
        const i = ty * lv.w + tx;
        if (lv.tiles[i] === T_SOLID && !lv.slick[i]) return true;
      }
    for (const d of lv.doors)
      if (this.doorSolid(d) && rectsOverlap(x, y, w, h, d.x, d.y, d.w, d.h)) return true;
    return false;
  }
  gripWall(p) {
    if (this.gripIn(p.x - 1.5, p.y, 1.5, PH)) return -1;
    if (this.gripIn(p.x + PW, p.y, 1.5, PH)) return 1;
    return 0;
  }

  // conveyor direction under the feet (-1, 0, 1)
  beltUnder(p) {
    const lv = this.lv;
    const ty = Math.floor((p.y + PH + 1) / TILE);
    if (ty < 0 || ty >= lv.h) return 0;
    let sum = 0;
    for (let tx = Math.floor(p.x / TILE); tx <= Math.floor((p.x + PW - 0.001) / TILE); tx++)
      if (tx >= 0 && tx < lv.w) sum += lv.belt[ty * lv.w + tx];
    return Math.sign(sum);
  }

  // --- step ----------------------------------------------------------------

  step() {
    this.tick++;
    this.time += DT;
    const lv = this.lv;

    this.updateMovers();

    if (this.phase === 'dead') {
      this.phaseTimer -= DT;
      if (this.phaseTimer <= 0) this.respawnAll();
      this.copyInputs();
      return;
    }
    if (this.phase === 'win') {
      this.phaseTimer -= DT;
      // players can still wander around in the goal while celebrating
    }

    for (const p of this.players) this.updatePlayer(p);
    this.solveRope();
    this.updateRopeLengths();

    for (const p of this.players) {
      p.onGround = !p.anchor && p.vy >= 0 && !!this.standingOn(p);
      if (p.onGround && !p.wasGround && p.vy >= 0) this.emit('land', p);
      p.wasGround = p.onGround;
      p.state = this.stateOf(p);
    }

    this.updateObjects();
    if (this.phase === 'play') this.checkHazards();
    if (this.phase === 'play') this.checkGoal();
    this.copyInputs();
  }

  copyInputs() {
    for (const p of this.players) Object.assign(p.prevInput, p.input);
  }

  stateOf(p) {
    if (p.dead) return 'downed';
    if (p.anchor) return 'grab';
    if (p.climbing) return 'climb';
    if (!p.onGround) return p.vy < 0 ? 'jump' : 'fall';
    return Math.abs(p.vx) > 20 ? 'run' : 'idle';
  }

  updatePlayer(p) {
    if (p.dead) { this.updateDowned(p); return; }
    p.grace = Math.max(0, p.grace - DT);
    const inp = p.input, prev = p.prevInput;
    const jumpPressed = inp.j && !prev.j;
    if (jumpPressed) p.jumpBuf = JUMP_BUFFER; else p.jumpBuf = Math.max(0, p.jumpBuf - DT);
    p.grabLock = Math.max(0, p.grabLock - DT);
    p.climbing = 0;

    // ---- grabbing -----------------------------------------------------------
    if (p.anchor) {
      if (!inp.g) { p.anchor = null; this.emit('release', p); }
      else if (p.jumpBuf > 0) {
        // jump off whatever we hold: wall-jump away from walls, hop up otherwise
        const wall = this.touchingWall(p);
        const toward = wall && ((wall < 0 && inp.l) || (wall > 0 && inp.r) || inp.u);
        p.anchor = null;
        p.jumpBuf = 0;
        if (wall && toward && p.wallHops < MAX_WALL_HOPS && !this.standingOn(p)) {
          // climb-hop: straight up along the wall, grab again higher
          p.wallHops++;
          p.vy = -JUMP_V * 0.9;
          p.vx = 0;
          p.grabLock = 0.12;
        } else {
          p.vy = -JUMP_V * 0.92;
          p.vx = wall && !this.standingOn(p) ? -wall * WALL_JUMP_VX : (inp.l ? -RUN_SPEED : inp.r ? RUN_SPEED : 0);
          p.grabLock = 0.22;
        }
        p.jumpHeld = true;
        this.emit('jump', p);
      } else if (!p.anchor.hook && !p.anchor.mover && !this.standingOn(p) && !this.touchingWall(p)
                 && !this.overlapsSolid(p.x, p.y - 1.5, PW, PH)) {
        p.anchor = null;   // what we held tore away
        this.emit('release', p);
      } else {
        // stay pinned (follow a moving platform we're holding)
        if (p.anchor.mover) { p.anchor.x += p.anchor.mover.dx; p.anchor.y += p.anchor.mover.dy; }
        p.x = p.anchor.x; p.y = p.anchor.y; p.vx = 0; p.vy = 0;
        return;
      }
    }
    if (inp.g && !p.anchor && p.grabLock <= 0) {
      const hook = this.hookNear(p);
      const stand = this.standingOn(p);
      if (hook) {
        p.x = hook.cx - PW / 2; p.y = hook.cy - PH / 2 + 4;
        p.anchor = { x: p.x, y: p.y, hook };
        hook.used = true;
        p.wallHops = 0;
      } else if (stand || this.gripWall(p) || this.gripIn(p.x, p.y - 1.5, PW, 1.5)) {
        p.anchor = { x: p.x, y: p.y, mover: stand && stand.mover };
      }
      if (p.anchor) {
        p.vx = p.vy = 0;
        this.emit('grab', p);
        return;
      }
    }

    // ---- run ----------------------------------------------------------------
    const ground = this.standingOn(p);
    const onGround = !!ground && p.vy >= 0;
    if (onGround) { p.coyote = COYOTE; p.wallHops = 0; } else p.coyote = Math.max(0, p.coyote - DT);
    const dir = (inp.r ? 1 : 0) - (inp.l ? 1 : 0);
    if (dir) p.facing = dir;
    const RUN = this.dragging(p) ? RUN_SPEED * DRAG_SPEED : RUN_SPEED;
    const acc = onGround ? ACC_GROUND : ACC_AIR;
    if (dir) {
      if (p.vx * dir < RUN) {
        p.vx += dir * acc * DT;
        if (p.vx * dir > RUN) p.vx = dir * RUN;
      } else {
        // already faster than running (a swing): keep the momentum, slow down gently
        p.vx -= dir * Math.min(p.vx * dir - RUN, (onGround ? FRICTION : 200) * DT);
      }
    } else if (onGround) {
      const windy = this.lv.winds.some(wz => wz.active && wz.fx && rectsOverlap(p.x, p.y, PW, PH, wz.x, wz.y, wz.w, wz.h));
      const f = (windy ? 500 : FRICTION) * DT;   // wind makes the floor slippery
      p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
    } else {
      p.vx *= 0.995;
    }

    // ---- jump ---------------------------------------------------------------
    // at the top of the yarn under a teammate who stands or holds on, you can jump off it
    if (p.jumpBuf > 0 && p.coyote <= 0 && this.ropeTop(p)) { p.coyote = DT; this.emit('climb', p); }
    if (p.jumpBuf > 0 && p.coyote > 0) {
      p.vy = -JUMP_V;
      p.jumpBuf = 0; p.coyote = 0;
      p.jumpHeld = true;
      p.ground = null;
      this.emit('jump', p);
    }
    if (p.jumpHeld && !inp.j && p.vy < 0) { p.vy *= JUMP_CUT; p.jumpHeld = false; }
    if (p.vy >= 0) p.jumpHeld = false;

    // ---- climb the yarn -------------------------------------------------------
    if (!onGround && (inp.u || inp.d)) {
      const idx = this.players.indexOf(p);
      const cand = [];
      if (idx > 0) cand.push({ link: this.links[idx - 1], other: this.players[idx - 1] });
      if (idx < this.players.length - 1) cand.push({ link: this.links[idx], other: this.players[idx + 1] });
      // climb toward the neighbour that is above us and holding the yarn taut
      let best = null;
      for (const c of cand) {
        const d = dist(p, c.other);
        if (c.other.y + PH / 2 < p.y + PH / 2 - 8 && d > c.link.len - 6) {
          if (!best || c.other.y < best.other.y) best = c;
        }
      }
      if (best) {
        if (inp.u) best.link.len = Math.max(LINK_MIN, best.link.len - CLIMB_SPEED * DT);
        else best.link.len = Math.min(LINK_MAX, best.link.len + CLIMB_SPEED * DT);
        best.link.climbT = 0.25;
        p.climbing = inp.u ? 1 : -1;
        if (this.tick % 14 === 0) this.emit('climb', p);
      }
    }

    // ---- gravity & move ---------------------------------------------------------
    for (const wz of this.lv.winds) {
      if (wz.active && rectsOverlap(p.x, p.y, PW, PH, wz.x, wz.y, wz.w, wz.h)) {
        if (wz.fx) p.vx = Math.max(-WIND_MAX_VX, Math.min(WIND_MAX_VX, p.vx + wz.fx * DT));
        if (wz.fy) p.vy = Math.max(-WIND_MAX_UP, p.vy + wz.fy * DT);
      }
    }
    if (p.balloon > 0) {
      // floating: pop it with down (or jump), or wait until it gives out
      p.balloon -= DT;
      if ((inp.d && !prev.d) || jumpPressed || p.balloon <= 0) this.popBalloon(p);
      else p.vy += (-BALLOON_RISE - p.vy) * Math.min(1, 5 * DT);
    }
    if (!(p.balloon > 0)) p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * DT);
    if (ground && ground.mover && onGround) { this.moveBy(p, ground.mover.dx, ground.mover.dy); }
    if (ground && !ground.mover && onGround) {
      const belt = this.beltUnder(p);
      if (belt) this.moveBy(p, belt * this.lv.beltSpeed * DT, 0);
    }
    const hit = this.moveBy(p, p.vx * DT, p.vy * DT);
    if (hit.l || hit.r) p.vx = 0;
    if (hit.u && p.vy < 0) p.vy = 0;
    if (hit.d && p.vy > 0) p.vy = 0;
  }

  // knocked out: flat on the ground, no control; the yarn drags it along
  updateDowned(p) {
    p.anchor = null; p.climbing = 0;
    p.downT = (p.downT || 0) + DT;
    for (const wz of this.lv.winds) {
      if (wz.active && rectsOverlap(p.x, p.y, PW, PH, wz.x, wz.y, wz.w, wz.h)) {
        if (wz.fx) p.vx = Math.max(-WIND_MAX_VX, Math.min(WIND_MAX_VX, p.vx + wz.fx * 0.5 * DT));
        if (wz.fy) p.vy = Math.max(-WIND_MAX_UP, p.vy + wz.fy * 0.5 * DT);
      }
    }
    const ground = this.standingOn(p);
    p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * DT);
    if (ground && p.vy >= 0) {
      p.vx *= 0.82;   // lying flat: lots of friction
      if (ground.mover) this.moveBy(p, ground.mover.dx, ground.mover.dy);
      else { const belt = this.beltUnder(p); if (belt) this.moveBy(p, belt * this.lv.beltSpeed * DT, 0); }
    }
    const hit = this.moveBy(p, p.vx * DT, p.vy * DT);
    if (hit.d || hit.u) p.vy = 0;
    if (hit.l || hit.r) p.vx = 0;
  }

  popBalloon(p) {
    if (!p.balloon) return;
    p.balloon = 0;
    this.emit('pop', { x: p.x + PW / 2, y: p.y - 30, id: p.id });
  }

  // climbed all the way up the yarn to a neighbour above who stands or holds on
  ropeTop(p) {
    const i = this.players.indexOf(p);
    for (const j of [i - 1, i + 1]) {
      const q = this.players[j];
      if (!q || q.dead || q.y >= p.y - 4) continue;
      if (!q.anchor && !this.standingOn(q)) continue;
      const link = this.links[Math.min(i, j)];
      if (link && link.len <= LINK_MIN + 4 && dist(p, q) >= link.len - 6) return true;
    }
    return false;
  }

  // is p tied to a knocked-out neighbour that the yarn is pulling?
  dragging(p) {
    const i = this.players.indexOf(p);
    for (const j of [i - 1, i + 1]) {
      const q = this.players[j];
      if (!q || !q.dead) continue;
      const link = this.links[Math.min(i, j)];
      if (link && dist({ x: p.x, y: p.y }, { x: q.x, y: q.y }) >= link.len - 6) return true;
    }
    return false;
  }

  hookNear(p) {
    const cx = p.x + PW / 2, cy = p.y + PH / 2;
    let best = null, bd = HOOK_RANGE;
    for (const h of this.lv.hooks) {
      const d = Math.hypot(h.cx - cx, h.cy - cy);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  // Distance constraints between chain neighbours.
  solveRope() {
    const ps = this.players;
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 0; i + 1 < ps.length; i++) {
        const a = ps[i], b = ps[i + 1], L = this.links[i].len;
        const ax = a.x + PW / 2, ay = a.y + PH / 2, bx = b.x + PW / 2, by = b.y + PH / 2;
        let dx = bx - ax, dy = by - ay;
        const d = Math.hypot(dx, dy);
        if (d <= L || d < 0.0001) continue;
        dx /= d; dy /= d;
        const wa = a.anchor ? 0 : a.dead ? DOWN_WEIGHT : 1, wb = b.anchor ? 0 : b.dead ? DOWN_WEIGHT : 1;
        if (wa + wb === 0) continue;
        const corr = (d - L) / (wa + wb);
        if (wa) this.moveBy(a, dx * corr * wa, dy * corr * wa);
        if (wb) this.moveBy(b, -dx * corr * wb, -dy * corr * wb);
        // inelastic: remove the separating part of the relative velocity
        const rv = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
        if (rv > 0) {
          const imp = rv / (wa + wb);
          if (wa) { a.vx += dx * imp * wa; a.vy += dy * imp * wa; }
          if (wb) { b.vx -= dx * imp * wb; b.vy -= dy * imp * wb; }
          if (rv > 260 && iter === 0) this.emit('taut', b);
        }
      }
    }
  }

  updateRopeLengths() {
    for (let i = 0; i < this.links.length; i++) {
      const link = this.links[i];
      if (link.climbT > 0) { link.climbT -= DT; continue; }
      if (link.len >= LINK_MAX) continue;
      const a = this.players[i], b = this.players[i + 1];
      const settled = q => q.anchor || this.standingOn(q);
      if (settled(a) && settled(b)) link.len = Math.min(LINK_MAX, link.len + REEL_BACK * DT);
    }
  }

  // ---- level objects -------------------------------------------------------------

  updateMovers() {
    for (const m of this.lv.movers) {
      const ox = m.x, oy = m.y;
      if (m.len > 0) {
        if (m.riders) {
          // a riding lift: goes up while enough critters stand on it (never more than are in the room)
          // count critters held up by the lift itself (standing or holding on), not the floor beside it
          m.load = this.players.filter(p => (p.anchor ? p.anchor.mover === m
            : p.vy >= 0 && (this.standingOn(p) || {}).mover === m)).length;
          m.dir = m.load >= Math.max(1, Math.min(m.riders, this.players.length)) ? 1 : -1;
          m.s = Math.max(0, Math.min(m.len, m.s + m.dir * m.speed * DT));
        } else if (m.when) {
          // a lift: goes toward the end only while its plate is held, slides back otherwise
          const on = [...m.when].some(id => this.lv.buttons.some(b => b.id === id && b.pressed));
          m.dir = on ? 1 : -1;
          m.s = Math.max(0, Math.min(m.len, m.s + m.dir * m.speed * DT));
        } else {
          m.s += m.dir * m.speed * DT;
          if (m.s >= m.len) { m.s = m.len; m.dir = -1; }
          if (m.s <= 0) { m.s = 0; m.dir = 1; }
        }
        let s = m.s;
        for (let i = 1; i < m.pts.length; i++) {
          const a = m.pts[i - 1], b = m.pts[i];
          const sl = Math.hypot(b.x - a.x, b.y - a.y);
          if (s <= sl || i === m.pts.length - 1) {
            const k = sl ? Math.min(1, s / sl) : 0;
            m.x = a.x + (b.x - a.x) * k; m.y = a.y + (b.y - a.y) * k;
            break;
          }
          s -= sl;
        }
      }
      m.dx = m.x - ox; m.dy = m.y - oy;
    }
  }

  // a weight plate never asks for more critters than are in the room
  needOf(b) { return Math.max(1, Math.min(b.need, this.players.length)); }

  updateObjects() {
    const lv = this.lv;
    // buttons
    for (const b of lv.buttons) {
      const was = b.pressed;
      const off = b.only && (b.only === 'solo') !== (this.players.length === 1);
      b.count = off ? 0 : this.players.filter(p => b.mount ? rectsOverlap(p.x, p.y, PW, PH, b.x, b.y, b.w, b.h)
        : rectsOverlap(p.x, p.y, PW, PH + 2, b.x, b.y - 4, b.w, b.h + 4)).length;
      b.pressed = b.count >= this.needOf(b);
      if (b.pressed && !was) this.emit('button', b);
    }
    // doors
    for (const d of lv.doors) {
      if (d.lock) {
        const before = d.open;
        if (d.latched) d.open = Math.min(1, d.open + DOOR_SPEED * DT);
        if (before === 0 && d.open > 0) this.emit('door', d);
        continue;
      }
      const isDown = id => lv.buttons.some(b => b.id === id && b.pressed);
      // alone in the room, a two-plate (AND) door opens with either plate
      const solo = this.players.length === 1;
      const held = d.needs.some(group => {
        const nots = group.filter(t => t[0] === '!'), ons = group.filter(t => t[0] !== '!');
        return nots.every(t => !isDown(t.slice(1))) && (solo && ons.length > 1 ? ons.some(isDown) : ons.every(isDown));
      });
      // alone, a door held open by a plate stays open a moment after you step off it
      const timer = d.timer || (solo && !d.latch && !d.needs.some(g => g.some(t => t[0] === '!')) ? SOLO_HOLD : 0);
      if (timer) {
        if (held) d.holdLeft = timer;
        else if (d.holdLeft > 0) {
          const before = Math.ceil(d.holdLeft);
          d.holdLeft = Math.max(0, d.holdLeft - DT);
          if (Math.ceil(d.holdLeft) !== before && d.holdLeft > 0) this.emit('timer', d);
        }
      }
      const want = d.latched || held || d.holdLeft > 0;
      if (want && d.latch && !d.latched) d.latched = true;
      const before = d.open;
      if (want) d.open = Math.min(1, d.open + DOOR_SPEED * DT);
      else {
        const blocked = this.players.some(p => rectsOverlap(p.x, p.y, PW, PH, d.x, d.y, d.w, d.h));
        if (!blocked) d.open = Math.max(0, d.open - DOOR_SPEED * DT);
      }
      if ((before === 0 && d.open > 0) || (before === 1 && d.open < 1)) this.emit('door', d);
    }
    // springs
    for (const s of lv.springs) {
      s.squash = Math.max(0, s.squash - DT * 4);
      for (const p of this.players) {
        if (p.anchor || p.dead || p.vy < 0) continue;
        if (rectsOverlap(p.x, p.y, PW, PH, s.x + 4, s.y, s.w - 8, s.h)) {
          p.vy = -SPRING_V; p.coyote = 0; p.jumpHeld = false;
          p.y = Math.min(p.y, s.y - PH);
          s.squash = 1;
          this.emit('spring', p);
        }
      }
    }
    // fragile blocks: shake when stood on or held, tear, come back later
    for (const c of lv.crumbles) {
      if (c.state === 'idle') {
        const touched = this.players.some(p => !p.dead && (
          (Math.abs(p.y + PH - c.y) < 2 && p.x + PW > c.x && p.x < c.x + TILE) ||
          (p.anchor && !p.anchor.hook && rectsOverlap(p.x - 2, p.y - 2, PW + 4, PH + 4, c.x, c.y, TILE, TILE))));
        if (touched) { c.state = 'shake'; c.timer = CRUMBLE_DELAY; }
      } else if (c.state === 'shake') {
        c.timer -= DT;
        if (c.timer <= 0) {
          c.state = 'gone'; c.timer = CRUMBLE_RESPAWN;
          lv.tiles[c.i] = T_EMPTY;
          this.emit('crumble', { x: c.x + 16, y: c.y + 16 });
        }
      } else if (c.state === 'gone') {
        c.timer -= DT;
        if (c.timer <= 0 && !this.players.some(p => rectsOverlap(p.x, p.y, PW, PH, c.x, c.y, TILE, TILE))) {
          c.state = 'idle'; lv.tiles[c.i] = T_SOLID;
        }
      }
    }
    // scissors snap on a cycle
    for (const sc of lv.scissors) {
      if (sc.path) {
        const P = sc.path;
        P.s += P.dir * P.speed * DT;
        if (P.s >= P.len) { P.s = P.len; P.dir = -1; }
        if (P.s <= 0) { P.s = 0; P.dir = 1; }
        let s = P.s;
        for (let i = 1; i < P.pts.length; i++) {
          const a = P.pts[i - 1], b = P.pts[i], sl = Math.hypot(b.x - a.x, b.y - a.y);
          if (s <= sl || i === P.pts.length - 1) { const k = sl ? Math.min(1, s / sl) : 0; sc.x = a.x + (b.x - a.x) * k; sc.y = a.y + (b.y - a.y) * k; break; }
          s -= sl;
        }
      }
      const ph = ((this.time / sc.period) + sc.offset) % 1;
      const was = sc.deadly;
      sc.deadly = ph < SCISSORS_SHUT;
      // open: 0 shut .. 1 wide; snaps shut quickly, opens slowly
      sc.open = sc.deadly ? 0 : Math.min(1, (ph - SCISSORS_SHUT) / 0.25);
      if (sc.deadly && !was) this.emit('scissors', { x: sc.x + 32, y: sc.y + 32 });
    }
    // pop-up needles
    for (const n of lv.needles) {
      const ph = ((this.time / n.period) + n.offset) % 1;
      // slide out over 0.1 of a cycle, stay, slide back
      const o = ph < n.outFrac ? Math.min(1, ph / 0.08, (n.outFrac - ph) / 0.08) : 0;
      if (o >= 0.6 && !n.deadly) this.emit('needles', { x: n.x + 16, y: n.y + 24 });
      n.out = o; n.deadly = o >= 0.6;
    }
    // rising dye
    if (this.dyeY !== null && this.phase === 'play') {
      if (this.riseDelay > 0) this.riseDelay -= DT;
      else this.dyeY = Math.max(-TILE * 4, this.dyeY - lv.rise.speed * DT);
    }
    // balloon stands: walk into one to take its balloon
    for (const st of lv.balloons) {
      if (st.ready < 1) { st.timer -= DT; st.ready = Math.max(0, Math.min(1, 1 - st.timer / BALLOON_RESPAWN)); continue; }
      // press grab at the stand to take its balloon (walking past does nothing)
      const p = this.players.find(q => !q.dead && !q.balloon && q.input.g && !q.prevInput.g && rectsOverlap(q.x, q.y, PW, PH, st.x - 4, st.y - TILE, st.w + 8, st.h + TILE));
      if (!p) continue;
      p.balloon = BALLOON_TIME; st.ready = 0; st.timer = BALLOON_RESPAWN;
      this.emit('balloon', p);
    }
    // ledges for a lone player
    const alone = this.players.length === 1;
    for (const i of lv.soloAt) lv.tiles[i] = alone ? T_ONEWAY : T_EMPTY;
    // keys: walk into one to pick it up; touch a locked door while carrying one to open it
    for (const k of lv.keys) {
      if (k.holder || k.used) continue;
      const p = this.players.find(q => !q.dead && rectsOverlap(q.x, q.y, PW, PH, k.x + 4, k.y + 4, k.w - 8, k.h - 8));
      if (p) { k.holder = p.id; p.keys++; this.emit('key', { x: k.x + 16, y: k.y + 16, id: p.id }); }
    }
    for (const d of lv.doors) {
      if (!d.lock || d.latched) continue;
      const p = this.players.find(q => q.keys > 0 && rectsOverlap(q.x - 3, q.y, PW + 6, PH, d.x, d.y, d.w, d.h));
      if (!p) continue;
      p.keys--; d.latched = true;
      const k = lv.keys.find(kk => kk.holder === p.id && !kk.used);
      if (k) { k.used = true; k.holder = null; }
      this.emit('unlock', { x: d.x + 16, y: d.y + d.h / 2, id: p.id });
    }
    // clouds come and go (a wave along the row); they warn before vanishing
    for (const c of lv.clouds) {
      const ph = ((this.time / c.period) + c.offset) % 1;
      const on = ph < c.onFrac;
      const want = on ? 1 : 0;
      c.solid = Math.max(0, Math.min(1, c.solid + (want ? 6 : -6) * DT));
      c.warn = on && ph > c.onFrac - 0.6 / c.period ? 1 : 0;
      lv.tiles[c.i] = on ? T_ONEWAY : T_EMPTY;
    }
    // gusts blow on a cycle
    for (const wz of lv.winds) {
      if (!wz.period) continue;
      const ph = ((this.time / wz.period) + wz.offset) % 1;
      const was = wz.active;
      wz.active = ph < wz.onFrac;
      wz.on = Math.max(0, Math.min(1, wz.on + (wz.active ? 4 : -4) * DT));
      wz.warn = !wz.active && ph > 1 - 0.7 / wz.period ? 1 : 0;
      if (wz.active && !was) this.emit('gust', { x: wz.x + wz.w / 2, y: wz.y + wz.h / 2 });
    }
    // hooks: "used" only while someone holds them
    for (const h of lv.hooks) h.used = this.players.some(p => p.anchor && p.anchor.hook === h);
    // checkpoints (index 0 is the start)
    for (let i = 1; i < lv.checkpoints.length; i++) {
      if (i <= this.checkpoint) continue;
      const c = lv.checkpoints[i];
      if (this.players.some(p => !p.dead && rectsOverlap(p.x, p.y, PW, PH, c.x, c.y, c.w, c.h))) {
        this.checkpoint = i;
        this.emit('checkpoint', { x: c.x + 16, y: c.y });
      }
    }
  }

  checkHazards() {
    const lv = this.lv;
    for (const p of this.players) {
      const out = p.y > lv.h * TILE + 160;
      if (p.dead) {
        if (out) this.rescue(p);
        continue;
      }
      if (!out && p.grace > 0) continue;
      let dead = out;
      if (!dead) {
        // spikes: shrunken hitbox so grazing an edge is fair
        const x = p.x + 4, y = p.y + 8, w = PW - 8, h = PH - 8;
        const x0 = Math.floor(x / TILE), x1 = Math.floor((x + w) / TILE);
        const y0 = Math.floor(y / TILE), y1 = Math.floor((y + h) / TILE);
        for (let ty = y0; ty <= y1 && !dead; ty++)
          for (let tx = x0; tx <= x1 && !dead; tx++)
            if (this.tileAt(tx, ty) === T_SPIKES && (lv.spikeDown.has(ty * lv.w + tx)
              ? rectsOverlap(p.x + 4, p.y, PW - 8, PH - 6, tx * TILE + 4, ty * TILE, TILE - 8, 16)
              : rectsOverlap(x, y, w, h, tx * TILE + 4, ty * TILE + 14, TILE - 8, TILE - 14))) dead = true;
      }
      if (!dead) for (const n of lv.needles) {
        if (n.deadly && rectsOverlap(p.x + 4, p.y + 8, PW - 8, PH - 8, n.x + 4, n.y + 14, TILE - 8, TILE - 14)) { dead = true; break; }
      }
      if (!dead) for (const sc of lv.scissors) {
        if (sc.deadly && rectsOverlap(p.x + 3, p.y + 3, PW - 6, PH - 6, sc.x + 10, sc.y + 18, sc.w - 20, sc.h - 30)) { dead = true; break; }
      }
      if (!dead && this.dyeY !== null && p.y + PH / 2 > this.dyeY + 4) dead = true;
      if (dead) this.knockOut(p, out);
      else if (p.onGround && !p.ground) { p.safeX = p.x; p.safeY = p.y; }   // last safe footing
    }
    // the dye swallows everyone below it, knocked out or not
    if (this.players.length && this.players.every(p => p.dead) ||
        (this.dyeY !== null && this.players.length && this.players.every(p => p.dead || p.y + PH / 2 > this.dyeY + 4))) {
      this.phase = 'dead';
      this.phaseTimer = DEATH_DELAY;
      this.deaths++;
      this.emit('death', this.players[0]);
      for (const q of this.players) q.anchor = null;
      return;
    }
    // a living teammate who touches a knocked-out one wakes them up
    for (const p of this.players) {
      if (!p.dead || (p.downT || 0) < DOWN_MIN) continue;
      const helper = this.players.find(q => !q.dead && q !== p && rectsOverlap(q.x - 3, q.y - 3, PW + 6, PH + 6, p.x, p.y, PW, PH));
      if (!helper) continue;
      p.dead = false; p.grace = REVIVE_GRACE; p.vy = -180; p.state = 'jump';
      this.emit('revive', p);
    }
  }

  // a carried key falls where its carrier last stood safely
  dropKeys(p) {
    for (const k of this.lv.keys) {
      if (k.holder !== p.id) continue;
      k.holder = null;
      k.x = (p.safeX ?? p.x) + PW / 2 - TILE / 2; k.y = (p.safeY ?? p.y) + PH - TILE;
    }
    p.keys = 0;
  }

  knockOut(p, fellOut) {
    this.popBalloon(p);
    // a key goes back where it was found (no shortcuts by falling into spikes with it)
    for (const k of this.lv.keys) if (k.holder === p.id) { k.holder = null; k.x = k.hx; k.y = k.hy; }
    p.keys = 0;
    p.dead = true; p.downT = 0; p.state = 'downed'; p.anchor = null; p.vx *= 0.3;
    if (fellOut) this.rescue(p);
    this.emit('down', p);
  }

  // fell out of the world: put the body back next to the nearest living teammate
  rescue(p) {
    const q = this.players.filter(o => !o.dead).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (q) { p.x = q.x; p.y = q.y; } else { const cp = this.lv.checkpoints[this.checkpoint]; p.x = cp.sx - PW / 2; p.y = cp.sy - PH - 1; }
    p.vx = p.vy = 0;
  }

  respawnAll() {
    this.phase = 'play';
    this.players.forEach((p, i) => this.placeAtCheckpoint(p, i));
    for (const l of this.links) l.len = LINK_MAX;
    for (const c of this.lv.crumbles) { c.state = 'idle'; c.timer = 0; this.lv.tiles[c.i] = T_SOLID; }
    for (const d of this.lv.doors) d.holdLeft = 0;
    for (const p of this.players) { p.grace = REVIVE_GRACE; p.safeX = p.safeY = undefined; p.balloon = 0; }
    for (const st of this.lv.balloons) { st.ready = 1; st.timer = 0; }
    // a key nobody has used yet goes back where it was found
    for (const k of this.lv.keys) if (!k.used) { k.holder = null; k.x = k.hx; k.y = k.hy; }
    for (const p of this.players) p.keys = 0;
    for (const m of this.lv.movers) if (m.when || m.riders) { m.s = 0; m.dir = -1; }
    this.resetRise();
    // latched doors stay open: progress is kept.
    this.emit('respawn', this.players[0] || { x: 0, y: 0 });
  }

  checkGoal() {
    const g = this.lv.goal;
    if (!g || !this.players.length) return;
    const all = this.players.every(p => rectsOverlap(p.x, p.y, PW, PH, g.x, g.y, g.w, g.h));
    if (all) {
      for (const p of this.players) p.dead = false;
      this.phase = 'win';
      this.phaseTimer = WIN_DELAY;
      this.emit('win', { x: g.x + g.w / 2, y: g.y + g.h / 2 });
    }
  }

  emit(e, o) {
    this.events.push({ e, x: Math.round((o.x || 0) + (o.w ? o.w / 2 : 0)), y: Math.round((o.y || 0) + (o.h ? o.h / 2 : 0)), id: o.id });
  }

  // ---- network snapshot ---------------------------------------------------------

  snapshot() {
    const lv = this.lv;
    return {
      tick: this.tick,
      phase: this.phase,
      deaths: this.deaths,
      cp: this.checkpoint,
      players: this.players.map(p => [p.id, r1(p.x), r1(p.y), Math.round(p.vx), Math.round(p.vy), p.facing, p.state, p.keys, p.balloon > 0 ? r2(p.balloon / BALLOON_TIME) : 0]),
      links: this.links.map(l => Math.round(l.len)),
      doors: lv.doors.map(d => r2(d.open)),
      buttons: lv.buttons.map(b => b.pressed ? 1 : 0),
      springs: lv.springs.map(s => r2(s.squash)),
      hooks: lv.hooks.map(h => h.used ? 1 : 0),
      movers: lv.movers.map(m => [r1(m.x), r1(m.y)]),
      loads: lv.movers.map(m => m.riders ? [m.load, Math.max(1, Math.min(m.riders, this.players.length))] : 0),
      counts: lv.buttons.map(b => b.count),
      needs: lv.buttons.map(b => this.needOf(b)),
      timers: lv.doors.map(d => d.timer ? r2(d.holdLeft / d.timer) : 0),
      crumbles: lv.crumbles.map(c => c.state === 'gone' ? -1 : c.state === 'shake' ? r2(1 - c.timer / CRUMBLE_DELAY) : 0),
      scissors: lv.scissors.map(sc => sc.deadly ? -1 : r2(sc.open)),
      cutters: lv.scissors.map(sc => sc.path ? [r1(sc.x), r1(sc.y)] : 0),
      needles: lv.needles.map(n => r2(n.out)),
      dye: this.dyeY === null ? null : r1(this.dyeY),
      keys: lv.keys.map(k => (k.holder || k.used ? 0 : [r1(k.x), r1(k.y)])),
      balloons: lv.balloons.map(st => r2(st.ready)),
      keyHeld: lv.keys.map(k => (k.used ? -1 : k.holder || 0)),   // -1 used, else who carries it
      clouds: lv.clouds.map(c => (c.warn ? -1 : 1) * r2(c.solid)),
      winds: lv.winds.map(wz => wz.period ? [r2(wz.on), wz.warn] : 1),
    };
  }
}

function r1(v) { return Math.round(v * 10) / 10; }
function r2(v) { return Math.round(v * 100) / 100; }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
export function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}
