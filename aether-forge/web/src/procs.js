// Forged upgrade effects that live in the world: Shockwave Finisher, Ember Trail, lightning
// (Stormcaller on parry, Arc Edge on hit). Ported from Procs.luau, with their visuals.
import { V3, UP, flatUnit, dirFromYaw, rand, clamp } from './math.js';
import * as Fx from './fx.js';
import { Clock } from './clock.js';
import { Sfx } from './audio.js';
import { W, after } from './world.js';

const STORM = { r: 0.75, g: 0.5, b: 1 };
const waves = [], zones = [];
const now = () => Clock.sim;

function lightning(fromPos, targets, damage) {
  const points = [];
  for (const e of targets) {
    if (e.state === 'Dead') continue;
    points.push(e.pos.add(UP));
    const dealt = W.damageEnemy(e, damage, { knockDir: flatUnit(e.pos.sub(fromPos)), knockback: 8, stagger: 0.35, proc: true });
    W.localHit(e, 0.04, flatUnit(e.pos.sub(fromPos)), dealt, false);
  }
  if (points.length) { Fx.lightning(fromPos, points, STORM); Sfx.play('Lightning'); }
}

export const Procs = {
  onHit(e, stats) {
    if (stats.chain > 0 && Math.random() < 0.2 + 0.1 * (stats.chain - 1)) {
      const near = W.nearbyEnemies(e.pos, 14, e, 2);
      if (near.length) lightning(e.pos.add(new V3(0, 3, 0)), near, 10 + 5 * stats.chain);
    }
  },
  onParry(e) {
    const st = W.player.stats;
    if (st.stormParry > 0) {
      const count = st.stormParry >= 2 ? 5 : 3, dmg = st.stormParry >= 2 ? 30 : 20;
      const near = W.nearbyEnemies(e.pos, 20, null, count);
      lightning(e.pos.add(new V3(0, 14, 0)), near, dmg);
    }
  },
  shockwave(player) {
    const lvl = player.stats.shockwave;
    if (lvl <= 0) return;
    after(0.16, () => {
      if (player.dead) return;
      const dir = dirFromYaw(player.facingYaw);
      const origin = new V3(player.pos.x, 1.6, player.pos.z).add(dir.mul(1.5));
      waves.push({ origin, dir, speed: 58, range: 22 + 10 * (lvl - 1), damage: 14 * (1 + 0.5 * (lvl - 1)) * player.stats.lightMult, dist: 0, hit: new Set(), color: player.glow });
      Sfx.play('SwingBig', 0.7);
    });
  },
  emberTrail(player) {
    const lvl = player.stats.emberDash;
    if (lvl <= 0) return;
    for (let i = 0; i < 7; i++) {
      after(i * 0.045, () => {
        const p = new V3(player.pos.x, 0, player.pos.z);
        zones.push({ pos: p, until: now() + 2.4, dmg: 5 * lvl, nextTick: 0 });
      });
    }
  },
  reset() { waves.length = 0; zones.length = 0; },
  update(dt, realDt) {
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      const prev = w.dist;
      w.dist = Math.min(w.range, w.dist + w.speed * dt);
      const a = w.origin.add(w.dir.mul(prev)), b = w.origin.add(w.dir.mul(w.dist));
      // visual: a glowing crescent
      if (dt > 0) {
        const side = new V3(-w.dir.z, 0, w.dir.x);
        for (let k = -3; k <= 3; k++) {
          const p = b.add(side.mul(k * 0.9)).sub(w.dir.mul(Math.abs(k) * Math.abs(k) * 0.12));
          Fx.glowBit(p, w.dir.mul(8), w.color, 0.5, 0.16);
        }
      }
      for (const e of W.enemies) {
        if (e.state === 'Dead' || w.hit.has(e)) continue;
        const p = new V3(e.pos.x, w.origin.y, e.pos.z);
        const ab = b.sub(a);
        const t = clamp(p.sub(a).dot(ab) / Math.max(ab.dot(ab), 1e-6), 0, 1);
        if (p.sub(a.add(ab.mul(t))).mag <= 3.6 + e.cfg.Radius) {
          w.hit.add(e);
          const dealt = W.damageEnemy(e, w.damage, { knockDir: w.dir, knockback: 22, stagger: 0.4, proc: true });
          W.localHit(e, 0.03, w.dir, dealt, false);
          Fx.sparks(e.pos.add(UP), w.dir, w.color, 12, 1);
        }
      }
      if (w.dist >= w.range) waves.splice(i, 1);
    }
    const t = now();
    for (let i = zones.length - 1; i >= 0; i--) {
      const z = zones[i];
      if (t > z.until) { zones.splice(i, 1); continue; }
      if (Math.random() < realDt * 22) Fx.fire(z.pos.add(new V3(0, 0.2, 0)), 1.2, 1);
      if (t >= z.nextTick) {
        z.nextTick = t + 0.25;
        for (const e of W.enemies) {
          if (e.state === 'Dead') continue;
          if (Math.hypot(e.pos.x - z.pos.x, e.pos.z - z.pos.z) <= 2.8 + e.cfg.Radius * 0.5) W.damageEnemy(e, z.dmg, { stagger: 0, dot: true, proc: true });
        }
      }
    }
  },
};
