let audioCtx = null;
let masterGain = null;
let musicBus = null;
let effectsBus = null;
let activeMusic = null;
let musicLevel = 0.58;
let effectsLevel = 0.72;
let noiseBuffer = null;
let musicSerial = 0;

const TRACKS = Object.freeze({
  menu: { bpm: 96, root: 57, wave: 'sine', mood: 0, progression: [0, 5, 3, 7, 0, 8, 5, 7, 3, 10, 5, 0, 8, 5, 7, 2] },
  yarnroom: { bpm: 104, root: 55, wave: 'triangle', mood: 1, progression: [0, 4, 9, 5, 0, 7, 4, 11, 9, 5, 2, 7, 0, 4, 5, 7] },
  garden: { bpm: 112, root: 60, wave: 'sine', mood: 2, progression: [0, 7, 2, 9, 5, 0, 7, 4, 2, 9, 5, 7, 0, 11, 5, 7] },
  rooftop: { bpm: 100, root: 52, wave: 'triangle', mood: 3, progression: [0, 3, 8, 5, 0, 10, 3, 7, 8, 5, 0, 10, 3, 8, 7, 5] },
  workshop: { bpm: 126, root: 57, wave: 'square', mood: 5, progression: [0, 7, 5, 9, 0, 4, 7, 2, 5, 9, 7, 4, 0, 7, 2, 5] },
  dyeworks: { bpm: 92, root: 50, wave: 'sine', mood: 6, progression: [0, 3, 7, 5, 0, 8, 3, 10, 5, 7, 2, 8, 0, 3, 10, 7] },
  storm: { bpm: 120, root: 45, wave: 'sawtooth', mood: 4, progression: [0, 1, 6, 3, 0, 8, 1, 6, 3, 1, 8, 6, 0, 3, 1, 6] },
});

const MELODIES = Object.freeze([
  [0, 2, 4, 7, 4, 9, 7, 2, 0, 4, 5, 9, 7, 4, 2, -1],
  [0, 4, 7, 5, 2, 9, 7, 4, 5, 2, 0, 4, 9, 7, 5, 2],
  [0, 2, 7, 9, 4, 7, 11, 9, 5, 4, 2, 7, 9, 12, 7, 4],
  [0, 3, 7, 10, 7, 5, 3, -2, 0, 5, 8, 7, 3, 10, 8, 5],
  [0, 1, 6, 3, 1, 8, 6, 3, 0, 6, 1, 8, 3, 1, -2, 1],
  [0, 7, 4, 9, 7, 2, 5, 11, 9, 4, 7, 2, 5, 9, 7, 4],
  [0, 3, 7, 5, 2, 8, 7, 3, 0, -2, 3, 7, 10, 8, 5, 3],
]);

function finite(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(max, finite(value, min)));
}

function midi(note) {
  return 440 * Math.pow(2, (finite(note, 69) - 69) / 12);
}

function safeSet(param, value, time) {
  try { param.setValueAtTime(value, time); } catch (_) { try { param.value = value; } catch (_) { /* no-op */ } }
}

function safeRamp(param, value, time) {
  try { param.linearRampToValueAtTime(value, time); } catch (_) { safeSet(param, value, time); }
}

export function initAudio() {
  try {
    if (audioCtx) {
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') audioCtx.resume().catch(() => {});
      return;
    }
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof AudioContextClass !== 'function') return;
    const next = new AudioContextClass();
    const compressor = next.createDynamicsCompressor();
    const master = next.createGain();
    const music = next.createGain();
    const effects = next.createGain();
    safeSet(compressor.threshold, -16, next.currentTime);
    safeSet(compressor.knee, 12, next.currentTime);
    safeSet(compressor.ratio, 12, next.currentTime);
    safeSet(compressor.attack, 0.003, next.currentTime);
    safeSet(compressor.release, 0.2, next.currentTime);
    safeSet(master.gain, 0.72, next.currentTime);
    safeSet(music.gain, musicLevel, next.currentTime);
    safeSet(effects.gain, effectsLevel, next.currentTime);
    music.connect(master); effects.connect(master); master.connect(compressor); compressor.connect(next.destination);
    audioCtx = next; masterGain = master; musicBus = music; effectsBus = effects;
    if (next.state === 'suspended' && typeof next.resume === 'function') next.resume().catch(() => {});
  } catch (_) {
    audioCtx = null; masterGain = null; musicBus = null; effectsBus = null;
  }
}

function makePanner(pan, destination) {
  if (!audioCtx || !destination) return destination;
  try {
    if (typeof audioCtx.createStereoPanner === 'function') {
      const panner = audioCtx.createStereoPanner();
      safeSet(panner.pan, clamp(pan, -1, 1), audioCtx.currentTime);
      panner.connect(destination);
      return panner;
    }
  } catch (_) { /* Mono fallback. */ }
  return destination;
}

function tone(destination, frequency, start, duration, volume, type = 'sine', attack = .012, release = .12, pan = 0, detune = 0) {
  try {
    if (!audioCtx || !destination) return null;
    const when = Math.max(audioCtx.currentTime, finite(start, audioCtx.currentTime));
    const length = Math.max(.02, finite(duration, .1));
    const end = when + length;
    const oscillator = audioCtx.createOscillator();
    const envelope = audioCtx.createGain();
    oscillator.type = ['sine', 'triangle', 'square', 'sawtooth'].includes(type) ? type : 'sine';
    safeSet(oscillator.frequency, Math.max(20, Math.min(12000, finite(frequency, 440))), when);
    safeSet(oscillator.detune, finite(detune), when);
    const peak = Math.max(.0001, clamp(volume, 0, 1));
    safeSet(envelope.gain, .0001, when);
    try { envelope.gain.exponentialRampToValueAtTime(peak, when + Math.min(attack, length * .35)); } catch (_) { safeRamp(envelope.gain, peak, when + Math.min(attack, length * .35)); }
    safeSet(envelope.gain, peak * .72, Math.max(when + attack, end - Math.min(release, length * .55)));
    try { envelope.gain.exponentialRampToValueAtTime(.0001, end); } catch (_) { safeRamp(envelope.gain, 0, end); }
    const target = makePanner(pan, destination);
    oscillator.connect(envelope); envelope.connect(target);
    oscillator.start(when); oscillator.stop(end + .025);
    oscillator.onended = () => { try { oscillator.disconnect(); envelope.disconnect(); if (target !== destination) target.disconnect(); } catch (_) { /* no-op */ } };
    return oscillator;
  } catch (_) { return null; }
}

function glide(destination, startFrequency, endFrequency, start, duration, volume, type = 'sine', pan = 0) {
  try {
    if (!audioCtx || !destination) return null;
    const when = Math.max(audioCtx.currentTime, finite(start, audioCtx.currentTime));
    const length = Math.max(.03, finite(duration, .2));
    const oscillator = audioCtx.createOscillator(); const envelope = audioCtx.createGain();
    oscillator.type = ['sine', 'triangle', 'square', 'sawtooth'].includes(type) ? type : 'sine';
    safeSet(oscillator.frequency, Math.max(20, finite(startFrequency, 220)), when);
    try { oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, finite(endFrequency, 440)), when + length); } catch (_) { safeRamp(oscillator.frequency, finite(endFrequency, 440), when + length); }
    const peak = clamp(volume);
    safeSet(envelope.gain, .0001, when); safeRamp(envelope.gain, peak, when + .012); safeRamp(envelope.gain, 0, when + length);
    const target = makePanner(pan, destination); oscillator.connect(envelope); envelope.connect(target);
    oscillator.start(when); oscillator.stop(when + length + .03);
    oscillator.onended = () => { try { oscillator.disconnect(); envelope.disconnect(); if (target !== destination) target.disconnect(); } catch (_) { /* no-op */ } };
    return oscillator;
  } catch (_) { return null; }
}

function getNoiseBuffer() {
  if (!audioCtx) return null;
  if (noiseBuffer && noiseBuffer.sampleRate === audioCtx.sampleRate) return noiseBuffer;
  try {
    const length = Math.max(1, Math.floor(audioCtx.sampleRate * 1.25));
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate); const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) { const white = Math.random() * 2 - 1; last = last * .78 + white * .22; data[i] = white * .55 + last * .45; }
    noiseBuffer = buffer; return buffer;
  } catch (_) { return null; }
}

function noise(destination, start, duration, volume, filterFrequency = 1200, pan = 0) {
  try {
    if (!audioCtx || !destination) return null;
    const buffer = getNoiseBuffer(); if (!buffer) return null;
    const when = Math.max(audioCtx.currentTime, finite(start, audioCtx.currentTime)); const length = Math.max(.025, Math.min(1.2, finite(duration, .15)));
    const source = audioCtx.createBufferSource(); const filter = audioCtx.createBiquadFilter(); const envelope = audioCtx.createGain();
    source.buffer = buffer; filter.type = 'lowpass'; safeSet(filter.frequency, Math.max(80, finite(filterFrequency, 1200)), when); safeSet(filter.Q, .7, when);
    safeSet(envelope.gain, clamp(volume), when); safeRamp(envelope.gain, 0, when + length);
    const target = makePanner(pan, destination); source.connect(filter); filter.connect(envelope); envelope.connect(target);
    source.start(when, Math.random() * .2, length); source.stop(when + length + .02);
    source.onended = () => { try { source.disconnect(); filter.disconnect(); envelope.disconnect(); if (target !== destination) target.disconnect(); } catch (_) { /* no-op */ } };
    return source;
  } catch (_) { return null; }
}

function register(song, node) {
  if (node) song.nodes.push(node);
}

function scheduleCycle(song, config, cycleStart) {
  try {
    if (!audioCtx || song.cancelled) return;
    const beat = 60 / config.bpm; const melody = MELODIES[config.mood]; const minorish = config.mood === 3 || config.mood === 4 || config.mood === 6;
    for (let bar = 0; bar < 16; bar += 1) {
      const barTime = cycleStart + bar * beat * 4; const degree = config.progression[bar % config.progression.length]; const root = config.root + degree;
      const chord = minorish ? [0, 3, 7] : [0, 4, 7];
      for (let c = 0; c < chord.length; c += 1) {
        const padType = config.mood === 0 || config.mood === 6 ? 'sine' : config.mood === 4 ? 'sawtooth' : 'triangle';
        register(song, tone(song.gain, midi(root + chord[c]), barTime, beat * 3.86, config.mood === 4 ? .018 : .026, padType, .3, .7, (c - 1) * .38, c * 3));
      }
      register(song, tone(song.gain, midi(root - 12), barTime, beat * 1.75, config.mood === 4 ? .08 : .052, config.mood === 4 ? 'square' : 'triangle', .015, .18, -.08));
      register(song, tone(song.gain, midi(root - 5), barTime + beat * 2, beat * 1.72, config.mood === 4 ? .075 : .046, config.mood === 4 ? 'square' : 'triangle', .015, .18, .08));
      for (let step = 0; step < 4; step += 1) {
        const index = (bar * 4 + step) % melody.length;
        const phraseShift = bar >= 8 ? (config.mood === 4 ? -2 : 12) : 0;
        const note = config.root + 12 + melody[index] + phraseShift;
        const at = barTime + step * beat;
        const skip = ((bar + step * 3 + config.mood) % 11 === 0);
        if (!skip) {
          register(song, tone(song.gain, midi(note), at, beat * (step === 3 ? .82 : .62), config.mood === 4 ? .035 : .052, config.wave, .008, .16, step % 2 ? .24 : -.24));
          if ((bar + step) % 7 === 0 && config.mood !== 4) register(song, tone(song.gain, midi(note + 12), at + .02, beat * .32, .018, 'sine', .005, .12, step % 2 ? -.38 : .38));
        }
      }
      if (config.mood === 1 || config.mood === 2) {
        for (let step = 0; step < 4; step += 1) register(song, noise(song.gain, barTime + step * beat, .045, step === 0 ? .018 : .009, 2600, step % 2 ? .3 : -.3));
      } else if (config.mood === 5) {
        for (let step = 0; step < 8; step += 1) { const at = barTime + step * beat * .5; register(song, noise(song.gain, at, step % 2 ? .022 : .035, step % 4 === 0 ? .025 : .012, step % 2 ? 5200 : 2600, step % 2 ? .42 : -.42)); if (step === 2 || step === 6) register(song, glide(song.gain, 1900, 950, at, .035, .022, 'square', step === 2 ? -.25 : .25)); }
      } else if (config.mood === 6) {
        register(song, tone(song.gain, 74, barTime, beat * .7, .06, 'sine', .02, .3));
        for (let step = 1; step < 4; step += 1) { const at = barTime + step * beat; register(song, glide(song.gain, 115 + step * 18, 74, at, .16, .035, 'sine', (step - 2) * .3)); register(song, noise(song.gain, at, .09, .012, 480 + step * 90)); }
      } else if (config.mood === 4) {
        register(song, noise(song.gain, barTime, .11, .035, 420, 0)); register(song, noise(song.gain, barTime + beat * 2, .08, .025, 620, 0));
      } else if (config.mood === 3 && bar % 2 === 1) register(song, noise(song.gain, barTime + beat * 3, .12, .014, 1800, .35));
    }
  } catch (_) { /* A partial arrangement is preferable to an exception. */ }
}

function armNextCycle(song, config) {
  if (!audioCtx || song.cancelled) return;
  const delay = Math.max(100, (song.nextStart - audioCtx.currentTime - 3.5) * 1000);
  song.timer = setTimeout(() => {
    try {
      if (song.cancelled || !audioCtx) return;
      scheduleCycle(song, config, song.nextStart);
      song.nextStart += song.duration;
      armNextCycle(song, config);
    } catch (_) { /* no-op */ }
  }, delay);
}

function fadeOut(song, seconds = 1.8) {
  try {
    if (!song || song.cancelled) return;
    song.cancelled = true; if (song.timer) clearTimeout(song.timer);
    const now = audioCtx ? audioCtx.currentTime : 0;
    if (song.gain && audioCtx) { try { song.gain.gain.cancelScheduledValues(now); } catch (_) { /* no-op */ } safeSet(song.gain.gain, Math.max(.0001, song.gain.gain.value), now); safeRamp(song.gain.gain, 0, now + seconds); }
    for (const node of song.nodes || []) { try { node.stop(now + seconds + .08); } catch (_) { /* already ended */ } }
    setTimeout(() => { try { song.gain.disconnect(); } catch (_) { /* no-op */ } }, (seconds + .2) * 1000);
  } catch (_) { /* no-op */ }
}

function scheduleVictory(song, start) {
  const beat = 60 / 132;
  const notes = [60, 64, 67, 72, 69, 74, 76, 79];
  notes.forEach((note, i) => {
    const at = start + i * beat * .5; const long = i === notes.length - 1;
    register(song, tone(song.gain, midi(note), at, long ? beat * 2.8 : beat * .45, .10, 'triangle', .01, .22, i % 2 ? .25 : -.25));
    if (i === 3 || long) { register(song, tone(song.gain, midi(note - 12), at, long ? beat * 2.8 : beat * .7, .075, 'sine', .02, .28, 0)); register(song, tone(song.gain, midi(note + 7), at, long ? beat * 2.8 : beat * .7, .055, 'triangle', .02, .28, .35)); }
  });
  for (let i = 0; i < 9; i += 1) register(song, noise(song.gain, start + i * beat * .48, .045, .012, 3600, (i % 3 - 1) * .45));
}

export function playMusic(track) {
  try {
    if (!audioCtx || !musicBus) return;
    const name = Object.prototype.hasOwnProperty.call(TRACKS, track) || track === 'victory' ? track : 'menu';
    if (activeMusic && activeMusic.name === name && !activeMusic.cancelled) return;
    const previous = activeMusic; const now = audioCtx.currentTime; const gain = audioCtx.createGain(); gain.connect(musicBus);
    safeSet(gain.gain, 0, now); safeRamp(gain.gain, 1, now + (name === 'victory' ? .25 : 1.8));
    const song = { id: ++musicSerial, name, gain, nodes: [], timer: null, cancelled: false, duration: 0, nextStart: 0 };
    activeMusic = song; if (previous) fadeOut(previous, name === 'victory' ? .45 : 1.8);
    const start = now + .045;
    if (name === 'victory') {
      scheduleVictory(song, start);
      song.timer = setTimeout(() => { if (activeMusic === song) activeMusic = null; fadeOut(song, .35); }, 5600);
      return;
    }
    const config = TRACKS[name]; song.duration = 64 * 60 / config.bpm; song.nextStart = start + song.duration;
    scheduleCycle(song, config, start); armNextCycle(song, config);
  } catch (_) { /* no-op */ }
}

export function stopMusic() {
  try { if (activeMusic) fadeOut(activeMusic, .9); activeMusic = null; } catch (_) { /* no-op */ }
}

function sfxChannel(volume, pan) {
  if (!audioCtx || !effectsBus) return null;
  try {
    const gain = audioCtx.createGain(); safeSet(gain.gain, clamp(volume), audioCtx.currentTime);
    const target = makePanner(pan, effectsBus); gain.connect(target);
    setTimeout(() => { try { gain.disconnect(); if (target !== effectsBus) target.disconnect(); } catch (_) { /* no-op */ } }, 2400);
    return gain;
  } catch (_) { return null; }
}

export function sfx(name, opts) {
  try {
    if (!audioCtx || !effectsBus) return;
    if (name === 'belt') return;
    const options = opts && typeof opts === 'object' ? opts : {};
    const channel = sfxChannel(clamp(options.volume === undefined ? 1 : options.volume), clamp(options.pan, -1, 1));
    if (!channel) return;
    const now = audioCtx.currentTime + .004;
    switch (name) {
      case 'jump': glide(channel, 210, 510, now, .18, .16, 'triangle'); tone(channel, 680, now + .08, .11, .055, 'sine'); break;
      case 'land': noise(channel, now, .13, .13, 560); glide(channel, 115, 70, now, .12, .10, 'sine'); break;
      case 'grab': glide(channel, 390, 245, now, .11, .12, 'triangle'); tone(channel, 196, now + .06, .14, .07, 'sine'); break;
      case 'release': glide(channel, 260, 430, now, .12, .105, 'sine'); break;
      case 'taut': glide(channel, 150, 92, now, .22, .14, 'sawtooth'); tone(channel, 301, now + .06, .2, .045, 'triangle', .004, .17, 0, 8); break;
      case 'climb': tone(channel, 330, now, .08, .08, 'triangle'); noise(channel, now + .02, .06, .035, 1300); break;
      case 'checkpoint': [523, 659, 784].forEach((f, i) => tone(channel, f, now + i * .1, .3, .09, 'sine', .008, .22, (i - 1) * .25)); break;
      case 'death': glide(channel, 330, 72, now, .55, .16, 'sawtooth'); noise(channel, now, .34, .09, 440); break;
      case 'respawn': [262, 392, 523].forEach((f, i) => tone(channel, f, now + i * .08, .34, .085, 'triangle', .01, .22)); break;
      case 'button':
      case 'press': glide(channel, 180, 105, now, .12, .14, 'square'); noise(channel, now, .07, .055, 700); break;
      case 'door': glide(channel, 92, 58, now, .62, .105, 'sawtooth'); noise(channel, now, .75, .07, 520); break;
      case 'spring': glide(channel, 120, 710, now, .28, .16, 'triangle'); tone(channel, 890, now + .2, .1, .06, 'sine'); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(channel, f, now + i * .09, i === 3 ? .65 : .2, .09, 'triangle', .008, .2, (i % 2 ? .25 : -.25))); break;
      case 'join': tone(channel, 440, now, .18, .08, 'sine'); tone(channel, 660, now + .09, .24, .075, 'triangle'); break;
      case 'leave': tone(channel, 587, now, .16, .065, 'triangle'); glide(channel, 440, 220, now + .08, .24, .08, 'sine'); break;
      case 'click': tone(channel, 740, now, .055, .07, 'triangle', .002, .045); noise(channel, now, .025, .025, 2400); break;
      case 'countdown': tone(channel, 440, now, .19, .095, 'sine', .004, .12); tone(channel, 880, now + .035, .12, .035, 'triangle'); break;
      case 'crumble': noise(channel, now, .38, .15, 1450); noise(channel, now + .08, .3, .1, 680); glide(channel, 170, 74, now, .32, .07, 'triangle'); break;
      case 'scissors': noise(channel, now, .045, .12, 7200); glide(channel, 2400, 1050, now, .055, .08, 'square'); tone(channel, 310, now + .038, .06, .05, 'triangle'); break;
      case 'wind': noise(channel, now, .48, .1, 2100); glide(channel, 720, 310, now, .42, .045, 'sine'); break;
      case 'dye': glide(channel, 190, 82, now, .22, .11, 'sine'); tone(channel, 430, now + .045, .08, .035, 'sine'); noise(channel, now + .02, .13, .04, 520); break;
      case 'timer': tone(channel, 760, now, .095, .07, 'sine', .002, .07); tone(channel, 380, now + .012, .11, .025, 'triangle'); break;
      case 'needles': glide(channel, 920, 3100, now, .12, .085, 'triangle'); tone(channel, 2260, now + .045, .18, .06, 'sine', .002, .13); noise(channel, now + .025, .07, .035, 6800); break;
      case 'lift': glide(channel, 118, 176, now, .48, .075, 'sine'); tone(channel, 236, now + .04, .5, .035, 'triangle', .03, .2); noise(channel, now, .42, .025, 720); break;
      case 'key': [784, 1175, 1568].forEach((f, i) => tone(channel, f, now + i * .055, .28, .075 - i * .008, i === 1 ? 'triangle' : 'sine', .004, .2, (i - 1) * .2)); noise(channel, now + .04, .12, .018, 6200); break;
      case 'unlock': noise(channel, now, .1, .105, 520); glide(channel, 145, 82, now, .16, .13, 'square'); [523, 784, 1047].forEach((f, i) => tone(channel, f, now + .12 + i * .06, .3, .065, 'triangle', .005, .2, (i - 1) * .18)); break;
      case 'down': glide(channel, 155, 62, now, .24, .11, 'sine'); noise(channel, now + .02, .17, .095, 410); tone(channel, 92, now + .04, .18, .07, 'triangle', .006, .14); break;
      case 'revive': [392, 523, 659, 1047].forEach((f, i) => tone(channel, f, now + i * .065, i === 3 ? .42 : .2, .07, i === 3 ? 'sine' : 'triangle', .004, .22, (i % 2 ? .22 : -.22))); glide(channel, 620, 1480, now + .08, .28, .045, 'sine'); noise(channel, now + .16, .1, .018, 7200); break;
      case 'gust': noise(channel, now, .62, .13, 1750); glide(channel, 980, 240, now, .54, .075, 'sine'); noise(channel, now + .08, .36, .05, 3600, .25); break;
      case 'balloon': glide(channel, 315, 690, now, .2, .09, 'sine'); glide(channel, 520, 410, now + .06, .16, .055, 'triangle'); noise(channel, now + .025, .12, .018, 2600); break;
      case 'pop': noise(channel, now, .09, .17, 3900); glide(channel, 980, 170, now, .11, .1, 'triangle'); tone(channel, 118, now + .035, .13, .07, 'sine', .002, .1); break;
      default: break;
    }
  } catch (_) { /* no-op */ }
}

export function setVolume(music, effects) {
  try {
    if (!audioCtx) return;
    musicLevel = clamp(music); effectsLevel = clamp(effects);
    const now = audioCtx.currentTime;
    if (musicBus) { try { musicBus.gain.cancelScheduledValues(now); } catch (_) { /* no-op */ } safeSet(musicBus.gain, musicBus.gain.value, now); safeRamp(musicBus.gain, musicLevel, now + .04); }
    if (effectsBus) { try { effectsBus.gain.cancelScheduledValues(now); } catch (_) { /* no-op */ } safeSet(effectsBus.gain, effectsBus.gain.value, now); safeRamp(effectsBus.gain, effectsLevel, now + .04); }
  } catch (_) { /* no-op */ }
}
