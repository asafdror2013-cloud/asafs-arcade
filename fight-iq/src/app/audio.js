// Fight IQ: feedback sounds, synthesised with WebAudio (no audio files).
export class Sfx {
  constructor() { this.ctx = null; this.on = true; }
  ensure() {
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) this.ctx = new C(); }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  noise(dur) {
    const c = this.ctx, b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(); s.buffer = b; return s;
  }
  env(node, t, peak, a, d) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    node.connect(g); g.connect(this.ctx.destination); return g;
  }
  bell(times = 1) {
    if (!this.on || !this.ensure()) return;
    const c = this.ctx;
    for (let k = 0; k < times; k++) {
      const t = c.currentTime + k * 0.32;
      for (const [f, a] of [[740, 0.35], [1862, 0.18], [2470, 0.12], [3330, 0.06]]) {
        const o = c.createOscillator(); o.frequency.value = f; this.env(o, t, a, 0.004, 1.6); o.start(t); o.stop(t + 1.7);
      }
    }
  }
  hit() {
    if (!this.on || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.16);
    this.env(o, t, 0.9, 0.004, 0.2); o.start(t); o.stop(t + 0.25);
    const n = this.noise(0.12), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; n.connect(f);
    this.env(f, t, 0.5, 0.002, 0.09); n.start(t);
  }
  evade() {
    if (!this.on || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime, n = this.noise(0.3), f = c.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.22);
    n.connect(f); this.env(f, t, 0.35, 0.05, 0.2); n.start(t);
  }
  block() {
    if (!this.on || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime, n = this.noise(0.1), f = c.createBiquadFilter();
    f.type = 'bandpass'; f.Q.value = 2; f.frequency.value = 900; n.connect(f); this.env(f, t, 0.7, 0.002, 0.07); n.start(t);
    const o = c.createOscillator(); o.frequency.value = 210; this.env(o, t, 0.25, 0.002, 0.08); o.start(t); o.stop(t + 0.1);
  }
  tick(high = false) {
    if (!this.on || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(); o.frequency.value = high ? 1320 : 880; this.env(o, t, 0.2, 0.003, 0.08); o.start(t); o.stop(t + 0.1);
  }
}
