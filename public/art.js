export const TILE = 32;

export const CHARACTERS = Object.freeze([
  Object.freeze({ id: 0, name: '緋線', nameEn: 'Fizzloop', color: '#e85d75', desc: '勇敢又愛笑的莓紅小線團' }),
  Object.freeze({ id: 1, name: '青絨', nameEn: 'Mosswhirl', color: '#2aa69a', desc: '安靜可靠的湖綠探路家' }),
  Object.freeze({ id: 2, name: '蜜結', nameEn: 'Honeyknot', color: '#e2a72e', desc: '總有好點子的金黃開心果' }),
  Object.freeze({ id: 3, name: '暮團', nameEn: 'Dusktuft', color: '#856bd2', desc: '溫柔細心的紫夜守望者' }),
  Object.freeze({ id: 4, name: '翠芽', nameEn: 'Spriggle', color: '#4c9846', desc: '愛把沿途新芽分享給大家' }),
  Object.freeze({ id: 5, name: '晴絮', nameEn: 'Skypurl', color: '#3d91cf', desc: '像晴空一樣爽朗的暖心夥伴' }),
  Object.freeze({ id: 6, name: '橘捲', nameEn: 'Tangeroll', color: '#e87532', desc: '一靠近就帶來笑聲的小太陽' }),
  Object.freeze({ id: 7, name: '暖扣', nameEn: 'Cocoabob', color: '#945d4f', desc: '總默默把夥伴照顧得好好的' }),
]);

const THEMES = Object.freeze({
  yarnroom: { sky: '#ffdca8', far: '#e9a96f', mid: '#bb6f55', tile: '#b96f4f', paper: '#ce835d', edge: '#392d39', top: '#ffd278', accent: '#fff1b5', dye: '#d65b83' },
  garden: { sky: '#bfead8', far: '#7dcc93', mid: '#42936e', tile: '#886144', paper: '#a47750', edge: '#303944', top: '#82cf62', accent: '#ffe06a', dye: '#628fd2' },
  rooftop: { sky: '#7775aa', far: '#535781', mid: '#343958', tile: '#746578', paper: '#8d7888', edge: '#292b3c', top: '#ed9b7f', accent: '#ffd477', dye: '#5969bd' },
  workshop: { sky: '#c9e8df', far: '#81b9ad', mid: '#477f78', tile: '#4e8c86', paper: '#70aaa0', edge: '#29373a', top: '#f3c95d', accent: '#ef6c62', dye: '#617fc2' },
  dyeworks: { sky: '#cfbde2', far: '#937bb3', mid: '#584d83', tile: '#67508b', paper: '#8065a5', edge: '#302b43', top: '#ef8ca6', accent: '#73dfcf', dye: '#8c3db2' },
  storm: { sky: '#42566c', far: '#35475a', mid: '#263442', tile: '#596674', paper: '#71808c', edge: '#202934', top: '#a8bdbe', accent: '#c9f0ee', dye: '#375e7b' },
});

const tileCache = new Map();
const particles = [];
const TAU = Math.PI * 2;
const BELT_DASH = Object.freeze([3, 4]);
const NO_DASH = Object.freeze([]);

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

function colorOf(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value) : fallback;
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

function paperFibres(ctx, w, h, seed = 0, alpha = .08) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  const count = Math.min(90, Math.ceil(w * h / 12000));
  for (let i = 0; i < count; i += 1) {
    const x = seeded(i * 3 + seed) * w;
    const y = seeded(i * 3 + seed + 1) * h;
    const len = 3 + seeded(i * 3 + seed + 2) * 11;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y + (seeded(i + seed + 71) - .5) * 2); ctx.stroke();
  }
  ctx.restore();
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
      else if (key === 'workshop') drawWorkshopBackground(ctx, w, h, cx, cy, time, p);
      else if (key === 'dyeworks') drawDyeworksBackground(ctx, w, h, cx, cy, time, p);
      else drawStormBackground(ctx, w, h, cx, cy, time, p);

      paperFibres(ctx, w, h, key.length * 23, .075);

      const vignette = ctx.createRadialGradient(w * 0.5, h * 0.42, h * 0.1, w * 0.5, h * 0.45, Math.max(w, h) * 0.78);
      vignette.addColorStop(0, 'rgba(255,255,255,0)');
      vignette.addColorStop(1, 'rgba(25,20,32,.22)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
    });
  } catch (_) { /* no-op */ }
}

function drawWorkshopBackground(ctx, w, h, camX, camY, t, p) {
  ctx.fillStyle = p.far; ctx.fillRect(0, h * .55, w, h * .45);
  ctx.strokeStyle = 'rgba(34,62,62,.22)'; ctx.lineWidth = 1;
  const grid = 28; const ox = -((camX * .06) % grid + grid) % grid;
  for (let x = ox; x < w; x += grid) { ctx.beginPath(); ctx.moveTo(x, h * .55); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = h * .55 - ((camY * .03) % grid); y < h; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  for (let i = -1; i < Math.ceil(w / 190) + 1; i += 1) {
    const x = i * 190 - ((camX * .12) % 190); const y = h * .2 + (i % 2) * 38 - camY * .02;
    ctx.save(); ctx.translate(x + 70, y + 36); ctx.rotate((i % 3 - 1) * .055);
    ctx.shadowColor = 'rgba(28,39,42,.25)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 5;
    ctx.fillStyle = i % 2 ? '#fff1c5' : '#f7d6bb'; ctx.strokeStyle = p.edge; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-58, -28); ctx.lineTo(52, -31); ctx.lineTo(57, 27); ctx.lineTo(-54, 31); ctx.closePath(); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.stroke();
    ctx.setLineDash([8, 5]); ctx.strokeStyle = '#dd6c66'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 21, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#f1c64e'; ctx.strokeStyle = p.edge; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -31, 5, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  ctx.save(); ctx.translate(w * .08, h * .72); ctx.rotate(-.05); ctx.fillStyle = '#f6d45c'; ctx.strokeStyle = p.edge; ctx.lineWidth = 3;
  ctx.fillRect(0, 0, w * .62, 22); ctx.strokeRect(0, 0, w * .62, 22);
  for (let x = 12; x < w * .62; x += 24) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, x % 48 ? 9 : 14); ctx.stroke(); } ctx.restore();
}

function drawDyeworksBackground(ctx, w, h, camX, camY, t, p) {
  ctx.fillStyle = p.far; ctx.fillRect(0, h * .55, w, h * .45);
  ctx.strokeStyle = p.edge; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, h * .18); ctx.lineTo(w, h * .18); ctx.stroke();
  const colours = ['#e95f7f', '#4abbb0', '#f0b84b', '#6d70cf'];
  for (let i = -1; i < Math.ceil(w / 105) + 2; i += 1) {
    const x = i * 105 - ((camX * .08) % 105); const sw = Math.sin(t * .8 + i) * 3;
    ctx.fillStyle = colours[(i + 12) % colours.length]; ctx.strokeStyle = p.edge; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x, h * .18); ctx.lineTo(x + 78, h * .18); ctx.lineTo(x + 72 + sw, h * .51); ctx.lineTo(x + 5 + sw, h * .48); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 12, h * .22); ctx.lineTo(x + 8 + sw, h * .45); ctx.stroke();
  }
  for (let i = 0; i < Math.ceil(w / 170) + 1; i += 1) {
    const x = i * 170 - ((camX * .14) % 170); const y = h * .75 - camY * .025;
    ctx.fillStyle = '#4b3c64'; ctx.strokeStyle = p.edge; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x + 62, y, 56, 19, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = colours[i % colours.length]; ctx.beginPath(); ctx.ellipse(x + 62, y - 2, 47, 11, 0, 0, TAU); ctx.fill(); ctx.stroke();
    for (let b = 0; b < 3; b += 1) { const by = y - 22 - ((t * 19 + b * 17 + i * 9) % 46); ctx.globalAlpha = .35; ctx.fillStyle = '#fff5de'; ctx.beginPath(); ctx.arc(x + 44 + b * 18, by, 4 + b, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
  }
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
  ctx.strokeStyle = p.edge; ctx.lineWidth = 3; roundRect(ctx, -3, shelfY, w + 6, 13, 3); ctx.fill(); ctx.stroke();
  for (let i = -1; i < Math.ceil(w / 170) + 1; i += 1) {
    const x = i * 170 - ((camX * 0.13) % 170);
    const color = CHARACTERS[(i + CHARACTERS.length) % CHARACTERS.length].color;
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
    ctx.fillStyle = color; ctx.strokeStyle = mixColor(color, '#27333a', .5); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w + step; x += step) {
      const wx = x + camX * parallax;
      const y = baseY + Math.sin(wx * 0.004) * amp + Math.sin(wx * 0.009 + 1.6) * amp * 0.35 - camY * parallax;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill(); ctx.stroke();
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
      ctx.strokeStyle = p.edge; ctx.lineWidth = 2; ctx.strokeRect(x, h * layer.y - bh - camY * layer.q * .2, bw, h + 2);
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
      ctx.arc(x, y, 48, 0, TAU); ctx.arc(x + 49, y + 9, 59, 0, TAU); ctx.arc(x + 105, y - 2, 44, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(28,36,47,.5)'; ctx.lineWidth = 2; ctx.stroke();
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
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (type === 'spikes') {
    ctx.fillStyle = 'rgba(24,23,32,.24)'; ctx.fillRect(x + 2, y + 28, TILE, 4);
    ctx.fillStyle = p.paper; ctx.strokeStyle = p.edge; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(x, y + 28);
    for (let i = 0; i < 4; i += 1) {
      const sx = x + i * 8; ctx.lineTo(sx + 4, y + 3 + (i % 2) * 2); ctx.lineTo(sx + 8, y + 28);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.48)'; ctx.lineWidth = 1; for (let i = 0; i < 4; i += 1) { ctx.beginPath(); ctx.moveTo(x + i * 8 + 4, y + 7); ctx.lineTo(x + i * 8 + 2, y + 23); ctx.stroke(); }
    return;
  }
  if (type === 'spikesDown') {
    ctx.fillStyle = 'rgba(24,23,32,.24)'; ctx.fillRect(x + 2, y, TILE, 5);
    ctx.fillStyle = p.paper; ctx.strokeStyle = p.edge; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(x, y + 4);
    for (let i = 0; i < 4; i += 1) {
      const sx = x + i * 8; ctx.lineTo(sx + 4, y + 18 + (i % 2) * 2); ctx.lineTo(sx + 8, y + 4);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.48)'; ctx.lineWidth = 1;
    for (let i = 0; i < 4; i += 1) { ctx.beginPath(); ctx.moveTo(x + i * 8 + 2, y + 6); ctx.lineTo(x + i * 8 + 4, y + 16); ctx.stroke(); }
    return;
  }
  if (type === 'oneway') {
    ctx.fillStyle = 'rgba(25,22,30,.25)'; roundRect(ctx, x + 2, y + 10, TILE - 1, 11, 3); ctx.fill();
    ctx.fillStyle = p.top; ctx.strokeStyle = p.edge; ctx.lineWidth = 2.3;
    ctx.beginPath(); ctx.moveTo(x, y + 6); ctx.lineTo(x + 32, y + 5); ctx.lineTo(x + 30, y + 16); ctx.lineTo(x + 24, y + 15); ctx.lineTo(x + 19, y + 17); ctx.lineTo(x + 12, y + 15); ctx.lineTo(x + 6, y + 17); ctx.lineTo(x, y + 15); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 4, y + 9); ctx.lineTo(x + 27, y + 8); ctx.stroke();
    return;
  }
  if (type === 'slick') {
    const cool = mixColor(p.tile, '#62b9dc', .52);
    const coolLight = mixColor(p.paper, '#b9efff', .58);
    ctx.fillStyle = 'rgba(20,29,40,.28)'; ctx.fillRect(x + 3, y + 3, 29, 29);
    ctx.fillStyle = cool; ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = coolLight; ctx.fillRect(x + 3, y + 3, 26, 26);
    ctx.strokeStyle = 'rgba(39,91,116,.42)'; ctx.lineWidth = 1;
    for (let i = -1; i < 4; i += 1) { ctx.beginPath(); ctx.moveTo(x + i * 12, y + 30); ctx.lineTo(x + i * 12 + 20, y + 2); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,255,255,.88)'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(x + 5, y + 24); ctx.lineTo(x + 18, y + 6); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 19, y + 24); ctx.lineTo(x + 27, y + 13); ctx.stroke();
    ctx.strokeStyle = p.edge; ctx.lineWidth = 2.3;
    if (!up) { ctx.beginPath(); ctx.moveTo(x, y + 1); ctx.lineTo(x + 32, y + 1); ctx.stroke(); }
    if (!right) { ctx.beginPath(); ctx.moveTo(x + 31, y); ctx.lineTo(x + 31, y + 32); ctx.stroke(); }
    if (!down) { ctx.beginPath(); ctx.moveTo(x + 32, y + 31); ctx.lineTo(x, y + 31); ctx.stroke(); }
    if (!left) { ctx.beginPath(); ctx.moveTo(x + 1, y + 32); ctx.lineTo(x + 1, y); ctx.stroke(); }
    return;
  }
  if (type === 'belt') {
    ctx.fillStyle = 'rgba(24,23,32,.26)'; ctx.fillRect(x + 2, y + 3, 30, 29);
    ctx.fillStyle = mixColor(p.tile, '#303946', .48); ctx.fillRect(x, y + 3, TILE, 27);
    ctx.fillStyle = mixColor(p.paper, '#28323d', .6); ctx.fillRect(x + 1, y + 5, 30, 14);
    ctx.strokeStyle = p.edge; ctx.lineWidth = 2.2;
    if (!up) { ctx.beginPath(); ctx.moveTo(x, y + 3); ctx.lineTo(x + 32, y + 3); ctx.stroke(); }
    if (!right) { ctx.beginPath(); ctx.moveTo(x + 31, y + 3); ctx.lineTo(x + 31, y + 30); ctx.stroke(); }
    if (!down) { ctx.beginPath(); ctx.moveTo(x + 32, y + 30); ctx.lineTo(x, y + 30); ctx.stroke(); }
    if (!left) { ctx.beginPath(); ctx.moveTo(x + 1, y + 30); ctx.lineTo(x + 1, y + 3); ctx.stroke(); }
    for (const rx of [7, 25]) { ctx.fillStyle = p.accent; ctx.beginPath(); ctx.arc(x + rx, y + 23, 4, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillStyle = p.edge; ctx.beginPath(); ctx.arc(x + rx, y + 23, 1.3, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 4, y + 7); ctx.lineTo(x + 28, y + 7); ctx.stroke();
    return;
  }
  const fragile = type === 'crumble';
  ctx.fillStyle = 'rgba(25,22,30,.22)'; ctx.fillRect(x + 3, y + 3, 29, 29);
  ctx.fillStyle = fragile ? '#d6a66d' : p.tile; ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = fragile ? '#ecc58b' : p.paper;
  ctx.beginPath(); ctx.moveTo(x + 2, y + 3); ctx.lineTo(x + 30, y + 1); ctx.lineTo(x + 29, y + 11); ctx.lineTo(x + 23, y + 10); ctx.lineTo(x + 17, y + 13); ctx.lineTo(x + 9, y + 10); ctx.lineTo(x + 2, y + 12); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = .8;
  for (let i = 0; i < 3; i += 1) { const yy = y + 16 + i * 6; ctx.beginPath(); ctx.moveTo(x + 3, yy); ctx.lineTo(x + 12, yy - 1); ctx.lineTo(x + 22, yy + 1); ctx.lineTo(x + 29, yy); ctx.stroke(); }
  ctx.strokeStyle = p.edge; ctx.lineWidth = 2.3;
  if (!up) { ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x + 6, y); ctx.lineTo(x + 13, y + 2); ctx.lineTo(x + 20, y); ctx.lineTo(x + 27, y + 2); ctx.lineTo(x + 32, y + 1); ctx.stroke(); }
  if (!right) { ctx.beginPath(); ctx.moveTo(x + 31, y); ctx.lineTo(x + 32, y + 32); ctx.stroke(); }
  if (!down) { ctx.beginPath(); ctx.moveTo(x + 32, y + 31); ctx.lineTo(x, y + 32); ctx.stroke(); }
  if (!left) { ctx.beginPath(); ctx.moveTo(x + 1, y + 32); ctx.lineTo(x, y); ctx.stroke(); }
  if (fragile) {
    ctx.strokeStyle = '#704b3e'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 9, y + 4); ctx.lineTo(x + 14, y + 13); ctx.lineTo(x + 11, y + 20); ctx.moveTo(x + 14, y + 13); ctx.lineTo(x + 22, y + 18); ctx.lineTo(x + 25, y + 27); ctx.stroke();
    ctx.setLineDash([2, 3]); ctx.strokeStyle = 'rgba(89,57,45,.55)'; ctx.strokeRect(x + 4, y + 4, 24, 24); ctx.setLineDash([]);
  }
  if (!up) {
    ctx.strokeStyle = p.top; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 3, y + 5); ctx.lineTo(x + 28, y + 4); ctx.stroke();
  }
}

export function drawTile(ctx, type, x, y, mask, theme, t) {
  try {
    if (!contextOK(ctx)) return;
    const safeType = ['solid', 'oneway', 'spikes', 'spikesDown', 'crumble', 'slick', 'belt'].includes(type) ? type : 'solid';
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
  ctx.fillStyle = 'rgba(31,25,37,.25)'; ctx.beginPath(); ctx.ellipse(2.5, 3.5, 15, 14, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = color; ctx.strokeStyle = '#302a37'; ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < 16; i += 1) { const a = i * TAU / 16; const r = 14.7 + ((i + charIndex) % 3 - 1) * .65; const px = Math.cos(a) * r; const py = Math.sin(a) * (r - .35); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(-10, -8); ctx.quadraticCurveTo(-2, -15, 7, -11); ctx.lineTo(3, -7); ctx.quadraticCurveTo(-4, -10, -10, -4); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = 1.25; ctx.globalAlpha = .52;
  for (let i = -2; i <= 2; i += 1) { ctx.beginPath(); ctx.moveTo(-13, i * 4); ctx.quadraticCurveTo(-2, i * 4 - 5, 13, i * 4 + 1); ctx.stroke(); }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-8, -10); ctx.lineTo(6, -12); ctx.stroke();
}

function drawAccessory(ctx, charIndex, color) {
  ctx.strokeStyle = '#302a37'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
  if (charIndex === 0) {
    ctx.fillStyle = '#62ad6f'; ctx.beginPath(); ctx.moveTo(-1, -13); ctx.quadraticCurveTo(4, -21, 10, -17); ctx.quadraticCurveTo(6, -12, -1, -13); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-1, -13); ctx.lineTo(6, -17); ctx.stroke();
  } else if (charIndex === 1) {
    ctx.fillStyle = '#f0d79e';
    ctx.beginPath(); ctx.moveTo(-13, -7); ctx.lineTo(-15, -18); ctx.lineTo(-6, -13); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13, -7); ctx.lineTo(15, -18); ctx.lineTo(6, -13); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (charIndex === 2) {
    ctx.fillStyle = '#f7e4ad'; ctx.beginPath(); ctx.arc(0, -14, 5.4, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#a66f25'; for (const dx of [-2, 2]) for (const dy of [-16, -12]) { ctx.beginPath(); ctx.arc(dx, dy, .75, 0, TAU); ctx.fill(); }
  } else if (charIndex === 3) {
    ctx.fillStyle = '#f2d675'; ctx.beginPath();
    for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + i * Math.PI / 5; const r = i % 2 ? 2.4 : 5.4; ctx.lineTo(Math.cos(a) * r - 8, Math.sin(a) * r - 10); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (charIndex === 4) {
    ctx.strokeStyle = '#ead7a2'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-10, -18); ctx.lineTo(10, -12); ctx.moveTo(-8, -11); ctx.lineTo(8, -19); ctx.stroke();
    ctx.fillStyle = '#d7a85c';
    for (const [x, y] of [[-10, -18], [10, -12], [-8, -11], [8, -19]]) { ctx.beginPath(); ctx.arc(x, y, 1.7, 0, TAU); ctx.fill(); ctx.stroke(); }
  } else if (charIndex === 5) {
    ctx.fillStyle = '#f3d47a';
    ctx.beginPath(); ctx.moveTo(-11, -13); ctx.quadraticCurveTo(-8, -23, 0, -23); ctx.quadraticCurveTo(9, -22, 11, -13); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff0b2'; roundRect(ctx, -12, -16, 24, 5, 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f09a72'; ctx.beginPath(); ctx.arc(0, -24, 3.8, 0, TAU); ctx.fill(); ctx.stroke();
  } else if (charIndex === 6) {
    ctx.fillStyle = '#f8d2cf';
    ctx.beginPath(); ctx.moveTo(7, -12); ctx.quadraticCurveTo(13, -18, 16, -12); ctx.quadraticCurveTo(14, -7, 8, -10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -12); ctx.quadraticCurveTo(2, -18, 0, -12); ctx.quadraticCurveTo(2, -7, 7, -10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b74f5b'; ctx.beginPath(); ctx.arc(7, -11, 2.6, 0, TAU); ctx.fill(); ctx.stroke();
  } else if (charIndex === 7) {
    ctx.fillStyle = '#d8b37c';
    ctx.beginPath(); ctx.moveTo(-14, -8); ctx.quadraticCurveTo(0, -14, 14, -8); ctx.lineTo(13, -4); ctx.quadraticCurveTo(0, -10, -13, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = mixColor(color, '#ffffff', .45); ctx.beginPath(); ctx.arc(13, -6, 3.2, 0, TAU); ctx.fill(); ctx.stroke();
  }
}

function drawFace(ctx, state, facing, speed, t, charIndex) {
  const dead = state === 'dead' || state === 'downed';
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
  if (charIndex === 7 && !dead) {
    ctx.strokeStyle = '#4d3540'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-13, -5); ctx.lineTo(3, 1); ctx.stroke();
    ctx.fillStyle = '#e8c98e'; ctx.beginPath(); ctx.arc(-5, eyeY, 3.4, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7a4c3e'; for (const [dx, dy] of [[-6, eyeY - 1], [-4, eyeY + 1]]) { ctx.beginPath(); ctx.arc(dx, dy, .65, 0, TAU); ctx.fill(); }
  }
}

function drawGoldenKey(ctx, cx, cy, scale, t, withTag = true) {
  try {
    const s = Math.max(.1, finite(scale, 1)); const time = finite(t);
    withState(ctx, () => {
      ctx.translate(finite(cx), finite(cy)); ctx.rotate(Math.sin(time * 2.8) * .08); ctx.scale(s, s);
      ctx.shadowColor = 'rgba(72,48,25,.24)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#f5c94f'; ctx.strokeStyle = '#463542'; ctx.lineWidth = 1.8; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.arc(-6, 0, 5.2, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent'; ctx.fillStyle = '#fff0a0'; ctx.beginPath(); ctx.arc(-6, 0, 2.1, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e9a92f'; ctx.beginPath(); ctx.moveTo(-1, -2.5); ctx.lineTo(10, -2.5); ctx.lineTo(10, 1); ctx.lineTo(7, 1); ctx.lineTo(7, 4.3); ctx.lineTo(3.6, 4.3); ctx.lineTo(3.6, 1); ctx.lineTo(-1, 1); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-8.5, -2.2); ctx.quadraticCurveTo(-5, -5, -2.5, -1.2); ctx.stroke();
      if (withTag) {
        ctx.strokeStyle = '#d95f76'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-8, 4); ctx.quadraticCurveTo(-11, 8, -7, 10); ctx.stroke();
        ctx.fillStyle = '#f4a3ad'; ctx.strokeStyle = '#463542'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-9, 8); ctx.lineTo(-3, 7); ctx.lineTo(-4, 12); ctx.lineTo(-10, 11); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    });
  } catch (_) { /* Decorative key art is deliberately fail-soft. */ }
}

function drawDownedStars(ctx, cx, cy, t) {
  try {
    for (let i = 0; i < 3; i += 1) {
      const a = finite(t) * 2.2 + i * TAU / 3; const x = finite(cx) + Math.cos(a) * 16; const y = finite(cy) + Math.sin(a) * 3.5;
      ctx.fillStyle = i === 1 ? '#fff1a0' : '#f3c851'; ctx.strokeStyle = '#56434d'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let point = 0; point < 8; point += 1) { const pa = -Math.PI / 2 + point * Math.PI / 4; const r = point % 2 ? 1.4 : 3.1; const px = x + Math.cos(pa) * r; const py = y + Math.sin(pa) * r; if (point) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  } catch (_) { /* no-op */ }
}

function drawSoftBalloon(ctx, cx, cy, radius, color, t, warning = 0, targetX, targetY) {
  try {
    const r = Math.max(2, finite(radius, 15)); const time = finite(t); const warn = clamp(warning);
    const wobble = Math.sin(time * 19) * warn * 3; const flash = warn > 0 && Math.sin(time * 26) > .15 ? .5 : 1;
    withState(ctx, () => {
      ctx.translate(finite(cx) + wobble, finite(cy)); ctx.rotate(Math.sin(time * 17) * warn * .12);
      ctx.globalAlpha = flash;
      if (Number.isFinite(targetX) && Number.isFinite(targetY)) {
        ctx.strokeStyle = '#77646d'; ctx.lineWidth = 1.15; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(0, r * .88); ctx.quadraticCurveTo((targetX - cx) * .35 + Math.sin(time * 3) * 2, r + (targetY - cy) * .5, targetX - cx - wobble, targetY - cy); ctx.stroke();
      }
      ctx.shadowColor = 'rgba(42,31,43,.22)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
      ctx.fillStyle = color; ctx.strokeStyle = '#493b49'; ctx.lineWidth = 1.8; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(0, r);
      ctx.bezierCurveTo(-r * .9, r * .58, -r * 1.02, -r * .28, -r * .58, -r * .74);
      ctx.bezierCurveTo(-r * .24, -r * 1.08, r * .35, -r * 1.05, r * .68, -r * .65);
      ctx.bezierCurveTo(r * 1.04, -r * .2, r * .82, r * .66, 0, r); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-r * .34, -r * .38, r * .19, r * .34, -.55, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(91,64,80,.24)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, -r * .03, r * .72, -.75, 1.85); ctx.stroke();
      ctx.fillStyle = mixColor(color, '#6d4d5d', .25); ctx.strokeStyle = '#493b49'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, r * .82); ctx.lineTo(-r * .24, r * 1.18); ctx.lineTo(r * .24, r * 1.18); ctx.closePath(); ctx.fill(); ctx.stroke();
    });
  } catch (_) { /* Balloon art is deliberately fail-soft. */ }
}

export function drawPlayer(ctx, p, t) {
  try {
    if (!contextOK(ctx) || !p || typeof p !== 'object') return;
    const x = finite(p.x); const y = finite(p.y); const w = Math.max(1, finite(p.w, 22)); const h = Math.max(1, finite(p.h, 26));
    const vx = finite(p.vx); const vy = finite(p.vy); const facing = p.facing === -1 ? -1 : 1;
    const state = ['idle', 'run', 'jump', 'fall', 'grab', 'climb', 'dead', 'downed'].includes(p.state) ? p.state : 'idle';
    const charIndex = Math.max(0, Math.min(CHARACTERS.length - 1, Math.floor(finite(p.char)))) | 0;
    const character = CHARACTERS[charIndex]; const time = finite(t); const speed = Math.abs(vx);
    let bob = state === 'idle' ? Math.sin(time * 3.1 + charIndex) * 1.35 : 0;
    let sx = 1; let sy = 1; let rotation = 0;
    if (state === 'run') { const step = Math.sin(time * 12 + charIndex); sx = 1 + step * .07; sy = 1 - step * .08; bob = Math.abs(Math.cos(time * 12)) * -1.2; rotation = step * .05 * facing; }
    if (state === 'jump') { sx = .91; sy = 1.13; rotation = clamp(vx / 400, -.12, .12); bob = -1; }
    if (state === 'fall') { sx = 1.1; sy = .92; rotation = clamp(vx / 350, -.14, .14); }
    if (state === 'grab') { sx = 1.08; sy = .94; rotation = Math.sin(time * 6) * .025; }
    if (state === 'climb') { bob = Math.sin(time * 9) * 1.1; sx = 1 - Math.sin(time * 9) * .035; sy = 1 + Math.sin(time * 9) * .04; }
    if (state === 'dead') { sy = .66; sx = 1.22; bob = 4; rotation = .08; }
    if (state === 'downed') { sy = .38; sx = 1.3; bob = 0; rotation = 0; }
    const cx = x + w / 2; const base = y + h;
    withState(ctx, () => {
      const bodyTop = state === 'downed' ? base - 12 : base - 29 + bob;
      const balloonLife = typeof p.balloon === 'number' ? clamp(p.balloon) : p.balloon ? 1 : 0;
      if (balloonLife > 0) {
        const warning = balloonLife < .25 ? 1 - balloonLife / .25 : 0;
        const balloonX = cx + facing * 7; const balloonY = bodyTop - 34 + Math.sin(time * 2.7 + charIndex) * 1.5;
        drawSoftBalloon(ctx, balloonX, balloonY, 15, mixColor(character.color, '#fff4dc', .62), time, warning, cx, bodyTop + 4);
      }
      if (p.isMe) {
        ctx.fillStyle = '#fff4b5'; ctx.strokeStyle = 'rgba(64,48,55,.6)'; ctx.lineWidth = 1;
        const markerY = bodyTop - 9 + Math.sin(time * 5) * 1.5;
        ctx.beginPath(); ctx.moveTo(cx, markerY); ctx.lineTo(cx - 4, markerY - 6); ctx.lineTo(cx + 4, markerY - 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      const name = typeof p.name === 'string' ? p.name.trim().slice(0, 18) : '';
      if (name) {
        ctx.font = '600 9px "PingFang TC", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(35,29,42,.72)'; ctx.strokeText(name, cx, base - 31 + bob);
        ctx.fillStyle = '#fffaf0'; ctx.fillText(name, cx, base - 31 + bob);
      }
      if (p.hasKey) drawGoldenKey(ctx, cx, bodyTop - 10 + Math.sin(time * 4.2) * 1.6, .62, time, true);
      if (state === 'downed') drawDownedStars(ctx, cx, bodyTop - 5, time);
      ctx.translate(cx, state === 'downed' ? base - 5.7 : base - 14 + bob); ctx.rotate(rotation); ctx.scale(sx, sy);
      ctx.fillStyle = 'rgba(38,28,40,.22)'; ctx.beginPath(); ctx.ellipse(0, state === 'downed' ? 15 : 15 / sy, 11, 2.5, 0, 0, TAU); ctx.fill();
      if (state === 'grab' || state === 'climb') {
        ctx.strokeStyle = mixColor(character.color, '#332a3a', .4); ctx.lineWidth = 4; ctx.lineCap = 'round';
        const handY = state === 'grab' ? -9 : -11;
        ctx.beginPath(); ctx.moveTo(-10, -4); ctx.lineTo(-14, handY + Math.sin(time * 8) * 2); ctx.moveTo(10, -4); ctx.lineTo(14, handY - Math.sin(time * 8) * 2); ctx.stroke();
      }
      const bodyColor = state === 'downed' ? mixColor(character.color, '#89858d', .34) : character.color;
      drawYarnBody(ctx, bodyColor, charIndex);
      drawAccessory(ctx, charIndex, bodyColor);
      drawFace(ctx, state, facing, speed, time, charIndex);
      const footPhase = state === 'run' ? Math.sin(time * 12) * 3 : state === 'climb' ? Math.sin(time * 9) * 2 : 0;
      ctx.fillStyle = mixColor(bodyColor, '#332a3a', .3);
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
      if (kind === 'crumble') drawCrumbleState(ctx, xx, yy, ww, hh, clamp(s.shake), !!s.gone, time, p);
      else if (kind === 'checkpoint') drawCheckpoint(ctx, xx, yy, ww, hh, !!s.active, time);
      else if (kind === 'goal') drawGoal(ctx, xx, yy, ww, hh, time);
      else if (kind === 'button') drawButton(ctx, xx, yy, ww, hh, !!s.pressed, s.label === undefined ? s.id : s.label, s.color, s.need, s.count, s.mount);
      else if (kind === 'door') drawDoor(ctx, xx, yy, ww, hh, clamp(s.open), s.label === undefined ? s.id : s.label, s.color, !!s.invert, p, clamp(s.timer));
      else if (kind === 'spring') drawSpring(ctx, xx, yy, ww, hh, clamp(s.squash), time);
      else if (kind === 'platform') drawPlatform(ctx, xx, yy, ww, hh, p, !!s.lift, s.color, !!s.active);
      else if (kind === 'hook') drawHook(ctx, xx, yy, ww, hh, !!s.used, time);
      else if (kind === 'scissors') drawScissors(ctx, xx, yy, ww, hh, clamp(s.open), !!s.deadly, time);
      else if (kind === 'wind') drawWind(ctx, xx, yy, ww, hh, finite(s.fx), finite(s.fy), time, s.on === undefined ? 1 : clamp(s.on), clamp(s.warn));
      else if (kind === 'belt') drawBelt(ctx, xx, yy, ww, hh, finite(s.dir, 1), finite(s.speed), time, p);
      else if (kind === 'needles') drawNeedles(ctx, xx, yy, ww, hh, clamp(s.out), time, p);
      else if (kind === 'key') drawKeyProp(ctx, xx, yy, ww, hh, time);
      else if (kind === 'lock') drawLock(ctx, xx, yy, ww, hh, clamp(s.open), p, time);
      else if (kind === 'cloud') drawCloud(ctx, xx, yy, ww, hh, clamp(s.solid), clamp(s.warn), p, time);
      else if (kind === 'balloonStand') drawBalloonStand(ctx, xx, yy, ww, hh, clamp(s.ready), p, time);
      else drawPlatform(ctx, xx, yy, ww, Math.min(hh, 12), p);
    });
  } catch (_) { /* no-op */ }
}

function drawBalloonStand(ctx, x, y, w, h, ready, p, t) {
  try {
    const amount = clamp(ready); const cx = x + w / 2; const floorY = y + h;
    if (amount > 0) {
      const eased = amount * amount * (3 - 2 * amount); const r = 3 + 11 * eased;
      const balloonY = floorY - 14 - eased * (h + 8) + Math.sin(finite(t) * 2.8) * eased * 1.4;
      drawSoftBalloon(ctx, cx + 2, balloonY, r, mixColor(p.accent, '#fff4e2', .58), t, 0, cx + 1, floorY - 15);
    }
    ctx.fillStyle = 'rgba(42,31,42,.22)'; ctx.beginPath(); ctx.ellipse(cx + 1, floorY - 2, Math.min(12, w * .38), 2.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = mixColor(p.tile, '#66727a', .42); ctx.strokeStyle = p.edge; ctx.lineWidth = 1.8;
    roundRect(ctx, cx - 5, floorY - 16, 10, 13, 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = mixColor(p.paper, '#ffffff', .24); roundRect(ctx, cx - 2.8, floorY - 14, 3.5, 8, 1); ctx.fill();
    ctx.fillStyle = p.top; ctx.strokeStyle = p.edge; ctx.lineWidth = 1.5; roundRect(ctx, cx - 10, floorY - 5, 20, 5, 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#74636b'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx + 4, floorY - 13); ctx.quadraticCurveTo(cx + 10, floorY - 18, cx + 8, floorY - 22); ctx.stroke();
    ctx.fillStyle = amount >= 1 ? '#84c98d' : '#e5b95c'; ctx.strokeStyle = p.edge; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, floorY - 9, 1.8, 0, TAU); ctx.fill(); ctx.stroke();
  } catch (_) { /* no-op */ }
}

function drawKeyProp(ctx, x, y, w, h, t) {
  try {
    const bob = Math.sin(finite(t) * 4.2) * 2;
    ctx.fillStyle = 'rgba(53,38,43,.18)'; ctx.beginPath(); ctx.ellipse(finite(x) + w / 2, finite(y) + h - 3, Math.min(9, w * .28), 2, 0, 0, TAU); ctx.fill();
    drawGoldenKey(ctx, x + w / 2, y + h * .48 + bob, Math.min(w, h) / 24, t, true);
    ctx.strokeStyle = `rgba(255,241,151,${.48 + Math.sin(finite(t) * 7) * .2})`; ctx.lineWidth = 1.3;
    for (let i = 0; i < 3; i += 1) { const a = finite(t) * 1.7 + i * TAU / 3; const sx = x + w / 2 + Math.cos(a) * w * .4; const sy = y + h * .45 + Math.sin(a) * h * .35; ctx.beginPath(); ctx.moveTo(sx - 2, sy); ctx.lineTo(sx + 2, sy); ctx.moveTo(sx, sy - 2); ctx.lineTo(sx, sy + 2); ctx.stroke(); }
  } catch (_) { /* no-op */ }
}

function drawLock(ctx, x, y, w, h, open, p, t) {
  try {
    const amount = clamp(open); const yy = finite(y) - finite(h) * amount;
    withState(ctx, () => {
      ctx.globalAlpha = 1 - amount; ctx.translate(0, Math.sin(finite(t) * 3) * amount * .5);
      ctx.fillStyle = 'rgba(36,28,39,.28)'; roundRect(ctx, finite(x) + 4, yy + 5, w, h, 4); ctx.fill();
      ctx.fillStyle = mixColor(p.paper, '#3a3440', .18); ctx.strokeStyle = '#302936'; ctx.lineWidth = 3; roundRect(ctx, x, yy, w, h, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = mixColor(p.tile, '#252b36', .34); roundRect(ctx, x + 4, yy + 5, w - 8, h - 9, 2); ctx.fill();
      ctx.strokeStyle = p.top; ctx.lineWidth = 2;
      for (let by = yy + 13; by < yy + h - 5; by += 14) { ctx.beginPath(); ctx.moveTo(x + 5, by); ctx.lineTo(x + w - 5, by); ctx.stroke(); }
      ctx.fillStyle = '#e9b83f'; ctx.strokeStyle = '#3e3139'; ctx.lineWidth = 2;
      const cy = yy + Math.min(h * .52, 40); roundRect(ctx, x + w * .22, cy - 8, w * .56, 19, 4); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#e9b83f'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x + w / 2, cy - 8, w * .19, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#4a3840'; ctx.beginPath(); ctx.arc(x + w / 2, cy, 2.6, 0, TAU); ctx.fill(); ctx.fillRect(x + w / 2 - 1.4, cy + 1, 2.8, 6);
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x + 6, yy + 7, 2, Math.max(0, h - 14));
    });
  } catch (_) { /* no-op */ }
}

function drawCloud(ctx, x, y, w, h, solid, warn, p, t) {
  try {
    const present = clamp(solid); const warning = clamp(warn); const time = finite(t);
    const flicker = warning > 0 ? .78 + Math.sin(time * 25) * .18 * warning : 1;
    const wobble = Math.sin(time * 17) * warning * 1.4; const scaleX = .72 + present * .28; const scaleY = .58 + present * .42;
    withState(ctx, () => {
      ctx.translate(finite(x) + w / 2 + wobble, finite(y) + h / 2); ctx.scale(scaleX, scaleY); ctx.globalAlpha = (.18 + present * .82) * flicker;
      ctx.fillStyle = mixColor('#f8fbf5', p.sky, .12); ctx.strokeStyle = mixColor(p.edge, '#ffffff', .16); ctx.lineWidth = 2.2 / Math.max(.58, scaleY); ctx.lineJoin = 'round';
      if (present < .18) ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(-w * .4, h * .2); ctx.quadraticCurveTo(-w * .5, -h * .03, -w * .28, -h * .12); ctx.quadraticCurveTo(-w * .2, -h * .43, w * .02, -h * .28); ctx.quadraticCurveTo(w * .25, -h * .45, w * .32, -h * .14); ctx.quadraticCurveTo(w * .52, -h * .05, w * .4, h * .2); ctx.closePath();
      if (present > .04) ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      if (present > .22) { ctx.strokeStyle = 'rgba(255,255,255,.72)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(-w * .26, -h * .08); ctx.quadraticCurveTo(-w * .1, -h * .3, w * .08, -h * .2); ctx.stroke(); ctx.strokeStyle = 'rgba(71,62,77,.2)'; ctx.beginPath(); ctx.moveTo(-w * .31, h * .12); ctx.lineTo(w * .3, h * .12); ctx.stroke(); }
    });
  } catch (_) { /* no-op */ }
}

function drawCrumbleState(ctx, x, y, w, h, shake, gone, t, p) {
  if (gone) {
    ctx.globalAlpha = .24; ctx.strokeStyle = p.edge; ctx.lineWidth = 1.5; ctx.setLineDash([3, 4]); ctx.strokeRect(x + 2, y + 2, w - 4, h - 4); ctx.setLineDash([]); ctx.globalAlpha = 1; return;
  }
  if (shake <= 0) return;
  ctx.translate(Math.sin(t * 55) * shake * 2.5, Math.cos(t * 47) * shake);
  ctx.strokeStyle = '#4d3335'; ctx.lineWidth = 1 + shake * 1.5;
  ctx.beginPath(); ctx.moveTo(x + w * .22, y + 2); ctx.lineTo(x + w * .42, y + h * .38); ctx.lineTo(x + w * .31, y + h * .72); ctx.moveTo(x + w * .42, y + h * .38); ctx.lineTo(x + w * .7, y + h * .55); ctx.lineTo(x + w * .78, y + h - 2); ctx.stroke();
  for (let i = 0; i < 3; i += 1) { ctx.fillStyle = '#e5b878'; ctx.strokeStyle = p.edge; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 7 + i * 8, y + h - 4); ctx.lineTo(x + 10 + i * 8, y + h + 2 + shake * 3); ctx.lineTo(x + 14 + i * 8, y + h - 3); ctx.closePath(); ctx.fill(); ctx.stroke(); }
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

function drawButton(ctx, x, y, w, h, pressed, labelValue, colorValue, needValue, countValue, mountValue) {
  const need = Math.max(1, Math.floor(finite(needValue, 1))); const count = Math.max(0, Math.min(need, Math.floor(finite(countValue))));
  const color = colorOf(colorValue, pressed ? '#67bd88' : '#ef7569');
  const label = String(labelValue || '').slice(0, 5);
  const mount = ['left', 'right', 'ceiling'].includes(mountValue) ? mountValue : 'floor';
  if (mount !== 'floor') { drawMountedButton(ctx, x, y, w, h, pressed, label, color, need, count, mount); return; }
  const lift = pressed ? Math.min(3, h * .45) : 0;
  ctx.fillStyle = 'rgba(30,25,35,.25)'; roundRect(ctx, x + 2, y + h - 1, w, 5, 2); ctx.fill();
  ctx.fillStyle = pressed ? mixColor(color, '#ffffff', .22) : color; ctx.strokeStyle = '#342d38'; ctx.lineWidth = need >= 2 ? 2.8 : 2.2; roundRect(ctx, x + 1, y + lift, w - 2, Math.max(4, h - lift), 3); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff8e5'; ctx.strokeStyle = 'rgba(38,32,42,.65)'; ctx.lineWidth = 2.2; ctx.font = `900 ${Math.max(6, Math.min(9, h * .75))}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (label) { ctx.strokeText(label, x + w / 2, y + lift + (h - lift) / 2); ctx.fillText(label, x + w / 2, y + lift + (h - lift) / 2); }
  if (need >= 2) {
    const r = Math.max(1.4, Math.min(2.4, (w - 8) / (need * 2.7))); const gap = (w - 8) / need;
    for (let i = 0; i < need; i += 1) { ctx.fillStyle = i < count ? '#fff1a4' : 'rgba(57,45,52,.42)'; ctx.beginPath(); ctx.arc(x + 4 + gap * (i + .5), y - 3, r, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#fff6dc'; ctx.strokeStyle = '#342d38'; ctx.lineWidth = 2; ctx.font = '800 7px system-ui,sans-serif'; ctx.textBaseline = 'bottom'; ctx.strokeText(`${count}/${need}`, x + w / 2, y - 5); ctx.fillText(`${count}/${need}`, x + w / 2, y - 5);
  }
}

function drawMountedButton(ctx, x, y, w, h, pressed, label, color, need, count, mount) {
  const depth = pressed ? 3 : 0; const thick = Math.max(6, Math.min(9, Math.min(w, h) * .28));
  let bx = x + 2; let by = y + 2; let bw = w - 4; let bh = thick;
  if (mount === 'left') { bx = x + depth; by = y + 2; bw = thick; bh = h - 4; }
  else if (mount === 'right') { bx = x + w - thick - depth; by = y + 2; bw = thick; bh = h - 4; }
  else by = y - depth;

  ctx.fillStyle = 'rgba(30,25,35,.24)'; roundRect(ctx, bx + 2, by + 2, bw, bh, 3); ctx.fill();
  ctx.fillStyle = pressed ? mixColor(color, '#ffffff', .22) : color; ctx.strokeStyle = '#342d38'; ctx.lineWidth = need >= 2 ? 2.8 : 2.2; roundRect(ctx, bx, by, bw, bh, 3); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.4)';
  if (mount === 'ceiling') ctx.fillRect(bx + 4, by + 2, Math.max(0, bw - 8), 1.2);
  else ctx.fillRect(bx + 2, by + 4, 1.2, Math.max(0, bh - 8));

  if (!label && need < 2) return;
  const panelW = Math.max(15, Math.min(24, w - (mount === 'ceiling' ? 6 : thick + 5)));
  const panelH = need >= 2 ? 21 : 14;
  let px = x + (w - panelW) / 2; let py = y + (h - panelH) / 2 + 2;
  if (mount === 'left') px = x + thick + 3;
  else if (mount === 'right') px = x + w - thick - panelW - 3;
  else py = y + thick + 3;
  px = Math.max(x + 1, Math.min(x + w - panelW - 1, px)); py = Math.max(y + 1, Math.min(y + h - panelH - 1, py));
  ctx.fillStyle = mixColor(color, '#fff8e8', .7); ctx.strokeStyle = '#342d38'; ctx.lineWidth = 1.4; roundRect(ctx, px, py, panelW, panelH, 4); ctx.fill(); ctx.stroke();
  if (label) {
    ctx.fillStyle = '#fff8e5'; ctx.strokeStyle = 'rgba(38,32,42,.7)'; ctx.lineWidth = 2;
    ctx.font = `900 ${Math.max(6, Math.min(8, (panelW - 3) / Math.max(1, label.length) * 1.25))}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const labelY = py + (need >= 2 ? 6 : panelH / 2); ctx.strokeText(label, px + panelW / 2, labelY); ctx.fillText(label, px + panelW / 2, labelY);
  }
  if (need >= 2) {
    ctx.fillStyle = '#463a43'; ctx.font = '800 6px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(`${count}/${need}`, px + panelW / 2, py + 14);
    const gap = Math.min(4, (panelW - 4) / need);
    for (let i = 0; i < need; i += 1) { ctx.fillStyle = i < count ? '#fff1a4' : 'rgba(57,45,52,.42)'; ctx.beginPath(); ctx.arc(px + panelW / 2 + (i - (need - 1) / 2) * gap, py + panelH - 3, 1.2, 0, TAU); ctx.fill(); }
  }
}

function drawDoor(ctx, x, y, w, h, open, labelValue, colorValue, invert, p, timer) {
  const visibleH = h * (1 - open);
  const color = colorOf(colorValue, p.accent);
  const label = String(labelValue || '').slice(0, 5);
  ctx.fillStyle = 'rgba(30,25,35,.22)'; roundRect(ctx, x + 3, y + 3, w, h, 4); ctx.fill();
  ctx.strokeStyle = p.edge; ctx.lineWidth = 3; roundRect(ctx, x, y, w, h, 4); ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, visibleH); ctx.clip();
  ctx.fillStyle = p.paper; ctx.fillRect(x + 3, y, w - 6, h);
  ctx.strokeStyle = p.top; ctx.lineWidth = 3;
  for (let xx = x + 7; xx < x + w; xx += 8) { ctx.beginPath(); ctx.moveTo(xx, y); ctx.lineTo(xx, y + h); ctx.stroke(); }
  ctx.fillStyle = color; ctx.fillRect(x + 3, y, Math.min(5, Math.max(3, w * .18)), h);
  ctx.restore();
  const badgeY = y + Math.max(9, Math.min(h - 9, visibleH - 9));
  const badgeW = Math.max(13, Math.min(w - 4, 8 + label.length * 5));
  ctx.fillStyle = color; ctx.strokeStyle = p.edge; ctx.lineWidth = 1.5; roundRect(ctx, x + (w - badgeW) / 2, badgeY - 6, badgeW, 12, 5); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff8e5'; ctx.strokeStyle = 'rgba(38,32,42,.7)'; ctx.lineWidth = 2; ctx.font = '900 7px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (label) { ctx.strokeText(label, x + w / 2, badgeY); ctx.fillText(label, x + w / 2, badgeY); }
  if (invert) { const mx = Math.min(x + w - 4, x + w / 2 + badgeW / 2 + 4); const my = badgeY - 7; ctx.fillStyle = '#fff4d2'; ctx.strokeStyle = p.edge; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(mx, my, 4.5, 0, TAU); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(mx - 3, my + 3); ctx.lineTo(mx + 3, my - 3); ctx.stroke(); }
  if (timer > 0) { const r = Math.min(10, w * .3); const cy = y + Math.min(h - r - 3, 13); ctx.strokeStyle = 'rgba(255,255,255,.58)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + w / 2, cy, r, -.5 * Math.PI, 1.5 * Math.PI); ctx.stroke(); ctx.strokeStyle = '#ffdf67'; ctx.beginPath(); ctx.arc(x + w / 2, cy, r, -.5 * Math.PI, -.5 * Math.PI + TAU * timer); ctx.stroke(); }
}

function drawSpring(ctx, x, y, w, h, squash, t) {
  const sh = Math.max(4, h * (1 - squash * .62)); const top = y + h - sh;
  ctx.fillStyle = 'rgba(34,28,39,.25)'; roundRect(ctx, x + 2, y + h - 2, w, 5, 2); ctx.fill();
  ctx.strokeStyle = '#342e3a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + 6, y + h - 4); ctx.lineTo(x + w * .35, top + 4); ctx.lineTo(x + w * .65, y + h - 4); ctx.lineTo(x + w - 6, top + 4); ctx.stroke();
  ctx.fillStyle = '#ef756d'; ctx.strokeStyle = '#342e3a'; ctx.lineWidth = 2.2; roundRect(ctx, x + 1, top, w - 2, 6, 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,239,184,.35)'; ctx.fillRect(x + 5, top + 1, w - 10, 1);
}

function drawPlatform(ctx, x, y, w, h, p, lift = false, colorValue, active = false) {
  const color = colorOf(colorValue, p.accent);
  ctx.fillStyle = 'rgba(37,29,41,.25)'; roundRect(ctx, x + 3, y + 4, w, h, 3); ctx.fill();
  ctx.fillStyle = p.paper; ctx.strokeStyle = p.edge; ctx.lineWidth = 2.5; roundRect(ctx, x, y, w, h, 3); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = lift ? color : p.top; ctx.lineWidth = lift ? 3 : 1.5; ctx.beginPath(); ctx.moveTo(x + 5, y + 3); ctx.lineTo(x + w - 5, y + 2); ctx.stroke();
  for (let xx = x + 16; xx < x + w; xx += 32) { ctx.fillStyle = lift ? color : p.accent; ctx.strokeStyle = p.edge; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(xx, y + h / 2, 2.5, 0, TAU); ctx.fill(); ctx.stroke(); }
  if (lift) { const ix = x + w - 7; const iy = y + h / 2; ctx.fillStyle = active ? '#eaff9a' : '#4d5960'; ctx.strokeStyle = p.edge; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ix, iy, 3.2, 0, TAU); ctx.fill(); ctx.stroke(); if (active) { ctx.strokeStyle = color; ctx.globalAlpha = .55; ctx.beginPath(); ctx.arc(ix, iy, 5.5, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; } }
}

function drawBelt(ctx, x, y, w, h, dirValue, speedValue, t, p) {
  const dir = dirValue < 0 ? -1 : 1;
  const speed = Math.min(640, Math.abs(speedValue));
  const top = y + Math.max(3, h * .12); const bandH = Math.max(7, Math.min(13, h * .42));
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = mixColor(p.paper, '#202a34', .62); ctx.fillRect(x, top, w, bandH);
  ctx.strokeStyle = p.edge; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + w, top); ctx.moveTo(x, top + bandH); ctx.lineTo(x + w, top + bandH); ctx.stroke();
  const step = 16; const offset = ((t * speed * dir) % step + step) % step;
  ctx.strokeStyle = mixColor(p.accent, '#ffffff', .2); ctx.lineWidth = 2; ctx.lineJoin = 'round';
  for (let xx = x - step + offset; xx < x + w + step; xx += step) { const cy = top + bandH / 2; ctx.beginPath(); ctx.moveTo(xx - dir * 4, cy - 3); ctx.lineTo(xx + dir * 1, cy); ctx.lineTo(xx - dir * 4, cy + 3); ctx.stroke(); }
  ctx.setLineDash(BELT_DASH); ctx.lineDashOffset = -t * speed * dir; ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, top + 2); ctx.lineTo(x + w, top + 2); ctx.stroke(); ctx.setLineDash(NO_DASH);
  ctx.restore();
}

function drawNeedles(ctx, x, y, w, h, out, t, p) {
  const baseY = y + h - 4; const rise = Math.max(0, h - 8) * out;
  if (out > .25) { ctx.fillStyle = `rgba(239,73,78,${.05 + out * .13 + Math.sin(t * 15) * .025})`; ctx.fillRect(x + 2, y + 2, w - 4, h - 4); }
  ctx.fillStyle = mixColor(p.tile, '#202832', .55); ctx.strokeStyle = p.edge; ctx.lineWidth = 1.8; roundRect(ctx, x + 2, baseY - 2, w - 4, 6, 2); ctx.fill(); ctx.stroke();
  for (let i = 0; i < 3; i += 1) {
    const nx = x + w * (.24 + i * .26); const tipY = baseY - rise - (i === 1 ? 2 : 0) * out;
    if (out <= .015) { ctx.fillStyle = '#1f2932'; ctx.beginPath(); ctx.ellipse(nx, baseY, 2.2, 1.1, 0, 0, TAU); ctx.fill(); continue; }
    ctx.fillStyle = out >= .6 ? '#fff2e0' : '#d8e6e9'; ctx.strokeStyle = '#303641'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(nx - 2.2, baseY); ctx.lineTo(nx - 1.3, tipY + 5); ctx.lineTo(nx, tipY); ctx.lineTo(nx + 1.3, tipY + 5); ctx.lineTo(nx + 2.2, baseY); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (out > .45) { ctx.fillStyle = '#52616b'; ctx.beginPath(); ctx.ellipse(nx, tipY + 5.5, 1, 2, 0, 0, TAU); ctx.fill(); }
  }
  if (out >= .6) { ctx.fillStyle = '#ef4e50'; ctx.fillRect(x + 4, baseY + 1, w - 8, 2); }
  if (out < .6) { const wx = x + w - 7; const wy = y + 7; ctx.fillStyle = out > .18 ? '#ff7c68' : '#f2cd58'; ctx.strokeStyle = p.edge; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(wx, wy - 5); ctx.lineTo(wx + 5, wy + 4); ctx.lineTo(wx - 5, wy + 4); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = p.edge; ctx.font = '900 7px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', wx, wy + 1); }
}

function drawHook(ctx, x, y, w, h, used, t) {
  const cx = x + w / 2; const cy = y + h / 2;
  ctx.strokeStyle = used ? '#f2ca6d' : '#c8b89f'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(cx, cy, Math.min(w, h) * .28, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#625568'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#6c5965'; ctx.beginPath(); ctx.arc(cx, y + 4, 5, 0, TAU); ctx.fill();
  if (used) { ctx.strokeStyle = `rgba(255,230,132,${.35 + Math.sin(t * 6) * .15})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, Math.min(w, h) * .4, 0, TAU); ctx.stroke(); }
}

function drawScissors(ctx, x, y, w, h, open, deadly, t) {
  const cx = x + w * .5; const cy = y + h * .55; const angle = .07 + open * .5; const len = Math.min(w, h) * .43;
  if (deadly) { ctx.fillStyle = `rgba(239,68,68,${.13 + Math.sin(t * 15) * .05})`; ctx.beginPath(); ctx.arc(cx, cy, len * 1.2, 0, TAU); ctx.fill(); }
  ctx.save(); ctx.translate(cx, cy); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const side of [-1, 1]) {
    ctx.save(); ctx.rotate(side * angle);
    ctx.fillStyle = '#dce8e4'; ctx.strokeStyle = '#302c38'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-2, 1); ctx.lineTo(len, -6); ctx.lineTo(len * .92, 4); ctx.lineTo(2, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(len * .82, -4); ctx.stroke(); ctx.restore();
  }
  ctx.fillStyle = '#f06e69'; ctx.strokeStyle = '#302c38'; ctx.lineWidth = 3;
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(-len * .35, side * len * .24, len * .25, len * .17, side * -.28, 0, TAU); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = '#f8d766'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore();
  if (deadly) { ctx.fillStyle = '#ef4e50'; ctx.strokeStyle = '#302c38'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + w - 13, y + 4); ctx.lineTo(x + w - 3, y + 22); ctx.lineTo(x + w - 23, y + 22); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff6dd'; ctx.font = '900 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', x + w - 13, y + 16); }
}

function drawWind(ctx, x, y, w, h, fx, fy, t, on = 1, warn = 0) {
  let saved = false;
  try {
  const active = clamp(on); const warning = clamp(warn);
  const strength = Math.hypot(fx, fy);
  const dx = strength > .001 ? fx / strength : 1;
  const dy = strength > .001 ? fy / strength : 0;
  const pxv = -dy; const pyv = dx;
  const speed = clamp(strength * .075, 36, 240);
  const len = clamp(16 + strength * .012, 20, 54);
  let spacing = 64;
  if (w * h / (spacing * spacing) > 220) spacing = Math.sqrt(w * h / 220);
  const cols = Math.max(1, Math.ceil(w / spacing));
  const rows = Math.max(1, Math.ceil(h / spacing));
  const cellW = w / cols; const cellH = h / rows;
  ctx.save(); saved = true;
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();

  // Several inset paper washes make a cheap, soft-edged band without a large blur.
  ctx.fillStyle = `rgba(126,225,218,${.004 + .014 * active})`; ctx.fillRect(x, y, w, h);
  for (let band = 0; band < 4; band += 1) {
    const inset = Math.min(6 + band * 7, Math.min(w, h) * .18);
    ctx.fillStyle = `rgba(126,225,218,${.003 + .012 * active})`;
    ctx.fillRect(x + inset, y + inset, Math.max(0, w - inset * 2), Math.max(0, h - inset * 2));
  }

  // One deterministic streak per grid cell keeps the entire zone visibly active.
  ctx.globalAlpha = .06 + .44 * active; ctx.strokeStyle = '#eafffb'; ctx.lineWidth = 2.1; ctx.lineCap = 'round';
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const i = row * cols + col;
      const baseX = (col + .16 + seeded(i + 17) * .68) * cellW;
      const baseY = (row + .16 + seeded(i + 53) * .68) * cellH;
      const lx = ((baseX + dx * speed * t) % w + w) % w;
      const ly = ((baseY + dy * speed * t) % h + h) % h;
      const bend = Math.sin(t * 3.2 + i * 1.73) * (2 + len * .045);
      const half = len * (.42 + seeded(i + 91) * .18);
      ctx.beginPath();
      ctx.moveTo(x + lx - dx * half, y + ly - dy * half);
      ctx.quadraticCurveTo(x + lx + pxv * bend, y + ly + pyv * bend, x + lx + dx * half, y + ly + dy * half);
      ctx.stroke();

      // Roughly one scrap per three cells; each follows and wraps with the flow.
      if (active > .12 && (i + row) % 3 === 0) {
        const scrapSpeed = speed * (.68 + seeded(i + 141) * .24);
        const sx = ((baseX + cellW * .31 + dx * scrapSpeed * t) % w + w) % w;
        const sy = ((baseY + cellH * .27 + dy * scrapSpeed * t) % h + h) % h;
        const spin = t * (2.2 + seeded(i + 177) * 3.4) + i;
        const cs = Math.cos(spin); const sn = Math.sin(spin);
        const sw = 4 + seeded(i + 201) * 3; const sh = 2.5 + seeded(i + 229) * 2;
        ctx.globalAlpha = .1 + .56 * active; ctx.fillStyle = i % 2 ? '#ffe17a' : '#f18e83'; ctx.strokeStyle = '#514253'; ctx.lineWidth = .9;
        ctx.beginPath();
        ctx.moveTo(x + sx + cs * sw - sn * sh, y + sy + sn * sw + cs * sh);
        ctx.lineTo(x + sx - cs * sw - sn * sh, y + sy - sn * sw + cs * sh);
        ctx.lineTo(x + sx - cs * sw + sn * sh, y + sy - sn * sw - cs * sh);
        ctx.lineTo(x + sx + cs * sw + sn * sh, y + sy + sn * sw - cs * sh);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.globalAlpha = .06 + .44 * active; ctx.strokeStyle = '#eafffb'; ctx.lineWidth = 2.1;
      }
    }
  }

  // Static chevrons every three tiles make the direction readable at a glance.
  ctx.globalAlpha = .06 + .24 * active; ctx.strokeStyle = '#d8fff7'; ctx.lineWidth = 1.8; ctx.lineJoin = 'round';
  const arrowStep = 96;
  for (let ay = y + arrowStep * .5; ay < y + h; ay += arrowStep) {
    for (let ax = x + arrowStep * .5; ax < x + w; ax += arrowStep) {
      const tipX = ax + dx * 8; const tipY = ay + dy * 8;
      const backX = ax - dx * 8; const backY = ay - dy * 8;
      ctx.beginPath();
      ctx.moveTo(backX + pxv * 5, backY + pyv * 5); ctx.lineTo(tipX, tipY); ctx.lineTo(backX - pxv * 5, backY - pyv * 5); ctx.stroke();
    }
  }
  if (warning > 0) {
    ctx.globalAlpha = (.18 + Math.sin(t * 18) * .08) * warning; ctx.strokeStyle = '#f4fffb'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) { const q = (i + 1) / 5; const cx = x + w * q; const cy = y + h * (.24 + (i % 3) * .25); const half = 4 + warning * 5; ctx.beginPath(); ctx.moveTo(cx - dx * half, cy - dy * half); ctx.lineTo(cx + dx * half, cy + dy * half); ctx.stroke(); }
  }
  ctx.restore(); saved = false;
  } catch (_) { if (saved) { try { ctx.restore(); } catch (_) { /* no-op */ } } }
}

export function drawDye(ctx, surfaceY, worldW, worldH, theme, t) {
  try {
    if (!contextOK(ctx)) return;
    const y = finite(surfaceY); const w = Math.max(1, finite(worldW, 1)); const h = Math.max(y + 1, finite(worldH, y + 1)); const time = finite(t); const p = THEMES[themeOf(theme)];
    withState(ctx, () => {
      const wave = (xx) => y + Math.sin(xx * .045 + time * 2.4) * 3 + Math.sin(xx * .013 - time * 1.6) * 2;
      ctx.globalAlpha = .78; ctx.fillStyle = p.dye;
      ctx.beginPath(); ctx.moveTo(0, wave(0));
      for (let x = 12; x <= w + 12; x += 12) ctx.lineTo(x, wave(x));
      ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = .82; ctx.strokeStyle = mixColor(p.dye, '#ffffff', .62); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, wave(0)); for (let x = 10; x <= w + 10; x += 10) ctx.lineTo(x, wave(x)); ctx.stroke();
      ctx.globalAlpha = .3; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
      for (let i = 0; i < Math.min(48, Math.ceil(w / 34)); i += 1) { const bx = seeded(i + 211) * w; const rise = (time * (15 + seeded(i + 240) * 20) + seeded(i + 320) * Math.max(20, h - y)) % Math.max(20, h - y); const by = h - rise; if (by < y + 5) continue; const r = 1.5 + seeded(i + 290) * 4; ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.stroke(); }
      ctx.save(); ctx.translate(0, y); paperFibres(ctx, w, Math.max(1, h - y), 409, .08); ctx.restore();
    });
  } catch (_) { /* no-op */ }
}

export function spawnEffect(kind, x, y) {
  try {
    const safeKind = ['dust', 'spark', 'poof', 'confetti'].includes(kind) ? kind : 'dust';
    const count = safeKind === 'confetti' ? 18 : safeKind === 'poof' ? 9 : safeKind === 'spark' ? 7 : 6;
    for (let i = 0; i < count; i += 1) {
      const a = safeKind === 'dust' ? Math.PI + Math.random() * Math.PI : Math.random() * TAU;
      const speed = (safeKind === 'confetti' ? 45 : 18) + Math.random() * (safeKind === 'spark' ? 70 : 40);
      particles.push({ kind: safeKind, x: finite(x), y: finite(y), vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - (safeKind === 'confetti' ? 50 : 8), life: safeKind === 'confetti' ? 1.6 : .45 + Math.random() * .45, max: safeKind === 'confetti' ? 1.6 : .8, size: 1.5 + Math.random() * 3, color: CHARACTERS[i % CHARACTERS.length].color, spin: Math.random() * TAU });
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
      ctx.fillStyle = 'rgba(42,32,46,.25)'; ctx.beginPath(); ctx.moveTo(-174, -54); ctx.lineTo(181, -51); ctx.lineTo(174, 57); ctx.lineTo(-179, 53); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff0bc'; ctx.strokeStyle = '#392f3d'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-181, -64); ctx.lineTo(-132, -61); ctx.lineTo(-91, -66); ctx.lineTo(-42, -62); ctx.lineTo(4, -66); ctx.lineTo(52, -61); ctx.lineTo(103, -65); ctx.lineTo(180, -61); ctx.lineTo(177, -28); ctx.lineTo(181, 3); ctx.lineTo(176, 48); ctx.lineTo(115, 46); ctx.lineTo(60, 51); ctx.lineTo(3, 47); ctx.lineTo(-58, 51); ctx.lineTo(-118, 46); ctx.lineTo(-180, 49); ctx.lineTo(-176, 13); ctx.lineTo(-181, -20); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(244,104,94,.42)'; ctx.strokeStyle = 'rgba(57,47,61,.35)'; ctx.lineWidth = 1.5; ctx.save(); ctx.translate(-133, -61); ctx.rotate(-.09); ctx.fillRect(-25, -8, 50, 17); ctx.strokeRect(-25, -8, 50, 17); ctx.restore(); ctx.save(); ctx.translate(133, -60); ctx.rotate(.08); ctx.fillRect(-25, -8, 50, 17); ctx.strokeRect(-25, -8, 50, 17); ctx.restore();
      ctx.font = '900 48px "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 8; ctx.strokeStyle = '#342d39'; ctx.strokeText('毛線綁一起', 0, -10);
      const grad = ctx.createLinearGradient(-130, 0, 130, 0); CHARACTERS.forEach((c, i) => grad.addColorStop(i / Math.max(1, CHARACTERS.length - 1), c.color));
      ctx.fillStyle = grad; ctx.fillText('毛線綁一起', 0, -10);
      ctx.font = '900 14px system-ui, sans-serif'; ctx.fillStyle = '#58465b'; ctx.fillText('Y A R N B O U N D', 0, 27);
      ctx.strokeStyle = CHARACTERS[1].color; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-160, 25); ctx.bezierCurveTo(-125, 48, -98, 11, -65, 31); ctx.stroke();
      ctx.strokeStyle = CHARACTERS[0].color; ctx.beginPath(); ctx.moveTo(65, 31); ctx.bezierCurveTo(103, 7, 126, 50, 161, 25); ctx.stroke();
      for (const side of [-1, 1]) { ctx.fillStyle = side < 0 ? CHARACTERS[1].color : CHARACTERS[0].color; ctx.beginPath(); ctx.arc(side * 164, 25, 9 + Math.sin(time * 2 + side) * .5, 0, TAU); ctx.fill(); }
    });
  } catch (_) { /* no-op */ }
}

export function drawPortrait(ctx, char, x, y, size, t) {
  try {
    if (!contextOK(ctx)) return;
    const index = Math.max(0, Math.min(CHARACTERS.length - 1, Math.floor(finite(char)))) | 0; const xx = finite(x); const yy = finite(y); const ss = Math.max(1, finite(size, 64)); const time = finite(t);
    withState(ctx, () => {
      ctx.fillStyle = 'rgba(38,29,42,.2)'; roundRect(ctx, xx + ss * .04, yy + ss * .06, ss * .94, ss * .94, ss * .12); ctx.fill();
      ctx.fillStyle = mixColor(CHARACTERS[index].color, '#fff1c9', .82); ctx.strokeStyle = '#3a303e'; ctx.lineWidth = Math.max(1.5, ss * .038);
      ctx.beginPath(); ctx.moveTo(xx + ss * .04, yy + ss * .05); ctx.lineTo(xx + ss * .95, yy + ss * .03); ctx.lineTo(xx + ss * .97, yy + ss * .94); ctx.lineTo(xx + ss * .7, yy + ss * .97); ctx.lineTo(xx + ss * .43, yy + ss * .94); ctx.lineTo(xx + ss * .05, yy + ss * .97); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.24)'; ctx.beginPath(); ctx.moveTo(xx + ss * .1, yy + ss * .13); ctx.lineTo(xx + ss * .8, yy + ss * .08); ctx.lineTo(xx + ss * .4, yy + ss * .2); ctx.closePath(); ctx.fill();
      ctx.translate(xx + ss / 2, yy + ss * .55 + Math.sin(time * 2.5 + index) * ss * .015); ctx.scale(ss / 44, ss / 44);
      drawYarnBody(ctx, CHARACTERS[index].color, index); drawAccessory(ctx, index, CHARACTERS[index].color); drawFace(ctx, 'idle', 1, 0, time, index);
    });
  } catch (_) { /* no-op */ }
}
