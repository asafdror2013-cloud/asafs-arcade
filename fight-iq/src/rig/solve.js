// Pose solver: turns a readable pose description (where the hands and feet go, how the hips and
// chest turn, where the head looks) into one rotation per bone, using analytic two-bone IK for the
// limbs. The result is exported as parent-relative Euler angles in CHARACTER space, which the
// Blender script and the game both convert to each bone's own local axes.
import { v, q, frameMap } from './math.js';
import { BONES, REST, ANKLE_Z } from './skeleton.js';

const LIMB = {
  // rest direction, rest hinge axis (rotating the upper bone about it by + bends the joint)
  LeftArm: { up: 'LeftArm', lo: 'LeftForeArm', end: 'LeftHand', dir: [1, 0, 0], hinge: [0, 0, -1] },
  RightArm: { up: 'RightArm', lo: 'RightForeArm', end: 'RightHand', dir: [-1, 0, 0], hinge: [0, 0, 1] },
  LeftLeg: { up: 'LeftUpLeg', lo: 'LeftLeg', end: 'LeftFoot', dir: [0, 0, -1], hinge: [1, 0, 0] },
  RightLeg: { up: 'RightUpLeg', lo: 'RightLeg', end: 'RightFoot', dir: [0, 0, -1], hinge: [1, 0, 0] },
};
const len = (n) => v.len(v.sub(REST[n].tail, REST[n].head));
const FOOT_DIR0 = v.norm(v.sub(REST.LeftFoot.tail, REST.LeftFoot.head));
const FOOT_TILT = Math.atan2(-FOOT_DIR0[2], -FOOT_DIR0[1]) * 180 / Math.PI; // ~26.6 degrees below horizontal
export const OPP_HEAD = [0, -1.45, 1.62]; // where the fighter looks: the opponent's head

function twoBone(root, target, a, b, pole) {
  let d = v.sub(target, root);
  let dist = v.len(d);
  const L = dist > 1e-6 ? v.scale(d, 1 / dist) : [0, -1, 0];
  dist = Math.min(Math.max(dist, Math.abs(a - b) + 1e-4), a + b - 1e-4);
  const cosA = (a * a + dist * dist - b * b) / (2 * a * dist);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  let p = v.perp(pole, L);
  if (v.len(p) < 1e-5) p = v.perp([0, 0, 1], L);
  if (v.len(p) < 1e-5) p = v.perp([0, -1, 0], L);
  p = v.norm(p);
  const elbow = v.add(root, v.scale(v.add(v.scale(L, cosA), v.scale(p, sinA)), a));
  const end = v.add(root, v.scale(L, dist));
  return { elbow, end, u: v.norm(v.sub(elbow, root)), f: v.norm(v.sub(end, elbow)), hinge: v.norm(v.cross(p, L)), reach: v.len(d) };
}

function chain(G, pos, name) { // FK position of `name`'s head from its parent
  const r = REST[name], p = r.parent;
  pos[name] = v.add(pos[p], q.rot(G[p], v.sub(r.head, REST[p].head)));
}

// pose -> { G: world-space delta rotation per bone, pos: joint (bone head) positions, tail, info }
export function solvePose(P) {
  const G = {}, pos = {}, info = {};
  const hp = P.hips || {};
  const hipYaw = hp.yaw || 0;
  G.Hips = q.mul(q.z(hipYaw), q.mul(q.x(hp.pitch || 0), q.y(hp.roll || 0)));
  pos.Hips = v.add(REST.Hips.head, hp.p || [0, 0, 0]);

  const ch = P.chest || {};
  const C = q.mul(q.z(ch.yaw || 0), q.mul(q.x(ch.pitch || 0), q.y(ch.roll || 0)));
  G.Spine = q.mul(G.Hips, q.pow(C, 0.35));
  G.Spine1 = q.mul(G.Hips, q.pow(C, 0.7));
  G.Spine2 = q.mul(G.Hips, C);
  ['Spine', 'Spine1', 'Spine2', 'Neck'].forEach((n) => chain(G, pos, n));

  // head: look at a point, with a neck limit relative to the chest
  const hd = P.head || {};
  const look = hd.look || OPP_HEAD;
  const approxHead = v.add(pos.Neck, q.rot(G.Spine2, v.sub(REST.Head.head, REST.Neck.head)));
  let f = v.sub(look, approxHead);
  const chestFwd = q.rot(G.Spine2, [0, -1, 0]);
  const yawOf = (w) => Math.atan2(w[0], -w[1]) * 180 / Math.PI; // 0 = facing -Y, + = turned to the left
  let dy = yawOf(f) - yawOf(chestFwd);
  dy = ((dy + 540) % 360) - 180;
  const lim = hd.limit || 75;
  const want = Math.max(-lim, Math.min(lim, dy)) + yawOf(chestFwd) + (hd.turn || 0);
  const hor = Math.hypot(f[0], f[1]);
  f = v.norm([Math.sin(want * Math.PI / 180) * hor, -Math.cos(want * Math.PI / 180) * hor, f[2]]);
  let H = frameMap([0, 0, 1], [0, -1, 0], v.perp([0, 0, 1], f), f);
  const leftAx = q.rot(H, [1, 0, 0]);
  H = q.mul(q.axis(leftAx, hd.tilt == null ? 8 : hd.tilt), H);
  if (hd.roll) H = q.mul(q.axis(q.rot(H, [0, -1, 0]), -hd.roll), H);
  G.Head = H;
  G.Neck = q.slerp(G.Spine2, G.Head, 0.5);
  chain(G, pos, 'Head');

  // clavicles
  const cl = P.clav || {};
  const cL = cl.L || [0, 0], cR = cl.R || [0, 0];
  G.LeftShoulder = q.mul(G.Spine2, q.mul(q.z(-cL[1]), q.y(-cL[0])));
  G.RightShoulder = q.mul(G.Spine2, q.mul(q.z(cR[1]), q.y(cR[0])));
  chain(G, pos, 'LeftShoulder'); chain(G, pos, 'RightShoulder');
  chain(G, pos, 'LeftArm'); chain(G, pos, 'RightArm');
  chain(G, pos, 'LeftUpLeg'); chain(G, pos, 'RightUpLeg');

  const space = (spec, side) => {
    const t = spec.t;
    switch (spec.s || 'world') {
      case 'head': return v.add(pos.Head, t);
      case 'chest': return v.add(pos.Neck, q.rot(G.Spine2, t));
      case 'hip': { const r = q.rot(q.z(hipYaw), [t[0], t[1], 0]); return [pos.Hips[0] + r[0], pos.Hips[1] + r[1], t[2]]; }
      default: return t;
    }
  };

  // arms
  for (const side of ['Left', 'Right']) {
    const spec = (P.hand || {})[side[0]];
    const Lb = LIMB[side + 'Arm'];
    const target = space(spec, side);
    const pole = spec.pole || [side === 'Left' ? 0.4 : -0.4, 0.3, -1];
    const s = twoBone(pos[Lb.up], target, len(Lb.up), len(Lb.lo), pole);
    G[Lb.up] = frameMap(Lb.dir, Lb.hinge, s.u, s.hinge);
    G[Lb.lo] = frameMap(Lb.dir, Lb.hinge, s.f, s.hinge);
    const w = spec.wrist || 0; // wrist flex about the hinge axis
    G[Lb.end] = w ? q.mul(q.axis(s.hinge, w), G[Lb.lo]) : G[Lb.lo];
    chain(G, pos, Lb.lo); chain(G, pos, Lb.end);
    info[side + 'Hand'] = { target, reach: s.reach, max: len(Lb.up) + len(Lb.lo) };
  }

  // legs + feet
  for (const side of ['Left', 'Right']) {
    const spec = (P.foot || {})[side[0]];
    const Lb = LIMB[side + 'Leg'];
    let target = space(spec, side);
    const planted = spec.plant !== false && spec.ang == null;
    const yaw = spec.yaw || 0, heel = spec.heel || 0;
    if (planted && (spec.t.length < 3 || spec.t[2] == null)) target = [target[0], target[1], ANKLE_Z + 0.12 * Math.sin(heel * Math.PI / 180)];
    const fwd = q.rot(q.z(yaw), [0, -1, 0]);
    const pole = spec.pole || v.add(fwd, [side === 'Left' ? 0.15 : -0.15, 0, 0.1]);
    const s = twoBone(pos[Lb.up], target, len(Lb.up), len(Lb.lo), pole);
    G[Lb.up] = frameMap(Lb.dir, Lb.hinge, s.u, s.hinge);
    G[Lb.lo] = frameMap(Lb.dir, Lb.hinge, s.f, s.hinge);
    let fd, fh;
    if (planted) {
      const tilt = (FOOT_TILT + heel) * Math.PI / 180;
      fd = q.rot(q.z(yaw), [0, -Math.cos(tilt), -Math.sin(tilt)]);
      fh = q.rot(q.z(yaw), [1, 0, 0]);
    } else { // kicking / lifted foot: angle measured from the shin about the knee hinge (63 = relaxed, 15 = pointed, 90 = toes up)
      const ang = spec.ang == null ? 63 : spec.ang;
      fd = q.rot(q.axis(s.hinge, -ang), s.f);
      fh = s.hinge;
    }
    G[Lb.end] = frameMap(FOOT_DIR0, [1, 0, 0], fd, fh);
    chain(G, pos, Lb.lo); chain(G, pos, Lb.end);
    info[side + 'Foot'] = { target, reach: s.reach, max: len(Lb.up) + len(Lb.lo), planted };
  }

  const tail = {};
  for (const [n] of BONES) tail[n] = v.add(pos[n], q.rot(G[n], v.sub(REST[n].tail, REST[n].head)));
  return { G, pos, tail, info, loc: hp.p || [0, 0, 0] };
}

// world delta rotations -> parent-relative Euler (degrees, Blender XYZ, character axes)
export function toRelEulers(G, compat) {
  const out = {};
  for (const [n, , , p] of BONES) {
    const rel = p ? q.mul(q.conj(G[p]), G[n]) : G[n];
    out[n] = q.toEuler(q.norm(rel), compat && compat[n]);
  }
  return out;
}

// Inverse: Euler set + hips offset -> world delta rotations and joint positions (used to verify, and by the game)
export function fkFromEulers(eul, loc) {
  const G = {}, pos = {};
  for (const [n, h, , p] of BONES) {
    const rel = q.fromEuler(eul[n] || [0, 0, 0]);
    G[n] = p ? q.mul(G[p], rel) : rel;
    pos[n] = p ? v.add(pos[p], q.rot(G[p], v.sub(h, REST[p].head))) : v.add(h, loc || [0, 0, 0]);
  }
  const tail = {};
  for (const [n] of BONES) tail[n] = v.add(pos[n], q.rot(G[n], v.sub(REST[n].tail, REST[n].head)));
  return { G, pos, tail };
}
