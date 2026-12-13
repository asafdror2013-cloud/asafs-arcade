// Fight IQ: reaction timing engine.
// Matches the body movements the camera saw against the attacks the opponent threw.
// All times are ms on the performance.now clock. Opponent times include the display latency,
// camera times are frame capture times, so both describe when things happened in the room.
import { DEFENSE_TYPES, STRIKE_TYPES } from '../pose/classifier.js';

const DEF = new Set(DEFENSE_TYPES), STR = new Set(STRIKE_TYPES);

// Which detected movements answer which defence in the move library.
export function satisfies(type, answer) {
  if (type === answer) return true;
  if (answer === 'PIVOT_L') return type === 'STEP_L';
  if (answer === 'PIVOT_R') return type === 'STEP_R';
  if (answer === 'LEAN') return type === 'STEP_BACK';
  return false;
}
export const answerFor = (type, defs) => defs.find((a) => satisfies(type, a)) || null;

export class Judge {
  constructor(opts = {}) {
    this.o = { grace: 60, lateWindow: 350, earlyHold: 40, anticipate: 100, counterWindow: 1400, evalDelay: 260, displayLatency: 25, ...opts };
    this.events = [];       // movement start events (objects are updated in place when they end)
    this.pending = [];      // attacks waiting to be scored
    this.results = [];
    this.unprompted = [];   // defensive movements with no attack coming (panic reactions)
    this.habits = [];       // e.g. hands resting low
    this.strikes = [];      // every strike you threw (to check the guard hand)
    this.listeners = [];
  }
  on(fn) { this.listeners.push(fn); }
  emit(r) { for (const f of this.listeners) f(r); }

  addEvent(ev) {
    if (ev.kind === 'tracking') return;
    if (ev.kind === 'end') return; // start objects are mutated in place by the detector
    if (ev.type === 'LOW_GUARD') { this.habits.push(ev); this.emit({ kind: 'habit', ev }); return; }
    this.events.push(ev);
    if (STR.has(ev.type)) this.strikes.push(ev);
    const cut = ev.t - 12000;
    while (this.events.length && this.events[0].t < cut) this.events.shift();
    if (DEF.has(ev.type) && !this.pending.some((p) => ev.onset >= p.tTel - 300 && ev.onset <= p.tImpact + 700) &&
        !this.results.slice(-3).some((r) => ev.onset <= r.tImpact + 700)) {
      this.unprompted.push(ev);
      this.emit({ kind: 'unprompted', ev });
    }
  }

  // An attack has been launched. sched comes from Opponent.attack().
  expect(move, sched, extra = {}) {
    const d = this.o.displayLatency;
    const p = { move, feint: !!sched.feint, tTel: sched.tTel + d, tImpact: sched.tImpact + d, tEnd: sched.tEnd + d, ...extra };
    this.pending.push(p);
    return p;
  }

  // Call every frame with the current time; scores attacks once the camera has caught up.
  tick(now) {
    const ready = this.pending.filter((p) => now >= p.tImpact + (p.feint ? 300 : this.o.lateWindow) + this.o.evalDelay);
    for (const p of ready) {
      this.pending.splice(this.pending.indexOf(p), 1);
      const r = p.feint ? this.scoreFeint(p) : this.scoreStrike(p);
      this.results.push(r);
      this.emit({ kind: 'result', r });
    }
    for (const r of this.results) {
      if (r.counterOpen && now >= r.tImpact + this.o.counterWindow + this.o.evalDelay) this.closeCounter(r, now);
      else if (r.counterOpen && !r.counter) this.findCounter(r);
    }
  }

  // Provisional verdict right after impact (for instant sound and flash); the final one follows.
  peek(p) { return p.feint ? this.scoreFeint(p) : this.scoreStrike(p); }

  defenses(from, to) { return this.events.filter((e) => DEF.has(e.type) && e.onset >= from && e.onset <= to).sort((a, b) => a.onset - b.onset); }

  scoreStrike(p) {
    const { move } = p, o = this.o, defs = move.def || [];
    const r = { kind: 'strike', id: move.id, name: move.name, move, feint: false, tTel: p.tTel, tImpact: p.tImpact, combo: p.combo, trap: p.trap };
    // movements that started up to lateWindow after impact still count as (late) reactions to this strike
    const evs = this.defenses(p.tTel - 250, p.tImpact + o.lateWindow);
    if (!evs.length) return Object.assign(r, { outcome: 'hit', answer: null, rt: null, note: 'No reaction' });
    const correct = evs.filter((e) => answerFor(e.type, defs));
    const inTime = correct.filter((e) => e.reached <= p.tImpact + o.grace).sort((a, b) => a.reached - b.reached);
    const held = inTime.find((e) => (e.end ?? Infinity) >= p.tImpact - o.earlyHold);
    if (held) {
      const ans = answerFor(held.type, defs);
      Object.assign(r, {
        outcome: 'defended', answer: held.type, rt: held.onset - p.tTel, margin: p.tImpact - held.reached,
        best: ans === defs[0], ev: held, counterOpen: true,
      });
    } else if (inTime.length) {
      const e = inTime[0];
      Object.assign(r, { outcome: 'early', answer: e.type, rt: e.onset - p.tTel, returnedBy: p.tImpact - e.end, note: 'Moved, then came back before the strike arrived' });
    } else if (correct.length) {
      const e = correct[0];
      Object.assign(r, { outcome: 'late', answer: e.type, rt: e.onset - p.tTel, lateBy: e.reached - p.tImpact });
    } else {
      const e = evs[0];
      Object.assign(r, { outcome: 'wrong', answer: e.type, rt: e.onset - p.tTel });
    }
    // moving before the telegraph (or within 100 ms of it) is a guess, not a reaction: kept out of reaction-time stats
    if (r.rt !== null && r.rt !== undefined) r.anticipated = r.rt < o.anticipate;
    return r;
  }

  scoreFeint(p) {
    const r = { kind: 'feint', id: p.move.id, name: p.move.name, move: p.move, feint: true, tTel: p.tTel, tImpact: p.tImpact };
    const evs = this.defenses(p.tTel - 100, p.tImpact + 300);
    if (!evs.length) return Object.assign(r, { outcome: 'held' });
    return Object.assign(r, { outcome: 'bit', answer: evs[0].type, rt: evs[0].onset - p.tTel });
  }

  findCounter(r) {
    const from = Math.max(r.ev.onset, r.tImpact - 200), to = r.tImpact + this.o.counterWindow;
    const c = this.events.find((e) => STR.has(e.type) && e.onset >= from && e.onset <= to);
    if (c) r.counter = c;
  }

  closeCounter(r, now) {
    r.counterOpen = false;
    if (!r.counter) this.findCounter(r);
    if (r.counter) {
      const c = r.counter;
      r.counter = { type: c.type, latency: c.onset - r.tImpact, guardHand: c.guardHand, guardDrop: c.guardDrop, dropped: c.end ? !!c.dropped : c.guardDrop > 0.5 };
    } else r.counter = null;
    this.emit({ kind: 'counter', r });
  }

  // Force-score everything still open (end of a round).
  flush() { this.tick(Infinity); }
}
