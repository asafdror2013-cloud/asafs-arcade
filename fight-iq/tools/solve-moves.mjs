// Solve the authored move library into Euler keyframes (the data both Blender and the game use).
// Exports solveLibrary() for build.mjs, and when run directly prints a quality report.
import { MOVES } from '../src/data/moves-src.js';
import { solvePose, toRelEulers, fkFromEulers } from '../src/rig/solve.js';
import { BONE_NAMES, ANKLE_Z } from '../src/rig/skeleton.js';
import { v } from '../src/rig/math.js';

export const FRAMES = [0, 15, 30, 45, 60];
const r2 = (x) => Math.round(x * 10) / 10; // 0.1 degree is plenty (under 1 mm at the hand)
const r4 = (x) => Math.round(x * 10000) / 10000;

function mixSpec(a, b, sa, sb, t) {
  // blend two pose specs: numbers lerp; hand/foot targets are resolved to world space first
  const lerp = (x, y) => x + (y - x) * t;
  const out = { hips: {}, chest: {}, head: {}, clav: {}, hand: {}, foot: {} };
  for (const k of ['yaw', 'pitch', 'roll']) {
    out.hips[k] = lerp(a.hips[k] || 0, b.hips[k] || 0);
    out.chest[k] = lerp((a.chest || {})[k] || 0, (b.chest || {})[k] || 0);
  }
  out.hips.p = v.lerp(a.hips.p || [0, 0, 0], b.hips.p || [0, 0, 0], t);
  const ha = a.head || {}, hb = b.head || {};
  out.head = { tilt: lerp(ha.tilt == null ? 8 : ha.tilt, hb.tilt == null ? 8 : hb.tilt), roll: lerp(ha.roll || 0, hb.roll || 0), limit: Math.max(ha.limit || 75, hb.limit || 75) };
  for (const s of ['L', 'R']) {
    const ca = (a.clav || {})[s] || [0, 0], cb = (b.clav || {})[s] || [0, 0];
    out.clav[s] = [lerp(ca[0], cb[0]), lerp(ca[1], cb[1])];
    const side = s === 'L' ? 'Left' : 'Right';
    const A = a.hand[s], B = b.hand[s];
    out.hand[s] = { t: v.lerp(sa.info[side + 'Hand'].target, sb.info[side + 'Hand'].target, t), s: 'world', pole: v.lerp(A.pole || [0, 0, -1], B.pole || [0, 0, -1], t), wrist: lerp(A.wrist || 0, B.wrist || 0) };
    const FA = a.foot[s], FB = b.foot[s];
    const ta = sa.info[side + 'Foot'].target, tb = sb.info[side + 'Foot'].target;
    if (FA.plant !== false && FB.plant !== false) {
      out.foot[s] = { t: [lerp(ta[0], tb[0]), lerp(ta[1], tb[1])], plant: true, yaw: lerp(FA.yaw || 0, FB.yaw || 0), heel: lerp(FA.heel || 0, FB.heel || 0) };
    } else {
      out.foot[s] = { t: v.lerp(ta, tb, t), plant: false, ang: lerp(FA.ang == null ? 63 : FA.ang, FB.ang == null ? 63 : FB.ang), pole: v.lerp(FA.pole || [0, -1, 0.3], FB.pole || [0, -1, 0.3], t) };
    }
  }
  return out;
}

export function solveMove(m) {
  const specs = m.keys.slice();
  const solved = specs.map((s) => (typeof s === 'string' ? null : solvePose(s)));
  specs.forEach((s, i) => {
    if (typeof s !== 'string') return;
    const [, ia, ib, t] = s.split(':');
    specs[i] = mixSpec(specs[+ia], specs[+ib], solved[+ia], solved[+ib], +t);
    solved[i] = solvePose(specs[i]);
  });
  let prev = null;
  const keys = solved.map((S, i) => {
    const eul = toRelEulers(S.G, prev);
    prev = eul;
    const rot = {};
    for (const n of BONE_NAMES) rot[n] = eul[n].map(r2);
    return { f: FRAMES[i], loc: S.loc.map(r4), rot };
  });
  return { keys, solved };
}

export function solveLibrary() {
  const out = [];
  for (const m of MOVES) {
    const { keys } = solveMove(m);
    const meta = { ...m };
    delete meta.keys;
    out.push({ ...meta, keys });
  }
  return out;
}

// --- report: reach problems, feet off the floor, round-trip accuracy
function report() {
  let problems = 0;
  for (const m of MOVES) {
    const { keys, solved } = solveMove(m);
    keys.forEach((k, i) => {
      const S = solved[i];
      const air = (m.air || []).includes(i);
      for (const side of ['Left', 'Right']) {
        const fi = S.info[side + 'Foot'];
        const err = v.len(v.sub(S.pos[side + 'Foot'], fi.target));
        if (fi.planted && err > 0.003) { problems++; console.log(`${m.id} k${i} ${side} foot misses its floor target by ${(err * 100).toFixed(1)} cm (leg too short)`); }
        if (fi.planted && !air && Math.abs(S.pos[side + 'Foot'][2] - fi.target[2]) > 0.003) { problems++; }
        const hi = S.info[side + 'Hand'];
        if (hi.reach > hi.max + 0.02 && !/^(0[1-6]|41|07|29|32)/.test(m.id)) console.log(`  note ${m.id} k${i} ${side} hand target ${(hi.reach - hi.max).toFixed(2)} m beyond reach`);
      }
      if (!air) {
        // a planted foot touches the floor with the heel or the ball/toes
        const low = Math.min(S.pos.LeftFoot[2], S.pos.RightFoot[2], S.tail.LeftFoot[2], S.tail.RightFoot[2]);
        if (low > 0.035) { problems++; console.log(`${m.id} k${i}: both feet off the floor (lowest point ${low.toFixed(3)})`); }
        if (low < -0.01) { problems++; console.log(`${m.id} k${i}: a foot goes through the floor (${low.toFixed(3)})`); }
      }
      // round trip: Eulers -> FK must reproduce the solved joints
      const fk = fkFromEulers(k.rot, k.loc);
      let worst = 0;
      for (const n of BONE_NAMES) worst = Math.max(worst, v.len(v.sub(fk.tail[n], S.tail[n])));
      if (worst > 0.004) { problems++; console.log(`${m.id} k${i}: Euler round-trip error ${(worst * 1000).toFixed(1)} mm`); }
    });
  }
  console.log(`${MOVES.length} moves, ${problems} problems`);
  return problems;
}

if (typeof process !== "undefined" && process.argv && import.meta.url === `file://${process.argv[1]}`) process.exit(report() ? 1 : 0);
