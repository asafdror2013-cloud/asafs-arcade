// Fight IQ: post-session performance analyst. Turns the raw results into findings a coach would
// say: where you are slow, what gets through, which habits the opponent can exploit, and whether
// your guard stays up when you fire back.
import { median, habitOf, PUNISH } from './adaptive.js';
import { LABEL } from '../pose/classifier.js';

const PLURAL = { punch: 'punches', elbow: 'elbows', kick: 'kicks', knee: 'knees', spin: 'spinning attacks' };
const sideOf = (from) => (from === 'left' || from === 'left-top' ? 'left' : from === 'right' ? 'right' : 'center');

export function groupLabel(m) {
  const side = sideOf(m.from), where = side === 'center' ? 'up the middle' : `from your ${side}`;
  const lvl = m.type === 'kick' ? ({ high: 'high ', mid: 'body ', low: 'low ' }[m.level] || '') : m.type === 'knee' && m.level === 'high' ? 'flying ' : '';
  return `${lvl}${PLURAL[m.type] || m.type} ${where}`;
}

export function strikeName(type, stance = 'orthodox') {
  const lead = stance === 'southpaw' ? 'R' : 'L', s = type.slice(-1), base = type.slice(0, -2), isLead = s === lead;
  return ({ PUNCH: isLead ? 'jab' : 'cross', HOOK: isLead ? 'lead hook' : 'rear hook', UPPERCUT: isLead ? 'lead uppercut' : 'rear uppercut',
    ELBOW: isLead ? 'lead elbow' : 'rear elbow', KNEE: isLead ? 'lead knee' : 'rear knee', KICK: isLead ? 'lead (switch) kick' : 'rear kick', TEEP: isLead ? 'lead teep' : 'rear teep' })[base] || type;
}
const handName = (h) => (h === 'L' ? 'left' : 'right');
const ms = (x) => `${Math.round(x)} ms`;
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);

export function analyze({ results, strikes = [], unprompted = [], habits = [], profile, stance = 'orthodox' }) {
  const S = results.filter((r) => r.kind === 'strike'), F = results.filter((r) => r.kind === 'feint');
  const ok = S.filter((r) => r.outcome === 'defended');
  const rtOf = (rs) => median(rs.filter((r) => (r.outcome === 'defended' || r.outcome === 'late') && !r.anticipated).map((r) => r.rt));
  const out = { n: S.length, defended: ok.length, pct: pct(ok.length, S.length), medianRt: rtOf(S), best: ok.filter((r) => r.best).length, findings: [], byMove: [], groups: [] };

  // per attack
  const byId = new Map();
  for (const r of S) { if (!byId.has(r.id)) byId.set(r.id, []); byId.get(r.id).push(r); }
  for (const [id, rs] of byId) {
    const c = (o) => rs.filter((r) => r.outcome === o).length;
    out.byMove.push({ id, name: rs[0].name, move: rs[0].move, n: rs.length, defended: c('defended'), late: c('late'), wrong: c('wrong'), hit: c('hit'), early: c('early'),
      rt: rtOf(rs), margin: median(rs.filter((r) => r.outcome === 'defended').map((r) => r.margin)), answers: rs.map((r) => r.answer).filter(Boolean) });
  }
  out.byMove.sort((a, b) => a.defended / a.n - b.defended / b.n || (b.rt ?? 0) - (a.rt ?? 0));

  // per kind of attack ("high kicks from your left")
  const byG = new Map();
  for (const r of S) { const g = groupLabel(r.move); if (!byG.has(g)) byG.set(g, []); byG.get(g).push(r); }
  for (const [g, rs] of byG) out.groups.push({ label: g, n: rs.length, rt: rtOf(rs), defended: rs.filter((r) => r.outcome === 'defended').length });
  const F_ = out.findings, say = (level, text, weight = 1) => F_.push({ level, text, weight });

  // 1. slower groups
  if (out.medianRt !== null) {
    for (const g of out.groups) {
      if (g.rt === null || g.n < 3) continue;
      const d = g.rt - out.medianRt;
      if (d >= 60) say('warn', `You react ${ms(d)} slower to ${g.label} (${ms(g.rt)} vs your ${ms(out.medianRt)} average).`, 3 + d / 100);
    }
  }
  // 2. what gets through
  for (const b of out.byMove) {
    const miss = b.n - b.defended;
    if (b.n >= 3 && miss / b.n >= 0.4) say('warn', `${b.name} got through ${miss} of ${b.n} times. Read it from: ${b.move.cue ? b.move.cue.toLowerCase() : 'the first movement'}.`, 2 + miss / b.n);
  }
  // 3. wrong answers (e.g. slipping into the hook)
  const wrong = new Map();
  for (const r of S.filter((r) => r.outcome === 'wrong')) { const k = r.id + '|' + r.answer; wrong.set(k, (wrong.get(k) || []).concat(r)); }
  for (const [, rs] of wrong) if (rs.length >= 2) {
    const m = rs[0].move;
    say('warn', `${LABEL[rs[0].answer]} does not beat the ${m.name.toLowerCase()} (${rs.length} times). Answer it with ${m.def.slice(0, 2).map((a) => (LABEL[a] || a).toLowerCase()).join(' or ')}.`, 2.5);
  }
  // 4. late / early
  const late = S.filter((r) => r.outcome === 'late');
  if (late.length >= 2) say('warn', `${late.length} defences were late, by ${ms(median(late.map((r) => r.lateBy)))} on average: you saw the strike but moved on the strike, not on the telegraph.`, 2);
  const early = S.filter((r) => r.outcome === 'early');
  if (early.length >= 2) say('info', `${early.length} times you moved in time but came back before the strike arrived. Hold the slip or guard until the strike has passed.`, 1.5);
  const ant = ok.filter((r) => r.anticipated);
  if (ok.length >= 5 && ant.length / ok.length > 0.3) say('info', `${ant.length} of ${ok.length} defences started before, or within 100 ms of, the first movement of the attack. That is faster than vision allows, so you were guessing the timing.`, 1.5);
  // 5. feints and panic reactions
  const bit = F.filter((r) => r.outcome === 'bit');
  if (F.length >= 3) {
    if (bit.length / F.length >= 0.35) {
      const c = {}; for (const r of bit) c[r.name] = (c[r.name] || 0) + 1;
      const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
      say('warn', `You bit on ${bit.length} of ${F.length} feints (${pct(bit.length, F.length)}%), most often the ${top[0].toLowerCase()} feint. Wait for the commitment (hips and shoulders), not the first twitch.`, 2.5);
    } else say('good', `Composure: you ignored ${F.length - bit.length} of ${F.length} feints.`, 1);
  }
  if (unprompted.length >= 3) say('info', `You flinched ${unprompted.length} times when nothing was coming (mostly ${(LABEL[mode(unprompted.map((e) => e.type))] || '').toLowerCase()}).`, 1.2);
  // 6. counters and guard
  const chances = ok.length, countered = ok.filter((r) => r.counter);
  out.counters = { chances, n: countered.length, latency: median(countered.map((r) => r.counter.latency)) };
  if (chances >= 4) {
    if (countered.length / chances < 0.35) say('warn', `You fired back after only ${countered.length} of ${chances} successful defences. Defend and counter as one movement.`, 2);
    else say('good', `You countered after ${countered.length} of ${chances} defences, ${ms(out.counters.latency)} after their strike landed.`, 1);
  }
  const drops = new Map();
  for (const e of strikes) {
    if (!e.guardHand) continue;
    const k = e.type; const d = drops.get(k) || { n: 0, dropped: 0, hand: e.guardHand };
    d.n++; if (e.dropped || (e.end === undefined && e.guardDrop > 0.5)) d.dropped++;
    drops.set(k, d);
  }
  out.guard = [...drops].map(([type, d]) => ({ type, name: strikeName(type, stance), ...d }));
  for (const g of out.guard) {
    if (g.n >= 2 && g.dropped / g.n >= 0.4) say('warn', `You drop your ${handName(g.hand)} hand when throwing a ${g.name} (${g.dropped} of ${g.n} times).`, 3);
  }
  const lows = habits.filter((h) => h.type === 'LOW_GUARD');
  if (lows.length >= 2) say('warn', `Your ${handName(mode(lows.map((h) => h.hand)))} hand rested low ${lows.length} times between exchanges.`, 2);
  // 7. predictability (the opponent will exploit it)
  if (profile) for (const b of out.byMove) {
    const h = habitOf(profile, b.id);
    if (h && h.share >= 0.8) {
      const p = (PUNISH[h.answer] || [])[0];
      say('info', `You answer the ${b.name.toLowerCase()} with ${(LABEL[h.answer] || h.answer).toLowerCase()} ${Math.round(h.share * 100)}% of the time.${p ? ` Expect it to be followed by a ${p.slice(3).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}.` : ''}`, 1.4);
    }
  }
  if (out.n >= 5 && out.pct >= 80) say('good', `${out.pct}% of strikes defended, median reaction ${ms(out.medianRt)}. Raise the speed level.`, 1);
  F_.sort((a, b) => b.weight - a.weight);
  out.feints = { n: F.length, bit: bit.length };
  out.unprompted = unprompted.length;
  return out;
}

function mode(xs) { const c = {}; let best = null; for (const x of xs) { c[x] = (c[x] || 0) + 1; if (best === null || c[x] > c[best]) best = x; } return best; }
