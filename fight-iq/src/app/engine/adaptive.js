// Fight IQ: the opponent's attack choice. It throws more of what gets through, and when you
// answer the same attack the same way every time it sets a trap that punishes that habit.

export const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };

// The follow-up that punishes a predictable defence (a real Muay Thai answer to that habit).
export const PUNISH = {
  SLIP_R: ['03_Hook', '16_SwitchKick'],              // slipping to your right walks into the lead hook / lead-leg kick
  SLIP_L: ['05_Overhand', '14_RoundhouseMid'],       // slipping left lines you up for the rear hand and rear kick
  DUCK: ['21_StraightKnee', '04_Uppercut'],          // ducking low gets the knee or uppercut
  LEAN: ['12_Teep', '15_RoundhouseHigh'],            // leaning back: they step in with a teep or follow with the kick
  STEP_BACK: ['16_SwitchKick', '12_Teep'],           // retreating straight back stays on the line of long weapons
  BLOCK: ['13_RoundhouseLow', '14_RoundhouseMid'],   // shelling up leaves the legs and body
  PARRY: ['03_Hook', '02_Cross'],
  CHECK: ['02_Cross', '01_Jab'],                     // standing on one leg: punch
  CATCH: ['02_Cross', '07_HorizontalElbow'],
  FRAME: ['07_HorizontalElbow', '24_KneeFromClinch'],
  PIVOT_L: ['14_RoundhouseMid'], PIVOT_R: ['16_SwitchKick'], STEP_L: ['14_RoundhouseMid'], STEP_R: ['16_SwitchKick'],
};

// Common Muay Thai combinations (used when all their strikes are in the drill's pool).
export const COMBOS = [
  ['01_Jab', '02_Cross'], ['01_Jab', '02_Cross', '03_Hook'], ['01_Jab', '13_RoundhouseLow'], ['01_Jab', '02_Cross', '14_RoundhouseMid'],
  ['02_Cross', '03_Hook', '13_RoundhouseLow'], ['03_Hook', '13_RoundhouseLow'], ['01_Jab', '12_Teep'], ['12_Teep', '14_RoundhouseMid'],
  ['01_Jab', '16_SwitchKick'], ['02_Cross', '15_RoundhouseHigh'], ['01_Jab', '21_StraightKnee'], ['03_Hook', '07_HorizontalElbow'],
  ['02_Cross', '22_DiagonalKnee'], ['04_Uppercut', '03_Hook'], ['01_Jab', '05_Overhand'], ['13_RoundhouseLow', '02_Cross'],
  ['11_DiagonalElbow', '21_StraightKnee'], ['01_Jab', '02_Cross', '24_KneeFromClinch'], ['12_Teep', '13_RoundhouseLow'],
];

// Feint first, then the real thing (what the feint is meant to set up).
export const FEINT_SETUPS = [
  ['01_Jab', '15_RoundhouseHigh'], ['01_Jab', '13_RoundhouseLow'], ['12_Teep', '14_RoundhouseMid'], ['14_RoundhouseMid', '02_Cross'],
  ['02_Cross', '16_SwitchKick'], ['21_StraightKnee', '03_Hook'], ['13_RoundhouseLow', '15_RoundhouseHigh'], ['01_Jab', '02_Cross'],
];

export function habitOf(profile, id, minN = 5, share = 0.7) {
  const h = profile.habits[id];
  if (!h || h.length < minN) return null;
  const c = {}; for (const a of h) c[a] = (c[a] || 0) + 1;
  const [ans, n] = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
  return n / h.length >= share ? { answer: ans, share: n / h.length, n: h.length } : null;
}

export class AttackPicker {
  constructor(moves, rng = Math.random) { this.moves = new Map(moves.map((m) => [m.id, m])); this.rng = rng; }

  weights(pool, profile, adapt) {
    const all = median(Object.values(profile.stats).flatMap((s) => s.rts)) ?? 450;
    return pool.map((id) => {
      const s = profile.stats[id];
      if (!s || !s.n) return 1 + adapt * 0.8;
      const miss = (s.n - (s.defended || 0)) / s.n;
      const rt = median(s.rts);
      const slow = rt === null ? 0 : Math.min(2, Math.max(0, (rt - all) / 150));
      return 1 + adapt * (2 * miss + slow + (s.n < 4 ? 0.6 : 0));
    });
  }

  pick(pool, profile, adapt = 1, avoid = null) {
    const w = this.weights(pool, profile, adapt);
    pool.forEach((id, i) => { if (id === avoid) w[i] *= 0.35; });
    let r = this.rng() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
    return pool[pool.length - 1];
  }

  // A plan is a list of steps: { id, feint, trap }
  plan(cfg, profile, last) {
    const pool = cfg.pool, inPool = (id) => pool.includes(id), rng = this.rng;
    const lead = this.pick(pool, profile, cfg.adapt ?? 1, last);
    // habit trap: you always answer `lead` the same way -> follow it with the punisher
    if (cfg.traps !== false) {
      const h = habitOf(profile, lead);
      const pun = h && (PUNISH[h.answer] || []).filter((id) => (cfg.trapPool || pool).includes(id));
      if (pun && pun.length && rng() < 0.6) return [{ id: lead }, { id: pun[Math.floor(rng() * pun.length)], trap: h.answer }];
    }
    if (rng() < (cfg.feintRate ?? 0)) {
      const setups = FEINT_SETUPS.filter(([f, r]) => inPool(f) && inPool(r));
      if (setups.length && rng() < 0.45) { const [f, r] = setups[Math.floor(rng() * setups.length)]; return [{ id: f, feint: true }, { id: r }]; }
      const f = { id: lead, feint: true };
      return rng() < 0.3 ? [f, { id: this.pick(pool, profile, cfg.adapt ?? 1) }] : [f];
    }
    if (rng() < (cfg.comboRate ?? 0)) {
      const cs = COMBOS.filter((c) => c.length <= (cfg.maxCombo ?? 3) && c.every(inPool));
      if (cs.length) {
        const withLead = cs.filter((c) => c.includes(lead));
        const src = withLead.length && rng() < 0.7 ? withLead : cs;
        return src[Math.floor(rng() * src.length)].map((id) => ({ id }));
      }
    }
    return [{ id: lead }];
  }
}
