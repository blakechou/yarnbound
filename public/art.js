export const TILE = 32;

export const CHARACTERS = Object.freeze([
  Object.freeze({ id: 0, name: '緋線', nameEn: 'Fizzloop', color: '#e85d75', desc: '勇敢又愛笑的莓紅小線團' }),
  Object.freeze({ id: 1, name: '青絨', nameEn: 'Mosswhirl', color: '#2aa69a', desc: '安靜可靠的湖綠探路家' }),
  Object.freeze({ id: 2, name: '蜜結', nameEn: 'Honeyknot', color: '#e2a72e', desc: '總有好點子的金黃開心果' }),
  Object.freeze({ id: 3, name: '暮團', nameEn: 'Dusktuft', color: '#856bd2', desc: '溫柔細心的紫夜守望者' }),
]);

const THEMES = Object.freeze({
  yarnroom: { sky: '#f7dfb6', far: '#d79a63', mid: '#ad684f', tile: '#9b6048', edge: '#613e38', top: '#e6ba78', accent: '#fff0ca' },
  garden: { sky: '#bfe3d0', far: '#83bd8b', mid: '#4f916c', tile: '#765541', edge: '#47392f', top: '#76b85b', accent: '#f5dc77' },
  rooftop: { sky: '#514f78', far: '#383c63', mid: '#292f50', tile: '#65596a', edge: '#353247', top: '#d18b78', accent: '#ffd28b' },
  storm: { sky: '#293849', far: '#26313e', mid: '#1c2734', tile: '#4d5862', edge: '#202a33', top: '#8da0a4', accent: '#bfe6e8' },
});

const tileCache = new Map();
const particles = [];
const TAU = Math.PI * 2;

function finite(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(max, finite(value, min)));
}

function themeOf(theme) {
  return Object.prototype.hasOwnProperty.call(THEMES, theme) ? theme : 'yarnroom';
}

function contextOK(ctx) {
  return !!ctx && typeof ctx.save === 'function' && typeof ctx.restore === 'function';
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(Math.abs(finite(r)), Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, rr);
    return;
  }
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function hexRgb(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!match) return [128, 128, 128];
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mixColor(a, b, amount = 0.5) {
  const aa = hexRgb(a);
  const bb = hexRgb(b);
  const m = clamp(amount);
  return `rgb(${Math.round(aa[0] + (bb[0] - aa[0]) * m)},${Math.round(aa[1] + (bb[1] - aa[1]) * m)},${Math.round(aa[2] + (bb[2] - aa[2]) * m)})`;
}

function withState(ctx, draw) {
  if (!contextOK(ctx)) return;
  ctx.save();
  try { draw(); } catch (_) { /* Rendering is deliberately fail-soft. */ }
  finally { try { ctx.restore(); } catch (_) { /* no-op */ } }
}

function makeCanvas(w, h) {
  try {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    if (typeof document !== 'undefined' && document.createElement) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      return canvas;
    }
  } catch (_) { /* Cache is an optional optimization. */ }
  return null;
}

function seeded(index) {
  const x = Math.sin(index * 91.731 + 17.13) * 43758.5453;
  return x - Math.floor(x);
}

export function drawBackground(ctx, viewW, viewH, camX, camY, theme, t) {
  try {
    if (!contextOK(ctx)) return;
    const w = Math.max(1, finite(viewW, 1));
    const h = Math.max(1, finite(viewH, 1));
    const cx = finite(camX);
    const cy = finite(camY);
    const time = finite(t);
    const key = themeOf(theme);
    const p = THEMES[key];
    withState(ctx, () => {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, p.sky);
      sky.addColorStop(1, mixColor(p.sky, p.mid, 0.56));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      if (key === 'yarnroom') drawYarnroomBackground(ctx, w, h, cx, cy, time, p);
      else if (key === 'garden') drawGardenBackground(ctx, w, h, cx, cy, time, p);
      else if (key === 'rooftop') drawRooftopBackground(ctx, w, h, cx, cy, time, p);
      else drawStormBackground(ctx, w, h, cx, cy, time, p);

      const vignette = ctx.createRadialGradient(w * 0.5, h * 0.42, h * 0.1, w * 0.5, h * 0.45, Math.max(w, h) * 0.78);
      vignette.addColorStop(0, 'rgba(255,255,255,0)');
      vignette.addColorStop(1, 'rgba(25,20,32,.22)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
    });
  } catch (_) { /* no-op */ }
}

function drawYarnroomBackground(ctx, w, h, camX, camY, t, p) {
  const plank = 92;
  ctx.fillStyle = p.far;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);
  ctx.globalAlpha = 0.24;
  ctx.strokeStyle = '#6d493b';
  ctx.lineWidth = 3;
  const shift = -((camX * 0.08) % plank + plank) % plank;
  for (let x = shift - plank; x < w + plank; x += plank) {
    ctx.beginPath(); ctx.moveTo(x, h * 0.58); ctx.lineTo(x, h); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const shelfY = h * 0.29 - camY * 0.025;
  ctx.fillStyle = '#714b3d';
  roundRect(ctx, 0, shelfY, w, 13, 5); ctx.fill();
  for (let i = -1; i < Math.ceil(w / 170) + 1; i += 1) {
    const x = i * 170 - ((camX * 0.13) % 170);
    const color = CHARACTERS[(i + 8) % 4].color;
    ctx.fillStyle = mixColor(color, '#ffffff', 0.25);
    ctx.beginPath(); ctx.arc(x + 48, shelfY - 21, 20, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(70,45,52,.38)'; ctx.lineWidth = 1.5;
    for (let j = -2; j <= 2; j += 1) {
      ctx.beginPath(); ctx.arc(x + 48, shelfY - 21, 15 - Math.abs(j), j * 0.36, Math.PI + j * 0.36); ctx.stroke();
    }
    ctx.strokeStyle = '#d9c5a1'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 102, shelfY - 53); ctx.lineTo(x + 125, shelfY - 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 124, shelfY - 54); ctx.lineTo(x + 105, shelfY - 8); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,235,178,.12)';
  const lampX = w * 0.76 - camX * 0.035;
  ctx.beginPath(); ctx.ellipse(lampX, 0, 105 + Math.sin(t) * 2, h * 0.67, 0, 0, Math.PI); ctx.fill();
}

function drawGardenBackground(ctx, w, h, camX, camY, t, p) {
  ctx.fillStyle = 'rgba(255,246,190,.8)';
  ctx.beginPath(); ctx.arc(w * 0.78 - camX * 0.018, h * 0.2 - camY * 0.015, 43, 0, TAU); ctx.fill();
  const hill = (baseY, color, parallax, amp, step) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w + step; x += step) {
      const wx = x + camX * parallax;
      const y = baseY + Math.sin(wx * 0.004) * amp + Math.sin(wx * 0.009 + 1.6) * amp * 0.35 - camY * parallax;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  };
  hill(h * 0.48, p.far, 0.05, 36, 28);
  hill(h * 0.64, p.mid, 0.11, 49, 24);
  for (let i = -1; i < Math.ceil(w / 105) + 2; i += 1) {
    const x = i * 105 - ((camX * 0.19) % 105);
    const y = h * 0.69 - camY * 0.03 + Math.sin(i * 2.3) * 18;
    ctx.strokeStyle = '#376c50'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, h); ctx.quadraticCurveTo(x + Math.sin(t + i) * 4, y + 18, x + 4, y); ctx.stroke();
    ctx.fillStyle = i % 2 ? '#f6c8d1' : p.accent;
    for (let petal = 0; petal < 5; petal += 1) {
      const a = petal * TAU / 5 + t * 0.04;
      ctx.beginPath(); ctx.ellipse(x + 4 + Math.cos(a) * 7, y + Math.sin(a) * 7, 5, 3, a, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#9b6737'; ctx.beginPath(); ctx.arc(x + 4, y, 3, 0, TAU); ctx.fill();
  }
}

function drawRooftopBackground(ctx, w, h, camX, camY, t, p) {
  ctx.fillStyle = 'rgba(255,220,165,.86)';
  ctx.beginPath(); ctx.arc(w * 0.73 - camX * 0.02, h * 0.21 - camY * 0.01, 31, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,247,216,.55)';
  for (let i = 0; i < 34; i += 1) {
    const x = (seeded(i) * w - camX * 0.015 + w) % w;
    const y = seeded(i + 40) * h * 0.48;
    const r = 0.7 + seeded(i + 90) * 1.4;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  const layers = [
    { y: .49, c: p.far, q: .055, s: 95 },
    { y: .62, c: p.mid, q: .13, s: 78 },
  ];
  for (const layer of layers) {
    ctx.fillStyle = layer.c;
    const offset = -((camX * layer.q) % layer.s + layer.s) % layer.s;
    for (let i = -1; i < Math.ceil(w / layer.s) + 2; i += 1) {
      const x = i * layer.s + offset;
      const bh = 50 + seeded(i + layer.s) * 105;
      const bw = layer.s - 6;
      ctx.fillRect(x, h * layer.y - bh - camY * layer.q * .2, bw, h);
      ctx.fillStyle = 'rgba(255,207,120,.36)';
      for (let wy = 0; wy < Math.floor(bh / 25); wy += 1) {
        for (let wx = 0; wx < 3; wx += 1) if ((wx + wy + i) % 3) ctx.fillRect(x + 12 + wx * 19, h * layer.y - bh + 13 + wy * 24, 6, 8);
      }
      ctx.fillStyle = layer.c;
    }
  }
  ctx.strokeStyle = 'rgba(25,27,48,.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, h * .47); ctx.bezierCurveTo(w * .25, h * .51 + Math.sin(t * .4) * 2, w * .7, h * .42, w, h * .48); ctx.stroke();
}

function drawStormBackground(ctx, w, h, camX, camY, t, p) {
  const flash = Math.max(0, Math.sin(t * 0.67 + 2.4) - 0.985) * 28;
  if (flash > 0) { ctx.fillStyle = `rgba(220,244,255,${Math.min(.6, flash)})`; ctx.fillRect(0, 0, w, h); }
  for (let layer = 0; layer < 3; layer += 1) {
    ctx.fillStyle = layer === 0 ? 'rgba(65,82,96,.78)' : layer === 1 ? 'rgba(49,65,79,.8)' : 'rgba(34,47,61,.9)';
    const speed = 10 + layer * 7;
    for (let i = -2; i < Math.ceil(w / 150) + 3; i += 1) {
      const x = ((i * 150 - camX * (.03 + layer * .025) + t * speed) % (w + 300)) - 150;
      const y = h * (.18 + layer * .14) - camY * .015 + Math.sin(i * 1.7) * 16;
      ctx.beginPath();
      ctx.arc(x, y, 48, 0, TAU); ctx.arc(x + 49, y + 9, 59, 0, TAU); ctx.arc(x + 105, y - 2, 44, 0, TAU); ctx.fill();
    }
  }
  ctx.fillStyle = p.mid;
  ctx.beginPath(); ctx.moveTo(0, h);
  for (let x = 0; x <= w + 35; x += 35) ctx.lineTo(x, h * .68 + Math.sin((x + camX * .1) * .013) * 35 - camY * .02);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(184,220,231,.34)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < Math.ceil(w / 28) + 2; i += 1) {
    const x = (i * 31 + t * 190 - camX * .08) % (w + 70) - 35;
    const y = (seeded(i) * h + t * 310) % (h + 100) - 50;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 12, y + 25); ctx.stroke();
  }
}

function renderTileCanvas(type, mask, theme) {
  const canvas = makeCanvas(TILE, TILE);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paintTile(ctx, type, 0, 0, mask, theme);
  return canvas;
}

function paintTile(ctx, type, x, y, mask, theme) {
  const p = THEMES[theme];
  const up = (mask & 1) !== 0;
  const right = (mask & 2) !== 0;
  const down = (mask & 4) !== 0;
  const left = (mask & 8) !== 0;
  if (type === 'spikes') {
    ctx.fillStyle = mixColor(p.edge, '#111827', .18);
    ctx.fillRect(x, y + 26, TILE, 6);
    for (let i = 0; i < 4; i += 1) {
      const sx = x + i * 8;
      const grad = ctx.createLinearGradient(sx, y + 4, sx + 8, y + 28);
      grad.addColorStop(0, p.accent); grad.addColorStop(.48, '#d4c4b3'); grad.addColorStop(1, p.edge);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(sx, y + 27); ctx.lineTo(sx + 5, y + 3 + (i % 2)); ctx.lineTo(sx + 9, y + 27); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(43,35,45,.45)'; ctx.lineWidth = 1; ctx.stroke();
    }
    return;
  }
  if (type === 'oneway') {
    ctx.fillStyle = p.edge; roundRect(ctx, x, y + 8, TILE, 10, 4); ctx.fill();
    ctx.fillStyle = p.top; roundRect(ctx, x, y + 5, TILE, 7, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 4, y + 8); ctx.lineTo(x + 28, y + 8); ctx.stroke(); ctx.setLineDash([]);
    return;
  }
  ctx.fillStyle = p.tile;
  ctx.fillRect(x, y, TILE, TILE);
  const shade = ctx.createLinearGradient(x, y, x + TILE, y + TILE);
  shade.addColorStop(0, 'rgba(255,255,255,.14)'); shade.addColorStop(1, 'rgba(25,20,31,.22)');
  ctx.fillStyle = shade; ctx.fillRect(x, y, TILE, TILE);
  ctx.strokeStyle = 'rgba(255,245,218,.16)'; ctx.lineWidth = 1;
  for (let i = 0; i < 4; i += 1) {
    const yy = y + 7 + i * 7;
    ctx.beginPath(); ctx.moveTo(x + 3, yy); ctx.bezierCurveTo(x + 11, yy - 2, x + 21, yy + 2, x + 29, yy); ctx.stroke();
  }
  ctx.fillStyle = p.edge;
  if (!up) ctx.fillRect(x, y, TILE, 3);
  if (!right) ctx.fillRect(x + TILE - 3, y, 3, TILE);
  if (!down) ctx.fillRect(x, y + TILE - 3, TILE, 3);
  if (!left) ctx.fillRect(x, y, 3, TILE);
  if (!up) {
    ctx.fillStyle = p.top;
    ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x + TILE, y + 4); ctx.lineTo(x + TILE, y + 9);
    for (let xx = x + TILE; xx >= x; xx -= 6) ctx.lineTo(xx, y + 7 + ((xx / 6) % 2) * 2);
    ctx.lineTo(x, y + 9); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(43,30,34,.45)'; ctx.lineWidth = 1.2;
  if (!up && !left) { ctx.beginPath(); ctx.arc(x + 6, y + 7, 5, Math.PI, Math.PI * 1.5); ctx.stroke(); }
  if (!up && !right) { ctx.beginPath(); ctx.arc(x + 26, y + 7, 5, Math.PI * 1.5, TAU); ctx.stroke(); }
}

export function drawTile(ctx, type, x, y, mask, theme, t) {
  try {
    if (!contextOK(ctx)) return;
    const safeType = ['solid', 'oneway', 'spikes'].includes(type) ? type : 'solid';
    const safeTheme = themeOf(theme);
    const safeMask = Math.max(0, Math.min(15, Math.floor(finite(mask)))) | 0;
    const xx = finite(x); const yy = finite(y);
    const key = `${safeType}|${safeMask}|${safeTheme}`;
    let cached = tileCache.get(key);
    if (cached === undefined) {
      cached = renderTileCanvas(safeType, safeMask, safeTheme);
      tileCache.set(key, cached || null);
    }
    if (cached && typeof ctx.drawImage === 'function') ctx.drawImage(cached, xx, yy);
    else withState(ctx, () => paintTile(ctx, safeType, xx, yy, safeMask, safeTheme));
  } catch (_) { /* no-op */ }
}

function drawYarnBody(ctx, color, charIndex) {
  const dark = mixColor(color, '#31273a', .34);
  const light = mixColor(color, '#ffffff', .4);
  const body = ctx.createRadialGradient(-6, -9, 2, 0, 0, 18);
  body.addColorStop(0, light); body.addColorStop(.52, color); body.addColorStop(1, dark);
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, 15, 14.5, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, 14.5, 14, 0, 0, TAU); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1.35;
  for (let i = -3; i <= 3; i += 1) {
    ctx.beginPath(); ctx.ellipse(i * 4, 0, 9, 17, i * .21 + charIndex * .08, 0, TAU); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(42,30,45,.18)';
  for (let i = -2; i <= 2; i += 1) {
    ctx.beginPath(); ctx.moveTo(-15, i * 5); ctx.bezierCurveTo(-5, i * 5 - 5, 5, i * 5 + 5, 15, i * 5); ctx.stroke();
  }
  ctx.restore();
}

function drawAccessory(ctx, charIndex, color) {
  if (charIndex === 0) {
    ctx.fillStyle = '#5b9e68'; ctx.beginPath(); ctx.ellipse(2, -15, 5, 2.7, -.55, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#3f6e4a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-1, -13); ctx.lineTo(4, -18); ctx.stroke();
  } else if (charIndex === 1) {
    ctx.fillStyle = '#f0d79e';
    ctx.beginPath(); ctx.ellipse(-10, -11, 4, 7, -.55, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(10, -11, 4, 7, .55, 0, TAU); ctx.fill();
    ctx.strokeStyle = mixColor(color, '#1e413e', .5); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-12, -9); ctx.lineTo(-7, -14); ctx.moveTo(12, -9); ctx.lineTo(7, -14); ctx.stroke();
  } else if (charIndex === 2) {
    ctx.fillStyle = '#f7e4ad'; ctx.beginPath(); ctx.arc(0, -14, 5.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#a66f25'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, -14, 5.4, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#a66f25'; for (const dx of [-2, 2]) for (const dy of [-16, -12]) { ctx.beginPath(); ctx.arc(dx, dy, .75, 0, TAU); ctx.fill(); }
  } else {
    ctx.fillStyle = '#f2d675'; ctx.beginPath();
    for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + i * Math.PI / 5; const r = i % 2 ? 2.4 : 5.4; ctx.lineTo(Math.cos(a) * r - 8, Math.sin(a) * r - 10); }
    ctx.closePath(); ctx.fill();
  }
}

function drawFace(ctx, state, facing, speed, t, charIndex) {
  const dead = state === 'dead';
  const effort = state === 'grab' || state === 'climb';
  const blink = !dead && Math.sin(t * 1.73 + charIndex * 1.8) > .985;
  const eyeY = effort ? -1 : -2;
  ctx.strokeStyle = '#352d3b'; ctx.fillStyle = '#352d3b'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  if (dead) {
    for (const ex of [-5, 5]) { ctx.beginPath(); ctx.moveTo(ex - 2, eyeY - 2); ctx.lineTo(ex + 2, eyeY + 2); ctx.moveTo(ex + 2, eyeY - 2); ctx.lineTo(ex - 2, eyeY + 2); ctx.stroke(); }
  } else if (blink) {
    for (const ex of [-5, 5]) { ctx.beginPath(); ctx.moveTo(ex - 2, eyeY); ctx.quadraticCurveTo(ex, eyeY + 1.5, ex + 2, eyeY); ctx.stroke(); }
  } else {
    const look = clamp(speed / 250, 0, 1) * facing * 1.2;
    for (const ex of [-5, 5]) { ctx.beginPath(); ctx.ellipse(ex + look, eyeY, effort ? 1.2 : 1.6, effort ? 2.3 : 2.7, 0, 0, TAU); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(-4.7 + look, eyeY - .9, .55, 0, TAU); ctx.arc(5.3 + look, eyeY - .9, .55, 0, TAU); ctx.fill();
  }
  ctx.strokeStyle = '#352d3b';
  if (dead) { ctx.beginPath(); ctx.moveTo(-3, 6); ctx.lineTo(3, 6); ctx.stroke(); }
  else if (state === 'fall') { ctx.beginPath(); ctx.arc(0, 5, 2.1, 0, TAU); ctx.stroke(); }
  else if (effort) { ctx.beginPath(); ctx.arc(0, 7, 3, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(0, 3, 4, .2, Math.PI - .2); ctx.stroke(); }
  if (charIndex === 0 && !dead) { ctx.fillStyle = 'rgba(255,193,176,.58)'; ctx.beginPath(); ctx.ellipse(-9, 4, 2.4, 1.4, 0, 0, TAU); ctx.ellipse(9, 4, 2.4, 1.4, 0, 0, TAU); ctx.fill(); }
  if (charIndex === 1) { ctx.fillStyle = '#315a54'; ctx.beginPath(); ctx.arc(-9, 2, .75, 0, TAU); ctx.arc(9, 2, .75, 0, TAU); ctx.fill(); }
}

export function drawPlayer(ctx, p, t) {
  try {
    if (!contextOK(ctx) || !p || typeof p !== 'object') return;
    const x = finite(p.x); const y = finite(p.y); const w = Math.max(1, finite(p.w, 22)); const h = Math.max(1, finite(p.h, 26));
    const vx = finite(p.vx); const vy = finite(p.vy); const facing = p.facing === -1 ? -1 : 1;
    const state = ['idle', 'run', 'jump', 'fall', 'grab', 'climb', 'dead'].includes(p.state) ? p.state : 'idle';
    const charIndex = Math.max(0, Math.min(3, Math.floor(finite(p.char)))) | 0;
    const character = CHARACTERS[charIndex]; const time = finite(t); const speed = Math.abs(vx);
    let bob = state === 'idle' ? Math.sin(time * 3.1 + charIndex) * 1.35 : 0;
    let sx = 1; let sy = 1; let rotation = 0;
    if (state === 'run') { const step = Math.sin(time * 12 + charIndex); sx = 1 + step * .07; sy = 1 - step * .08; bob = Math.abs(Math.cos(time * 12)) * -1.2; rotation = step * .05 * facing; }
    if (state === 'jump') { sx = .91; sy = 1.13; rotation = clamp(vx / 400, -.12, .12); bob = -1; }
    if (state === 'fall') { sx = 1.1; sy = .92; rotation = clamp(vx / 350, -.14, .14); }
    if (state === 'grab') { sx = 1.08; sy = .94; rotation = Math.sin(time * 6) * .025; }
    if (state === 'climb') { bob = Math.sin(time * 9) * 1.1; sx = 1 - Math.sin(time * 9) * .035; sy = 1 + Math.sin(time * 9) * .04; }
    if (state === 'dead') { sy = .66; sx = 1.22; bob = 4; rotation = .08; }
    const cx = x + w / 2; const base = y + h;
    withState(ctx, () => {
      if (p.isMe) {
        ctx.fillStyle = '#fff4b5'; ctx.strokeStyle = 'rgba(64,48,55,.6)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx, base - 38 + bob + Math.sin(time * 5) * 1.5); ctx.lineTo(cx - 4, base - 44 + bob + Math.sin(time * 5) * 1.5); ctx.lineTo(cx + 4, base - 44 + bob + Math.sin(time * 5) * 1.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      const name = typeof p.name === 'string' ? p.name.trim().slice(0, 18) : '';
      if (name) {
        ctx.font = '600 9px "PingFang TC", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(35,29,42,.72)'; ctx.strokeText(name, cx, base - 31 + bob);
        ctx.fillStyle = '#fffaf0'; ctx.fillText(name, cx, base - 31 + bob);
      }
      ctx.translate(cx, base - 14 + bob); ctx.rotate(rotation); ctx.scale(sx, sy);
      ctx.fillStyle = 'rgba(38,28,40,.22)'; ctx.beginPath(); ctx.ellipse(0, 15 / sy, 11, 2.5, 0, 0, TAU); ctx.fill();
      if (state === 'grab' || state === 'climb') {
        ctx.strokeStyle = mixColor(character.color, '#332a3a', .4); ctx.lineWidth = 4; ctx.lineCap = 'round';
        const handY = state === 'grab' ? -9 : -11;
        ctx.beginPath(); ctx.moveTo(-10, -4); ctx.lineTo(-14, handY + Math.sin(time * 8) * 2); ctx.moveTo(10, -4); ctx.lineTo(14, handY - Math.sin(time * 8) * 2); ctx.stroke();
      }
      drawYarnBody(ctx, character.color, charIndex);
      drawAccessory(ctx, charIndex, character.color);
      drawFace(ctx, state, facing, speed, time, charIndex);
      const footPhase = state === 'run' ? Math.sin(time * 12) * 3 : state === 'climb' ? Math.sin(time * 9) * 2 : 0;
      ctx.fillStyle = mixColor(character.color, '#332a3a', .3);
      ctx.beginPath(); ctx.ellipse(-7 + footPhase, 13, 5, 2.6, -.1, 0, TAU); ctx.ellipse(7 - footPhase, 13, 5, 2.6, .1, 0, TAU); ctx.fill();
    });
  } catch (_) { /* no-op */ }
}

export function drawRope(ctx, points, tension, colorA, colorB, t) {
  try {
    if (!contextOK(ctx) || !Array.isArray(points) || points.length < 2) return;
    const clean = points.map((point) => ({ x: finite(point && point.x), y: finite(point && point.y) }));
    const taut = clamp(tension); const time = finite(t); const first = clean[0]; const last = clean[clean.length - 1];
    const shaped = clean.map((point, i) => {
      const q = i / (clean.length - 1);
      const lineX = first.x + (last.x - first.x) * q;
      const lineY = first.y + (last.y - first.y) * q;
      const slackWave = Math.sin(q * Math.PI) * Math.sin(time * 3.2 + q * 8) * 3.5 * (1 - taut);
      return { x: point.x * (1 - taut * .52) + lineX * taut * .52, y: point.y * (1 - taut * .52) + lineY * taut * .52 + slackWave };
    });
    const path = () => {
      ctx.beginPath(); ctx.moveTo(shaped[0].x, shaped[0].y);
      for (let i = 1; i < shaped.length - 1; i += 1) {
        const mx = (shaped[i].x + shaped[i + 1].x) / 2; const my = (shaped[i].y + shaped[i + 1].y) / 2;
        ctx.quadraticCurveTo(shaped[i].x, shaped[i].y, mx, my);
      }
      ctx.lineTo(last.x, last.y);
    };
    withState(ctx, () => {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(31,24,36,.3)'; ctx.lineWidth = 6.5 - taut * 1.2; path(); ctx.stroke();
      const gradient = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
      gradient.addColorStop(0, colorA || CHARACTERS[0].color); gradient.addColorStop(.5, mixColor(colorA, colorB, .5)); gradient.addColorStop(1, colorB || CHARACTERS[1].color);
      ctx.strokeStyle = gradient; ctx.lineWidth = 4.4 - taut * .7; path(); ctx.stroke();
      ctx.setLineDash([4.5, 4.5]); ctx.lineDashOffset = -time * (taut > .7 ? 15 : 7);
      ctx.strokeStyle = mixColor(colorB || '#ffffff', '#ffffff', .35); ctx.lineWidth = 1.7; path(); ctx.stroke();
      ctx.lineDashOffset += 4.5; ctx.strokeStyle = mixColor(colorA || '#ffffff', '#3a2f42', .17); ctx.lineWidth = 1.2; path(); ctx.stroke();
      if (taut > .78) { ctx.setLineDash([]); ctx.globalAlpha = (taut - .78) * 1.5; ctx.strokeStyle = '#fff4ba'; ctx.lineWidth = 1; path(); ctx.stroke(); }
    });
  } catch (_) { /* no-op */ }
}

export function drawProp(ctx, kind, x, y, w, h, state, theme, t) {
  try {
    if (!contextOK(ctx)) return;
    const xx = finite(x); const yy = finite(y); const ww = Math.max(1, finite(w, 32)); const hh = Math.max(1, finite(h, 32));
    const s = state && typeof state === 'object' ? state : {}; const p = THEMES[themeOf(theme)]; const time = finite(t);
    withState(ctx, () => {
      if (kind === 'checkpoint') drawCheckpoint(ctx, xx, yy, ww, hh, !!s.active, time);
      else if (kind === 'goal') drawGoal(ctx, xx, yy, ww, hh, time);
      else if (kind === 'button') drawButton(ctx, xx, yy, ww, hh, !!s.pressed, s.id);
      else if (kind === 'door') drawDoor(ctx, xx, yy, ww, hh, clamp(s.open), s.id, p);
      else if (kind === 'spring') drawSpring(ctx, xx, yy, ww, hh, clamp(s.squash), time);
      else if (kind === 'platform') drawPlatform(ctx, xx, yy, ww, hh, p);
      else if (kind === 'hook') drawHook(ctx, xx, yy, ww, hh, !!s.used, time);
      else drawPlatform(ctx, xx, yy, ww, Math.min(hh, 12), p);
    });
  } catch (_) { /* no-op */ }
}

function drawCheckpoint(ctx, x, y, w, h, active, t) {
  ctx.strokeStyle = '#d7c59d'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x + 8, y + h); ctx.lineTo(x + 12, y + 4); ctx.stroke();
  ctx.strokeStyle = '#8b6b55'; ctx.lineWidth = 1.2; ctx.stroke();
  const wave = Math.sin(t * 4) * (active ? 2 : .6);
  ctx.fillStyle = active ? '#f6c75f' : '#a99b91'; ctx.beginPath(); ctx.moveTo(x + 13, y + 9); ctx.quadraticCurveTo(x + w - 2, y + 8 + wave, x + w - 3, y + 25); ctx.quadraticCurveTo(x + 21, y + 20 - wave, x + 13, y + 26); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(75,54,52,.45)'; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
  if (active) { ctx.fillStyle = 'rgba(255,229,125,.3)'; ctx.beginPath(); ctx.arc(x + 13, y + 13, 14 + Math.sin(t * 5), 0, TAU); ctx.fill(); }
}

function drawGoal(ctx, x, y, w, h, t) {
  ctx.fillStyle = 'rgba(255,225,139,.15)'; roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = '#f2cf70'; ctx.lineWidth = 4; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -t * 9; roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 12); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#fff0ae'; ctx.font = `700 ${Math.max(13, Math.min(24, h * .28))}px "PingFang TC", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('集合', x + w / 2, y + h / 2);
  for (let i = 0; i < 3; i += 1) { const a = t * .8 + i * TAU / 3; ctx.beginPath(); ctx.arc(x + w / 2 + Math.cos(a) * w * .34, y + h / 2 + Math.sin(a) * h * .34, 2.4, 0, TAU); ctx.fill(); }
}

function drawButton(ctx, x, y, w, h, pressed, id) {
  const lift = pressed ? Math.min(3, h * .45) : 0;
  ctx.fillStyle = '#544452'; roundRect(ctx, x, y + h - 4, w, 4, 2); ctx.fill();
  ctx.fillStyle = pressed ? '#73b78a' : '#e07b68'; roundRect(ctx, x + 2, y + lift, w - 4, Math.max(3, h - lift), 3); ctx.fill();
  ctx.fillStyle = '#fff6dc'; ctx.font = '700 7px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(id || '').slice(0, 2), x + w / 2, y + lift + (h - lift) / 2);
}

function drawDoor(ctx, x, y, w, h, open, id, p) {
  const visibleH = h * (1 - open);
  ctx.strokeStyle = p.edge; ctx.lineWidth = 4; roundRect(ctx, x, y, w, h, 4); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, visibleH); ctx.clip();
  ctx.fillStyle = mixColor(p.tile, '#31303b', .18); ctx.fillRect(x + 3, y, w - 6, h);
  ctx.strokeStyle = p.top; ctx.lineWidth = 3;
  for (let xx = x + 7; xx < x + w; xx += 8) { ctx.beginPath(); ctx.moveTo(xx, y); ctx.lineTo(xx, y + h); ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = p.accent; ctx.beginPath(); ctx.arc(x + w / 2, y + Math.max(8, visibleH - 8), 6, 0, TAU); ctx.fill();
  ctx.fillStyle = p.edge; ctx.font = '700 7px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(id || '').slice(0, 2), x + w / 2, y + Math.max(8, visibleH - 8));
}

function drawSpring(ctx, x, y, w, h, squash, t) {
  const sh = Math.max(4, h * (1 - squash * .62)); const top = y + h - sh;
  ctx.fillStyle = '#4e4452'; roundRect(ctx, x, y + h - 4, w, 4, 2); ctx.fill();
  ctx.strokeStyle = '#d7c9b1'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(x + 6, y + h - 4); ctx.lineTo(x + w * .35, top + 4); ctx.lineTo(x + w * .65, y + h - 4); ctx.lineTo(x + w - 6, top + 4); ctx.stroke();
  ctx.fillStyle = '#ef8d71'; roundRect(ctx, x + 1, top, w - 2, 5, 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,239,184,.35)'; ctx.fillRect(x + 5, top + 1, w - 10, 1);
}

function drawPlatform(ctx, x, y, w, h, p) {
  ctx.fillStyle = 'rgba(37,29,41,.25)'; roundRect(ctx, x + 2, y + 3, w, h, 5); ctx.fill();
  ctx.fillStyle = p.tile; roundRect(ctx, x, y, w, h, 5); ctx.fill();
  ctx.strokeStyle = p.top; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); roundRect(ctx, x + 2, y + 2, w - 4, Math.max(1, h - 4), 3); ctx.stroke(); ctx.setLineDash([]);
}

function drawHook(ctx, x, y, w, h, used, t) {
  const cx = x + w / 2; const cy = y + h / 2;
  ctx.strokeStyle = used ? '#f2ca6d' : '#c8b89f'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(cx, cy, Math.min(w, h) * .28, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#625568'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#6c5965'; ctx.beginPath(); ctx.arc(cx, y + 4, 5, 0, TAU); ctx.fill();
  if (used) { ctx.strokeStyle = `rgba(255,230,132,${.35 + Math.sin(t * 6) * .15})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, Math.min(w, h) * .4, 0, TAU); ctx.stroke(); }
}

export function spawnEffect(kind, x, y) {
  try {
    const safeKind = ['dust', 'spark', 'poof', 'confetti'].includes(kind) ? kind : 'dust';
    const count = safeKind === 'confetti' ? 18 : safeKind === 'poof' ? 9 : safeKind === 'spark' ? 7 : 6;
    for (let i = 0; i < count; i += 1) {
      const a = safeKind === 'dust' ? Math.PI + Math.random() * Math.PI : Math.random() * TAU;
      const speed = (safeKind === 'confetti' ? 45 : 18) + Math.random() * (safeKind === 'spark' ? 70 : 40);
      particles.push({ kind: safeKind, x: finite(x), y: finite(y), vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - (safeKind === 'confetti' ? 50 : 8), life: safeKind === 'confetti' ? 1.6 : .45 + Math.random() * .45, max: safeKind === 'confetti' ? 1.6 : .8, size: 1.5 + Math.random() * 3, color: CHARACTERS[i % 4].color, spin: Math.random() * TAU });
    }
    if (particles.length > 220) particles.splice(0, particles.length - 220);
  } catch (_) { /* no-op */ }
}

export function drawEffects(ctx, dt, t) {
  try {
    const step = clamp(dt, 0, .05); const time = finite(t);
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const q = particles[i]; q.life -= step;
      if (q.life <= 0) { particles.splice(i, 1); continue; }
      q.x += q.vx * step; q.y += q.vy * step; q.vx *= Math.pow(.35, step); q.vy += (q.kind === 'confetti' ? 115 : 28) * step; q.spin += step * 8;
    }
    if (!contextOK(ctx)) return;
    withState(ctx, () => {
      for (const q of particles) {
        ctx.globalAlpha = clamp(q.life / Math.min(q.max, .35));
        if (q.kind === 'confetti') { ctx.fillStyle = q.color; ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.spin); ctx.fillRect(-q.size, -q.size * .45, q.size * 2, q.size * .9); ctx.restore(); }
        else if (q.kind === 'spark') { ctx.strokeStyle = '#fff2a7'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(q.x - q.size, q.y); ctx.lineTo(q.x + q.size, q.y); ctx.moveTo(q.x, q.y - q.size); ctx.lineTo(q.x, q.y + q.size); ctx.stroke(); }
        else { ctx.fillStyle = q.kind === 'poof' ? 'rgba(255,244,226,.75)' : 'rgba(202,177,143,.58)'; ctx.beginPath(); ctx.arc(q.x, q.y, q.size * (1 + (q.max - q.life)), 0, TAU); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
    });
  } catch (_) { /* no-op */ }
}

export function drawLogo(ctx, cx, cy, scale, t) {
  try {
    if (!contextOK(ctx)) return;
    const x = finite(cx); const y = finite(cy); const s = Math.max(.05, finite(scale, 1)); const time = finite(t);
    withState(ctx, () => {
      ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(Math.sin(time * 1.3) * .008);
      ctx.fillStyle = 'rgba(53,39,52,.22)'; roundRect(ctx, -176, -59, 352, 112, 28); ctx.fill();
      ctx.fillStyle = '#f5dfb8'; roundRect(ctx, -180, -64, 360, 112, 28); ctx.fill();
      ctx.strokeStyle = '#9d6555'; ctx.lineWidth = 4; ctx.setLineDash([8, 6]); roundRect(ctx, -174, -58, 348, 100, 23); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '900 48px "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 8; ctx.strokeStyle = '#5b4050'; ctx.strokeText('毛線綁一起', 0, -10);
      const grad = ctx.createLinearGradient(-130, 0, 130, 0); CHARACTERS.forEach((c, i) => grad.addColorStop(i / 3, c.color));
      ctx.fillStyle = grad; ctx.fillText('毛線綁一起', 0, -10);
      ctx.font = '700 14px system-ui, sans-serif'; ctx.fillStyle = '#745466'; ctx.fillText('Y A R N B O U N D', 0, 27);
      ctx.strokeStyle = CHARACTERS[1].color; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-160, 25); ctx.bezierCurveTo(-125, 48, -98, 11, -65, 31); ctx.stroke();
      ctx.strokeStyle = CHARACTERS[0].color; ctx.beginPath(); ctx.moveTo(65, 31); ctx.bezierCurveTo(103, 7, 126, 50, 161, 25); ctx.stroke();
      for (const side of [-1, 1]) { ctx.fillStyle = side < 0 ? CHARACTERS[1].color : CHARACTERS[0].color; ctx.beginPath(); ctx.arc(side * 164, 25, 9 + Math.sin(time * 2 + side) * .5, 0, TAU); ctx.fill(); }
    });
  } catch (_) { /* no-op */ }
}

export function drawPortrait(ctx, char, x, y, size, t) {
  try {
    if (!contextOK(ctx)) return;
    const index = Math.max(0, Math.min(3, Math.floor(finite(char)))) | 0; const xx = finite(x); const yy = finite(y); const ss = Math.max(1, finite(size, 64)); const time = finite(t);
    withState(ctx, () => {
      ctx.fillStyle = mixColor(CHARACTERS[index].color, '#f7ead2', .78); roundRect(ctx, xx, yy, ss, ss, ss * .18); ctx.fill();
      ctx.strokeStyle = mixColor(CHARACTERS[index].color, '#3c3141', .2); ctx.lineWidth = Math.max(1, ss * .035); ctx.setLineDash([ss * .09, ss * .06]); roundRect(ctx, xx + 2, yy + 2, ss - 4, ss - 4, ss * .15); ctx.stroke(); ctx.setLineDash([]);
      ctx.translate(xx + ss / 2, yy + ss * .55 + Math.sin(time * 2.5 + index) * ss * .015); ctx.scale(ss / 44, ss / 44);
      drawYarnBody(ctx, CHARACTERS[index].color, index); drawAccessory(ctx, index, CHARACTERS[index].color); drawFace(ctx, 'idle', 1, 0, time, index);
    });
  } catch (_) { /* no-op */ }
}
