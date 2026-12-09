# 毛線綁一起 (Yarnbound): art & audio contract

An original 2D co-op platformer for 1–8 online players. The players are small, round
**yarn-ball critters** tied together in a chain by **yarn**. They walk, jump, grab onto
surfaces and hooks, swing on the yarn and climb it to help each other through levels.
Everything here (characters, names, art, music, look) must be original.

The game runs in the browser on a `<canvas>`, drawn with the 2D context. No image files,
no external fonts, no network requests, no libraries: everything is drawn in code and all
sound is synthesized with the Web Audio API.

This contract fixes the exact module interfaces. The game engine (written by someone else)
imports these modules and calls these functions only. Files you own:

- `public/art.js` (ES module)
- `public/audio.js` (ES module)
- `public/style.css` (lobby/menu UI styling)

Do not edit any other file.

## World units

- 1 tile = `TILE = 32` px (world pixels). The camera may scale the whole world (`ctx` is
  already transformed: draw in world pixels).
- y grows downward. Positions are top-left corners unless noted.
- Player hitbox: 22 × 26 px. A critter may be drawn a bit bigger than its hitbox
  (up to ~30 × 32), anchored at the hitbox's bottom-centre (feet on the ground).
- `t` is time in seconds (float), for animation.

## `public/art.js`

```js
export const TILE = 32;

// The eight playable critters, in slot order 0..7. Original names (Chinese + English),
// one distinct main colour each, readable on every background theme.
export const CHARACTERS = [
  { id: 0, name: '…', nameEn: '…', color: '#rrggbb', desc: '短短一句中文介紹' },
  // … 8 entries
];

// Level background (parallax), fills the whole view. Called with an identity
// transform (screen pixels), BEFORE the world transform is applied.
// theme: 'yarnroom' | 'garden' | 'rooftop' | 'storm'
export function drawBackground(ctx, viewW, viewH, camX, camY, theme, t) {}

// One static tile, in world pixels. type: 'solid' | 'oneway' | 'spikes'.
// mask: 4-bit neighbour mask of same-type tiles: 1 = up, 2 = right, 4 = down, 8 = left
// (use it for edges, grass tops, rounded corners). spikes point up.
export function drawTile(ctx, type, x, y, mask, theme, t) {}

// A critter. p = {
//   x, y, w, h,          // hitbox, world px (top-left)
//   vx, vy,              // velocity px/s
//   facing,              // 1 right, -1 left
//   state,               // 'idle' | 'run' | 'jump' | 'fall' | 'grab' | 'climb' | 'dead'
//   char,                // 0..7 index into CHARACTERS
//   name,                // player nickname (string) — draw it small above the head
//   isMe,                // true for the local player (e.g. a small marker/arrow)
// }
export function drawPlayer(ctx, p, t) {}

// One yarn link between two neighbouring critters. points: [{x,y}, …] (≥ 2, world px)
// along the yarn. tension 0 (slack) .. 1 (taut, about to pull). colorA / colorB: the two
// critters' colours (the yarn can blend or be twisted from both).
export function drawRope(ctx, points, tension, colorA, colorB, t) {}

// Level objects, world px.
// kind / state:
//   'checkpoint' : {active: bool}            x,y,w,h = 32 × 64 (a knitting-needle flag or similar)
//   'goal'       : {}                        x,y,w,h = zone players must all reach (≥ 64 × 64)
//   'button'     : {pressed: bool, id: 'a'}  x,y,w,h = 32 × 8 pressure plate sitting on the floor
//   'door'       : {open: 0..1, id: 'A'}     x,y,w,h = tall gate (32 × n*32); open=1 means fully open
//   'spring'     : {squash: 0..1}            x,y,w,h = 32 × 16 on the floor
//   'platform'   : {}                        x,y,w,h = moving platform (w multiple of 32, h = 12)
//   'hook'       : {used: bool}              x,y,w,h = 32 × 32, a ring/peg critters can grab in mid-air
export function drawProp(ctx, kind, x, y, w, h, state, theme, t) {}

// Small particle/effect helper the engine calls on events (optional visuals, may be
// a no-op). kind: 'dust' | 'spark' | 'poof' | 'confetti'. Return nothing; keep your
// own particle list and draw it in drawEffects.
export function spawnEffect(kind, x, y) {}
export function drawEffects(ctx, dt, t) {}   // world px, called every frame after props/players

// Title logo for the menu: draws on a separate small canvas (screen px), centred at cx, cy.
export function drawLogo(ctx, cx, cy, scale, t) {}

// A critter portrait for the lobby's character picker (screen px, size × size box).
export function drawPortrait(ctx, char, x, y, size, t) {}
```

`CHARACTERS.length` is the source of truth for character count. Art code must not assume
four characters when clamping indices, cycling colours, or distributing gradients.

Look and feel: soft, cosy, hand-made — felt, wool, buttons, stitches, cardboard. Each theme
has its own palette: `yarnroom` (warm wooden knitting room), `garden` (green, flowers),
`rooftop` (dusk city roofs), `storm` (dark clouds, wind, lightning flashes). Tiles must be
clearly readable as solid vs one-way vs spikes. Performance: everything must draw at 60 fps
with ~2000 tiles on screen at most; cache tile drawings in offscreen canvases keyed by
(type, mask, theme) if they are expensive.

## `public/audio.js`

```js
// Call once from a user gesture (click / key). Creates the AudioContext.
export function initAudio() {}

// Background music, looping, synthesized. Crossfade when switching.
// track: 'menu' | 'yarnroom' | 'garden' | 'rooftop' | 'storm' | 'victory'
export function playMusic(track) {}
export function stopMusic() {}

// One-shot sound effects:
// 'jump' | 'land' | 'grab' | 'release' | 'taut' | 'climb' | 'checkpoint' | 'death' |
// 'respawn' | 'button' | 'door' | 'spring' | 'win' | 'join' | 'leave' | 'click' | 'countdown'
export function sfx(name, opts) {}   // opts optional: { volume: 0..1, pan: -1..1 }

export function setVolume(music, effects) {}  // each 0..1
```

Music: original, cheerful, cosy, loopable (each track ≥ 30 s before it loops), distinct per
theme (e.g. `storm` tenser, `victory` short fanfare that does not loop). Keep the master
volume moderate; sfx must not clip when many fire at once.

## `public/style.css`

Styles the HTML menus around the canvas. The engine's HTML uses these ids/classes:

- `body`, `#app` (full-window container), `#game` (the canvas, fills the window)
- `.screen` (a full-window overlay panel; `.hidden` hides anything)
- `#menu` with `#logo` (canvas 480 × 200), `.card`, `label`, `input`, `button`,
  `button.primary`, `button.secondary`, `.row`, `.error`
- `#lobby` with `#room-code` (big room code), `#player-list` > `li.player` (contains
  `canvas.portrait` 48 × 48, `span.pname`, `span.tag` e.g. 房主/你), `#char-picker` >
  `button.char` (contains `canvas` 64 × 64 and `span`; `.selected`, `.taken`), `#share-hint`
- `#hud` (top bar during play): `#hud-level`, `#hud-deaths`, `#hud-players`,
  `#hud-controls`, `#toast` (centred message, `.show` to display)
- `#pause` overlay with buttons

Use the same cosy hand-made look (felt card, stitched borders, rounded, warm colours). Use
only system fonts (e.g. `"PingFang TC", "Noto Sans TC", system-ui, sans-serif`); UI text is
Traditional Chinese.

---

# Version 2 (replaces the look above; every v1 function stays, same names and arguments)

## New art direction: papercraft (紙雕拼貼)

Redraw everything in a bright **papercraft** style: the world is made of layered cut paper and
card. Bold dark outlines (2–3 px), flat bright colours with one or two paper tones, soft drop
shadows between paper layers, slightly torn/deckled edges, subtle paper-fibre or kraft texture,
visible fold lines and paper fasteners/tape where it fits. Critters become **paper-cut yarn
critters** (all 8 characters, names and main colours kept): flat layered shapes with outlines,
expressive faces. The yarn rope stays thick and woolly so it reads clearly against paper.
UI (`style.css`): paper cards with torn edges, tape strips, bold outlined buttons, same ids/classes.
Must stay original — do not imitate any existing game's look.

## New themes (backgrounds, tiles, music)

`theme` can now also be `'workshop'` (a cutting workshop: cutting mats, rulers, pinned patterns)
and `'dyeworks'` (a dye house: vats, hanging dyed fabric, steam). Every function taking `theme`
must handle all six: `yarnroom`, `garden`, `rooftop`, `workshop`, `dyeworks`, `storm`.
Add music tracks `'workshop'` (busy, rhythmic, snipping percussion) and `'dyeworks'`
(bubbling, mysterious, steady pulse). Add sfx: `'crumble'` (paper tearing), `'scissors'`
(a snip), `'wind'` (short gust), `'dye'` (bubbling plop), `'timer'` (one soft tick).

## New tile type

`drawTile(ctx, 'crumble', x, y, mask, theme, t)` — a fragile paper/cardboard block that will
tear when stood on. It is drawn into the static tile cache like other tiles (intact look).
The engine draws its live state with `drawProp('crumble', …)` on top while it shakes/falls.

## New props: `drawProp(ctx, kind, x, y, w, h, state, theme, t)`

- `'crumble'` : `{ shake: 0..1, gone: bool }` 32 × 32. `shake` > 0 = about to fall (wobble,
  cracks growing). `gone` = fallen (draw nothing, or faint dotted outline where it will return).
  When neither, draw nothing (the cached tile shows it).
- `'button'` now also gets `{ need: n, count: k }`: a weight plate that needs `n` critters
  standing on it (n ≥ 2 → draw it wider/heavier and show `k/n`, e.g. dots filling up).
- `'door'` now also gets `{ timer: 0..1 }`: a timed gate counting down (1 = just opened, 0 = closing);
  show it (a shrinking ring or clock). `timer` is 0 for ordinary gates.
- `'scissors'` : `{ open: 0..1, deadly: bool }` 64 × 64 box: a big pair of scissors snapping
  open and shut; `deadly` while the blades are closed. Make the danger obvious.
- `'wind'` : `{ fx, fy }` x,y,w,h = the wind zone (multiple tiles). Animated streaks/paper
  scraps blowing in the direction (fx, fy) (px/s², sign = direction, size = strength).
  Keep it translucent so platforms stay readable.

## New function

```js
// Rising dye: a liquid surface at world y = surfaceY that fills everything below it, across
// the whole level width worldW. Called after tiles and before players. Translucent coloured
// liquid with a wavy animated top edge, bubbles. (World px; ctx already transformed.)
export function drawDye(ctx, surfaceY, worldW, worldH, theme, t) {}
```

---

# Version 3 (adds to v2; every existing function keeps its name and arguments)

## New tile types for `drawTile(ctx, type, x, y, mask, theme, t)` (cached like other tiles)

- `'slick'` — a glossy, coated card wall that critters **cannot grab**. Same collision as solid, so
  it must read as "solid, but slippery": shiny highlight streaks, a smooth lacquered look, a cooler
  tint than the theme's normal solid. Players must tell it apart from `'solid'` at a glance.
- `'belt'` — a conveyor belt block (a ribbon/fabric belt on rollers). Its moving surface is drawn
  live by `drawProp('belt', …)` on top; the cached tile is the body (rollers, frame).

## New / extended props: `drawProp(ctx, kind, x, y, w, h, state, theme, t)`

- `'belt'`: `{ dir: -1 | 1, speed }` x,y,w,h = one horizontal run of belt tiles (w = n × 32, h = 32).
  Animate the top surface moving in direction `dir` at `speed` px/s (chevrons/stitches sliding along).
- `'needles'`: `{ out: 0..1 }` 32 × 32 cell: a row of big sewing needles/pins that pop up from the
  floor (bottom of the cell). `out` 0 = hidden (show a slot/holes with a small warning mark),
  1 = fully out and deadly (≥ 0.6 deadly). Make "about to come out" readable.
- `'button'` and `'door'` now also get `{ label: '1', color: '#rrggbb', invert: bool }`. Draw the
  **label** (not `id`) on both, and use **color** clearly on both (plate face / door badge & frame
  stripe) so players can match a plate to the door it opens. A plate may control several doors:
  then `label` is like `'1·2'`. `invert` on a door = it is open by default and a plate SHUTS it
  (show a small crossed/"no" mark next to the label). `label` may be `'↑'` for a plate that runs a lift.
- `'platform'` may now get `{ lift: true, color, active: bool }`: a lift that moves only while its
  plate is held. Show the color and an indicator (lit when `active`).
- `'scissors'` unchanged, but may now move (the engine just passes new x,y each frame).

## New sfx

`'needles'` (a quick metallic shing), `'belt'` (not needed, may be a no-op), `'lift'` (soft whirr).

## v4

All existing function signatures and behaviour remain compatible. Art and audio functions continue
to be fail-soft and must never throw.

### Player additions

`drawPlayer(ctx, p, t)` accepts `p.state === 'downed'`. A downed critter is a greyed, bottom-aligned
papercraft pancake at roughly 35–40% of its normal height and about 1.3 times its normal width, with
knocked-out eyes and circling stars. The optional boolean `p.hasKey` draws a small golden key bobbing
just above the body; the engine handles the player name tag.

### Prop additions

The `drawProp(ctx, kind, x, y, w, h, state, theme, t)` signature is unchanged and adds:

- `'key'`: `{}` with `w = h = 32`. A bobbing, sparkling golden key with a small yarn tag.
- `'lock'`: `{ open: 0..1 }` with `w = 32`, `h = n × 32`. A sturdy locked door with a prominent
  padlock/keyhole emblem, visually distinct from the button-controlled `'door'`; it slides upward
  and fades as `open` approaches 1.
- `'cloud'`: `{ solid: 0..1, warn: 0..1 }` with `w = h = 32`, one prop per tile. A soft papercraft
  cloud platform that fades and shrinks toward a faint dashed outline at `solid = 0`; `warn > 0`
  adds a pre-vanish wobble and flicker.
- `'wind'` additionally accepts `{ on: 0..1, warn: 0..1 }`. `on` defaults to 1 and preserves the
  existing full wind-zone rendering. Near 0 it leaves only a faint directional hint; `warn > 0`
  draws a few short pre-start streaks. Existing `fx` and `fy` direction/strength values are unchanged.

### Sound additions

`sfx(name, opts)` adds `'key'` (bright pickup chime), `'unlock'` (clunk plus chime), `'down'`
(soft comic flop/squish), `'revive'` (rising sparkle pop), and `'gust'` (whoosh).

## v5

All existing signatures and fail-soft behaviour remain compatible.

- `drawProp(ctx, 'balloonStand', x, y, w, h, state, theme, t)` draws a floor pump/stand and a
  tied pastel balloon. `w` and `h` fall back to 32 px through `drawProp`; `state.ready` is clamped
  to `0..1`: `0` shows only the stand, values between inflate and raise the balloon, and `1` shows
  the full balloon bobbing up to roughly 40 px above the cell.
- `drawPlayer(ctx, p, t)` accepts optional `p.balloon`. Any truthy non-number draws a full balloon;
  a number is clamped to `0..1` and treated as remaining lifetime. Below `0.25` the balloon flashes
  and wobbles. Its string stays tied to the critter head in every movement state and coexists with
  `p.hasKey`.
- Button state adds optional `state.mount`: `'floor'` (default and the existing pressure-plate
  appearance), `'left'`, `'right'`, or `'ceiling'`. Wall mounts use the named cell edge and move
  inward when pressed (a left mount moves right, a right mount moves left); a ceiling mount moves
  upward. `pressed`, `label`/`id`, `color`, `need`, and `count` keep their existing meanings, with
  an upright badge and progress readout on non-floor mounts.
- `drawTile(ctx, 'spikesDown', x, y, mask, theme, t)` draws cached ceiling spikes pointing down
  and occupying approximately the top 18–20 px of the cell.
- `sfx(name, opts)` adds `'balloon'` (inflating/grab squeak) and `'pop'` (balloon burst). It also
  accepts `'press'`, which deliberately reuses the existing soft mechanical `'button'` click.
