// Game-feel time. Hitstop freezes the simulation; slow-motion scales it. In this single-player
// build the whole world (enemies, strikes, bolts) runs on Clock.sim, so "server time" = Clock.sim.
import { Config } from './data.js';
import { clamp } from './math.js';

export const Clock = {
  real: 0, sim: 0, dt: 0, realDt: 0,
  hitstopUntil: 0, slowUntil: 0, slowStart: 0, slowScale: 1,
  paused: false,
  hitstop(d) { this.hitstopUntil = Math.max(this.hitstopUntil, this.real + d); },
  slowmo(scale, d) { this.slowScale = scale; this.slowStart = this.real; this.slowUntil = this.real + d; },
  inHitstop() { return this.real < this.hitstopUntil; },
  scale() {
    let s = Config.Feel.DebugTimeScale || 1;
    if (this.real < this.hitstopUntil) return 0;
    if (this.real < this.slowUntil) {
      const total = this.slowUntil - this.slowStart, left = this.slowUntil - this.real;
      const k = clamp(left / (total * 0.4), 0, 1);
      s *= this.slowScale + (1 - this.slowScale) * (1 - k);
    }
    return s;
  },
  step(realDt) {
    this.realDt = realDt;
    this.real += realDt;
    this.dt = this.paused ? 0 : realDt * this.scale();
    this.sim += this.dt;
    return this.dt;
  },
  now() { return this.sim; },
};
