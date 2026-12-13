// Fight IQ: body-movement recognition from MediaPipe Pose landmarks.
//
// Input, one per camera frame:
//   { t: capture time in ms (performance.now clock), lm: 33 image landmarks {x, y, z, visibility}
//     (x, y in 0..1 of the raw, unmirrored frame), wl: 33 world landmarks {x, y, z} in metres
//     (origin between the hips, z grows away from the camera), aspect: frame width / height }
//
// Everything is measured against a calibration taken in the user's own guard, in units of their
// shoulder width (u), so the same thresholds work near or far from the camera.
// Each detector turns a signal into a progress value p (1 = the movement is complete). An event
// fires when p reaches 1, carrying `onset`: when that movement started (p crossed 0.2), which is
// what reaction times are measured to, and `reached`: when the position was complete.

export const L = { NOSE: 0, LEYE: 2, REYE: 5, LEAR: 7, REAR: 8, LSH: 11, RSH: 12, LEL: 13, REL: 14, LWR: 15, RWR: 16, LHIP: 23, RHIP: 24, LKN: 25, RKN: 26, LAN: 27, RAN: 28 };
const USED = Object.values(L);
const SIDES = ['L', 'R'];
const OTHER = { L: 'R', R: 'L' };

export const DEFENSE_TYPES = ['SLIP_L', 'SLIP_R', 'DUCK', 'LEAN', 'STEP_BACK', 'STEP_L', 'STEP_R', 'PIVOT_L', 'PIVOT_R', 'BLOCK', 'PARRY', 'FRAME', 'CHECK', 'CATCH'];
export const STRIKE_TYPES = ['PUNCH_L', 'PUNCH_R', 'HOOK_L', 'HOOK_R', 'UPPERCUT_L', 'UPPERCUT_R', 'ELBOW_L', 'ELBOW_R', 'KNEE_L', 'KNEE_R', 'KICK_L', 'KICK_R', 'TEEP_L', 'TEEP_R'];
export const LABEL = {
  SLIP_L: 'Slip left', SLIP_R: 'Slip right', DUCK: 'Duck', LEAN: 'Lean back', STEP_BACK: 'Step back', STEP_L: 'Step left', STEP_R: 'Step right',
  PIVOT_L: 'Pivot left', PIVOT_R: 'Pivot right', BLOCK: 'High guard', PARRY: 'Parry', FRAME: 'Clinch frame', CHECK: 'Check', CATCH: 'Catch',
  PUNCH_L: 'Left straight', PUNCH_R: 'Right straight', HOOK_L: 'Left hook', HOOK_R: 'Right hook', UPPERCUT_L: 'Left uppercut', UPPERCUT_R: 'Right uppercut',
  ELBOW_L: 'Left elbow', ELBOW_R: 'Right elbow', KNEE_L: 'Left knee', KNEE_R: 'Right knee', KICK_L: 'Left kick', KICK_R: 'Right kick', TEEP_L: 'Left teep', TEEP_R: 'Right teep',
  LOW_GUARD: 'Hands low',
};

// Thresholds (what counts as a complete movement). `sensitivity` scales all of them.
export const DEFAULTS = {
  slip: 0.33,       // head moves this many shoulder-widths sideways relative to the hips
  duck: 0.42,       // head drops
  lean: 0.12,       // metres the head moves back relative to the hips
  stepBack: 0.06,   // legs appear this much shorter (fraction): you moved away
  stepSide: 0.45,   // hips move sideways
  pivot: 22,        // degrees the shoulder line turns
  guardRaise: 0.24, // gloves rise above the calibrated guard (high guard)
  elbowRaise: 0.3,  // elbows rise (high guard)
  parry: 0.38,      // one glove moves across the face
  frame: 0.25,      // both forearms look this much shorter: pointing forward (clinch frame)
  check: 0.35,      // knee rises this fraction of the thigh length
  catch: 0.55,      // one glove drops to the ribs while the other stays up
  punch: 0.22,      // the punching forearm looks this much shorter (pointing at the camera)
  knee: 0.95,       // knee strike: knee rises to hip height
  kick: 0.45,       // ankle rises this fraction of the leg length
  guardDrop: 0.5,   // guard glove lower than this (shoulder-widths below the calibrated guard) = dropped hand
  lowGuardMs: 1500,
};

// ------------------------------------------------------------------ smoothing
class OneEuro {
  constructor(minCutoff, beta, dCutoff = 1.0) { this.mc = minCutoff; this.beta = beta; this.dc = dCutoff; this.x = null; this.dx = 0; this.t = 0; }
  static a(cutoff, dt) { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); }
  f(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1e-3, (t - this.t) / 1000); this.t = t;
    const dx = (x - this.x) / dt;
    this.dx += OneEuro.a(this.dc, dt) * (dx - this.dx);
    const cutoff = this.mc + this.beta * Math.abs(this.dx);
    this.x += OneEuro.a(cutoff, dt) * (x - this.x);
    return this.x;
  }
}

class Smoother {
  constructor() { this.f = new Map(); }
  get(key, mc, beta) { let f = this.f.get(key); if (!f) { f = new OneEuro(mc, beta); this.f.set(key, f); } return f; }
  frame(fr) {
    const lm = [], wl = [];
    for (const i of USED) {
      const a = fr.lm[i];
      lm[i] = { x: this.get('x' + i, 2.0, 2.0).f(a.x * fr.aspect, fr.t), y: this.get('y' + i, 2.0, 2.0).f(a.y, fr.t), v: a.visibility ?? 1 };
      if (fr.wl) { const w = fr.wl[i]; wl[i] = { x: this.get('X' + i, 1.5, 1.0).f(w.x, fr.t), y: this.get('Y' + i, 1.5, 1.0).f(w.y, fr.t), z: this.get('Z' + i, 1.5, 1.0).f(w.z, fr.t) }; }
    }
    return { t: fr.t, lm, wl: fr.wl ? wl : null };
  }
}

// ------------------------------------------------------------------ geometry
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2, v: Math.min(a.v ?? 1, b.v ?? 1) });
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const vis = (p, min = 0.5) => p && (p.v ?? 1) >= min;
const deg = (r) => r * 180 / Math.PI;
const wrapDeg = (a) => ((a + 540) % 360) - 180;
function angle3(a, b, c) { // angle at b
  const u = [a.x - b.x, a.y - b.y, a.z - b.z], v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1);
  return deg(Math.acos(Math.max(-1, Math.min(1, d))));
}
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const P = (lm, i) => lm[i];
const hand = (s) => (s === 'L' ? { sh: L.LSH, el: L.LEL, wr: L.LWR, hip: L.LHIP, kn: L.LKN, an: L.LAN } : { sh: L.RSH, el: L.REL, wr: L.RWR, hip: L.RHIP, kn: L.RKN, an: L.RAN });

// One frame of raw body measurements (no calibration needed).
export function measure(f) {
  const lm = f.lm, w = f.wl;
  const m = { t: f.t, ok: vis(lm[L.NOSE]) && vis(lm[L.LSH]) && vis(lm[L.RSH]) };
  m.nose = lm[L.NOSE];
  m.sh = mid(lm[L.LSH], lm[L.RSH]);
  m.u = d2(lm[L.LSH], lm[L.RSH]);
  m.hips = vis(lm[L.LHIP], 0.5) && vis(lm[L.RHIP], 0.5) ? mid(lm[L.LHIP], lm[L.RHIP]) : null;
  m.knees = vis(lm[L.LKN], 0.5) && vis(lm[L.RKN], 0.5);
  m.ankles = vis(lm[L.LAN], 0.5) && vis(lm[L.RAN], 0.5);
  m.an = m.ankles ? mid(lm[L.LAN], lm[L.RAN]) : null;
  m.earD = vis(lm[L.LEAR], 0.3) && vis(lm[L.REAR], 0.3) ? d2(lm[L.LEAR], lm[L.REAR]) : null;
  m.eyeY = (lm[L.LEYE].y + lm[L.REYE].y) / 2;
  m.torsoH = m.hips ? m.hips.y - m.sh.y : null;
  m.hipW = m.hips ? d2(lm[L.LHIP], lm[L.RHIP]) : null;
  // leg length from the hips to the LOWER ankle, so lifting one leg (a check) does not read as moving away
  m.legH = m.hips && m.ankles ? Math.max(lm[L.LAN].y, lm[L.RAN].y) - m.hips.y : null;
  m.side = {};
  for (const s of SIDES) {
    const j = hand(s);
    const o = { wr: lm[j.wr], el: lm[j.el], sh: lm[j.sh], kn: lm[j.kn], an: lm[j.an], hip: lm[j.hip] };
    o.fa = d2(o.el, o.wr); o.ua = d2(o.sh, o.el); o.reach = d2(o.sh, o.wr);   // 2D forearm, upper arm, shoulder-to-glove
    if (w) {
      o.ext = w[j.sh].z - w[j.wr].z;                 // + = glove in front of the shoulder (toward the camera)
      o.elbowAng = angle3(w[j.sh], w[j.el], w[j.wr]);
      o.anZ = w[j.an].z;
    }
    m.side[s] = o;
  }
  if (w) {
    const hz = (w[L.LHIP].z + w[L.RHIP].z) / 2;
    m.lean = w[L.NOSE].z - hz;
    m.yaw = deg(Math.atan2(w[L.LSH].z - w[L.RSH].z, w[L.LSH].x - w[L.RSH].x));
    m.hipZ = hz;
  }
  return m;
}

// ------------------------------------------------------------------ calibration
// Stand in your guard, facing the camera, whole body in view. ~1 s of still frames.
export class Calibrator {
  constructor(frames = 30) { this.need = frames; this.buf = []; this.sm = new Smoother(); }
  reset() { this.buf = []; }
  push(frame) {
    const m = measure(this.sm.frame(frame));
    const issues = [];
    if (!m.ok) issues.push('Face the camera: head and shoulders not found');
    else {
      if (!m.hips) issues.push('Step back: hips not visible');
      if (!m.knees) issues.push('Step back: knees not visible (needed to see kick checks)');
      else if (!m.ankles) issues.push('Feet not visible: step-back detection will use your upper body only');
      const up = SIDES.every((s) => m.side[s].wr.y < m.sh.y + 0.15 * m.u);
      if (!up) issues.push('Hands up: hold your guard');
    }
    const blocking = issues.filter((x) => !x.startsWith('Feet'));
    if (blocking.length) { this.buf = []; return { ok: false, progress: 0, issues }; }
    this.buf.push(m);
    if (this.buf.length > this.need) this.buf.shift();
    const sx = this.buf.map((b) => b.nose.x), sy = this.buf.map((b) => b.nose.y);
    const spread = Math.max(Math.max(...sx) - Math.min(...sx), Math.max(...sy) - Math.min(...sy)) / m.u;
    if (spread > 0.25) { this.buf = this.buf.slice(-3); issues.push('Hold still in your guard'); }
    return { ok: this.buf.length >= this.need, progress: this.buf.length / this.need, issues };
  }
  result() {
    const B = this.buf, md = (f) => median(B.map(f).filter((x) => x !== null && x !== undefined && !Number.isNaN(x)));
    const c = {
      u: md((b) => b.u), nose: { x: md((b) => b.nose.x), y: md((b) => b.nose.y) }, sh: { x: md((b) => b.sh.x), y: md((b) => b.sh.y) },
      hips: B[0].hips ? { x: md((b) => b.hips.x), y: md((b) => b.hips.y) } : null,
      torsoH: md((b) => b.torsoH), hipW: md((b) => b.hipW), legH: B[0].legH ? md((b) => b.legH) : null, earD: md((b) => b.earD),
      knees: B[0].knees, ankles: B[0].ankles, lean: md((b) => b.lean), yaw: md((b) => b.yaw), side: {},
    };
    for (const s of SIDES) {
      c.side[s] = {
        wr: { x: md((b) => b.side[s].wr.x), y: md((b) => b.side[s].wr.y) }, el: { y: md((b) => b.side[s].el.y) },
        rel: md((b) => (b.side[s].wr.x - b.nose.x) / b.u), ext: md((b) => b.side[s].ext),
        fa: md((b) => b.side[s].fa), ua: md((b) => b.side[s].ua), reach: md((b) => b.side[s].reach),
        kn: { y: md((b) => b.side[s].kn.y) }, an: { y: md((b) => b.side[s].an.y) }, anZ: md((b) => b.side[s].anZ),
        thigh: md((b) => b.side[s].kn.y - b.side[s].hip.y), leg: md((b) => b.side[s].an.y - b.side[s].hip.y),
      };
    }
    return c;
  }
}

// ------------------------------------------------------------------ signals
export function signals(m, c, prev) {
  const u = c.u, s = { t: m.t, ok: m.ok };
  if (!m.ok) return s;
  s.lat = (m.nose.x - c.nose.x) / u;                               // + = toward the user's left
  s.hipLat = m.hips && c.hips ? (m.hips.x - c.hips.x) / u : (m.sh.x - c.sh.x) / u * 0.8;
  s.headRel = s.lat - s.hipLat;
  s.drop = (m.nose.y - c.nose.y) / u;                              // + = head lower
  const r = [];
  if (m.torsoH && c.torsoH) r.push(m.torsoH / c.torsoH);
  if (m.legH && c.legH) r.push(m.legH / c.legH);
  if (!r.length) r.push(m.u / u);
  s.size = r.reduce((a, b) => a + b, 0) / r.length;
  s.torsoR = m.torsoH && c.torsoH ? m.torsoH / c.torsoH : null;
  s.legR = m.legH && c.legH ? m.legH / c.legH : null;
  s.hipWR = m.hipW && c.hipW ? m.hipW / c.hipW : null;
  s.swR = m.u / u;                                                  // shoulder width ratio (shrinks when you move away or turn)
  s.leanZ = m.lean !== undefined && Number.isFinite(c.lean) ? m.lean - c.lean : 0;
  s.yaw = m.yaw !== undefined && Number.isFinite(c.yaw) ? wrapDeg(m.yaw - c.yaw) : 0;
  // head size against body size: the head moving back (lean) without the body. Ears get closer when
  // the head turns, so this cue is only used while facing the camera.
  s.faceR = m.earD && c.earD && Math.abs(s.yaw) < 12 ? m.earD / c.earD / s.size : 1;
  s.side = {};
  for (const k of SIDES) {
    const a = m.side[k], cc = c.side[k], o = {};
    // glove height against the face and elbow height against the shoulders (body-relative, so a duck
    // or a level change is not read as hands moving)
    o.raise = ((cc.wr.y - c.nose.y) - (a.wr.y - m.nose.y)) / u;      // + = glove higher than in the guard
    o.elRaise = ((cc.el.y - c.sh.y) - (a.el.y - m.sh.y)) / u;
    o.across = (k === 'R' ? 1 : -1) * ((a.wr.x - m.nose.x) / u - cc.rel); // + = glove moved across toward the other side
    o.ext = a.ext !== undefined && Number.isFinite(cc.ext) ? a.ext - cc.ext : 0;
    o.elbowAng = a.elbowAng ?? 90;
    o.nearHead = d2(a.wr, m.nose) / u;
    // 2D lengths against the guard, corrected for distance: a forearm pointing at the camera looks short
    o.fa = a.fa / cc.fa / s.size; o.ua = a.ua / cc.ua / s.size; o.reach = a.reach / cc.reach / s.size;
    o.kneeLift = c.knees && (a.kn.v ?? 1) > 0.4 ? (cc.kn.y - a.kn.y) / Math.max(0.05 * u, cc.thigh) : 0;
    o.ankleLift = c.ankles && (a.an.v ?? 1) > 0.4 ? (cc.an.y - a.an.y) / Math.max(0.1 * u, cc.leg) : 0;
    o.ankleFwd = a.anZ !== undefined && Number.isFinite(cc.anZ) ? -(a.anZ - cc.anZ) : 0;
    // glove and elbow relative to the shoulders, so ducking or bobbing is not read as a punch
    o.wrY = (a.wr.y - m.sh.y) / u; o.elX = (a.el.x - m.sh.x) / u; o.elY = (a.el.y - m.sh.y) / u;
    if (prev && prev.side) {
      const dt = Math.max(1, m.t - prev.t) / 1000, p = prev.side[k];
      o.vUp = (p.wrY - o.wrY) / dt;
      o.vEl = Math.hypot(o.elX - p.elX, o.elY - p.elY) / dt;
    } else { o.vUp = 0; o.vEl = 0; }
    s.side[k] = o;
  }
  return s;
}

const clamp0 = (x) => (Number.isFinite(x) ? Math.max(0, x) : 0);

// Progress of every movement for one frame of signals.
export function progress(s, T) {
  const p = {};
  if (!s.ok) return p;
  const S = s.side, Lh = S.L, Rh = S.R;
  const turned = Math.abs(s.yaw) > 20 || s.swR < 0.75;      // body turned: arm signals are unreliable
  const legs = s.legR !== null && s.legR !== undefined;
  p.SLIP_L = clamp0(s.headRel / T.slip);
  p.SLIP_R = clamp0(-s.headRel / T.slip);
  p.DUCK = clamp0(s.drop / T.duck);
  // stepping away shrinks everything, legs included; a lean back shrinks the torso and shoulders only
  const shrinkLegs = legs ? 1 - s.legR : 1 - s.size, shrinkTop = 1 - s.swR;
  p.STEP_BACK = Math.min(clamp0(shrinkLegs / T.stepBack), clamp0(shrinkTop / (T.stepBack * 0.6))) * (s.drop < 0.35 && !turned ? 1 : 0);
  const torso = s.torsoR ?? s.size;
  const lean2d = legs && s.legR > 0.96 ? Math.min(clamp0(shrinkTop / 0.04), clamp0((1 - torso) / 0.06)) : 0;
  p.LEAN = Math.max(clamp0(s.leanZ / T.lean), lean2d, clamp0((1 - s.faceR) / 0.15)) * (s.drop < 0.45 && !turned ? 1 : 0);
  p.STEP_L = turned ? 0 : clamp0(s.hipLat / T.stepSide);    // a pivot also moves the hips: that is reported as the pivot
  p.STEP_R = turned ? 0 : clamp0(-s.hipLat / T.stepSide);
  p.PIVOT_L = clamp0(s.yaw / T.pivot);
  p.PIVOT_R = clamp0(-s.yaw / T.pivot);
  // high guard: both gloves rise or both elbows lift, gloves by the head
  const cover = (h) => (h.nearHead < 1.4 ? Math.max(clamp0(h.raise / T.guardRaise), clamp0(h.elRaise / T.elbowRaise)) : 0);
  const single = (h, o) => (!turned && Math.abs(s.yaw) < 12 && h.across < 0.3 && h.fa > 0.8 && o.raise > -0.3
    ? Math.min(clamp0(h.elRaise / (T.elbowRaise * 1.5)), clamp0(h.raise / (T.guardRaise * 0.8))) : 0);
  p.BLOCK = Math.max(Math.min(cover(Lh), cover(Rh)), single(Lh, Rh), single(Rh, Lh));
  // parry: one glove slaps across the face, forearm still upright (a punch foreshortens it)
  const parry = (h) => (!turned && h.raise > -0.45 && h.elRaise < 0.35 && h.fa > 0.88 && h.ext < 0.2 ? clamp0(h.across / T.parry) : 0);
  p.PARRY = Math.max(parry(Lh), parry(Rh));
  // clinch frame: both forearms point forward (short in 2D), gloves between chest and chin
  const fwd = (h) => Math.max(clamp0((1 - h.fa) / T.frame), clamp0(h.ext / 0.2));
  p.FRAME = turned ? 0 : Math.min(fwd(Lh), fwd(Rh)) * (Lh.raise < 0.5 && Rh.raise < 0.5 && Lh.raise > -1.2 && Rh.raise > -1.2 ? 1 : 0);
  p.CHECK = Math.max(clamp0(Lh.kneeLift / T.check), clamp0(Rh.kneeLift / T.check));
  // catch: one arm scoops low across the ribs (forearm visible), the other glove stays at the face
  const ctch = (h, o) => (!turned && h.fa > 0.5 && o.raise > -0.3 && o.fa > 0.8 && s.drop < 0.3 ? clamp0(-h.raise / T.catch) : 0);
  p.CATCH = Math.max(ctch(Lh, Rh), ctch(Rh, Lh));
  for (const k of SIDES) {
    const h = S[k], o = S[OTHER[k]];
    // straight punch: the forearm points at the camera and the glove travels toward the centre line
    // (3D depth from the pose model is used too when it agrees)
    const p2d = Math.min(clamp0((1 - h.fa) / T.punch), clamp0(h.across / 0.2));
    const p3d = h.elbowAng > 115 ? clamp0(h.ext / 0.22) : 0;
    // both arms forward at chest height is a frame, not a punch (a dropped guard hand is still a punch)
    const frameLike = o.fa < 0.85 && o.raise > -0.6;
    p['PUNCH_' + k] = turned || frameLike ? 0 : Math.max(p2d, p3d);
    p['HOOK_' + k] = !turned && h.fa > 0.75 ? Math.min(clamp0(h.elRaise / 0.3), clamp0(h.across / 0.45)) : 0;
    p['UPPERCUT_' + k] = !turned && h.fa > 0.6 && h.elRaise < 0.3 && h.nearHead < 1.6 ? clamp0(h.vUp / 3.2) : 0;
    p['ELBOW_' + k] = !turned && h.nearHead < 0.9 ? Math.min(clamp0(h.elRaise / 0.45), clamp0(h.vEl / 2.5)) : 0;
    p['KNEE_' + k] = clamp0(h.kneeLift / T.knee);
    p['KICK_' + k] = h.kneeLift > 0.25 ? clamp0(h.ankleLift / T.kick) : 0;
    p['TEEP_' + k] = h.kneeLift > 0.4 ? clamp0(h.ankleFwd / 0.3) : 0;
  }
  return p;
}

const GUARD_HAND = { // which glove must stay up while this strike is thrown
  PUNCH_L: 'R', PUNCH_R: 'L', HOOK_L: 'R', HOOK_R: 'L', UPPERCUT_L: 'R', UPPERCUT_R: 'L', ELBOW_L: 'R', ELBOW_R: 'L',
  KICK_L: 'R', KICK_R: 'L', TEEP_L: 'R', TEEP_R: 'L', KNEE_L: null, KNEE_R: null,
};

// ------------------------------------------------------------------ the detector
export class MoveDetector {
  constructor(calib, opts = {}) {
    this.c = calib;
    const k = opts.sensitivity ?? 1;
    this.T = Object.fromEntries(Object.entries({ ...DEFAULTS, ...(opts.thresholds || {}) }).map(([n, v]) => [n, n === 'lowGuardMs' || n === 'guardDrop' ? v : v / k]));
    this.sm = new Smoother();
    this.st = {};
    this.prev = null;
    this.low = { L: null, R: null };
    this.lost = 0;
    this.listeners = [];
    this.gains = { ...(opts.gains || {}) };   // personal scaling per movement, learned in the detection check
  }
  on(fn) { this.listeners.push(fn); return () => (this.listeners = this.listeners.filter((f) => f !== fn)); }
  emit(ev) { for (const f of this.listeners) f(ev); }

  push(frame) {
    const sf = this.sm.frame(frame);
    const m = measure(sf);
    const s = signals(m, this.c, this.prev);
    if (!s.ok) {
      if (++this.lost === 5) this.emit({ kind: 'tracking', ok: false, t: frame.t });
      return { s, p: {}, m };
    }
    if (this.lost >= 5) this.emit({ kind: 'tracking', ok: true, t: frame.t });
    this.lost = 0;
    const p = progress(s, this.T);
    const t = frame.t;
    for (const type in p) this.step(type, p[type] * (this.gains[type] ?? 1), t, s);
    this.guardWatch(s, t);
    this.prev = s;
    return { s, p, m };
  }

  step(type, v, t, s) {
    let st = this.st[type];
    if (!st) st = this.st[type] = { on: false, lowT: t, lowP: 0, upT: null, upP: 0, pT: t, pP: 0 };
    if (!st.on) {
      if (v < 0.2) { st.lowT = t; st.lowP = v; st.upT = null; }
      else if (st.upT === null) { st.upT = t; st.upP = v; }
      // a movement must hold for a second frame (at normal frame rates) so single-frame noise is ignored
      if (st.cand && (v >= 0.85 || st.candSlow)) { this.fire(type, st, s, st.cand); st.cand = null; }
      else if (st.cand) st.cand = null;
      else if (v >= 1) {
        const onset = st.upT === null || st.upT === st.lowT ? st.lowT : st.lowT + ((0.2 - st.lowP) / Math.max(1e-6, st.upP - st.lowP)) * (st.upT - st.lowT);
        const reached = st.pP < 1 && v > st.pP ? st.pT + ((1 - st.pP) / (v - st.pP)) * (t - st.pT) : t;
        st.cand = { onset: Math.min(onset, reached), reached, t, v };
        st.candSlow = t - st.pT > 90;            // below ~11 fps a second frame would add too much delay
        if (st.candSlow) { this.fire(type, st, s, st.cand); st.cand = null; }
      }
    } else {
      st.peak = Math.max(st.peak, v);
      if (st.ev.guardHand) st.ev.guardDrop = Math.max(st.ev.guardDrop, -s.side[st.ev.guardHand].raise);
      if (v < 0.55) {
        st.on = false; st.lowT = t; st.lowP = v; st.upT = null;
        const ev = st.ev; ev.end = t; ev.peak = st.peak;
        if (ev.guardHand) ev.dropped = ev.guardDrop > this.T.guardDrop;
        this.emit({ ...ev, kind: 'end' });
      }
    }
    st.pT = t; st.pP = v;
  }

  fire(type, st, s, c) {
    st.on = true; st.peak = c.v; st.ev = { kind: 'start', type, onset: c.onset, reached: c.reached, t: c.t, detail: this.detail(type, s) };
    const g = GUARD_HAND[type];
    if (g !== undefined) { st.ev.guardHand = g; st.ev.guardDrop = g ? -s.side[g].raise : 0; }
    this.emit(st.ev);
  }

  detail(type, s) {
    if (type === 'CHECK') return { leg: s.side.L.kneeLift >= s.side.R.kneeLift ? 'L' : 'R' };
    if (type === 'PARRY' || type === 'CATCH') { const a = type === 'PARRY' ? (h) => h.across : (h) => -h.raise; return { hand: a(s.side.L) >= a(s.side.R) ? 'L' : 'R' }; }
    if (type === 'BLOCK') return { arms: s.side.L.raise > 0.1 && s.side.R.raise > 0.1 ? 'both' : s.side.L.elRaise > s.side.R.elRaise ? 'L' : 'R' };
    return null;
  }

  // Hands resting low for a while (outside of strikes and catches) is a habit worth reporting.
  guardWatch(s, t) {
    const busy = Object.entries(this.st).some(([k, v]) => v.on && (k.startsWith('PUNCH') || k.startsWith('HOOK') || k.startsWith('UPPER') || k.startsWith('ELBOW') || k.startsWith('KICK') || k.startsWith('TEEP') || k === 'CATCH' || k === 'FRAME'));
    for (const h of SIDES) {
      const low = -s.side[h].raise > this.T.guardDrop * 1.2 && !busy;
      if (low) {
        if (this.low[h] === null) this.low[h] = { t0: t, fired: false };
        else if (!this.low[h].fired && t - this.low[h].t0 > this.T.lowGuardMs) { this.low[h].fired = true; this.emit({ kind: 'start', type: 'LOW_GUARD', hand: h, onset: this.low[h].t0, reached: t, t }); }
      } else this.low[h] = null;
    }
  }

  active(min = 0.6) { return Object.entries(this.st).filter(([, v]) => v.on && v.peak >= min).map(([k]) => k); }
}
