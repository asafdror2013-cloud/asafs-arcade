// Unit tests for the core: pose classifier (synthetic bodies), reaction judge, attack picker, analyst.
//   node tools/test-core.mjs
import { Calibrator, MoveDetector } from '../src/app/pose/classifier.js';
import { Judge } from '../src/app/engine/judge.js';
import { AttackPicker } from '../src/app/engine/adaptive.js';
import { analyze } from '../src/app/engine/analyst.js';
import { newProfile, record } from '../src/app/engine/profile.js';
import { MOVES } from '../src/data/moves.meta.js';

let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };

// ---------------------------------------------------------------- synthetic person
// Person space (metres): X = the person's left, Y = up, Z = toward the camera.
const GUARD = {
  nose: [0, 1.62, 0.1], leye: [0.03, 1.66, 0.08], reye: [-0.03, 1.66, 0.08], lear: [0.075, 1.63, 0], rear: [-0.075, 1.63, 0],
  lsh: [0.19, 1.42, 0], rsh: [-0.19, 1.42, 0], lel: [0.21, 1.2, 0.15], rel: [-0.21, 1.2, 0.12], lwr: [0.11, 1.5, 0.25], rwr: [-0.11, 1.5, 0.2],
  lhip: [0.1, 0.95, 0], rhip: [-0.1, 0.95, 0], lkn: [0.12, 0.5, 0.03], rkn: [-0.12, 0.5, 0.03], lan: [0.15, 0.08, 0], ran: [-0.15, 0.08, 0],
};
const IDX = { nose: 0, leye: 2, reye: 5, lear: 7, rear: 8, lsh: 11, rsh: 12, lel: 13, rel: 14, lwr: 15, rwr: 16, lhip: 23, rhip: 24, lkn: 25, rkn: 26, lan: 27, ran: 28 };
const UPPER = ['nose', 'leye', 'reye', 'lear', 'rear', 'lsh', 'rsh', 'lel', 'rel', 'lwr', 'rwr'];
const HEAD = ['nose', 'leye', 'reye', 'lear', 'rear'];
const ARMS = ['lel', 'rel', 'lwr', 'rwr'];

// Each action: a function (body, k in 0..1) that moves joints.
const add = (b, names, d, k) => { for (const n of names) b[n] = [b[n][0] + d[0] * k, b[n][1] + d[1] * k, b[n][2] + d[2] * k]; };
const ACTIONS = {
  SLIP_L: (b, k) => { add(b, HEAD, [0.16, -0.04, 0], k); add(b, ['lsh', 'rsh', ...ARMS], [0.09, -0.03, 0], k); },
  SLIP_R: (b, k) => { add(b, HEAD, [-0.16, -0.04, 0], k); add(b, ['lsh', 'rsh', ...ARMS], [-0.09, -0.03, 0], k); },
  DUCK: (b, k) => { add(b, UPPER, [0, -0.22, 0.04], k); add(b, ['lhip', 'rhip'], [0, -0.1, 0], k); add(b, ['lkn', 'rkn'], [0, -0.04, 0.08], k); },
  LEAN: (b, k) => { add(b, HEAD, [0, -0.01, -0.17], k); add(b, ['lsh', 'rsh', ...ARMS], [0, 0, -0.09], k); },
  BLOCK: (b, k) => { add(b, ['lwr', 'rwr'], [0, 0.13, -0.05], k); add(b, ['lel', 'rel'], [0, 0.17, 0], k); },
  CHECK: (b, k) => { add(b, ['lkn'], [0, 0.22, 0.12], k); add(b, ['lan'], [0, 0.32, 0.05], k); },
  PUNCH_L: (b, k) => { add(b, ['lwr'], [-0.08, -0.05, 0.42], k); add(b, ['lel'], [-0.04, 0.2, 0.22], k); },
  PUNCH_R_DROP: (b, k) => { add(b, ['rwr'], [0.08, -0.05, 0.45], k); add(b, ['rel'], [0.04, 0.2, 0.24], k); add(b, ['lwr'], [0, -0.3, -0.1], k); add(b, ['lel'], [0, -0.12, 0], k); },
  FRAME: (b, k) => { add(b, ['lwr', 'rwr'], [0, -0.08, 0.3], k); add(b, ['lel', 'rel'], [0, 0.08, 0.2], k); },
};
function rotY(p, deg) { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; }
function pose(action, k, { scale = 1, yaw = 0, shiftX = 0 } = {}) {
  const b = Object.fromEntries(Object.entries(GUARD).map(([n, p]) => [n, [...p]]));
  if (action) ACTIONS[action](b, k);
  if (yaw) for (const n of [...UPPER]) b[n] = rotY(b[n], yaw);
  const aspect = 16 / 9, f = 0.36 * scale, lm = [], wl = [];
  for (let i = 0; i < 33; i++) { lm[i] = { x: 0.5, y: 0.5, z: 0, visibility: 0.1 }; wl[i] = { x: 0, y: 0, z: 0 }; }
  for (const [n, p] of Object.entries(b)) {
    const X = p[0] + shiftX;
    // raw (unmirrored) camera image: the person's left appears on the image right
    lm[IDX[n]] = { x: 0.5 + (X * f) / aspect, y: 0.52 - (p[1] - 0.9) * f, z: -p[2], visibility: 0.95 };
    wl[IDX[n]] = { x: X, y: -(p[1] - 0.95), z: -p[2] };   // MediaPipe world: y down, z away from the camera
  }
  return { lm, wl, aspect };
}

function calibrate() {
  const cal = new Calibrator(30);
  let t = 0, st;
  for (let i = 0; i < 40; i++) { const p = pose(null, 0); st = cal.push({ t: (t += 33), ...p }); }
  return { c: cal.result(), t, st };
}

function perform(action, opts = {}, { rampMs = 150, holdMs = 300 } = {}) {
  const { c } = calibrate();
  const det = new MoveDetector(c);
  const evs = [];
  det.on((e) => evs.push(e));
  let t = 2000;
  for (let i = 0; i < 15; i++) det.push({ t: (t += 33), ...pose(null, 0) });
  const start = t;
  const frames = [];
  for (let ms = 0; ms <= rampMs + holdMs + rampMs + 200; ms += 33) {
    const k = ms < rampMs ? ms / rampMs : ms < rampMs + holdMs ? 1 : Math.max(0, 1 - (ms - rampMs - holdMs) / rampMs);
    const o = { scale: 1 + ((opts.scale ?? 1) - 1) * k, yaw: (opts.yaw ?? 0) * k, shiftX: (opts.shiftX ?? 0) * k };
    det.push({ t: start + ms, ...pose(action && ACTIONS[action] ? action : null, k, o) });
  }
  return { evs: evs.filter((e) => e.kind === 'start'), all: evs, start };
}

console.log('calibration');
{ const { st, c } = calibrate(); check(st.ok, 'calibrates on a still guard'); check(Math.abs(c.u - 0.38 * 0.36) < 0.01, 'shoulder width unit'); }

console.log('defences and footwork');
const expect = [
  ['SLIP_L', {}, 'SLIP_L'], ['SLIP_R', {}, 'SLIP_R'], ['DUCK', {}, 'DUCK'], ['LEAN', {}, 'LEAN'], ['BLOCK', {}, 'BLOCK'],
  ['CHECK', {}, 'CHECK'], ['FRAME', {}, 'FRAME'], [null, { scale: 0.86 }, 'STEP_BACK'], [null, { yaw: 35 }, 'PIVOT_L'], [null, { yaw: -35 }, 'PIVOT_R'],
  [null, { shiftX: 0.3 }, 'STEP_L'], [null, { shiftX: -0.3 }, 'STEP_R'],
];
for (const [a, o, want] of expect) {
  const { evs, start } = perform(a, o);
  const e = evs.find((x) => x.type === want);
  const others = [...new Set(evs.map((x) => x.type))].filter((x) => x !== want);
  check(!!e, `${(a || JSON.stringify(o)).padEnd(16)} -> ${want}${e ? ` (onset +${Math.round(e.onset - start)} ms, reached +${Math.round(e.reached - start)} ms)` : ''}${others.length ? '  also: ' + others.join(',') : ''}`);
  if (e) check(e.onset - start >= -20 && e.onset - start < 120, `   onset is near the true start of the movement`);
}
console.log('no false alarms in a still guard');
{ const { evs } = perform(null, {}); check(evs.length === 0, `still guard -> ${evs.map((e) => e.type).join(',') || 'nothing'}`); }

console.log('strikes and guard');
{ const { all } = perform('PUNCH_L'); const e = all.find((x) => x.type === 'PUNCH_L' && x.kind === 'end'); check(!!e, 'left straight detected'); check(e && !e.dropped, 'guard hand stayed up'); }
{ const { all } = perform('PUNCH_R_DROP'); const e = all.find((x) => x.type === 'PUNCH_R' && x.kind === 'end'); check(!!e, 'right straight detected'); check(e && e.dropped && e.guardHand === 'L', 'left hand drop detected'); }

console.log('judge');
const jab = MOVES.find((m) => m.id === '01_Jab'), hook = MOVES.find((m) => m.id === '03_Hook');
function judge(move, evs, { feint = false } = {}) {
  const j = new Judge({ displayLatency: 0 });
  const p = j.expect(move, { tTel: 1000, tImpact: 1400, tEnd: 2000, feint });
  for (const e of evs) j.addEvent({ kind: 'start', t: e.reached, ...e });
  j.tick(5000);
  return j.results[0];
}
{ const r = judge(jab, [{ type: 'SLIP_R', onset: 1180, reached: 1300, end: 1700 }]); check(r.outcome === 'defended' && r.rt === 180 && r.margin === 100, `slip in time -> ${r.outcome} rt ${r.rt} margin ${r.margin}`); }
{ const r = judge(jab, [{ type: 'SLIP_R', onset: 1300, reached: 1500, end: 1800 }]); check(r.outcome === 'late' && r.lateBy === 100, `slip too late -> ${r.outcome} by ${r.lateBy}`); }
{ const r = judge(hook, [{ type: 'SLIP_R', onset: 1150, reached: 1250, end: 1700 }]); check(r.outcome === 'wrong', `slip into the hook -> ${r.outcome}`); }
{ const r = judge(jab, [{ type: 'SLIP_R', onset: 1050, reached: 1120, end: 1250 }]); check(r.outcome === 'early', `slip and back before impact -> ${r.outcome}`); }
{ const r = judge(jab, []); check(r.outcome === 'hit', `no reaction -> ${r.outcome}`); }
{ const r = judge(jab, [{ type: 'BLOCK', onset: 1100, reached: 1200 }], { feint: true }); check(r.outcome === 'bit', `reacting to a feint -> ${r.outcome}`); }
{ const r = judge(jab, [], { feint: true }); check(r.outcome === 'held', `ignoring a feint -> ${r.outcome}`); }
{
  const j = new Judge({ displayLatency: 0 });
  j.expect(jab, { tTel: 1000, tImpact: 1400, tEnd: 2000 });
  j.addEvent({ kind: 'start', type: 'SLIP_R', onset: 1150, reached: 1250, end: 1650, t: 1250 });
  j.addEvent({ kind: 'start', type: 'PUNCH_R', onset: 1520, reached: 1600, end: 1800, t: 1600, guardHand: 'L', guardDrop: 0.7, dropped: true });
  j.tick(5000);
  const r = j.results[0];
  check(r.counter && r.counter.type === 'PUNCH_R' && r.counter.latency === 120 && r.counter.dropped, `counter after the slip: ${r.counter && r.counter.type} +${r.counter && r.counter.latency} ms, hand dropped`);
}

console.log('adaptive opponent');
{
  const prof = newProfile(), pool = ['01_Jab', '02_Cross', '03_Hook', '13_RoundhouseLow'];
  for (let i = 0; i < 8; i++) record(prof, { kind: 'strike', id: '13_RoundhouseLow', outcome: 'hit', rt: null });
  for (let i = 0; i < 8; i++) record(prof, { kind: 'strike', id: '02_Cross', outcome: 'defended', rt: 300, answer: 'BLOCK' });
  let s = 1; const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pk = new AttackPicker(MOVES, rng), c = {};
  for (let i = 0; i < 2000; i++) { const id = pk.pick(pool, prof, 1); c[id] = (c[id] || 0) + 1; }
  check(c['13_RoundhouseLow'] > 2 * c['02_Cross'], `throws more of what gets through (low kick ${c['13_RoundhouseLow']} vs cross ${c['02_Cross']})`);
  for (let i = 0; i < 8; i++) record(prof, { kind: 'strike', id: '01_Jab', outcome: 'defended', rt: 280, answer: 'SLIP_R' });
  let traps = 0;
  for (let i = 0; i < 400; i++) { const p = pk.plan({ pool, adapt: 0, feintRate: 0, comboRate: 0 }, prof); if (p[0].id === '01_Jab' && p[1] && p[1].trap === 'SLIP_R' && p[1].id === '03_Hook') traps++; }
  check(traps > 30, `always slipping right on the jab gets punished by the lead hook (${traps} traps)`);
}

console.log('analyst');
{
  const res = [];
  const mk = (id, outcome, rt, extra = {}) => ({ kind: 'strike', id, name: MOVES.find((m) => m.id === id).name, move: MOVES.find((m) => m.id === id), outcome, rt, ...extra });
  for (let i = 0; i < 6; i++) res.push(mk('01_Jab', 'defended', 300 + i * 5, { margin: 80, answer: 'SLIP_R', counter: { type: 'PUNCH_L', latency: 200 } }));
  for (let i = 0; i < 5; i++) res.push(mk('15_RoundhouseHigh', i < 3 ? 'defended' : 'late', 460 + i * 5, { margin: 20, answer: 'BLOCK', lateBy: 60 }));
  const strikes = Array.from({ length: 5 }, (_, i) => ({ type: 'PUNCH_L', guardHand: 'R', guardDrop: i < 4 ? 0.8 : 0.1, dropped: i < 4, end: 1 }));
  const a = analyze({ results: res, strikes, profile: newProfile() });
  const txt = a.findings.map((f) => f.text).join('\n');
  console.log(txt.split('\n').map((l) => '         > ' + l).join('\n'));
  check(/slower to high kicks from your left/.test(txt), 'reports slower reactions to left high kicks');
  check(/drop your right hand when throwing a jab/.test(txt), 'reports the dropped right hand on the jab');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
