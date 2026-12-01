// Synthesized sound (WebAudio): every effect is generated, nothing is downloaded.
// Plus a small adaptive score: an ambient drone, a pulse during waves, drums for the boss.

let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null, comp = null;
let volume = 0.8, musicVol = 0.6;
const last = {};

function init() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18;
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(comp);
  comp.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = musicVol * 0.5; musicBus.connect(master);
  const n = ctx.sampleRate * 1.5;
  noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
}

function env(g, t, a, peak, decay, hold = 0) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  if (hold) g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + decay);
}
function noise(t, dur, { type = 'bandpass', f0 = 1000, f1 = f0, q = 1, gain = 0.5, a = 0.005, out = sfxBus } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  env(g, t, a, gain, dur);
  src.connect(f); f.connect(g); g.connect(out);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + a + 0.05);
}
function tone(t, dur, { type = 'sine', f0 = 440, f1 = f0, gain = 0.3, a = 0.004, out = sfxBus, detune = 0 } = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.detune.value = detune;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain();
  env(g, t, a, gain, dur);
  o.connect(g); g.connect(out);
  o.start(t); o.stop(t + dur + a + 0.05);
}
function metal(t, base, dur, gain, partials = [1, 1.53, 2.21, 2.87, 3.76]) {
  partials.forEach((p, i) => tone(t, dur * (1 - i * 0.12), { f0: base * p * (1 + (Math.random() - 0.5) * 0.01), gain: gain / (1 + i * 0.6), a: 0.002 }));
}

const DEFS = {
  Swing(t, v) { noise(t, 0.13, { f0: 3200, f1: 700, q: 1.4, gain: 0.32 * v, a: 0.02 }); },
  SwingBig(t, v) { noise(t, 0.2, { f0: 2400, f1: 380, q: 1.2, gain: 0.4 * v, a: 0.03 }); tone(t, 0.18, { f0: 160, f1: 70, gain: 0.12 * v }); },
  SwingHeavy(t, v) { noise(t, 0.32, { f0: 1600, f1: 200, q: 1, gain: 0.45 * v, a: 0.06 }); tone(t + 0.04, 0.3, { f0: 110, f1: 45, gain: 0.18 * v }); },
  Hit(t, v) {
    noise(t, 0.05, { type: 'highpass', f0: 2500, gain: 0.5 * v, a: 0.001 });
    tone(t, 0.13, { f0: 190, f1: 60, gain: 0.55 * v, a: 0.002 });
    noise(t, 0.12, { f0: 900, f1: 300, q: 0.8, gain: 0.35 * v, a: 0.002 });
    metal(t, 1400 + Math.random() * 300, 0.12, 0.05 * v);
  },
  HitBig(t, v) {
    noise(t, 0.07, { type: 'highpass', f0: 1800, gain: 0.6 * v, a: 0.001 });
    tone(t, 0.26, { f0: 150, f1: 38, gain: 0.8 * v, a: 0.002 });
    tone(t, 0.18, { type: 'square', f0: 90, f1: 40, gain: 0.08 * v });
    noise(t, 0.3, { type: 'lowpass', f0: 1800, f1: 200, gain: 0.5 * v, a: 0.002 });
    metal(t, 900, 0.25, 0.06 * v);
  },
  Slam(t, v) {
    tone(t, 0.55, { f0: 95, f1: 28, gain: 0.9 * v, a: 0.003 });
    noise(t, 0.6, { type: 'lowpass', f0: 1200, f1: 90, gain: 0.7 * v, a: 0.003 });
    noise(t, 0.08, { type: 'highpass', f0: 3000, gain: 0.3 * v, a: 0.001 });
  },
  Parry(t, v) {
    metal(t, 1180, 0.9, 0.22 * v, [1, 1.41, 2.03, 2.74, 3.39, 4.2]);
    noise(t, 0.06, { type: 'highpass', f0: 4000, gain: 0.5 * v, a: 0.001 });
    tone(t, 0.35, { f0: 220, f1: 55, gain: 0.5 * v });
    tone(t + 0.03, 0.6, { f0: 2400, f1: 2300, gain: 0.06 * v });
  },
  Glint(t, v) { tone(t, 0.22, { f0: 2650, gain: 0.12 * v, a: 0.002 }); tone(t + 0.02, 0.28, { f0: 3970, gain: 0.07 * v, a: 0.002 }); },
  Dash(t, v) { noise(t, 0.2, { type: 'highpass', f0: 900, f1: 3500, gain: 0.3 * v, a: 0.015 }); noise(t, 0.16, { f0: 500, f1: 1600, q: 2, gain: 0.18 * v, a: 0.01 }); },
  Hurt(t, v) {
    tone(t, 0.25, { type: 'sawtooth', f0: 220, f1: 70, gain: 0.18 * v });
    tone(t, 0.2, { f0: 120, f1: 40, gain: 0.6 * v });
    noise(t, 0.18, { type: 'lowpass', f0: 1500, f1: 200, gain: 0.5 * v });
  },
  CrystalHit(t, v) { metal(t, 1750 + Math.random() * 250, 0.35, 0.1 * v, [1, 1.62, 2.38, 3.1]); noise(t, 0.04, { type: 'highpass', f0: 5000, gain: 0.25 * v }); },
  CrystalBreak(t, v) {
    for (let i = 0; i < 7; i++) metal(t + i * 0.018, 1500 + Math.random() * 2400, 0.4, 0.05 * v, [1, 1.5, 2.3]);
    noise(t, 0.4, { type: 'highpass', f0: 3000, f1: 6000, gain: 0.35 * v });
    tone(t, 0.3, { f0: 140, f1: 50, gain: 0.35 * v });
  },
  Ore(t, v) { tone(t, 0.12, { f0: 988, gain: 0.12 * v }); tone(t + 0.07, 0.18, { f0: 1480, gain: 0.12 * v }); tone(t + 0.14, 0.25, { f0: 1976, gain: 0.08 * v }); },
  EnemyDie(t, v) {
    noise(t, 0.45 * v, { type: 'lowpass', f0: 2500, f1: 150, gain: 0.7, a: 0.002 });
    tone(t, 0.3, { f0: 120, f1: 35, gain: 0.6 * Math.min(v, 1.4) });
    for (let i = 0; i < 4; i++) metal(t + 0.02 + i * 0.03, 1200 + Math.random() * 1800, 0.25, 0.04, [1, 1.7]);
  },
  Wave(t, v) {
    [110, 164.8, 220].forEach((f, i) => tone(t + i * 0.02, 1.4, { type: 'sawtooth', f0: f, gain: 0.05 * v, a: 0.12, detune: (i - 1) * 8 }));
    tone(t, 1.2, { f0: 55, gain: 0.3 * v, a: 0.05 });
    noise(t, 1.2, { type: 'lowpass', f0: 400, f1: 2000, gain: 0.12 * v, a: 0.4 });
  },
  Boss(t, v) {
    tone(t, 2.2, { type: 'sawtooth', f0: 55, f1: 41, gain: 0.18 * v, a: 0.1 });
    tone(t, 2.0, { f0: 36, gain: 0.6 * v, a: 0.05 });
    noise(t, 1.6, { type: 'lowpass', f0: 300, f1: 60, gain: 0.5 * v, a: 0.05 });
    metal(t + 0.05, 220, 1.6, 0.08 * v);
  },
  Forge(t, v) {
    metal(t, 880, 1.1, 0.2 * v, [1, 2.76, 5.4, 8.93]);
    metal(t + 0.16, 1320, 0.8, 0.12 * v, [1, 2.76, 5.4]);
    tone(t + 0.3, 0.6, { f0: 1760, gain: 0.06 * v });
    noise(t, 0.05, { type: 'highpass', f0: 3000, gain: 0.4 * v });
  },
  Lightning(t, v) {
    for (let i = 0; i < 6; i++) noise(t + i * 0.025 + Math.random() * 0.02, 0.06, { type: 'highpass', f0: 1500 + Math.random() * 3000, gain: 0.35 * v, a: 0.001 });
    tone(t, 0.4, { type: 'sawtooth', f0: 80, f1: 40, gain: 0.12 * v });
  },
  UI(t, v) { tone(t, 0.06, { type: 'triangle', f0: 1320, f1: 1000, gain: 0.12 * v }); },
  Deny(t, v) { tone(t, 0.14, { type: 'square', f0: 180, gain: 0.06 * v }); tone(t + 0.1, 0.16, { type: 'square', f0: 140, gain: 0.06 * v }); },
  Countdown(t, v) { tone(t, 0.18, { type: 'triangle', f0: 660, gain: 0.15 * v }); },
};

export const Sfx = {
  unlock() {
    init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  },
  play(name, vol = 1) {
    if (!ctx || ctx.state !== 'running') return;
    const f = DEFS[name];
    if (!f) return;
    const t = ctx.currentTime;
    if (last[name] && t - last[name] < 0.03) return; // no stacking in one frame
    last[name] = t;
    f(t + 0.005, vol);
  },
  state() { return ctx ? ctx.state : 'none'; },
  setVolume(v) { volume = v; if (master) master.gain.value = v; },
  setMusic(v) { musicVol = v; if (musicBus) musicBus.gain.value = v * 0.5; },
};

// ------------------------------------------------------------------ adaptive score
const Music = { mode: 'title', nextBeat: 0, step: 0, pad: null, intensity: 0 };
export function setMusicMode(mode) { Music.mode = mode; }
function startPad() {
  if (Music.pad || !ctx) return;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 2;
  const lfo = ctx.createOscillator(), lfoG = ctx.createGain();
  lfo.frequency.value = 0.07; lfoG.gain.value = 260;
  lfo.connect(lfoG); lfoG.connect(f.frequency); lfo.start();
  const g = ctx.createGain(); g.gain.value = 0;
  g.gain.linearRampToValueAtTime(0.11, ctx.currentTime + 3);
  const oscs = [];
  for (const [fr, dt] of [[55, -6], [55, 7], [82.4, 3], [110, -4], [130.8, 5]]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.detune.value = dt;
    o.connect(f); o.start(); oscs.push(o);
  }
  f.connect(g); g.connect(musicBus);
  Music.pad = { f, g, oscs };
}
const BASS = [55, 55, 65.4, 49];
function kick(t, v) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  env(g, t, 0.002, 0.55 * v, 0.22);
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.3);
}
function hat(t, v) { noise(t, 0.04, { type: 'highpass', f0: 7000, gain: 0.12 * v, a: 0.001, out: musicBus }); }
function snare(t, v) { noise(t, 0.16, { f0: 1800, f1: 900, q: 0.7, gain: 0.3 * v, a: 0.001, out: musicBus }); tone(t, 0.08, { f0: 210, f1: 150, gain: 0.15 * v, out: musicBus }); }
function bass(t, f, v) {
  const o = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.value = f;
  fl.type = 'lowpass'; fl.frequency.setValueAtTime(900, t); fl.frequency.exponentialRampToValueAtTime(140, t + 0.25);
  env(g, t, 0.005, 0.18 * v, 0.3);
  o.connect(fl); fl.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.4);
}
export function updateMusic() {
  if (!ctx || ctx.state !== 'running') return;
  startPad();
  const target = Music.mode === 'boss' ? 1 : Music.mode === 'wave' ? 0.6 : Music.mode === 'breather' ? 0.15 : 0;
  Music.intensity += (target - Music.intensity) * 0.02;
  if (Music.pad) Music.pad.f.frequency.value = 420 + Music.intensity * 500;
  const bpm = Music.mode === 'boss' ? 132 : 112;
  const stepDur = 60 / bpm / 4;
  const now = ctx.currentTime;
  if (Music.nextBeat < now) Music.nextBeat = now + 0.05;
  while (Music.nextBeat < now + 0.12) {
    const t = Music.nextBeat, s = Music.step % 16, bar = Math.floor(Music.step / 16) % 4, I = Music.intensity;
    if (I > 0.3) {
      if (s % 4 === 0) kick(t, I);
      if (s % 2 === 1) hat(t, I * 0.8);
      if ((s === 4 || s === 12) && I > 0.75) snare(t, I);
      if (s === 0 || s === 3 || s === 8 || s === 11 || (I > 0.75 && s === 14)) bass(t, BASS[bar], I);
    } else if (I > 0.08 && s === 0) bass(t, BASS[bar] / 2, 0.5);
    Music.nextBeat += stepDur;
    Music.step++;
  }
}
