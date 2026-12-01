// Forge upgrades and meta perks (ported from Upgrades.luau / Meta.luau; text comes from the export).
import { DATA } from './data.js';

const U = DATA.upgrades;
export const Upgrades = {
  list: U.list,
  byId: {},
  ElementColors: U.ElementColors,
  roman: ['I', 'II', 'III', 'IV'],
  cost(forgeCount, element, discount) {
    const c = { Aether: Math.max(1, U.BaseCost + forgeCount * U.CostStep - (discount || 0)) };
    if (element && element !== 'Aether') c[element] = U.ElementCost;
    return c;
  },
  canAfford(ores, cost) { for (const el in cost) if ((ores[el] || 0) < cost[el]) return false; return true; },
  count(build) { let n = 0; for (const k in build) n += build[k]; return n; },
  elementLevels(build) {
    const e = { Fire: 0, Storm: 0, Frost: 0 };
    for (const id in build) { const u = this.byId[id]; if (u && e[u.element] !== undefined) e[u.element] += build[id]; }
    return e;
  },
  weaponFor(build) {
    const e = this.elementLevels(build);
    let best = null, bestN = 1;
    for (const el of ['Fire', 'Storm', 'Frost']) if (e[el] > bestN) { best = el; bestN = e[el]; }
    if (best === 'Fire') return 'FlameGreatsword';
    if (best === 'Storm') return 'StormCleaver';
    if (best === 'Frost') return 'FrostFang';
    if (this.count(build) >= 3) return 'AetherReaver';
    return 'EmberBlade';
  },
  stats(build) {
    const l = id => build[id] || 0;
    return {
      lightMult: 1 + 0.2 * l('edge'), heavyMult: 1 + 0.25 * l('hammer'), slamRadius: 1 + 0.15 * l('hammer'),
      attackSpeed: 1 + 0.1 * l('grip'), reach: 1 + 0.12 * l('reach'), shockwave: l('wave'),
      maxHpBonus: 25 * l('core'), dashCharges: 1 + l('wind'), dashCooldownMult: l('wind') > 0 ? 0.85 : 1,
      parryBonus: 0.03 * l('riposte'), riposteBonus: 0.4 * l('riposte'), leech: l('leech'), oreBonus: l('magnet'),
      emberDash: l('ember_dash'), ignite: l('ignite'), stormParry: l('storm_parry'), chain: l('chain'),
      frostSlam: l('frost_slam'), frostEdge: l('frost_edge'),
    };
  },
  roll(build, ores, forgeCount, count = 3) {
    const pool = [];
    let total = 0;
    for (const u of this.list) {
      const lvl = build[u.id] || 0;
      if (lvl >= u.max) continue;
      const cost = this.cost(forgeCount, u.element);
      const ok = u.element === 'Aether' || (ores[u.element] || 0) >= (cost[u.element] || 0);
      if (!ok) continue;
      const w = u.weight * (u.element !== 'Aether' ? 1.6 : 1);
      pool.push({ id: u.id, w });
      total += w;
    }
    const picks = [];
    while (picks.length < count && pool.length > 0) {
      const r = (1 + Math.floor(Math.random() * 1000)) / 1000 * total;
      let acc = 0;
      for (let i = 0; i < pool.length; i++) {
        acc += pool[i].w;
        if (r <= acc || i === pool.length - 1) { picks.push(pool[i].id); total -= pool[i].w; pool.splice(i, 1); break; }
      }
    }
    return picks;
  },
};
for (const u of U.list) Upgrades.byId[u.id] = u;

export const Meta = {
  perks: DATA.meta.perks,
  byId: {},
  cost(perk, level) { return perk.base * (level + 1); },
  shardsFor(s) { return Math.floor((s.wave || 0) * 3 + (s.kills || 0) / 3 + (s.bosses || 0) * 15 + (s.parries || 0) / 4); },
};
for (const p of Meta.perks) Meta.byId[p.id] = p;
