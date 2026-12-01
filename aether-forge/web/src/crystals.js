// Crystal nodes you mine under pressure (CrystalService port + visuals). Light hits chip them, the
// Heavy Slam shatters common ones. Elemental nodes grow at the risky edge between the portals.
import * as THREE from 'three';
import { Config, Arena } from './data.js';
import { V3, CF, UP, rand, randInt } from './math.js';
import { staticMesh, G } from './gfx.js';
import * as Fx from './fx.js';
import { Clock } from './clock.js';
import { Sfx } from './audio.js';
import { W, after, emit } from './world.js';

const ROCK = { r: 58 / 255, g: 52 / 255, b: 62 / 255 };
const ELEMENTS = ['Fire', 'Storm', 'Frost'];
const occupied = { common: {}, elemental: {} };
const rad = Math.PI / 180;

function nodeParts(color) {
  const parts = [
    { shape: 'Block', size: new V3(3.6, 0.8, 3.2), cf: CF.at(0, 0.3, 0).mul(CF.angles(0, 0.4, 0.05)), color: ROCK, material: 'Basalt' },
    { shape: 'Block', size: new V3(2.4, 0.7, 2.6), cf: CF.at(0.6, 0.55, -0.3).mul(CF.angles(0.1, 1.1, 0)), color: ROCK, material: 'Basalt' },
  ];
  const shards = [
    [new V3(1.1, 4.4, 1.1), CF.at(0, 2.5, 0).mul(CF.angles(0.08, 0.7, -0.06))],
    [new V3(0.8, 3.0, 0.8), CF.at(1.0, 1.9, 0.4).mul(CF.angles(0.2, 0.2, -0.45))],
    [new V3(0.75, 2.6, 0.75), CF.at(-1.0, 1.7, -0.2).mul(CF.angles(-0.15, 1.2, 0.5))],
    [new V3(0.6, 2.0, 0.6), CF.at(0.2, 1.4, -1.1).mul(CF.angles(-0.5, 0.4, 0.1))],
    [new V3(0.55, 1.7, 0.55), CF.at(-0.4, 1.3, 1.0).mul(CF.angles(0.5, 0.9, 0.2))],
  ];
  for (const [s, c] of shards) {
    parts.push({ shape: 'Block', size: s, cf: c.mul(CF.angles(0, 45 * rad, 0)), color, material: 'Neon' });
    parts.push({ shape: 'Wedge', size: new V3(s.x, s.x * 0.9, s.z), cf: c.mul(CF.at(0, s.y / 2 + s.x * 0.45, 0)).mul(CF.angles(0, 45 * rad, 0)), color, material: 'Neon' });
  }
  return parts;
}

class Crystal {
  constructor(set, idx, tierName, spot) {
    const tier = Config.Crystal[tierName];
    this.set = set; this.spot = idx; this.tier = tierName; this.cfg = tier;
    this.hp = tier.HP; this.maxHp = tier.HP;
    this.element = tier.element;
    this.color = tier.Color;
    this.base = new V3(spot.x, 0, spot.z);
    this.pos = this.base.add(new V3(0, 2.3, 0));
    this.obj = staticMesh(nodeParts(this.color));
    this.obj.position.set(spot.x, 0, spot.z);
    G.scene.add(this.obj);
    this.born = Clock.real;
    this.shake = 0;
    this.dead = false;
  }
  alive() { return !this.dead; }
  update(dt) {
    const k = Math.min((Clock.real - this.born) / 0.45, 1);
    const e = 1 - Math.pow(1 - k, 3);
    const s = 0.15 + 0.85 * e + Math.sin(k * Math.PI) * 0.12;
    this.shake = Math.max(0, this.shake - dt * 4);
    const j = this.shake * 0.25;
    this.obj.scale.setScalar(s);
    this.obj.position.set(this.base.x + rand(-j, j), 0, this.base.z + rand(-j, j));
    if (Math.random() < dt * 2.5) Fx.glowBit(this.pos.add(new V3(rand(-1.2, 1.2), rand(-1, 2), rand(-1.2, 1.2))), new V3(0, 1.5, 0), this.color, 0.18, 0.9);
  }
  remove() { G.scene.remove(this.obj); for (const m of this.obj.children) m.geometry.dispose(); }
}

function spotsOf(set) { return set === 'elemental' ? Arena.RiskySpots : Arena.CrystalSpots; }
function freeSpot(set) {
  const options = [];
  spotsOf(set).forEach((spot, i) => {
    if (occupied[set][i]) return;
    const p = W.player;
    if (p && Math.hypot(p.pos.x - spot.x, p.pos.z - spot.z) < 7) return;
    options.push(i);
  });
  return options.length ? options[randInt(0, options.length - 1)] : null;
}
function wanted(set) {
  if (set === 'common') return Config.Crystal.Spots;
  return W.wave >= 4 ? Config.Crystal.ElementalSpotsLate : Config.Crystal.ElementalSpots;
}
function activeIn(set) { return W.crystals.filter(c => c.set === set).length; }

export const Crystals = {
  alive() { return W.crystals; },
  spawnOne(set = 'common') {
    const idx = freeSpot(set);
    if (idx == null) return null;
    const tierName = set === 'elemental' ? ELEMENTS[randInt(0, 2)] : 'Common';
    const c = new Crystal(set, idx, tierName, spotsOf(set)[idx]);
    occupied[set][idx] = c;
    W.crystals.push(c);
    return c;
  },
  scheduleRespawn(set, delay) {
    after(delay, () => {
      if (activeIn(set) < wanted(set)) {
        if (!Crystals.spawnOne(set)) Crystals.scheduleRespawn(set, 1.5);
        else if (activeIn(set) < wanted(set)) Crystals.scheduleRespawn(set, 2);
      }
    }, 'crystal');
  },
  onWave() { if (activeIn('elemental') < wanted('elemental')) Crystals.scheduleRespawn('elemental', 1); },
  damage(c, amount, player, dir) {
    if (c.dead) return;
    c.hp -= amount;
    c.shake = 1;
    if (c.hp > 0) return;
    c.dead = true;
    W.crystals.splice(W.crystals.indexOf(c), 1);
    occupied[c.set][c.spot] = null;
    const ore = c.cfg.Ore + (player ? player.stats.oreBonus : 0);
    const pos = c.pos;
    Fx.debris(pos, [c.color], 12, 0.7, 34, true);
    Fx.debris(c.base.add(new V3(0, 0.6, 0)), [ROCK, { r: 0.3, g: 0.27, b: 0.32 }], 6, 0.7, 20);
    Fx.sparks(pos, UP, c.color, 30, 1.2);
    Fx.flash(pos, c.color, 9, 0.2);
    Fx.shockwave(c.base.add(new V3(0, 0.2, 0)), 6, c.color, 0.35);
    Sfx.play('CrystalBreak');
    c.remove();
    if (player) {
      player.run.crystals++;
      Fx.oreFly(pos, () => (player.dead ? null : player.chestPos()), c.color, Math.min(ore, 6), () => {
        player.addOre(ore, c.element);
        Sfx.play('Ore');
        emit('oreGain', { el: c.element, n: ore, color: c.color });
      });
    }
    Crystals.scheduleRespawn(c.set, c.cfg.Respawn);
  },
  update(dt) { for (const c of W.crystals) c.update(dt); },
  reset() {
    for (const c of W.crystals) c.remove();
    W.crystals.length = 0;
    occupied.common = {}; occupied.elemental = {};
    for (let i = 0; i < Config.Crystal.Spots; i++) Crystals.spawnOne('common');
    for (let i = 0; i < Config.Crystal.ElementalSpots; i++) Crystals.spawnOne('elemental');
  },
};
