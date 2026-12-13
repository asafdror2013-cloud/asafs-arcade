// Fight IQ: a training session. Runs rounds, decides when the opponent attacks (on the beat or
// breaking the rhythm), builds every attack's timing from the drill settings and hands the exact
// schedule to the judge.

// Strike duration (telegraph end -> impact) by strike type, seconds, before the move's own speed.
export const STRIKE_BASE = { punch: 0.17, elbow: 0.19, kick: 0.3, knee: 0.25, spin: 0.36 };

// Speed presets. tele: telegraph length range (s); amp: how visible the telegraph is (1 = full).
export const LEVELS = [
  null,
  { name: 'Read it', tele: [0.6, 0.75], strikeScale: 1.4, amp: [1, 1], gap: [2.4, 3.6], feintRate: 0, comboRate: 0, bpm: 0, rhythmBreak: 0 },
  { name: 'Sparring pace', tele: [0.4, 0.55], strikeScale: 1.15, amp: [0.85, 1], gap: [1.9, 3.2], feintRate: 0.1, comboRate: 0.15, bpm: 84, rhythmBreak: 0.2 },
  { name: 'Fight pace', tele: [0.28, 0.42], strikeScale: 1.0, amp: [0.7, 1], gap: [1.4, 2.8], feintRate: 0.2, comboRate: 0.3, bpm: 92, rhythmBreak: 0.35 },
  { name: 'Fast', tele: [0.2, 0.32], strikeScale: 0.92, amp: [0.55, 0.9], gap: [1.1, 2.4], feintRate: 0.28, comboRate: 0.4, bpm: 100, rhythmBreak: 0.45 },
  { name: 'Elite', tele: [0.12, 0.24], strikeScale: 0.85, amp: [0.4, 0.75], gap: [0.8, 2.1], feintRate: 0.35, comboRate: 0.45, bpm: 108, rhythmBreak: 0.55 },
];

const lerp = (a, b, t) => a + (b - a) * t;

export class Session {
  constructor({ opp, judge, picker, profile, moves, cfg, rng = Math.random, onEvent = () => {} }) {
    Object.assign(this, { opp, judge, picker, profile, cfg, rng, onEvent });
    this.moves = new Map(moves.map((m) => [m.id, m]));
    this.state = 'idle'; this.round = 0; this.lastId = null; this.nextAt = 0; this.launched = [];
    this.cue = cfg.cue ?? 0;   // telegraph highlight strength (fades as you read the telegraphs)
  }

  start(now) {
    this.state = 'countdown'; this.tState = now + (this.cfg.countdown ?? 3000);
    this.onEvent({ kind: 'countdown', until: this.tState });
  }

  stop(now) { this.state = 'done'; this.judge.flush(now); this.onEvent({ kind: 'done' }); }

  beginRound(now) {
    this.round++;
    this.state = 'round';
    this.roundEnd = now + this.cfg.roundSec * 1000;
    this.opp.bpm = this.cfg.bpm || 0; this.opp.beat0 = now;
    this.nextAt = now + 1200;
    this.onEvent({ kind: 'round', round: this.round, of: this.cfg.rounds, until: this.roundEnd });
  }

  spec(step, at) {
    const c = this.cfg, m = this.moves.get(step.id), r = this.rng;
    const tele = lerp(c.tele[0], c.tele[1], r()) * (m.type === 'spin' ? 1.25 : 1);
    const strike = ((STRIKE_BASE[m.type] || 0.22) / (m.speed || 1)) * (c.strikeScale ?? 1);
    return { id: step.id, feint: !!step.feint, depth: 0.45 + 0.45 * r(), tele, strike, amp: lerp(c.amp[0], c.amp[1], r()), lunge: c.lunge ?? 0.45, cue: this.cue, recover: 0.5, at };
  }

  launch(now) {
    const plan = this.cfg.script ? this.cfg.script(this) : this.picker.plan(this.cfg, this.profile, this.lastId);
    let at = this.nextAt;
    if (this.opp.bpm) at = this.rng() < (this.cfg.rhythmBreak ?? 0) ? this.opp.nextBeat(at, 0.5) : this.opp.nextBeat(at);
    at = Math.max(at, now);
    let sched = null;
    const out = [];
    for (const step of plan) {
      if (sched) at = sched.tImpact + (step.gap ?? (sched.feint ? 140 : 160 + this.rng() * 180));
      const sp = this.spec(step, at);
      sched = this.opp.attack(sp, now);
      const p = this.judge.expect(this.moves.get(step.id), sched, { combo: plan.length > 1, trap: step.trap || null, round: this.round });
      out.push({ step, sched, p });
    }
    this.lastId = plan[plan.length - 1].id;
    const g = this.cfg.gap;
    this.nextAt = sched.tEnd - 250 + lerp(g[0], g[1], this.rng()) * 1000;
    this.onEvent({ kind: 'attack', plan: out });
  }

  // Telegraph-reading mode: the highlight fades while you read the strikes and returns when you miss
  // (cue fading, so you learn to see the cue yourself instead of depending on the highlight).
  onResult(r) {
    if (!this.cfg.cueFade || r.kind !== 'strike') return;
    this.cue = r.outcome === 'defended' ? this.cue * 0.8 : Math.min(1, this.cue + 0.3);
    if (this.cue < 0.06) this.cue = 0;
  }

  update(now) {
    if (this.state === 'countdown' && now >= this.tState) this.beginRound(now);
    else if (this.state === 'round') {
      if (now >= this.roundEnd) { this.state = 'closing'; this.onEvent({ kind: 'closing' }); }
      else if (now >= this.nextAt && now + 600 < this.roundEnd) this.launch(now);
    } else if (this.state === 'closing') {
      if (!this.opp.busy(now) && !this.judge.pending.length) {
        if (this.round >= this.cfg.rounds) { this.state = 'done'; this.onEvent({ kind: 'done' }); }
        else { this.state = 'rest'; this.tState = now + this.cfg.restSec * 1000; this.opp.bpm = 0; this.onEvent({ kind: 'rest', until: this.tState, round: this.round }); }
      }
    } else if (this.state === 'rest' && now >= this.tState) this.beginRound(now);
  }
}
