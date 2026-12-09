// Yarnbound client: menus, networking, input, interpolation, camera and rendering.
import * as art from './art.js';
import * as audio from './audio.js';
import { hostRoom, joinRoom, cleanCode } from './net.js';
import { parseLevel, TILE, T_SOLID, T_ONEWAY, T_SPIKES, DT } from './shared/sim.js';
import { EMOTES } from './shared/emotes.js';

const $ = id => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');

function escapeHtml(t) { return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

// Calls into art/audio must never take the game down.
function safe(fn, ...args) {
  try { return fn && fn(...args); } catch (e) { if (!safe.warned) { console.warn(e); safe.warned = true; } }
}
const CHARS = (art.CHARACTERS && art.CHARACTERS.length >= 8) ? art.CHARACTERS : [
  { name: '紅', color: '#e85d5d' }, { name: '藍', color: '#4f8fe8' },
  { name: '黃', color: '#f2c14e' }, { name: '綠', color: '#5cbf7a' },
  { name: '紫', color: '#9a6be0' }, { name: '橘', color: '#f08a3c' },
  { name: '青', color: '#3cc4d8' }, { name: '棕', color: '#9a6a4a' }];

// ---------------------------------------------------------------------------
// State

const S = {
  net: null, myId: null, code: null,
  lobby: null,
  screen: 'menu',
  level: null,        // { index, total, def, lv (parsed), players: {id -> {name, char}} , tileCache }
  snaps: [],          // [{time, s}]
  paused: false,
  cam: { x: 0, y: 0, scale: 1 },
  ropes: [],          // visual verlet ropes, one per link
  emotes: new Map(),  // id -> {e, until}
  lastPhase: 'play',
  rtt: 0,
};

// ---------------------------------------------------------------------------
// Screens

function show(name) {
  S.screen = name;
  for (const id of ['menu', 'lobby']) $(id).classList.toggle('hidden', id !== name);
  $('hud').classList.toggle('hidden', name !== 'game');
  document.body.classList.toggle('in-game', name === 'game');
  $('btn-emote').classList.toggle('hidden', name !== 'game');
  if (name !== 'game') $('emote-palette').classList.add('hidden');
  if (name !== 'game') setPaused(false);
  updateTouchUI();
  if (name === 'game' && S.touch && innerHeight > innerWidth) toast('把手機橫過來玩比較好操作 📱↔', 3500);
}

function setPaused(p) {
  S.paused = p;
  $('pause').classList.toggle('hidden', !p);
  const host = S.lobby && S.lobby.host === S.myId;
  for (const el of document.querySelectorAll('.host-only')) el.classList.toggle('hidden', !host);
  updateTouchUI();
}

let toastTimer = 0;
function toast(msg, ms = 2200) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------------------------------------------------------------------------
// Menu

const params = new URLSearchParams(location.search);
$('name').value = localStorage.getItem('yb-name') || '';
if (params.get('room')) $('join-code').value = params.get('room').toUpperCase();

function firstGesture() {
  safe(audio.initAudio);
  applyVolume();
  if (S.screen === 'menu') safe(audio.playMusic, 'menu');
}
window.addEventListener('pointerdown', firstGesture, { once: true });
window.addEventListener('keydown', firstGesture, { once: true });

// --- networking (PeerJS; see net.js) ---
function onNetClose(why) {
  S.net = null;
  S.level = null; S.lobby = null;
  if (S.screen !== 'menu') {
    show('menu');
    $('menu-error').textContent = why === 'host-left' ? '房主離開了，房間已關閉' : '';
  }
  safe(audio.playMusic, 'menu');
}
function send(m) { if (S.net) S.net.send(m); }

function setBusy(busy) {
  for (const id of ['btn-create', 'btn-join']) $(id).disabled = busy;
  if (busy) $('menu-error').textContent = '連線中…';
}

async function enter(how) {
  if (S.net) return;
  setBusy(true);
  try {
    const join = { t: 'join', name: myName(), char: prefChar(), cleared: [...myCleared()] };
    S.net = how === 'host'
      ? await hostRoom(onMessage, onNetClose)
      : await joinRoom($('join-code').value, onMessage, onNetClose);
    S.net.send(join);
    $('menu-error').textContent = '';
  } catch (e) {
    $('menu-error').textContent = e.message || '連線失敗，請再試一次';
  } finally {
    setBusy(false);
  }
}
function myName() {
  const n = $('name').value.trim() || '毛球';
  localStorage.setItem('yb-name', n);
  return n;
}
const prefChar = () => Number(localStorage.getItem('yb-char') || 0);
// levels this browser has cleared (unlocks the next ones in any room you play in)
function myCleared() {
  try { return new Set((JSON.parse(localStorage.getItem('yb-cleared')) || []).filter(Number.isInteger)); }
  catch { return new Set(); }
}
function saveCleared(i) {
  const c = myCleared(); c.add(i);
  try { localStorage.setItem('yb-cleared', JSON.stringify([...c].sort((a, b) => a - b))); } catch { /* private mode */ }
}

$('btn-create').onclick = () => { safe(audio.sfx, 'click'); enter('host'); };
$('btn-join').onclick = () => {
  safe(audio.sfx, 'click');
  if (cleanCode($('join-code').value).length !== 4) { $('menu-error').textContent = '請輸入 4 個字母的房間代碼'; return; }
  enter('join');
};
$('join-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-join').click(); });
$('name').addEventListener('keydown', e => { if (e.key === 'Enter') ($('join-code').value ? $('btn-join') : $('btn-create')).click(); });

$('btn-copy').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${S.code}`;
  try { await navigator.clipboard.writeText(url); toast('已複製邀請連結'); }
  catch { prompt('把這個連結傳給朋友：', url); }
};
$('btn-start').onclick = () => { safe(audio.sfx, 'click'); send({ t: 'start', level: S.pick }); };
$('btn-leave').onclick = $('btn-quit').onclick = () => {
  const net = S.net; S.net = null; if (net) net.close();
  S.level = null; S.lobby = null; show('menu'); safe(audio.playMusic, 'menu');
  history.replaceState(null, '', location.pathname);
};
$('btn-resume').onclick = () => setPaused(false);
$('btn-restart').onclick = () => { send({ t: 'restart' }); setPaused(false); };
$('btn-to-lobby').onclick = () => { send({ t: 'lobby' }); setPaused(false); };
// volume: sliders in the pause menu + a mute toggle that is always on screen (remembered)
let muted = localStorage.getItem('yarnbound-muted') === '1';
function applyVolume() {
  safe(audio.setVolume, muted ? 0 : Number($('vol-music').value), muted ? 0 : Number($('vol-sfx').value));
  const b = $('btn-mute');
  b.textContent = muted ? '🔇' : '🔊';
  b.title = b.ariaLabel = muted ? '開啟聲音' : '關閉聲音';
  b.classList.toggle('muted', muted);
}
function toggleMute() {
  muted = !muted;
  try { localStorage.setItem('yarnbound-muted', muted ? '1' : '0'); } catch { /* private mode */ }
  applyVolume();
}
for (const id of ['vol-music', 'vol-sfx']) {
  $(id).oninput = () => { if (muted) { muted = false; try { localStorage.setItem('yarnbound-muted', '0'); } catch {} } applyVolume(); };
}
$('btn-mute').onclick = e => { e.currentTarget.blur(); toggleMute(); };
window.addEventListener('keydown', e => {
  if (e.code === 'KeyM' && !(e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT'))) toggleMute();
});
applyVolume();

// ---------------------------------------------------------------------------
// Lobby

function renderLobby() {
  const L = S.lobby;
  if (!L) return;
  $('room-code').textContent = L.code;
  $('share-hint').textContent = `把房間代碼 ${L.code} 或邀請連結傳給朋友（最多 8 人）`;
  const me = L.players.find(p => p.id === S.myId);
  const list = $('player-list');
  list.innerHTML = '';
  for (const p of L.players) {
    const li = document.createElement('li');
    li.className = 'player';
    const cv = document.createElement('canvas');
    cv.className = 'portrait'; cv.width = cv.height = 48;
    safe(art.drawPortrait, cv.getContext('2d'), p.char, 0, 0, 48, 0);
    const nm = document.createElement('span'); nm.className = 'pname'; nm.textContent = p.name;
    li.append(cv, nm);
    if (p.id === L.host) { const t = document.createElement('span'); t.className = 'tag'; t.textContent = '房主'; li.append(t); }
    if (p.id === S.myId) { const t = document.createElement('span'); t.className = 'tag'; t.textContent = '你'; li.append(t); }
    list.append(li);
  }
  const picker = $('char-picker');
  picker.innerHTML = '';
  CHARS.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'char';
    const taken = L.players.some(p => p.char === i && p.id !== S.myId);
    if (me && me.char === i) b.classList.add('selected');
    if (taken) { b.classList.add('taken'); b.disabled = true; }
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    safe(art.drawPortrait, cv.getContext('2d'), i, 0, 0, 64, 0);
    const s = document.createElement('span'); s.textContent = c.name;
    b.title = c.desc || '';
    b.append(cv, s);
    b.onclick = () => { localStorage.setItem('yb-char', i); send({ t: 'char', char: i }); safe(audio.sfx, 'click'); };
    picker.append(b);
  });
  const host = L.host === S.myId;
  $('host-controls').classList.toggle('hidden', !host);
  $('wait-host').classList.toggle('hidden', host);
  if (host) renderLevelPicker(L);
  if (L.finished) toast('全部過關了！太厲害了 🎉', 5000);
}

// Chapter tabs + a grid of the chapter's levels. Locked levels show a padlock; a level opens
// once the one before it is cleared (by anyone in the room).
function renderLevelPicker(L) {
  const per = L.perChapter || 8, unlocked = L.unlocked || 1, cleared = new Set(L.cleared || []);
  if (!Number.isInteger(S.pick) || S.pick >= unlocked) S.pick = unlocked - 1;
  if (!Number.isInteger(S.tab) || S.tab * per >= unlocked) S.tab = Math.floor(S.pick / per);
  const tabs = $('chapter-tabs');
  tabs.innerHTML = '';
  (L.chapters || []).forEach((name, c) => {
    const b = document.createElement('button');
    const open = c * per < unlocked;
    b.className = 'chapter-tab' + (c === S.tab ? ' selected' : '');
    b.disabled = !open;
    const done = Array.from({ length: per }, (_, i) => cleared.has(c * per + i)).filter(Boolean).length;
    b.innerHTML = `<span>${open ? '' : '🔒 '}${name.split('　')[0]}</span><small>${open ? `${name.split('　')[1] || ''}　${done}/${per}` : '還沒解鎖'}</small>`;
    b.onclick = () => { S.tab = c; safe(audio.sfx, 'click'); renderLevelPicker(L); };
    tabs.append(b);
  });
  const grid = $('level-grid');
  grid.innerHTML = '';
  for (let i = 0; i < per; i++) {
    const li = S.tab * per + i;
    if (li >= L.levels.length) break;
    const b = document.createElement('button');
    const locked = li >= unlocked;
    b.className = 'level-btn' + (li === S.pick ? ' selected' : '') + (cleared.has(li) ? ' cleared' : '');
    b.disabled = locked;
    b.innerHTML = `<b>${S.tab + 1}-${i + 1}</b><span>${locked ? '🔒' : L.levels[li]}</span>${cleared.has(li) ? '<i>✓</i>' : ''}`;
    b.title = locked ? '先通過前一關才會解鎖' : L.levels[li];
    b.onclick = () => { S.pick = li; safe(audio.sfx, 'click'); renderLevelPicker(L); };
    grid.append(b);
  }
  $('btn-start').textContent = `開始 ${Math.floor(S.pick / per) + 1}-${S.pick % per + 1}！`;
}

// ---------------------------------------------------------------------------
// Messages

function onMessage(m) {
  switch (m.t) {
    case 'welcome':
      S.myId = m.id; S.code = m.code;
      history.replaceState(null, '', `?room=${m.code}`);
      $('menu-error').textContent = '';
      break;
    case 'error':
      $('menu-error').textContent = m.msg;
      if (m.fatal && S.net) { const n = S.net; S.net = null; n.close(); }
      break;
    case 'lobby': {
      const wasInGame = S.lobby && S.lobby.inGame;
      S.lobby = m;
      if (!m.inGame) {
        if (S.screen !== 'lobby') { show('lobby'); safe(audio.playMusic, m.finished ? 'victory' : 'menu'); }
        S.level = null;
        renderLobby();
      } else if (S.level) {
        // player list changed mid-game
        for (const p of m.players) S.level.players[p.id] = { name: p.name, char: p.char };
      }
      if (!wasInGame && m.inGame && S.screen === 'lobby' && !S.level) renderLobby();
      break;
    }
    case 'level': startLevel(m); break;
    case 'cleared':
      saveCleared(m.level);
      if (m.level + 1 < (S.level ? S.level.total : 24) && (m.level + 1) % 8 === 0) toast(`解鎖了新的章節！`, 3500);
      break;
    case 'snap':
      S.snaps.push({ time: performance.now(), s: m.s });
      if (S.snaps.length > 30) S.snaps.splice(0, S.snaps.length - 30);
      break;
    case 'events': for (const e of m.list) onGameEvent(e); break;
    case 'event':
      if (m.e === 'join') { toast(`${m.name} 加入了`); safe(audio.sfx, 'join'); }
      if (m.e === 'leave') { toast(`${m.name} 離開了`); safe(audio.sfx, 'leave'); }
      break;
    case 'finished':
      safe(audio.playMusic, 'victory');
      toast(`全部過關！總共失誤 ${m.deaths} 次`, 6000);
      break;
    case 'emote': S.emotes.set(m.id, { e: m.e, until: performance.now() + 2400 }); safe(audio.sfx, 'click', { volume: 0.4 }); break;
    case 'pong': S.rtt = Math.round(performance.now() - m.ts); send({ t: 'rtt', ms: S.rtt }); break;
  }
}

setInterval(() => send({ t: 'ping', ts: performance.now() }), 2000);

function startLevel(m) {
  const lv = parseLevel(m.def);
  const players = {};
  for (const p of m.players) players[p.id] = { name: p.name, char: p.char };
  S.level = { index: m.index, total: m.total, def: m.def, lv, players, tileCache: null, ...doorLabels(lv) };
  S.snaps = [];
  S.ropes = [];
  S.lastPhase = 'play';
  S.camInit = false;
  show('game');
  const per = 8, ch = Number.isInteger(m.def.chapter) ? m.def.chapter : Math.floor(m.index / per);
  const no = Number.isInteger(m.def.inChapter) ? m.def.inChapter : m.index % per;
  $('hud-level').textContent = `${ch + 1}-${no + 1}：${m.def.name}`;
  S.pick = Math.min(m.index + 1, m.total - 1); S.tab = undefined;   // back in the lobby, offer the next level
  safe(audio.playMusic, lv.theme);
  toast((S.touch && m.def.touchHint) || m.def.hint || m.def.name, 6000);
}

// world sounds fade with distance from the camera (lots of scissors snap off-screen)
function hearing(e) {
  const c = S.cam;
  if (!c) return { volume: 1 };
  const d = Math.hypot(e.x - c.x, e.y - c.y);
  const volume = Math.max(0, 1 - d / 700);
  return volume < 0.05 ? null : { volume, pan: Math.max(-1, Math.min(1, (e.x - c.x) / 500)) };
}

const LINK_COLORS = ['#e8604c', '#3a8fd9', '#e9b52c', '#8a5cd1', '#2fa37a', '#e46fb0', '#6b7a8f', '#c77a2e'];
function doorLabels(lv) {
  const order = lv.doors.map((d, i) => i).filter(i => !lv.doors[i].lock).sort((a, b) => lv.doors[a].x - lv.doors[b].x || lv.doors[a].y - lv.doors[b].y);
  const doorInfo = [];
  order.forEach((di, k) => {
    const d = lv.doors[di];
    doorInfo[di] = { label: String(k + 1), color: LINK_COLORS[k % LINK_COLORS.length],
      invert: d.needs.every(g => g.every(t => t[0] === '!')) };
  });
  const lifts = lv.movers.map((m, i) => (m.when || m.riders) ? { color: LINK_COLORS[(order.length + i) % LINK_COLORS.length] } : null);
  const buttonInfo = lv.buttons.map(b => {
    const labels = [], colors = [];
    lv.doors.forEach((d, di) => {
      if (d.needs.some(g => g.some(t => t.replace('!', '') === b.id))) { labels.push(doorInfo[di].label); colors.push(doorInfo[di].color); }
    });
    lv.movers.forEach((m, i) => { if (m.when && m.when.includes(b.id)) { labels.push('↑'); colors.push(lifts[i].color); } });
    return { label: labels.join('·') || '?', color: colors[0] || '#999999' };
  });
  return { doorInfo, buttonInfo, lifts };
}

function onGameEvent(e) {
  const me = e.id === S.myId;
  const near = { volume: me ? 1 : 0.55 };
  switch (e.e) {
    case 'jump': safe(audio.sfx, 'jump', near); safe(art.spawnEffect, 'dust', e.x, e.y + 13); break;
    case 'land': safe(audio.sfx, 'land', near); safe(art.spawnEffect, 'dust', e.x, e.y + 13); break;
    case 'grab': safe(audio.sfx, 'grab', near); break;
    case 'release': safe(audio.sfx, 'release', near); break;
    case 'taut': safe(audio.sfx, 'taut', { volume: 0.5 }); break;
    case 'climb': safe(audio.sfx, 'climb', near); break;
    case 'spring': safe(audio.sfx, 'spring'); safe(art.spawnEffect, 'spark', e.x, e.y + 13); break;
    case 'button': safe(audio.sfx, 'press'); break;
    case 'balloon': safe(audio.sfx, 'balloon', near); if (me) toast('拿到氣球！往上飄～按「下」戳破'); break;
    case 'pop': safe(audio.sfx, 'pop', near); safe(art.spawnEffect, 'poof', e.x, e.y); break;
    case 'door': safe(audio.sfx, 'door'); break;
    case 'crumble': { const v = hearing(e); if (v) safe(audio.sfx, 'crumble', v); safe(art.spawnEffect, 'dust', e.x, e.y); break; }
    case 'scissors': { const v = hearing(e); if (v) safe(audio.sfx, 'scissors', v); break; }
    case 'timer': safe(audio.sfx, 'timer', { volume: 0.7 }); break;
    case 'needles': { const v = hearing(e); if (v) safe(audio.sfx, 'needles', { ...v, volume: v.volume * 0.6 }); break; }
    case 'checkpoint': safe(audio.sfx, 'checkpoint'); safe(art.spawnEffect, 'spark', e.x, e.y); toast('存檔點！'); break;
    case 'death': safe(audio.sfx, 'death'); safe(art.spawnEffect, 'poof', e.x, e.y); toast('全員倒下…回到存檔點'); break;
    case 'down':
      safe(audio.sfx, 'down', near); safe(art.spawnEffect, 'poof', e.x, e.y + 8);
      if (me) toast('你被打扁了！等隊友過來碰你一下就能復活'); break;
    case 'revive': safe(audio.sfx, 'revive', near); safe(art.spawnEffect, 'spark', e.x, e.y); if (me) toast('復活了！'); break;
    case 'key': safe(audio.sfx, 'key', near); safe(art.spawnEffect, 'spark', e.x, e.y); toast(me ? '拿到鑰匙了！帶去開鎖住的門' : '有人拿到鑰匙了！'); break;
    case 'unlock': safe(audio.sfx, 'unlock'); safe(art.spawnEffect, 'confetti', e.x, e.y); toast('門打開了！'); break;
    case 'gust': { const v = hearing(e); if (v) safe(audio.sfx, 'gust', { ...v, volume: v.volume * 0.7 }); break; }
    case 'respawn': safe(audio.sfx, 'respawn'); S.ropes = []; break;
    case 'win':
      safe(audio.sfx, 'win');
      for (let i = 0; i < 6; i++) safe(art.spawnEffect, 'confetti', e.x + (i - 3) * 20, e.y);
      toast('過關！🎉', 3000);
      break;
  }
}

// ---------------------------------------------------------------------------
// Input: keyboard + gamepad

const keys = new Set();
const tapped = new Set();   // keys pressed since the last poll (so a quick tap is never lost)
const KEYMAP = {
  l: ['ArrowLeft', 'KeyA'], r: ['ArrowRight', 'KeyD'], u: ['ArrowUp', 'KeyW'], d: ['ArrowDown', 'KeyS'],
  j: ['Space', 'ArrowUp', 'KeyW', 'KeyZ'], g: ['ShiftLeft', 'ShiftRight', 'KeyK', 'KeyX'],
};
window.addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  if (S.screen === 'game') {
    if (e.code === 'Escape') { setPaused(!S.paused); e.preventDefault(); return; }
    if (/^Digit[1-8]$/.test(e.code)) send({ t: 'emote', e: EMOTES[Number(e.code[5]) - 1].e });
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  }
  keys.add(e.code);
  tapped.add(e.code);
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());


// ---------------------------------------------------------------------------
// Emote palette (😀 button; keys 1–8 send directly)

for (const [i, em] of EMOTES.entries()) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'emote-pick'; b.title = `${em.name}（${i + 1}）`;
  b.innerHTML = `<span>${em.e}</span><small>${em.name}</small>`;
  b.onclick = () => { send({ t: 'emote', e: em.e }); $('emote-palette').classList.add('hidden'); };
  $('emote-palette').append(b);
}
function toggleEmotes() { $('emote-palette').classList.toggle('hidden'); }
$('btn-emote').onclick = e => { e.currentTarget.blur(); toggleEmotes(); };

// ---------------------------------------------------------------------------
// Input: touch (on-screen joystick + buttons for phones and tablets)

const touchK = { l: false, r: false, u: false, d: false, j: false, g: false };
let touchJumpTap = false, grabGraceUntil = 0;
const padPointers = new Set();
const btnPointers = new Map();   // pointerId -> data-k of the button under the finger
function enableTouch() {
  if (S.touch) return;
  S.touch = true;
  document.body.classList.add('touch');
  updateTouchUI();
}
function updateTouchUI() {
  const el = $('touch');
  if (el) el.classList.toggle('hidden', !(S.touch && S.screen === 'game' && !S.paused));
  if (S.paused || S.screen !== 'game') resetTouch();
}
if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches) enableTouch();
window.addEventListener('touchstart', enableTouch, { passive: true });

function setPad(e) {
  const pad = $('tpad'), r = pad.getBoundingClientRect();
  const R = r.width / 2;
  let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
  const len = Math.hypot(dx, dy), max = R * 0.7;
  if (len > max) { dx *= max / len; dy *= max / len; }
  $('tknob').style.transform = `translate(${dx}px, ${dy}px)`;
  const nx = dx / R, ny = dy / R;
  touchK.l = nx < -0.22; touchK.r = nx > 0.22;
  touchK.u = ny < -0.38; touchK.d = ny > 0.42;
}
function clearPad() {
  touchK.l = touchK.r = touchK.u = touchK.d = false;
  $('tknob').style.transform = '';
}
function refreshButtons() {
  const held = new Set(btnPointers.values());
  const wasG = touchK.g;
  touchK.j = held.has('j');
  touchK.g = held.has('g');
  if (wasG && !touchK.g) grabGraceUntil = performance.now() + 140;   // sliding 抓 → 跳 still wall-jumps
  if (held.has('map')) keys.add('Tab'); else keys.delete('Tab');
  for (const b of document.querySelectorAll('#touch .tbtn')) b.classList.toggle('on', held.has(b.dataset.k));
}
function resetTouch() {
  padPointers.clear(); btnPointers.clear();
  if ($('tknob')) clearPad();
  touchK.j = touchK.g = false;
  keys.delete('Tab');
  for (const b of document.querySelectorAll('#touch .tbtn.on')) b.classList.remove('on');
}
function buttonAt(x, y) {
  const el = document.elementFromPoint(x, y);
  const b = el && el.closest && el.closest('#touch .tbtn');
  return b ? b.dataset.k : null;
}
$('touch').addEventListener('pointerdown', e => {
  e.preventDefault();
  enableTouch();
  if (e.target.closest('#tpad')) { padPointers.add(e.pointerId); setPad(e); return; }
  const k = e.target.closest('.tbtn') && e.target.closest('.tbtn').dataset.k;
  if (!k) return;
  if (k === 'pause') { setPaused(true); return; }
  if (k === 'emote') { toggleEmotes(); return; }
  if (k === 'j') touchJumpTap = true;
  btnPointers.set(e.pointerId, k);
  refreshButtons();
});
window.addEventListener('pointermove', e => {
  if (padPointers.has(e.pointerId)) { setPad(e); return; }
  if (!btnPointers.has(e.pointerId)) return;
  const k = buttonAt(e.clientX, e.clientY);
  if (k && k !== btnPointers.get(e.pointerId) && (k === 'j' || k === 'g')) {
    if (k === 'j') touchJumpTap = true;
    btnPointers.set(e.pointerId, k);
    refreshButtons();
  }
});
function pointerEnd(e) {
  if (padPointers.delete(e.pointerId)) { if (!padPointers.size) clearPad(); return; }
  if (btnPointers.delete(e.pointerId)) refreshButtons();
}
window.addEventListener('pointerup', pointerEnd);
window.addEventListener('pointercancel', pointerEnd);
$('touch').addEventListener('contextmenu', e => e.preventDefault());

let lastSent = '', lastSentAt = 0;
function pollInput() {
  const k = { l: false, r: false, u: false, d: false, j: false, g: false };
  if (!S.paused) {
    for (const [name, codes] of Object.entries(KEYMAP)) k[name] = codes.some(c => keys.has(c) || tapped.has(c));
    for (const n in touchK) k[n] ||= touchK[n];
    k.j ||= touchJumpTap;
    k.g ||= performance.now() < grabGraceUntil;
    for (const gp of navigator.getGamepads ? navigator.getGamepads() : []) {
      if (!gp) continue;
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, b = i => gp.buttons[i] && gp.buttons[i].pressed;
      k.l ||= ax < -0.4 || b(14); k.r ||= ax > 0.4 || b(15);
      k.u ||= ay < -0.5 || b(12); k.d ||= ay > 0.5 || b(13);
      k.j ||= b(0); k.g ||= b(1) || b(2) || b(5) || b(7);
    }
  }
  tapped.clear();
  touchJumpTap = false;
  const s = JSON.stringify(k);
  const now = performance.now();
  if (s !== lastSent || now - lastSentAt > 250) {
    send({ t: 'input', k });
    lastSent = s; lastSentAt = now;
  }
}

// ---------------------------------------------------------------------------
// Interpolation

const INTERP_DELAY = 60; // ms

function sampleState(now) {
  const snaps = S.snaps;
  if (!snaps.length) return null;
  const t = now - INTERP_DELAY;
  let a = snaps[0], b = snaps[snaps.length - 1];
  for (let i = snaps.length - 1; i > 0; i--) {
    if (snaps[i - 1].time <= t) { a = snaps[i - 1]; b = snaps[i]; break; }
  }
  if (t >= b.time) a = b;
  const k = a === b ? 0 : Math.max(0, Math.min(1, (t - a.time) / (b.time - a.time)));
  const sa = a.s, sb = b.s;
  const byId = new Map(sa.players.map(p => [p[0], p]));
  const players = sb.players.map(pb => {
    const pa = byId.get(pb[0]) || pb;
    const info = S.level.players[pb[0]] || { name: '?', char: 0 };
    // no smoothing across teleports (respawn)
    const jump = Math.abs(pa[1] - pb[1]) > 200 || Math.abs(pa[2] - pb[2]) > 200;
    const kk = jump ? 1 : k;
    return {
      id: pb[0], x: lerp(pa[1], pb[1], kk), y: lerp(pa[2], pb[2], kk), vx: pb[3], vy: pb[4],
      facing: pb[5], state: pb[6], hasKey: pb[7] > 0, balloon: pb[8] || 0, w: 22, h: 26, char: info.char, name: info.name, isMe: pb[0] === S.myId,
    };
  });
  return {
    s: sb, players,
    movers: sb.movers.map((m, i) => { const ma = sa.movers[i] || m; return [lerp(ma[0], m[0], k), lerp(ma[1], m[1], k)]; }),
    cutters: (sb.cutters || []).map((c, i) => { if (!c) return null; const ca = (sa.cutters && sa.cutters[i]) || c; return [lerp(ca[0], c[0], k), lerp(ca[1], c[1], k)]; }),
  };
}
const lerp = (a, b, k) => a + (b - a) * k;

// ---------------------------------------------------------------------------
// Visual yarn (verlet, collides with tiles; gameplay uses the straight-line length)

const ROPE_N = 12;
function updateRopes(st, dt) {
  const ps = st.players, links = st.s.links;
  while (S.ropes.length > links.length) S.ropes.pop();
  for (let i = 0; i < links.length; i++) {
    const a = ps[i], b = ps[i + 1];
    if (!a || !b) continue;
    const ax = a.x + 11, ay = a.y + 15, bx = b.x + 11, by = b.y + 15;
    let r = S.ropes[i];
    if (!r || r.a !== a.id || r.b !== b.id) {
      r = S.ropes[i] = { a: a.id, b: b.id, pts: [] };
      for (let j = 0; j < ROPE_N; j++) {
        const k = j / (ROPE_N - 1);
        const x = lerp(ax, bx, k), y = lerp(ay, by, k);
        r.pts.push({ x, y, px: x, py: y });
      }
    }
    const len = links[i];
    const seg = len / (ROPE_N - 1);
    const pts = r.pts;
    const g = 900 * dt * dt;
    for (let j = 1; j < ROPE_N - 1; j++) {
      const p = pts[j];
      const vx = (p.x - p.px) * 0.98, vy = (p.y - p.py) * 0.98;
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + g;
    }
    pts[0].x = ax; pts[0].y = ay; pts[ROPE_N - 1].x = bx; pts[ROPE_N - 1].y = by;
    for (let it = 0; it < 10; it++) {
      for (let j = 0; j < ROPE_N - 1; j++) {
        const p = pts[j], q = pts[j + 1];
        const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.001;
        if (d <= seg) continue;
        const diff = (d - seg) / d;
        const pinP = j === 0, pinQ = j + 1 === ROPE_N - 1;
        const wp = pinP ? 0 : (pinQ ? 1 : 0.5), wq = pinQ ? 0 : (pinP ? 1 : 0.5);
        p.x += dx * diff * wp; p.y += dy * diff * wp;
        q.x -= dx * diff * wq; q.y -= dy * diff * wq;
      }
      for (let j = 1; j < ROPE_N - 1; j++) collidePoint(pts[j]);
    }
    const d = Math.hypot(bx - ax, by - ay);
    r.tension = Math.max(0, Math.min(1, (d / len - 0.75) / 0.25));
    r.ca = CHARS[a.char] ? CHARS[a.char].color : '#fff';
    r.cb = CHARS[b.char] ? CHARS[b.char].color : '#fff';
  }
}

function collidePoint(p) {
  const lv = S.level.lv;
  const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
  if (tx < 0 || ty < 0 || tx >= lv.w || ty >= lv.h) return;
  if (lv.tiles[ty * lv.w + tx] !== T_SOLID) return;
  // push out along the shallowest axis
  const l = p.x - tx * TILE, r = (tx + 1) * TILE - p.x, u = p.y - ty * TILE, d = (ty + 1) * TILE - p.y;
  const m = Math.min(l, r, u, d);
  if (m === u) p.y = ty * TILE - 0.1; else if (m === d) p.y = (ty + 1) * TILE + 0.1;
  else if (m === l) p.x = tx * TILE - 0.1; else p.x = (tx + 1) * TILE + 0.1;
}

// ---------------------------------------------------------------------------
// Rendering

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
  S.dpr = dpr;
}
window.addEventListener('resize', resize);
resize();

function buildTileCache() {
  const L = S.level, lv = L.lv;
  // pre-rendered in strips ≤ 4096 px wide (long levels would exceed phone canvas limits)
  const STRIP = 128;   // tiles
  const strips = [];
  for (let sx = 0; sx < lv.w; sx += STRIP) {
    const cv = document.createElement('canvas');
    cv.width = Math.min(STRIP, lv.w - sx) * TILE; cv.height = lv.h * TILE;
    strips.push({ x: sx * TILE, cv, c: cv.getContext('2d') });
  }
  // tile kind as the art draws it: solid / slick (can't grab) / belt / oneway / spikes
  const kindAt = (x, y) => {
    if (x < 0 || y < 0 || x >= lv.w || y >= lv.h) return -1;
    const i = y * lv.w + x, v = lv.tiles[i];
    if (v === T_SOLID) return lv.crumbleAt.has(i) ? 'crumble' : lv.slick[i] ? 'slick' : lv.belt[i] ? 'belt' : 'solid';
    return v === T_ONEWAY ? 'oneway' : v === T_SPIKES ? (lv.spikeDown.has(i) ? 'spikesDown' : 'spikes') : null;
  };
  for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
    const t = kindAt(x, y);
    if (!t || t === 'crumble' || lv.cloudAt.has(y * lv.w + x) || lv.soloAt.has(y * lv.w + x)) continue;   // drawn live
    const same = (xx, yy) => kindAt(xx, yy) === t || (t !== 'oneway' && t !== 'spikes' && t !== 'spikesDown' && kindAt(xx, yy) === -1 && yy >= 0 && yy < lv.h);
    const mask = (same(x, y - 1) ? 1 : 0) | (same(x + 1, y) ? 2 : 0) | (same(x, y + 1) ? 4 : 0) | (same(x - 1, y) ? 8 : 0);
    // draw into its own strip and, near an edge, the neighbour (tile art may overhang a little)
    for (const st of strips) {
      if (x * TILE < st.x - TILE || x * TILE > st.x + st.cv.width) continue;
      st.c.save(); st.c.translate(-st.x, 0);
      safe(art.drawTile, st.c, t, x * TILE, y * TILE, mask, lv.theme, 0);
      st.c.restore();
    }
  }
  L.tileCache = strips.map(({ x, cv }) => ({ x, cv }));
  // conveyor runs (one prop per horizontal run of same-direction belt tiles)
  L.belts = [];
  for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
    const d = lv.belt[y * lv.w + x];
    if (!d || (x > 0 && lv.belt[y * lv.w + x - 1] === d)) continue;
    let n = 1;
    while (x + n < lv.w && lv.belt[y * lv.w + x + n] === d) n++;
    L.belts.push({ x: x * TILE, y: y * TILE, w: n * TILE, dir: d });
  }
  // paper blocks: one small pre-rendered tile per neighbour mask
  const isCr = (x, y) => lv.crumbleAt.has(y * lv.w + x) && x >= 0 && x < lv.w;
  const sprites = new Map();
  L.crumbleSprites = lv.crumbles.map(cr => {
    const x = cr.x / TILE, y = cr.y / TILE;
    const mask = (isCr(x, y - 1) ? 1 : 0) | (isCr(x + 1, y) ? 2 : 0) | (isCr(x, y + 1) ? 4 : 0) | (isCr(x - 1, y) ? 8 : 0);
    if (!sprites.has(mask)) {
      const sc = document.createElement('canvas');
      sc.width = TILE + 16; sc.height = TILE + 16;   // room for outlines and shadows
      const sctx = sc.getContext('2d');
      sctx.translate(8, 8);
      safe(art.drawTile, sctx, 'crumble', 0, 0, mask, lv.theme, 0);
      sprites.set(mask, sc);
    }
    return sprites.get(mask);
  });
}

function updateCamera(st, dt, vw, vh) {
  const ps = st.players;
  if (!ps.length) return;
  const lv = S.level.lv;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of ps) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + p.w);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y + p.h);
  }
  if (keys.has('Tab')) {   // hold Tab: whole-level overview
    const sc = Math.min(vw / (lv.w * TILE), (vh - 40) / (lv.h * TILE));
    const cam = S.cam, f = 1 - Math.exp(-dt * 8);
    cam.x += (lv.w * TILE / 2 - cam.x) * f; cam.y += (lv.h * TILE / 2 - cam.y) * f; cam.scale += (sc - cam.scale) * f;
    return;
  }
  const base = Math.max(0.5, Math.min(2.4, vh / (15 * TILE), vw / (22 * TILE)));   // narrow phones: keep ~20 tiles across
  const needW = (maxX - minX) + 12 * TILE, needH = (maxY - minY) + 8 * TILE;
  let scale = Math.min(base, vw / needW, vh / needH);
  scale = Math.max(base * 0.55, scale);
  // keep the whole level height visible if it is short
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2 - 1 * TILE;
  const cam = S.cam;
  if (!S.camInit) { cam.x = cx; cam.y = cy; cam.scale = scale; S.camInit = true; }
  const f = 1 - Math.exp(-dt * 5);
  cam.x += (cx - cam.x) * f; cam.y += (cy - cam.y) * f; cam.scale += (scale - cam.scale) * (1 - Math.exp(-dt * 2));
  // clamp to the level
  const halfW = vw / cam.scale / 2, halfH = vh / cam.scale / 2;
  const W = lv.w * TILE, H = lv.h * TILE;
  cam.x = W > 2 * halfW ? Math.max(halfW, Math.min(W - halfW, cam.x)) : W / 2;
  cam.y = H > 2 * halfH ? Math.max(halfH, Math.min(H - halfH + 2 * TILE, cam.y)) : H / 2;
}

let lastFrame = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const t = now / 1000;
  const W = canvas.width, H = canvas.height, dpr = S.dpr;
  const vw = W / dpr, vh = H / dpr;

  if (S.screen === 'menu') drawLogo(t);
  if (S.screen !== 'game' || !S.level) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    safe(art.drawBackground, ctx, vw, vh, t * 20, 0, 'yarnroom', t);
    return;
  }

  pollInput();
  const st = sampleState(now);
  const L = S.level, lv = L.lv;
  if (!L.tileCache) buildTileCache();

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  if (!st) { safe(art.drawBackground, ctx, vw, vh, 0, 0, lv.theme, t); return; }
  updateCamera(st, dt, vw, vh);
  updateRopes(st, dt);
  const cam = S.cam;
  safe(art.drawBackground, ctx, vw, vh, cam.x, cam.y, lv.theme, t);

  // world transform
  const sc = cam.scale;
  ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * (vw / 2 - cam.x * sc), dpr * (vh / 2 - cam.y * sc));

  // props behind players
  const s = st.s;
  if (lv.goal) safe(art.drawProp, ctx, 'goal', lv.goal.x, lv.goal.y, lv.goal.w, lv.goal.h, {}, lv.theme, t);
  lv.checkpoints.forEach((c, i) => {
    if (c.start) return;
    safe(art.drawProp, ctx, 'checkpoint', c.x, c.y, c.w, c.h, { active: i <= s.cp }, lv.theme, t);
  });
  lv.hooks.forEach((h, i) => safe(art.drawProp, ctx, 'hook', h.x, h.y, h.w, h.h, { used: !!s.hooks[i] }, lv.theme, t));
  lv.doors.forEach((d, i) => d.lock
    ? safe(art.drawProp, ctx, 'lock', d.x, d.y, d.w, d.h, { open: s.doors[i] || 0 }, lv.theme, t)
    : safe(art.drawProp, ctx, 'door', d.x, d.y, d.w, d.h,
      { open: s.doors[i] || 0, id: L.doorInfo[i].label, ...L.doorInfo[i], timer: (s.timers && s.timers[i]) || 0 }, lv.theme, t));
  lv.keys.forEach((k, i) => {
    const at = s.keys ? s.keys[i] : [k.x, k.y];
    if (at) safe(art.drawProp, ctx, 'key', at[0], at[1], k.w, k.h, {}, lv.theme, t);
  });

  for (const st of L.tileCache) ctx.drawImage(st.cv, st.x, 0);

  // paper blocks: wobble while about to tear, gone for a while after
  lv.crumbles.forEach((cr, i) => {
    const k = s.crumbles ? s.crumbles[i] : 0;
    const gone = k === -1, shake = gone ? 0 : (k || 0);
    if (!gone && L.crumbleSprites) {
      const j = shake ? Math.sin(t * 60 + i) * 1.5 * shake : 0;
      ctx.drawImage(L.crumbleSprites[i], cr.x - 8 + j, cr.y - 8 + shake * 2);
    }
    if (gone || shake) safe(art.drawProp, ctx, 'crumble', cr.x, cr.y, TILE, TILE, { shake, gone }, lv.theme, t);
  });

  if (st.players.length === 1) for (const i of lv.soloAt)   // ledges only a lone player gets
    safe(art.drawTile, ctx, 'oneway', (i % lv.w) * TILE, Math.floor(i / lv.w) * TILE, 0, lv.theme, t);
  lv.clouds.forEach((c, i) => {
    const v = s.clouds ? s.clouds[i] : 1;
    safe(art.drawProp, ctx, 'cloud', c.x, c.y, TILE, TILE, { solid: Math.abs(v), warn: v < 0 ? 1 : 0 }, lv.theme, t);
  });
  lv.balloons.forEach((b, i) => safe(art.drawProp, ctx, 'balloonStand', b.x, b.y, b.w, b.h,
    { ready: s.balloons ? s.balloons[i] : 1 }, lv.theme, t));
  const alone = st.players.length === 1;
  lv.buttons.forEach((b, i) => (b.only && (b.only === 'solo') !== alone) || safe(art.drawProp, ctx, 'button', b.x, b.y, b.w, b.h, {
    mount: b.mount || 'floor', pressed: !!s.buttons[i], id: L.buttonInfo[i].label, ...L.buttonInfo[i],
    need: (s.needs && s.needs[i]) || b.need || 1, count: (s.counts && s.counts[i]) || 0,
  }, lv.theme, t));
  lv.springs.forEach((sp, i) => safe(art.drawProp, ctx, 'spring', sp.x, sp.y, sp.w, sp.h, { squash: s.springs[i] || 0 }, lv.theme, t));
  lv.movers.forEach((m, i) => {
    const p = st.movers[i] || [m.x, m.y];
    const lift = L.lifts[i];
    safe(art.drawProp, ctx, 'platform', p[0], p[1], m.w, m.h,
      !lift ? {} : m.riders
        ? { lift: true, color: lift.color, count: (s.loads && s.loads[i] && s.loads[i][0]) || 0, need: (s.loads && s.loads[i] && s.loads[i][1]) || 1,
            active: !!(s.loads && s.loads[i] && s.loads[i][0] >= s.loads[i][1]) }
        : { lift: true, color: lift.color, active: [...m.when].some(id => lv.buttons.some((b, bi) => b.id === id && s.buttons[bi])) }, lv.theme, t);
  });
  for (const bt of L.belts || []) safe(art.drawProp, ctx, 'belt', bt.x, bt.y, bt.w, TILE, { dir: bt.dir, speed: lv.beltSpeed }, lv.theme, t);
  lv.needles.forEach((n, i) => safe(art.drawProp, ctx, 'needles', n.x, n.y, TILE, TILE, { out: (s.needles && s.needles[i]) || 0 }, lv.theme, t));
  lv.scissors.forEach((sc, i) => {
    const k = s.scissors ? s.scissors[i] : 1;
    const pos = st.cutters[i] || [sc.x, sc.y];
    safe(art.drawProp, ctx, 'scissors', pos[0], pos[1], sc.w, sc.h, { open: k === -1 ? 0 : k, deadly: k === -1 }, lv.theme, t);
  });
  lv.winds.forEach((wz, i) => {
    const g = s.winds ? s.winds[i] : 1;
    safe(art.drawProp, ctx, 'wind', wz.x, wz.y, wz.w, wz.h,
      { fx: wz.fx, fy: wz.fy, on: Array.isArray(g) ? g[0] : 1, warn: Array.isArray(g) ? g[1] : 0 }, lv.theme, t);
  });
  if (s.dye != null) safe(art.drawDye, ctx, s.dye, lv.w * TILE, lv.h * TILE, lv.theme, t);

  // yarn behind the critters
  for (const r of S.ropes) safe(art.drawRope, ctx, r.pts, r.tension || 0, r.ca, r.cb, t);
  for (const p of st.players) {
    if (p.state === 'dead') continue;
    safe(art.drawPlayer, ctx, p, t);
  }
  safe(art.drawEffects, ctx, dt, t);

  // emotes
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '22px system-ui, sans-serif';
  for (const p of st.players) {
    const em = S.emotes.get(p.id);
    if (!em || em.until <= now) continue;
    const pop = Math.min(1, (2400 - (em.until - now)) / 120), bx = p.x + 11, by = p.y - 44 - 3 * Math.sin((em.until - now) / 140);
    ctx.save(); ctx.translate(bx, by); ctx.scale(pop, pop);
    ctx.fillStyle = 'rgba(255, 250, 235, 0.95)'; ctx.strokeStyle = '#3a303e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.moveTo(-5, 15); ctx.lineTo(0, 24); ctx.lineTo(5, 15);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#000'; ctx.fillText(em.e, 0, 1);
    ctx.restore();
  }
  ctx.textBaseline = 'alphabetic';

  // dead overlay
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (s.phase === 'dead') {
    ctx.fillStyle = 'rgba(40, 20, 30, 0.25)';
    ctx.fillRect(0, 0, vw, vh);
  }
  if (s.phase !== S.lastPhase) S.lastPhase = s.phase;

  $('hud-deaths').textContent = `失誤 ${s.deaths}`;
  // keys: an empty slot until someone picks one up; ✓ once it opened its lock
  const held = s.keyHeld || [];
  const keyHtml = held.map(h => {
    if (h === -1) return '<b class="key used" title="已用來開門">🔑<i>✓</i></b>';
    if (h) {
      const who = (S.level.players[h] || {}).name || '';
      return `<b class="key got" title="${escapeHtml(who)} 拿著">🔑<small>${escapeHtml(who)}</small></b>`;
    }
    return '<b class="key none" title="還沒拿到">🔑</b>';
  }).join('');
  if ($('hud-keys').dataset.k !== keyHtml) { $('hud-keys').innerHTML = keyHtml; $('hud-keys').dataset.k = keyHtml; }
  $('hud-keys').classList.toggle('hidden', !held.length);
  $('hud-players').textContent = `${st.players.length} 人　${S.rtt} ms`;
}
requestAnimationFrame(frame);

function drawLogo(t) {
  const lc = $('logo');
  const c = lc.getContext('2d');
  c.clearRect(0, 0, lc.width, lc.height);
  safe(art.drawLogo, c, lc.width / 2, lc.height / 2, 1, t);
}

show('menu');
