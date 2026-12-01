// AnimCore + Clips + RigAnimator, ported from the Luau version (same keyframes, same IK).
import { V3, CF, IDENTITY, ZERO, Ease, clamp, angleDiff, rotateAround } from './math.js';
import { DATA } from './data.js';

const rad = d => (d * Math.PI) / 180;
const { sin, cos, abs } = Math;

export function newPose() {
  return { j: {}, feet: { L: ZERO, R: ZERO }, hand: {}, pole: {}, blade: null, hilt: 0 };
}
export function copyPose(p) {
  return {
    j: Object.assign({}, p.j),
    feet: { L: p.feet.L, R: p.feet.R },
    hand: { L: p.hand.L, R: p.hand.R },
    pole: { L: p.pole.L, R: p.pole.R },
    blade: p.blade,
    hilt: p.hilt || 0,
  };
}
function normPose(p) {
  const out = newPose();
  out.j = Object.assign({}, p.j || {});
  out.feet = { L: (p.feet && p.feet.L) || ZERO, R: (p.feet && p.feet.R) || ZERO };
  out.hand = { L: p.hand && p.hand.L, R: p.hand && p.hand.R };
  out.pole = { L: p.pole && p.pole.L, R: p.pole && p.pole.R };
  out.blade = p.blade || null;
  out.hilt = p.hilt || 0;
  return out;
}

function lerpArc(a, b, w) {
  const aa = Math.atan2(-a.x, -a.z), ab = Math.atan2(-b.x, -b.z);
  const ang = aa + angleDiff(aa, ab) * w;
  const ra = Math.sqrt(a.x * a.x + a.z * a.z), rb = Math.sqrt(b.x * b.x + b.z * b.z);
  const r = ra + (rb - ra) * w;
  return new V3(-sin(ang) * r, a.y + (b.y - a.y) * w, -cos(ang) * r);
}
function lerpV(a, b, w, arc) {
  if (a == null) return b;
  if (b == null) return a;
  return arc ? lerpArc(a, b, w) : a.lerp(b, w);
}

export function blend(a, b, w, arc) {
  if (w <= 0) return a;
  if (w >= 1) return b;
  const out = newPose();
  for (const n in a.j) { const cb = b.j[n]; out.j[n] = cb ? a.j[n].lerp(cb, w) : a.j[n]; }
  for (const n in b.j) if (out.j[n] === undefined) out.j[n] = b.j[n];
  out.feet.L = a.feet.L.lerp(b.feet.L, w);
  out.feet.R = a.feet.R.lerp(b.feet.R, w);
  out.hand.R = lerpV(a.hand.R, b.hand.R, w, arc);
  out.hand.L = lerpV(a.hand.L, b.hand.L, w, arc);
  out.pole.R = lerpV(a.pole.R, b.pole.R, w);
  out.pole.L = lerpV(a.pole.L, b.pole.L, w);
  out.blade = lerpV(a.blade, b.blade, w);
  out.hilt = (a.hilt || 0) + ((b.hilt || 0) - (a.hilt || 0)) * w;
  return out;
}

export function sample(clip, t) {
  const keys = clip.keys;
  if (clip.loop && clip.length > 0) t = t % clip.length;
  if (t <= keys[0].t) return keys[0].pose;
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (t < k.t) {
      const a = keys[i - 1];
      const span = k.t - a.t;
      const u = span > 0 ? (t - a.t) / span : 1;
      return blend(a.pose, k.pose, k.ease(u), k.arc);
    }
  }
  return keys[keys.length - 1].pose;
}

export function addPre(pose, joint, c) { pose.j[joint] = c.mul(pose.j[joint] || IDENTITY); }

export function yawOf(c) {
  const l = c.look;
  if (abs(l.y) > 0.999) return 0;
  return Math.atan2(-l.x, -l.z);
}

function solve2Bone(root, target, pole, a, b, flip) {
  const toT = target.sub(root);
  const dist = toT.mag;
  const dir = dist > 1e-5 ? toT.div(dist) : new V3(0, -1, 0);
  const d = clamp(dist, abs(a - b) + 1e-3, a + b - 1e-3);
  let axis = dir.cross(pole);
  axis = axis.mag < 1e-4 ? new V3(flip ? -1 : 1, 0, 0) : axis.unit;
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const alpha = Math.acos(clamp(cosA, -1, 1));
  const upperDir = rotateAround(dir, axis, alpha);
  const cosK = (a * a + b * b - d * d) / (2 * a * b);
  const inner = Math.acos(clamp(cosK, -1, 1));
  let bend = -(Math.PI - inner);
  const Y = upperDir.neg();
  let X = axis;
  if (flip) { X = axis.neg(); bend = -bend; }
  const Z = X.cross(Y);
  return [CF.fromMatrix(ZERO, X, Y, Z), bend];
}

function inParent(joints, name, t) { const j = joints[name]; return j.c0.mul(t).mul(j.c1inv); }

const HILT_OFFSET = new V3(0, 0, 0.55);
function autoPole(dir, side) {
  let down = clamp((-dir.y - 0.3) / 0.6, 0, 1);
  down = down * down * (3 - 2 * down);
  const high = new V3(side * 0.5, -1, 0.25), low = new V3(side * 0.5, -0.2, 1);
  return high.lerp(low, down).unit;
}

export function solve(pose, joints, ik) {
  const out = Object.assign({}, pose.j);
  if (!ik || (!ik.legs && !ik.arms)) return out;
  const rootT = out.Root || IDENTITY;
  const hipsInRoot = inParent(joints, 'Root', rootT);
  const yawC = CF.yaw(yawOf(rootT));
  if (ik.legs) {
    const hipsRot = hipsInRoot.rot;
    const poleRoot = yawC.look;
    for (const side in ik.legs) {
      const leg = ik.legs[side];
      const target = yawC.point(leg.restAnkle.add(pose.feet[side]));
      const tIn = hipsInRoot.pointToObj(target);
      const pole = hipsInRoot.vecToObj(poleRoot);
      const [hipRot, kneeAngle] = solve2Bone(leg.hipPivot, tIn, pole, leg.thigh, leg.shin, false);
      const kneeRot = CF.angles(kneeAngle, 0, 0);
      out[leg.hip] = hipRot;
      out[leg.knee] = kneeRot;
      out[leg.ankle] = hipsRot.mul(hipRot).mul(kneeRot).inv().mul(yawC);
    }
  }
  if (ik.arms && pose.hand.R) {
    const chestInRoot = hipsInRoot.mul(inParent(joints, 'Waist', out.Waist || IDENTITY));
    const chestRot = chestInRoot.rot;
    let bladeLocal = null;
    if (pose.blade) { const b = pose.blade; bladeLocal = CF.yxz(rad(b.x), rad(b.y), rad(b.z)); }
    for (const side in ik.arms) {
      const arm = ik.arms[side];
      let handLocal = pose.hand[side];
      if (side === 'L' && bladeLocal && pose.hilt > 0 && pose.hand.R) {
        const hiltPos = pose.hand.R.add(bladeLocal.vec(HILT_OFFSET));
        handLocal = handLocal ? handLocal.lerp(hiltPos, pose.hilt) : hiltPos;
      }
      if (!handLocal) continue;
      const target = yawC.point(handLocal);
      let poleLocal = pose.pole[side];
      if (!poleLocal) {
        const shoulderYaw = yawC.pointToObj(chestInRoot.point(arm.pivot));
        const toHand = handLocal.sub(shoulderYaw);
        const dir = toHand.mag > 1e-4 ? toHand.unit : new V3(0, -1, 0);
        poleLocal = autoPole(dir, side === 'R' ? 1 : -1);
      }
      const poleRoot = yawC.vec(poleLocal);
      const tIn = chestInRoot.pointToObj(target);
      const pIn = chestInRoot.vecToObj(poleRoot);
      const [upRot, elbow] = solve2Bone(arm.pivot, tIn, pIn, arm.upper, arm.fore, true);
      out[arm.shoulder] = upRot;
      out[arm.elbow] = CF.angles(elbow, 0, 0);
      if (side === 'R' && bladeLocal && ik.grip) {
        const foreRot = chestRot.mul(upRot).mul(out[arm.elbow]);
        out[ik.grip] = foreRot.inv().mul(yawC).mul(bladeLocal);
      }
    }
  }
  return out;
}

// World CFrames of every bone (root first, bones listed parent-first).
export function boneWorld(rig, transforms, rootCF) {
  const world = { [rig.root.name]: rootCF };
  for (const b of rig.bones) {
    const j = rig.joints[b.joint];
    const t = transforms[b.joint] || IDENTITY;
    world[b.name] = world[b.parent].mul(j.c0).mul(t).mul(j.c1inv);
  }
  return world;
}

// ---------------------------------------------------------------- clip sets
function compileSet(raw) {
  const set = { base: normPose(raw.base), clips: {}, attackClips: raw.attackClips || {}, cycleDistance: raw.cycleDistance };
  for (const name in raw.clips) {
    const c = raw.clips[name];
    set.clips[name] = {
      length: c.length,
      loop: c.loop,
      keys: c.keys.map(k => ({ t: k.t, ease: Ease[k.ease] || Ease.inOut, arc: k.arc, pose: normPose(k.pose) })),
    };
  }
  return set;
}

export const Clips = {};
export function initClips() {
  for (const k in DATA.clips) Clips[k] = compileSet(DATA.clips[k]);
  const P = Clips.Player, B = Clips.Brute, S = Clips.Skitter, C = Clips.Caster, W = Clips.Warden;
  const RUN_BASE = normPose(DATA.clips.Player.runBase);

  P.locomotion = st => {
    const breathe = sin(st.t * 2.2);
    const idle = copyPose(P.base);
    addPre(idle, 'Waist', CF.angles(rad(breathe * 1.4), 0, 0));
    addPre(idle, 'Root', CF.at(0, breathe * 0.03, 0));
    idle.hand.R = idle.hand.R.add(new V3(0, breathe * 0.04, 0));
    idle.blade = idle.blade.add(new V3(breathe * 1.5, 0, 0));
    const run01 = clamp(st.speed / 20, 0, 1);
    if (run01 < 0.02) return idle;
    const ph = st.phase, mv = st.moveLocal;
    const stride = 1.35, lift = 0.75;
    const run = copyPose(RUN_BASE);
    const cL = cos(ph), cR = cos(ph + Math.PI), sL = sin(ph), sR = sin(ph + Math.PI);
    const mvFlat = new V3(mv.x, 0, mv.z);
    run.feet.L = new V3(-0.05, lift * Math.max(0, -sL), 0).add(mvFlat.mul(stride * cL));
    run.feet.R = new V3(0.05, lift * Math.max(0, -sR), 0).add(mvFlat.mul(stride * cR));
    const bob = abs(cL) * 0.16;
    addPre(run, 'Root', CF.at(0, bob, 0).mul(CF.angles(0, rad(cL * 6), 0)));
    addPre(run, 'Waist', CF.angles(0, rad(-cL * 10), 0));
    run.hand.L = run.hand.L.add(new V3(0, 0.2 * abs(cL), 0.75 * cL));
    run.hand.R = run.hand.R.add(new V3(0, 0.1 * abs(cR), 0.25 * cR));
    return blend(idle, run, run01);
  };

  const bruteLoco = st => {
    const breathe = sin(st.t * 1.6);
    const p = copyPose(B.base);
    addPre(p, 'Waist', CF.angles(rad(breathe * 2.5), 0, 0));
    addPre(p, 'Root', CF.at(0, breathe * 0.05, 0));
    const w = clamp(st.speed / 12, 0, 1);
    if (w > 0.02) {
      const ph = st.phase, s = sin(ph);
      addPre(p, 'RHip', CF.angles(rad(s * 28 * w), 0, 0));
      addPre(p, 'LHip', CF.angles(rad(-s * 28 * w), 0, 0));
      addPre(p, 'RShoulder', CF.angles(rad(-s * 22 * w), 0, 0));
      addPre(p, 'LShoulder', CF.angles(rad(s * 22 * w), 0, 0));
      addPre(p, 'Root', CF.at(0, abs(cos(ph)) * 0.25 * w - 0.1 * w, 0).mul(CF.angles(0, 0, rad(s * 5 * w))));
      addPre(p, 'Waist', CF.angles(rad(-6 * w), rad(s * 8 * w), 0));
    }
    return p;
  };
  const bruteStun = t => {
    const p = copyPose(B.base);
    p.j.Root = CF.at(0, -0.5, 0.3).mul(CF.angles(rad(8), 0, rad(sin(t * 5) * 6)));
    p.j.Waist = CF.angles(rad(-30 + sin(t * 3) * 4), rad(sin(t * 2.4) * 12), 0);
    p.j.Neck = CF.angles(rad(30), rad(sin(t * 4.2) * 25), rad(cos(t * 3.3) * 15));
    p.j.RShoulder = CF.angles(rad(-4 + sin(t * 3) * 6), 0, rad(4));
    p.j.LShoulder = CF.angles(rad(-4 - sin(t * 3) * 6), 0, rad(-4));
    p.j.RElbow = CF.angles(rad(8), 0, 0);
    p.j.LElbow = CF.angles(rad(8), 0, 0);
    return p;
  };
  B.locomotion = bruteLoco;
  B.stunned = bruteStun;

  S.locomotion = st => {
    const p = copyPose(S.base);
    const breathe = sin(st.t * 3);
    addPre(p, 'Root', CF.at(0, breathe * 0.04, 0));
    addPre(p, 'Tail', CF.angles(0, rad(sin(st.t * 4) * 15), 0));
    const w = clamp(st.speed / 18, 0, 1);
    if (w > 0.02) {
      const ph = st.phase, s = sin(ph);
      addPre(p, 'FRHip', CF.angles(rad(s * 40 * w), 0, 0));
      addPre(p, 'FLHip', CF.angles(rad(sin(ph + 0.4) * 40 * w), 0, 0));
      addPre(p, 'BRHip', CF.angles(rad(-s * 40 * w), 0, 0));
      addPre(p, 'BLHip', CF.angles(rad(-sin(ph + 0.4) * 40 * w), 0, 0));
      addPre(p, 'Root', CF.at(0, abs(cos(ph)) * 0.3 * w, 0).mul(CF.angles(rad(s * 6 * w - 6 * w), 0, 0)));
      addPre(p, 'Neck', CF.angles(rad(-s * 8 * w), 0, 0));
    }
    return p;
  };
  S.stunned = t => {
    const p = copyPose(S.base);
    p.j.Root = CF.at(0, -0.45, 0).mul(CF.angles(rad(6), 0, rad(sin(t * 6) * 10)));
    p.j.Neck = CF.angles(rad(25), rad(sin(t * 5) * 25), 0);
    p.j.Tail = CF.angles(rad(-20), 0, 0);
    return p;
  };

  C.locomotion = st => {
    const p = copyPose(C.base);
    const bob = sin(st.t * 2);
    addPre(p, 'Root', CF.at(0, bob * 0.25, 0).mul(CF.angles(rad(-clamp(st.speed, 0, 12) * 0.8), 0, 0)));
    addPre(p, 'RShoulder', CF.angles(rad(bob * 6), 0, 0));
    addPre(p, 'LShoulder', CF.angles(rad(-bob * 6), 0, 0));
    return p;
  };
  C.stunned = t => {
    const p = copyPose(C.base);
    p.j.Root = CF.at(0, 0.1, 0).mul(CF.angles(rad(15), 0, rad(sin(t * 4) * 12)));
    p.j.Neck = CF.angles(rad(30), rad(sin(t * 3) * 30), 0);
    p.j.RShoulder = CF.angles(0, 0, rad(5));
    p.j.LShoulder = CF.angles(0, 0, rad(-5));
    return p;
  };

  W.locomotion = st => bruteLoco({ t: st.t, speed: st.speed * 1.3, phase: st.phase });
  W.stunned = t => {
    const p = bruteStun(t);
    p.j.Root = CF.at(0, -1.0, 0.6).mul(p.j.Root.rot);
    return p;
  };
}

// ---------------------------------------------------------------- RigAnimator
export class RigAnimator {
  constructor(rig, set) {
    this.rig = rig;
    this.set = set;
    this.t = 0;
    this.phase = 0;
    this.action = null;
    this.cross = null;
    this.lastOutput = null;
    this.lean = IDENTITY;
    this.flinch = 0;
    this.flinchDir = ZERO;
    this.jitter = 0;
    this.lastPose = null;
    this.frozen = false;
    this.transforms = {};
  }
  play(name, opts = {}) {
    const clip = this.set.clips[name];
    if (!clip) return;
    const fade = opts.fadeIn != null ? opts.fadeIn : 0.05;
    this.action = { name, clip, t: opts.startAt || 0, speed: opts.speed != null ? opts.speed : 1, hold: opts.hold };
    this.cross = this.lastOutput && fade > 0 ? { pose: this.lastOutput, time: fade, left: fade } : null;
  }
  setTime(name, t) {
    if (!this.action || this.action.name !== name) this.play(name, { fadeIn: 0.06, hold: true, speed: 0 });
    if (this.action) this.action.t = t;
  }
  stop(fadeOut) {
    if (this.action) {
      this.action = null;
      const fade = fadeOut != null ? fadeOut : 0.12;
      if (this.lastOutput && fade > 0) this.cross = { pose: this.lastOutput, time: fade, left: fade };
    }
  }
  isPlaying(name) { return this.action != null && (name == null || this.action.name === name); }
  addFlinch(dirLocal, amount) { this.flinchDir = dirLocal; this.flinch = Math.max(this.flinch, amount); }
  freeze(on, jitter) { this.frozen = on; this.jitter = jitter || 0; }
  update(dt, loco, custom) {
    if (this.frozen) { this.write(this.lastPose, true); return; }
    this.t += dt;
    const speed = (loco && loco.speed) || 0;
    this.phase = (this.phase + (speed * dt) / this.set.cycleDistance * Math.PI * 2) % (Math.PI * 2);
    let pose = custom;
    if (!pose) pose = this.set.locomotion({ t: this.t, speed, moveLocal: (loco && loco.moveLocal) || new V3(0, 0, -1), phase: this.phase });
    const a = this.action;
    if (a) {
      a.t += dt * a.speed;
      pose = sample(a.clip, a.t);
      if (a.t >= a.clip.length && !a.hold) { this.lastOutput = pose; this.stop(0.12); }
    }
    const c = this.cross;
    if (c) {
      c.left -= dt;
      const w = clamp(1 - c.left / c.time, 0, 1);
      pose = blend(c.pose, pose, Ease.outQuad(w));
      if (c.left <= 0) this.cross = null;
    }
    this.lastOutput = pose;
    pose = copyPose(pose);
    if (this.lean !== IDENTITY) addPre(pose, 'Root', this.lean);
    if (this.flinch > 0.001) {
      const f = this.flinch, d = this.flinchDir;
      addPre(pose, 'Root', CF.at(d.x * 0.25 * f, 0, d.z * 0.25 * f).mul(CF.angles(d.z * 0.35 * f, 0, -d.x * 0.35 * f)));
      addPre(pose, 'Waist', CF.angles(d.z * 0.3 * f, 0, -d.x * 0.3 * f));
      this.flinch *= Math.exp(-14 * dt);
    }
    this.lastPose = pose;
    this.write(pose, false);
  }
  write(pose, jitter) {
    if (!pose) return;
    const tr = solve(pose, this.rig.joints, this.rig.ik);
    if (jitter && this.jitter > 0) {
      const j = this.jitter;
      tr.Root = CF.at((Math.random() - 0.5) * j, (Math.random() - 0.5) * j * 0.5, (Math.random() - 0.5) * j).mul(tr.Root || IDENTITY);
    }
    this.transforms = tr;
  }
}
