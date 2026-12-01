// The Aether Anvil (ForgeService port): roll 3 affordable upgrades, pick one, pay the ore.
import { Arena, Weapons, Palette } from './data.js';
import { V3, UP } from './math.js';
import { Upgrades } from './upgrades.js';
import * as Fx from './fx.js';
import { Cam } from './camera.js';
import { Sfx } from './audio.js';
import { W, emit } from './world.js';

export const FORGE_RANGE = 11;
let pending = null;

function anvilDist(p) { return Math.hypot(p.pos.x - Arena.AnvilPos.x, p.pos.z - Arena.AnvilPos.z); }

export const Forge = {
  near() { const p = W.player; return p && !p.dead && anvilDist(p) <= FORGE_RANGE; },
  baseCost() { const p = W.player; return Upgrades.cost(p.forgeCount, null, p.discount); },
  offers() {
    const p = W.player;
    if (!pending) return null;
    return pending.map(id => ({ id, u: Upgrades.byId[id], level: p.build[id] || 0, cost: Upgrades.cost(p.forgeCount, Upgrades.byId[id].element, p.discount) }));
  },
  // returns { offers } or { denied: reason }
  open() {
    const p = W.player;
    if (!p || p.dead) return { denied: 'You are down.' };
    if (pending) return { offers: this.offers() };
    const base = this.baseCost();
    if (p.ore.Aether < base.Aether) return { denied: `Need ${base.Aether} Aether ore (you have ${p.ore.Aether})` };
    const ids = Upgrades.roll(p.build, p.ore, p.forgeCount, 3);
    if (!ids.length) return { denied: 'Your build is fully forged.' };
    pending = ids;
    return { offers: this.offers() };
  },
  close() { pending = null; },
  pick(i) {
    const p = W.player;
    if (!pending || !p || p.dead) return { denied: 'Nothing to forge.' };
    const id = pending[i];
    if (!id) return null;
    if (anvilDist(p) > 16) return { denied: 'Too far from the anvil.' };
    const u = Upgrades.byId[id];
    const cost = Upgrades.cost(p.forgeCount, u.element, p.discount);
    if (!Upgrades.canAfford(p.ore, cost)) return { denied: 'Not enough ore.' };
    if ((p.build[id] || 0) >= u.max) return null;
    for (const el in cost) p.ore[el] -= cost[el];
    const oldWeapon = p.weaponId;
    p.build[id] = (p.build[id] || 0) + 1;
    p.forgeCount++;
    p.run.forged++;
    pending = null;
    p.applyBuild();
    if (id === 'core') p.heal(10000);
    // the anvil erupts in the element's color
    const color = Upgrades.ElementColors[u.element] || Palette.Aether;
    const top = new V3(0.3, 3.8, 0);
    Fx.sparks(top, UP, color, 50, 1.4);
    Fx.sparks(top, UP, Palette.Gold, 24, 1.1);
    Fx.flash(top.add(UP), color, 10, 0.3);
    Fx.shockwave(new V3(0, 0.3, 0), 12, color, 0.5);
    Fx.afterimage(p.mesh, color, 0.5);
    Cam.shake(0.3);
    Cam.punch(-5);
    Sfx.play('Forge');
    const evolved = p.weaponId !== oldWeapon ? Weapons[p.weaponId].displayName : null;
    emit('forged', { id, level: p.build[id], u, evolved });
    return { forged: id };
  },
  reset() { pending = null; },
  get pending() { return pending; },
};
