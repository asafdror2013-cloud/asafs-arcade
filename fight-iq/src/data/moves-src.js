// The 41-move Muay Thai library, authored as readable poses (orthodox stance: left foot forward).
// Coordinates: x = the fighter's left (+) / right (-), y = forward (-) / back (+), z = up, metres.
// The opponent stands at y < 0. Each move has 5 keys on a 0-60 timeline at 30 fps:
//   0 guard · 15 telegraph (the readable windup) · 30 impact/peak · 45 recovery · 60 guard.
// tools/build.mjs solves these into Euler keyframes for Blender and for the game.

// ---- target helpers -------------------------------------------------------------------
const H = (x, y, z, pole, wrist) => ({ t: [x, y, z], s: 'head', pole, wrist }); // hand, relative to the head joint
const W = (x, y, z, pole, wrist) => ({ t: [x, y, z], s: 'world', pole, wrist }); // hand, world position
const C = (x, y, z, pole, wrist) => ({ t: [x, y, z], s: 'chest', pole, wrist }); // hand, in the chest's turning frame
const F = (x, y, o = {}) => ({ t: [x, y], plant: true, yaw: o.yaw || 0, heel: o.heel || 0, pole: o.pole }); // planted foot (ankle x,y)
const K = (x, y, z, ang, pole) => ({ t: [x, y, z], plant: false, ang, pole }); // lifted foot: ankle position, foot angle, knee direction

// guard hands (the hand that is not striking always goes back here)
const GL = H(0.1, -0.24, 0.02, [0.5, 0.3, -1]);
const GR = H(-0.08, -0.17, 0.0, [-0.5, 0.3, -1]);
const COVER_L = H(0.07, -0.15, 0.04, [0.5, 0.2, -1]); // lead hand tight on the chin while the rear hand fires
const COVER_R = H(-0.06, -0.14, 0.03, [-0.5, 0.2, -1]);

const FL = F(0.12, -0.2, { yaw: -8, heel: 15 }); // lead foot light on the ball
const FR = F(-0.15, 0.23, { yaw: -38 }); // rear foot flat, turned out

export const GUARD = {
  hips: { p: [0, 0.03, -0.05], yaw: -15, pitch: 0, roll: 0 },
  chest: { yaw: -2, pitch: 4, roll: 0 },
  head: { tilt: 8 },
  clav: { L: [4, 4], R: [4, 4] },
  hand: { L: GL, R: GR },
  foot: { L: FL, R: FR },
};

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
function merge(a, b) {
  if (!isObj(b)) return b === undefined ? a : b;
  const out = { ...(isObj(a) ? a : {}) };
  for (const k of Object.keys(b)) {
    // a hand/foot spec is replaced whole, not merged
    if (k === 't' || (isObj(b[k]) && 't' in b[k])) out[k] = b[k];
    else out[k] = merge(out[k], b[k]);
  }
  return out;
}
export const P = (over = {}) => merge(GUARD, over);

// feet rotated around the pelvis for spinning moves: d = extra turn (degrees) beyond the guard
function spinFeet(d, heel = 25) {
  const r = (p, yaw) => {
    const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180);
    const x = p[0], y = p[1] - 0.03;
    return F(x * c - y * s, x * s + y * c + 0.03, { yaw: yaw + d, heel });
  };
  return { L: r(FL.t, -8), R: r(FR.t, -38) };
}
// pivot around the lead foot by d degrees (+ = to the left)
function pivotAboutLead(d) {
  const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180);
  const rot = (p) => { const x = p[0] - FL.t[0], y = p[1] - FL.t[1]; return [FL.t[0] + x * c - y * s, FL.t[1] + x * s + y * c]; };
  const R = rot(FR.t), hp = rot([0, 0.03]);
  return { hips: { p: [hp[0], hp[1], -0.05], yaw: -15 + d }, foot: { L: F(FL.t[0], FL.t[1], { yaw: -8 + d, heel: 20 }), R: F(R[0], R[1], { yaw: -38 + d, heel: 10 }) } };
}

// The build tool replaces a key that is a string 'mix:A:B:t' with a blend of two solved keys.
const REC = (t = 0.55) => `mix:2:4:${t}`; // recovery = blend from impact (key 2) toward guard (key 4)

// ---- the library ------------------------------------------------------------------------------
// def: the player's correct answers, best first. cue: what to watch. cueBones: what lights up when
// cue highlighting is on. counter: the best return after a good defense (by number).
// from: where the strike arrives from, seen by the player facing an orthodox opponent.
export const MOVES = [
  // ---------------------------------------------------------------- PUNCHES
  {
    id: '01_Jab', name: 'Jab', cat: 'strike', type: 'punch', limb: 'lead hand', level: 'high', from: 'right', speed: 1.25,
    cue: 'Lead shoulder rises and rolls forward, weight shifts to the front foot', cueBones: ['LeftShoulder', 'LeftArm'],
    def: ['PARRY', 'SLIP_R', 'BLOCK', 'SLIP_L', 'LEAN'], counter: [2, 3],
    keys: [
      P(),
      P({ hips: { p: [0, 0.0, -0.06], yaw: -18 }, chest: { yaw: -10, pitch: 6 }, head: { tilt: 13 }, clav: { L: [12, 10] }, hand: { L: H(0.1, -0.31, -0.01, [0.8, 0.3, -1]) } }),
      P({ hips: { p: [0, -0.06, -0.07], yaw: -20 }, chest: { yaw: -22, pitch: 7 }, head: { tilt: 14 }, clav: { L: [8, 16] }, hand: { L: W(0.03, -0.82, 1.5, [1, 0.2, -0.4]), R: COVER_R }, foot: { R: F(-0.15, 0.23, { yaw: -30, heel: 12 }) } }),
      REC(0.6),
      P(),
    ],
  },
  {
    id: '02_Cross', name: 'Cross', cat: 'strike', type: 'punch', limb: 'rear hand', level: 'high', from: 'left', speed: 1.1,
    cue: 'Rear heel lifts and the rear hip starts to turn in', cueBones: ['RightUpLeg', 'RightFoot', 'Hips'],
    def: ['SLIP_L', 'BLOCK', 'PARRY', 'LEAN', 'SLIP_R'], counter: [3, 7],
    keys: [
      P(),
      P({ hips: { p: [0.02, 0.0, -0.06], yaw: -4 }, chest: { yaw: -2 }, clav: { R: [8, 8] }, hand: { R: H(-0.07, -0.22, 0.0, [-0.7, 0.3, -1]) }, foot: { R: F(-0.15, 0.23, { yaw: -25, heel: 28 }) } }),
      P({ hips: { p: [0.03, -0.07, -0.08], yaw: 26 }, chest: { yaw: 20, pitch: 8 }, head: { tilt: 12 }, clav: { R: [8, 18] }, hand: { R: W(-0.01, -0.85, 1.49, [-1, 0.2, -0.4]), L: COVER_L }, foot: { R: F(-0.13, 0.21, { yaw: 8, heel: 38 }) } }),
      REC(0.55),
      P(),
    ],
  },
  {
    id: '03_Hook', name: 'Hook', cat: 'strike', type: 'punch', limb: 'lead hand', level: 'high', from: 'right', speed: 1.0,
    cue: 'Lead elbow lifts off the ribs and the shoulders load (turn away) first', cueBones: ['LeftArm', 'LeftForeArm', 'Spine2'],
    def: ['DUCK', 'BLOCK', 'LEAN', 'STEP_BACK'], counter: [2, 4],
    keys: [
      P(),
      P({ hips: { p: [0.03, -0.01, -0.08], yaw: -24 }, chest: { yaw: -14, pitch: 5 }, clav: { L: [12, 2] }, hand: { L: H(0.16, -0.2, -0.02, [1, 0.4, 0.3]), R: COVER_R } }),
      P({ hips: { p: [0.0, -0.03, -0.08], yaw: 18 }, chest: { yaw: 26, pitch: 6 }, head: { tilt: 13 }, clav: { L: [10, 10] }, hand: { L: W(-0.08, -0.6, 1.53, [0.2, 0.4, 1]), R: COVER_R }, foot: { L: F(0.12, -0.2, { yaw: 35, heel: 25 }) } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '04_Uppercut', name: 'Uppercut', cat: 'strike', type: 'punch', limb: 'rear hand', level: 'high', from: 'below', speed: 1.0,
    cue: 'A dip at the knees and the rear hand drops a little', cueBones: ['Hips', 'RightHand'],
    def: ['BLOCK', 'LEAN', 'STEP_BACK'], counter: [3, 8],
    keys: [
      P(),
      P({ hips: { p: [-0.03, 0.01, -0.15], yaw: -20 }, chest: { yaw: -8, pitch: 12, roll: -8 }, hand: { R: H(-0.1, -0.12, -0.22, [-0.4, 0.4, -1]), L: COVER_L } }),
      P({ hips: { p: [0.02, -0.05, -0.05], yaw: 20 }, chest: { yaw: 18, pitch: -2, roll: 6 }, head: { tilt: 10 }, hand: { R: W(-0.02, -0.5, 1.5, [-0.3, 0.6, -1]), L: COVER_L }, foot: { R: F(-0.14, 0.22, { yaw: 5, heel: 30 }) } }),
      REC(0.55),
      P(),
    ],
  },
  {
    id: '05_Overhand', name: 'Overhand', cat: 'strike', type: 'punch', limb: 'rear hand', level: 'high', from: 'left-top', speed: 0.95,
    cue: 'Rear shoulder lifts and loops, head moves off-line to the lead side', cueBones: ['RightShoulder', 'RightArm', 'Head'],
    def: ['BLOCK', 'LEAN', 'STEP_BACK', 'SLIP_R'], counter: [3, 8],
    keys: [
      P(),
      P({ hips: { p: [0.06, 0.01, -0.07], yaw: -20 }, chest: { yaw: -8, pitch: 4, roll: 10 }, clav: { R: [20, 0] }, hand: { R: H(-0.2, -0.04, 0.12, [-1, 0.6, 0.5]), L: COVER_L } }),
      P({ hips: { p: [0.08, -0.07, -0.1], yaw: 24 }, chest: { yaw: 24, pitch: 14, roll: 12 }, head: { tilt: 12 }, clav: { R: [14, 12] }, hand: { R: W(0.02, -0.78, 1.55, [-0.6, 0.2, 1]), L: COVER_L }, foot: { R: F(-0.14, 0.22, { yaw: 6, heel: 32 }) } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '06_SpinningBackFist', name: 'Spinning Back Fist', cat: 'strike', type: 'spin', limb: 'rear hand', level: 'high', from: 'left', speed: 0.85,
    cue: 'Lead foot steps across and the head turns before the shoulders', cueBones: ['LeftFoot', 'Head', 'Hips'],
    def: ['BLOCK', 'DUCK', 'STEP_BACK', 'LEAN'], counter: [2, 7],
    keys: [
      P(),
      P({ hips: { p: [-0.02, 0.0, -0.07], yaw: -110 }, chest: { yaw: 10 }, head: { tilt: 6 }, hand: { L: COVER_L, R: H(-0.1, -0.12, 0.0, [-0.5, 0.3, -1]) }, foot: spinFeet(-95) }),
      P({ hips: { p: [0.0, -0.05, -0.07], yaw: -205 }, chest: { yaw: -30, pitch: 4 }, head: { tilt: 6 }, hand: { R: W(-0.05, -0.82, 1.55, [0.2, 0.3, 1]), L: COVER_L }, foot: spinFeet(-190) }),
      P({ hips: { p: [0.0, 0.0, -0.06], yaw: -300 }, chest: { yaw: 0 }, hand: { L: GL, R: GR }, foot: spinFeet(-285, 20) }),
      P({ hips: { yaw: -375 }, foot: spinFeet(-360, 15) }),
    ],
  },
  // ---------------------------------------------------------------- ELBOWS
  {
    id: '07_HorizontalElbow', name: 'Horizontal Elbow', cat: 'strike', type: 'elbow', limb: 'rear elbow', level: 'high', from: 'left', speed: 1.0,
    cue: 'Rear hand rises above the eye line and the elbow flares out, with a short step in', cueBones: ['RightArm', 'RightForeArm'],
    def: ['BLOCK', 'LEAN', 'STEP_BACK', 'DUCK'], counter: [8, 5],
    keys: [
      P(),
      P({ hips: { p: [0, -0.04, -0.06], yaw: -20 }, chest: { yaw: -8 }, clav: { R: [12, 0] }, hand: { R: H(-0.16, -0.1, 0.12, [-1, 0.2, 0.3]), L: COVER_L } }),
      P({ hips: { p: [0.02, -0.08, -0.08], yaw: 30 }, chest: { yaw: 30, pitch: 6 }, head: { tilt: 12 }, clav: { R: [10, 14] }, hand: { R: H(0.08, -0.12, 0.04, [0.2, -1, 0.15]), L: COVER_L }, foot: { R: F(-0.13, 0.2, { yaw: 5, heel: 32 }) } }),
      REC(0.55),
      P(),
    ],
  },
  {
    id: '08_VerticalElbowUp', name: 'Vertical Elbow Up', cat: 'strike', type: 'elbow', limb: 'rear elbow', level: 'high', from: 'below', speed: 1.0,
    cue: 'Body dips and the rear elbow drops low and forward', cueBones: ['Hips', 'RightArm'],
    def: ['BLOCK', 'LEAN', 'STEP_BACK'], counter: [8, 3],
    keys: [
      P(),
      P({ hips: { p: [0, -0.02, -0.13], yaw: -16 }, chest: { yaw: -8, pitch: 10 }, hand: { R: H(-0.1, -0.1, -0.12, [-0.3, -1, -1]), L: COVER_L } }),
      P({ hips: { p: [0.01, -0.07, -0.03], yaw: 16 }, chest: { yaw: 20, pitch: -6 }, head: { tilt: 4 }, clav: { R: [16, 10] }, hand: { R: H(-0.04, -0.03, 0.17, [0, -1, 1]), L: COVER_L }, foot: { R: F(-0.14, 0.21, { yaw: 0, heel: 30 }) } }),
      REC(0.55),
      P(),
    ],
  },
  {
    id: '09_DownwardElbow', name: 'Downward Elbow', cat: 'strike', type: 'elbow', limb: 'rear elbow', level: 'high', from: 'top', speed: 0.95,
    cue: 'Rear elbow lifts high above the head', cueBones: ['RightArm', 'RightShoulder'],
    def: ['BLOCK', 'STEP_BACK', 'LEAN'], counter: [8, 2],
    keys: [
      P(),
      P({ hips: { p: [0, 0.0, -0.04], yaw: -14 }, chest: { yaw: -4, pitch: -6 }, clav: { R: [26, 0] }, hand: { R: H(-0.12, -0.03, 0.3, [-0.4, 0, 1]), L: COVER_L } }),
      P({ hips: { p: [0.0, -0.07, -0.13], yaw: 18 }, chest: { yaw: 18, pitch: 18 }, head: { tilt: 10 }, clav: { R: [6, 12] }, hand: { R: H(0.0, -0.13, -0.06, [-0.1, -1, 0.4]), L: COVER_L }, foot: { R: F(-0.14, 0.21, { yaw: 0, heel: 25 }) } }),
      REC(0.55),
      P(),
    ],
  },
  {
    id: '10_SpinningElbow', name: 'Spinning Elbow', cat: 'strike', type: 'spin', limb: 'rear elbow', level: 'high', from: 'left', speed: 0.85,
    cue: 'Lead foot steps across and the back starts to show', cueBones: ['LeftFoot', 'Hips', 'Head'],
    def: ['BLOCK', 'DUCK', 'STEP_BACK'], counter: [7, 2],
    keys: [
      P(),
      P({ hips: { p: [-0.02, -0.02, -0.08], yaw: -120 }, chest: { yaw: 10 }, hand: { L: COVER_L, R: H(-0.12, -0.08, 0.06, [-0.8, 0.3, 0]) }, foot: spinFeet(-105) }),
      P({ hips: { p: [0.0, -0.08, -0.08], yaw: -210 }, chest: { yaw: -25, pitch: 6 }, hand: { R: C(0.06, -0.12, -0.02, [-0.3, -1, 0.3]), L: COVER_L }, foot: spinFeet(-195) }),
      P({ hips: { p: [0.0, 0.0, -0.06], yaw: -300 }, chest: { yaw: 0 }, hand: { L: GL, R: GR }, foot: spinFeet(-285, 20) }),
      P({ hips: { yaw: -375 }, foot: spinFeet(-360, 15) }),
    ],
  },
  {
    id: '11_DiagonalElbow', name: 'Diagonal Elbow', cat: 'strike', type: 'elbow', limb: 'rear elbow', level: 'high', from: 'left-top', speed: 1.0,
    cue: 'Rear elbow rises up and out to the side', cueBones: ['RightArm', 'RightForeArm'],
    def: ['BLOCK', 'LEAN', 'STEP_BACK'], counter: [8, 3],
    keys: [
      P(),
      P({ hips: { p: [0, -0.03, -0.06], yaw: -18 }, chest: { yaw: -6, pitch: 2 }, clav: { R: [16, 0] }, hand: { R: H(-0.17, -0.06, 0.15, [-1, 0, 0.8]), L: COVER_L } }),
      P({ hips: { p: [0.03, -0.07, -0.1], yaw: 25 }, chest: { yaw: 28, pitch: 12, roll: 8 }, head: { tilt: 12 }, clav: { R: [8, 14] }, hand: { R: H(0.06, -0.11, -0.04, [-0.2, -1, 0.5]), L: COVER_L }, foot: { R: F(-0.13, 0.2, { yaw: 4, heel: 30 }) } }),
      REC(0.55),
      P(),
    ],
  },
  // ---------------------------------------------------------------- KICKS
  {
    id: '12_Teep', name: 'Teep', cat: 'strike', type: 'kick', limb: 'lead leg', level: 'mid', from: 'center', speed: 1.0,
    cue: 'Lead knee lifts straight up with the hips square', cueBones: ['LeftUpLeg', 'LeftLeg'],
    def: ['CATCH', 'STEP_BACK', 'PIVOT_L', 'PIVOT_R'], counter: [7, 2],
    keys: [
      P(),
      P({ hips: { p: [0, 0.06, -0.03], yaw: -10, pitch: -5 }, chest: { pitch: -4 }, foot: { L: K(0.11, -0.18, 0.5, 80, [0, -1, 0.7]) } }),
      P({ hips: { p: [0, 0.07, -0.04], yaw: -8, pitch: -16 }, chest: { pitch: -6 }, head: { tilt: 14 }, foot: { L: K(0.09, -0.74, 0.92, 95, [0, -0.3, 1]), R: F(-0.15, 0.23, { yaw: -30 }) } }),
      P({ hips: { p: [0, 0.05, -0.04], yaw: -10, pitch: -6 }, chest: { pitch: -2 }, foot: { L: K(0.11, -0.22, 0.45, 70, [0, -1, 0.6]) } }),
      P(),
    ],
  },
  {
    id: '13_RoundhouseLow', name: 'Roundhouse Low', cat: 'strike', type: 'kick', limb: 'rear leg', level: 'low', from: 'left', speed: 1.05,
    cue: 'Lead foot turns out, hips open and the rear arm starts to swing down', cueBones: ['LeftFoot', 'Hips', 'RightArm'],
    def: ['CHECK', 'STEP_BACK'], counter: [7, 2],
    keys: [
      P(),
      P({ hips: { p: [0.05, -0.03, -0.07], yaw: 18, roll: 4 }, chest: { yaw: -14 }, hand: { R: C(-0.24, 0.0, -0.4, [-1, 0.5, 0]), L: GL }, foot: { L: F(0.12, -0.2, { yaw: 40, heel: 15 }), R: F(-0.14, 0.18, { yaw: -10, heel: 35 }) } }),
      P({ hips: { p: [0.07, -0.04, -0.06], yaw: 72, roll: 8 }, chest: { yaw: -40, roll: -2 }, head: { tilt: 10 }, hand: { R: C(-0.28, 0.24, -0.5, [-0.6, 0.6, 0.3]), L: COVER_L }, foot: { L: F(0.12, -0.2, { yaw: 78, heel: 20 }), R: K(0.02, -0.66, 0.42, 20, [0.4, -0.2, 1]) } }),
      P({ hips: { p: [0.04, 0.0, -0.06], yaw: 30, roll: 4 }, chest: { yaw: -16 }, hand: { R: C(-0.2, 0.06, -0.3, [-1, 0.4, 0]), L: GL }, foot: { L: F(0.12, -0.2, { yaw: 40, heel: 15 }), R: K(-0.16, 0.12, 0.3, 50, [0, -1, 0.3]) } }),
      P(),
    ],
  },
  {
    id: '14_RoundhouseMid', name: 'Roundhouse Mid', cat: 'strike', type: 'kick', limb: 'rear leg', level: 'mid', from: 'left', speed: 1.0,
    cue: 'Lead foot turns out, hips open and the rear arm swings down', cueBones: ['LeftFoot', 'Hips', 'RightArm'],
    def: ['CATCH', 'CHECK', 'BLOCK', 'STEP_BACK'], counter: [2, 7],
    keys: [
      P(),
      P({ hips: { p: [0.05, -0.03, -0.07], yaw: 20, roll: 6 }, chest: { yaw: -16, roll: -2 }, hand: { R: C(-0.24, 0.02, -0.42, [-1, 0.5, 0]), L: GL }, foot: { L: F(0.12, -0.2, { yaw: 42, heel: 15 }), R: F(-0.14, 0.18, { yaw: -10, heel: 38 }) } }),
      P({ hips: { p: [0.08, -0.02, -0.06], yaw: 76, roll: 16 }, chest: { yaw: -42, roll: -6 }, head: { tilt: 10 }, hand: { R: C(-0.26, 0.26, -0.52, [-0.6, 0.6, 0.3]), L: COVER_L }, foot: { L: F(0.12, -0.2, { yaw: 82, heel: 22 }), R: K(0.03, -0.68, 0.98, 15, [0.3, -0.1, 1]) } }),
      P({ hips: { p: [0.05, 0.0, -0.06], yaw: 32, roll: 6 }, chest: { yaw: -18 }, hand: { R: C(-0.2, 0.08, -0.32, [-1, 0.4, 0]), L: GL }, foot: { L: F(0.12, -0.2, { yaw: 40, heel: 15 }), R: K(-0.16, 0.08, 0.45, 50, [0, -1, 0.3]) } }),
      P(),
    ],
  },
  {
    id: '15_RoundhouseHigh', name: 'Roundhouse High', cat: 'strike', type: 'kick', limb: 'rear leg', level: 'high', from: 'left', speed: 0.95,
    cue: 'Lead foot turns out, hips open and the upper body leans away', cueBones: ['LeftFoot', 'Hips', 'Spine1'],
    def: ['BLOCK', 'LEAN', 'STEP_BACK', 'DUCK'], counter: [6, 7],
    keys: [
      P(),
      P({ hips: { p: [0.05, -0.02, -0.07], yaw: 22, roll: 8 }, chest: { yaw: -16, roll: 4 }, hand: { R: C(-0.24, 0.02, -0.4, [-1, 0.5, 0]), L: GL }, foot: { L: F(0.12, -0.2, { yaw: 45, heel: 15 }), R: F(-0.14, 0.18, { yaw: -10, heel: 40 }) } }),
      P({ hips: { p: [0.09, 0.0, -0.03], yaw: 80, roll: 30 }, chest: { yaw: -45, roll: -10 }, head: { tilt: 8 }, hand: { R: C(-0.26, 0.24, -0.5, [-0.6, 0.6, 0.3]), L: COVER_L }, foot: { L: F(0.12, -0.2, { yaw: 88, heel: 25 }), R: K(0.02, -0.6, 1.58, 15, [0.3, 0, 1]) } }),
      P({ hips: { p: [0.05, 0.0, -0.06], yaw: 34, roll: 8 }, chest: { yaw: -18 }, hand: { R: C(-0.2, 0.08, -0.32, [-1, 0.4, 0]), L: GL }, foot: { L: F(0.12, -0.2, { yaw: 40, heel: 15 }), R: K(-0.16, 0.08, 0.55, 50, [0, -1, 0.3]) } }),
      P(),
    ],
  },
  {
    id: '16_SwitchKick', name: 'Switch Kick', cat: 'strike', type: 'kick', limb: 'lead leg', level: 'mid', from: 'right', speed: 1.0,
    cue: 'A quick hop: the feet trade places just before the hips turn', cueBones: ['LeftFoot', 'RightFoot', 'Hips'],
    def: ['CATCH', 'CHECK', 'BLOCK', 'STEP_BACK'], counter: [3, 7],
    keys: [
      P(),
      P({ hips: { p: [0.0, 0.0, -0.07], yaw: 12 }, chest: { yaw: 4 }, foot: { L: F(0.14, 0.18, { yaw: 30, heel: 15 }), R: F(-0.12, -0.16, { yaw: 10, heel: 10 }) } }),
      P({ hips: { p: [-0.07, -0.02, -0.06], yaw: -74, roll: -16 }, chest: { yaw: 42, roll: 6 }, head: { tilt: 10 }, hand: { L: C(0.26, 0.26, -0.52, [0.6, 0.6, 0.3]), R: COVER_R }, foot: { R: F(-0.12, -0.16, { yaw: -80, heel: 22 }), L: K(-0.03, -0.7, 0.98, 15, [-0.3, -0.1, 1]) } }),
      P({ hips: { p: [-0.03, 0.02, -0.06], yaw: -20, roll: -4 }, chest: { yaw: 14 }, foot: { R: F(-0.12, -0.12, { yaw: -30, heel: 10 }), L: K(0.14, 0.1, 0.45, 50, [0, -1, 0.3]) } }),
      P(),
    ],
  },
  {
    id: '17_FrontKick', name: 'Front Kick', cat: 'strike', type: 'kick', limb: 'rear leg', level: 'mid', from: 'center', speed: 1.0,
    cue: 'Rear knee chambers up and forward, the rear heel leaves the floor', cueBones: ['RightUpLeg', 'RightLeg'],
    def: ['CATCH', 'STEP_BACK', 'PIVOT_L', 'PIVOT_R'], counter: [2, 7],
    keys: [
      P(),
      P({ hips: { p: [0, 0.02, -0.05], yaw: -6, pitch: -4 }, chest: { pitch: -3 }, foot: { R: K(-0.1, -0.06, 0.55, 75, [0, -1, 0.8]) } }),
      P({ hips: { p: [0, 0.04, -0.04], yaw: 12, pitch: -12 }, chest: { yaw: -6, pitch: -5 }, head: { tilt: 13 }, foot: { R: K(-0.05, -0.78, 1.12, 88, [0, -0.2, 1]), L: F(0.12, -0.2, { yaw: 10, heel: 10 }) } }),
      P({ hips: { p: [0, 0.03, -0.05], yaw: -4, pitch: -5 }, chest: { pitch: -2 }, foot: { R: K(-0.12, -0.04, 0.5, 70, [0, -1, 0.6]) } }),
      P(),
    ],
  },
  {
    id: '18_AxeKick', name: 'Axe Kick', cat: 'strike', type: 'kick', limb: 'rear leg', level: 'high', from: 'top', speed: 0.9,
    cue: 'Rear leg swings up high and straight, the body leans back', cueBones: ['RightUpLeg', 'Spine'],
    def: ['STEP_BACK', 'BLOCK', 'PIVOT_L', 'PIVOT_R'], counter: [7, 2],
    keys: [
      P(),
      P({ hips: { p: [0, 0.06, -0.03], yaw: 0, pitch: -16 }, chest: { pitch: -8 }, foot: { R: K(-0.08, -0.48, 1.68, 40, [0, -1, 0]), L: F(0.12, -0.2, { yaw: 5, heel: 10 }) } }),
      P({ hips: { p: [0, -0.03, -0.06], yaw: 6, pitch: -4 }, chest: { pitch: 10 }, head: { tilt: 12 }, foot: { R: K(-0.05, -0.7, 1.15, 30, [0, -1, 0.2]), L: F(0.12, -0.2, { yaw: 5, heel: 10 }) } }),
      P({ hips: { p: [0, 0.01, -0.06], yaw: -6 }, chest: { pitch: 6 }, foot: { R: K(-0.14, -0.1, 0.35, 55, [0, -1, 0.3]) } }),
      P(),
    ],
  },
  {
    id: '19_SpinningBackKick', name: 'Spinning Back Kick', cat: 'strike', type: 'spin', limb: 'rear leg', level: 'mid', from: 'center', speed: 0.85,
    cue: 'The back turns to you and the head looks over the shoulder', cueBones: ['Hips', 'Head', 'LeftFoot'],
    def: ['STEP_BACK', 'PIVOT_L', 'PIVOT_R', 'CATCH'], counter: [7, 2],
    keys: [
      P(),
      P({ hips: { p: [-0.02, 0.0, -0.07], yaw: -150 }, chest: { yaw: 20, pitch: 8 }, head: { limit: 85 }, hand: { L: COVER_L, R: COVER_R }, foot: spinFeet(-135) }),
      P({ hips: { p: [0.0, 0.08, -0.03], yaw: -195, pitch: 22 }, chest: { yaw: 25, pitch: 8 }, head: { limit: 85 }, hand: { L: COVER_L, R: COVER_R }, foot: { L: F(0.03, 0.22, { yaw: -165, heel: 20 }), R: K(0.0, -0.62, 1.0, 85, [0, 0, -1]) } }),
      P({ hips: { p: [0.0, 0.02, -0.06], yaw: -300 }, chest: { yaw: 0 }, hand: { L: GL, R: GR }, foot: spinFeet(-285, 20) }),
      P({ hips: { yaw: -375 }, foot: spinFeet(-360, 15) }),
    ],
  },
  {
    id: '20_JumpingRoundhouse', name: 'Jumping Roundhouse', cat: 'strike', type: 'kick', limb: 'rear leg', level: 'high', from: 'left', speed: 0.85, air: [2],
    cue: 'A deep crouch and arm swing before the jump', cueBones: ['Hips', 'LeftLeg', 'RightLeg'],
    def: ['BLOCK', 'STEP_BACK', 'DUCK'], counter: [2, 7],
    keys: [
      P(),
      P({ hips: { p: [0.02, -0.02, -0.17], yaw: 0 }, chest: { yaw: -8, pitch: 12 }, hand: { R: C(-0.2, 0.05, -0.38, [-1, 0.5, 0]), L: GL }, foot: { L: F(0.12, -0.2, { yaw: 20, heel: 20 }), R: F(-0.15, 0.23, { yaw: -25, heel: 25 }) } }),
      P({ hips: { p: [0.06, -0.08, 0.22], yaw: 78, roll: 24 }, chest: { yaw: -42, roll: -8 }, head: { tilt: 8 }, hand: { R: C(-0.26, 0.24, -0.5, [-0.6, 0.6, 0.3]), L: COVER_L }, foot: { R: K(0.02, -0.62, 1.78, 15, [0.3, 0, 1]), L: K(0.14, -0.02, 0.62, 40, [0, -1, 0.2]) } }),
      P({ hips: { p: [0.03, -0.05, -0.08], yaw: 30, roll: 4 }, chest: { yaw: -16, pitch: 6 }, hand: { L: GL, R: GR }, foot: { L: F(0.12, -0.24, { yaw: 30, heel: 10 }), R: F(-0.12, 0.12, { yaw: -20, heel: 20 }) } }),
      P(),
    ],
  },
  // ---------------------------------------------------------------- KNEES
  {
    id: '21_StraightKnee', name: 'Straight Knee', cat: 'strike', type: 'knee', limb: 'rear knee', level: 'mid', from: 'center', speed: 1.0,
    cue: 'Hands reach forward and the hips push in, the rear heel lifts', cueBones: ['Hips', 'RightUpLeg', 'LeftHand', 'RightHand'],
    def: ['FRAME', 'STEP_BACK', 'PIVOT_L', 'PIVOT_R'], counter: [5, 8],
    keys: [
      P(),
      P({ hips: { p: [0, 0.0, -0.06], yaw: -8, pitch: -6 }, chest: { pitch: -5 }, hand: { L: H(0.1, -0.33, 0.0, [0.6, 0.2, -1]), R: H(-0.1, -0.31, -0.01, [-0.6, 0.2, -1]) }, foot: { R: F(-0.15, 0.2, { yaw: -25, heel: 38 }) } }),
      P({ hips: { p: [0, -0.07, -0.04], yaw: 0, pitch: -20 }, chest: { pitch: -8 }, head: { tilt: 12 }, hand: { L: H(0.1, -0.36, -0.07, [0.6, 0.2, -1]), R: H(-0.1, -0.36, -0.07, [-0.6, 0.2, -1]) }, foot: { R: K(-0.08, -0.2, 0.62, 30, [0, -1, 0.6]), L: F(0.12, -0.2, { yaw: 5, heel: 25 }) } }),
      P({ hips: { p: [0, -0.01, -0.05], yaw: -10, pitch: -6 }, foot: { R: K(-0.14, 0.12, 0.3, 50, [0, -1, 0.3]) } }),
      P(),
    ],
  },
  {
    id: '22_DiagonalKnee', name: 'Diagonal Knee', cat: 'strike', type: 'knee', limb: 'rear knee', level: 'mid', from: 'left', speed: 1.0,
    cue: 'Hips turn in and the rear heel lifts, hands reach', cueBones: ['Hips', 'RightUpLeg'],
    def: ['FRAME', 'BLOCK', 'STEP_BACK'], counter: [5, 8],
    keys: [
      P(),
      P({ hips: { p: [0.02, 0.0, -0.06], yaw: 16 }, chest: { yaw: -6, pitch: -4 }, hand: { L: H(0.1, -0.32, 0.0, [0.6, 0.2, -1]), R: H(-0.1, -0.3, -0.01, [-0.6, 0.2, -1]) }, foot: { R: F(-0.15, 0.2, { yaw: -10, heel: 38 }) } }),
      P({ hips: { p: [0.04, -0.05, -0.04], yaw: 52, pitch: -10, roll: 10 }, chest: { yaw: -26, pitch: -4 }, head: { tilt: 12 }, hand: { L: H(0.12, -0.34, -0.06, [0.6, 0.2, -1]), R: H(-0.08, -0.34, -0.06, [-0.6, 0.2, -1]) }, foot: { L: F(0.12, -0.2, { yaw: 55, heel: 25 }), R: K(-0.1, -0.12, 0.64, 30, [0.5, -1, 0.6]) } }),
      P({ hips: { p: [0.02, -0.01, -0.05], yaw: 10 }, chest: { yaw: -6 }, foot: { R: K(-0.15, 0.12, 0.3, 50, [0, -1, 0.3]) } }),
      P(),
    ],
  },
  {
    id: '23_FlyingKnee', name: 'Flying Knee', cat: 'strike', type: 'knee', limb: 'rear knee', level: 'high', from: 'center', speed: 0.85, air: [2],
    cue: 'Sudden level drop and a step in before the jump', cueBones: ['Hips', 'LeftFoot'],
    def: ['STEP_BACK', 'PIVOT_L', 'PIVOT_R', 'FRAME'], counter: [7, 2],
    keys: [
      P(),
      P({ hips: { p: [0, -0.08, -0.15], yaw: -8 }, chest: { pitch: 10 }, hand: { L: C(0.22, 0.05, -0.32, [1, 0.5, 0]), R: C(-0.22, 0.05, -0.32, [-1, 0.5, 0]) }, foot: { L: F(0.11, -0.34, { yaw: -5, heel: 10 }), R: F(-0.15, 0.2, { yaw: -25, heel: 30 }) } }),
      P({ hips: { p: [0, -0.22, 0.3], yaw: 0, pitch: -22 }, chest: { pitch: -10 }, head: { tilt: 14 }, hand: { L: H(0.11, -0.32, 0.08, [0.6, 0.2, -1]), R: H(-0.11, -0.32, 0.08, [-0.6, 0.2, -1]) }, foot: { R: K(-0.08, -0.36, 1.02, 30, [0, -1, 0.8]), L: K(0.1, 0.06, 0.62, 45, [0, -1, 0.1]) } }),
      P({ hips: { p: [0, -0.12, -0.09], yaw: -10 }, chest: { pitch: 6 }, hand: { L: GL, R: GR }, foot: { L: F(0.11, -0.34, { yaw: -5, heel: 10 }), R: F(-0.15, 0.04, { yaw: -25, heel: 20 }) } }),
      P(),
    ],
  },
  {
    id: '24_KneeFromClinch', name: 'Knee From Clinch', cat: 'strike', type: 'knee', limb: 'rear knee', level: 'mid', from: 'center', speed: 1.0,
    cue: 'Both hands lock behind your head and the posture tightens', cueBones: ['LeftHand', 'RightHand', 'Hips'],
    def: ['FRAME', 'STEP_BACK'], counter: [5, 8],
    keys: [
      P(),
      P({ hips: { p: [0, -0.05, -0.05], yaw: -4 }, chest: { pitch: 4 }, hand: { L: W(0.06, -0.52, 1.6, [0.3, 0, -1]), R: W(-0.06, -0.52, 1.6, [-0.3, 0, -1]) } }),
      P({ hips: { p: [0, -0.06, -0.04], yaw: 8, pitch: -16 }, chest: { pitch: 10 }, head: { tilt: 14 }, hand: { L: W(0.06, -0.44, 1.42, [0.3, 0, -1]), R: W(-0.06, -0.44, 1.42, [-0.3, 0, -1]) }, foot: { R: K(-0.08, -0.16, 0.66, 30, [0, -1, 0.8]), L: F(0.12, -0.2, { yaw: 5, heel: 25 }) } }),
      P({ hips: { p: [0, -0.04, -0.05], yaw: -6 }, chest: { pitch: 6 }, hand: { L: W(0.06, -0.5, 1.56, [0.3, 0, -1]), R: W(-0.06, -0.5, 1.56, [-0.3, 0, -1]) }, foot: { R: K(-0.14, 0.12, 0.3, 50, [0, -1, 0.3]) } }),
      P(),
    ],
  },
  // ---------------------------------------------------------------- DEFENSES
  {
    id: '25_HighGuardBlock', name: 'High Guard Block', cat: 'defense', input: 'BLOCK',
    keys: [
      P(),
      P({ hips: { p: [0, 0.03, -0.07] }, chest: { pitch: 8 }, head: { tilt: 14 }, hand: { L: H(0.08, -0.13, 0.12, [0.3, -0.5, -1]), R: H(-0.08, -0.13, 0.12, [-0.3, -0.5, -1]) } }),
      P({ hips: { p: [0, 0.04, -0.09] }, chest: { pitch: 12 }, head: { tilt: 18 }, hand: { L: H(0.07, -0.1, 0.17, [0.3, -0.7, -1]), R: H(-0.07, -0.1, 0.17, [-0.3, -0.7, -1]) } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '26_LowKickCheck', name: 'Low Kick Check', cat: 'defense', input: 'CHECK',
    keys: [
      P(),
      P({ hips: { p: [-0.02, 0.05, -0.05], yaw: -18 }, foot: { L: K(0.13, -0.19, 0.2, 60, [0.5, -1, 0.3]) } }),
      P({ hips: { p: [-0.03, 0.06, -0.04], yaw: -22, roll: -6 }, chest: { roll: 4 }, head: { tilt: 12 }, hand: { L: H(0.11, -0.2, -0.02, [0.5, 0.2, -1]) }, foot: { L: K(0.17, -0.22, 0.44, 55, [0.7, -1, 0.5]) } }),
      P({ hips: { p: [-0.01, 0.04, -0.05], yaw: -16 }, foot: { L: K(0.13, -0.2, 0.18, 60, [0.4, -1, 0.3]) } }),
      P(),
    ],
  },
  {
    id: '27_TeepCatch', name: 'Teep Catch', cat: 'defense', input: 'CATCH',
    keys: [
      P(),
      P({ hips: { p: [0, 0.04, -0.06], yaw: -20 }, chest: { pitch: 6 }, hand: { L: H(0.11, -0.25, -0.28, [1, 0.3, -0.4]) } }),
      P({ hips: { p: [0, 0.07, -0.07], yaw: -26 }, chest: { yaw: -6, pitch: 8 }, head: { tilt: 12 }, hand: { L: W(0.06, -0.46, 1.0, [1, 0, -0.5], -20), R: COVER_R } }),
      REC(0.55),
      P(),
    ],
  },
  {
    id: '28_KickCatch', name: 'Kick Catch', cat: 'defense', input: 'CATCH',
    keys: [
      P(),
      P({ hips: { p: [0.03, 0.0, -0.07], yaw: -10 }, chest: { yaw: 6 }, hand: { L: H(0.16, -0.12, -0.3, [1, 0.3, -0.6]) } }),
      P({ hips: { p: [0.03, 0.0, -0.08], yaw: 0 }, chest: { yaw: 16, pitch: 6 }, head: { tilt: 12 }, hand: { L: W(0.24, -0.2, 1.05, [1, 0.4, -0.3], -25), R: W(0.06, -0.42, 1.12, [-0.6, 0, -1]) } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '29_ParryJab', name: 'Parry Jab', cat: 'defense', input: 'PARRY',
    keys: [
      P(),
      P({ hand: { R: H(-0.05, -0.22, 0.02, [-0.7, 0.3, -1]) } }),
      P({ chest: { yaw: 6 }, head: { tilt: 10 }, hand: { R: H(0.08, -0.27, 0.0, [-1, 0, -0.5], 10) } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '30_ElbowBlock', name: 'Elbow Block', cat: 'defense', input: 'BLOCK',
    keys: [
      P(),
      P({ head: { tilt: 14 }, hand: { L: H(0.1, -0.13, 0.1, [0.4, -0.8, -0.6]) } }),
      P({ hips: { p: [0, 0.02, -0.07] }, chest: { roll: -6, pitch: 6 }, head: { tilt: 18 }, hand: { L: H(0.08, -0.06, 0.18, [0.3, -1, -0.2]), R: COVER_R } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '31_ClinchFrame', name: 'Clinch Frame', cat: 'defense', input: 'FRAME',
    keys: [
      P(),
      P({ hips: { p: [0, 0.03, -0.06] }, hand: { L: H(0.1, -0.3, -0.03, [0.4, 0, -1]), R: H(-0.1, -0.29, -0.03, [-0.4, 0, -1]) } }),
      P({ hips: { p: [0, 0.05, -0.07] }, chest: { pitch: 6 }, head: { tilt: 15 }, hand: { L: W(0.12, -0.5, 1.44, [0.3, 0, -1]), R: W(-0.1, -0.46, 1.36, [-0.3, 0, -1]) } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '32_LongGuard', name: 'Long Guard', cat: 'defense', input: 'FRAME',
    keys: [
      P(),
      P({ hand: { L: H(0.1, -0.36, 0.0, [0.8, 0, -0.8]) } }),
      P({ hips: { p: [0, 0.04, -0.05], yaw: -20 }, chest: { yaw: -10 }, head: { tilt: 12 }, hand: { L: W(0.08, -0.72, 1.56, [1, 0, -0.6], -30), R: COVER_R } }),
      REC(0.5),
      P(),
    ],
  },
  // ---------------------------------------------------------------- EVASIONS
  {
    id: '33_SlipLeft', name: 'Slip Left', cat: 'evasion', input: 'SLIP_L',
    keys: [
      P(),
      P({ hips: { p: [0.03, 0.0, -0.07], roll: 2 }, chest: { roll: 8, yaw: -4, pitch: 5 } }),
      P({ hips: { p: [0.07, 0.0, -0.1], roll: 4 }, chest: { roll: 20, yaw: -8, pitch: 8 }, head: { tilt: 12 } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '34_SlipRight', name: 'Slip Right', cat: 'evasion', input: 'SLIP_R',
    keys: [
      P(),
      P({ hips: { p: [-0.03, 0.02, -0.07], roll: -2 }, chest: { roll: -8, yaw: 4, pitch: 5 } }),
      P({ hips: { p: [-0.07, 0.03, -0.1], roll: -4 }, chest: { roll: -20, yaw: 10, pitch: 8 }, head: { tilt: 12 } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '35_Duck', name: 'Duck', cat: 'evasion', input: 'DUCK',
    keys: [
      P(),
      P({ hips: { p: [0, 0.02, -0.12], pitch: 6 }, chest: { pitch: 14 }, head: { tilt: 4 } }),
      P({ hips: { p: [0, 0.04, -0.27], pitch: 12 }, chest: { pitch: 26 }, head: { tilt: -6 } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '36_LeanBack', name: 'Lean Back', cat: 'evasion', input: 'LEAN',
    keys: [
      P(),
      P({ hips: { p: [0, 0.06, -0.05], pitch: -4 }, chest: { pitch: -8 }, head: { tilt: 12 } }),
      P({ hips: { p: [0, 0.11, -0.06], pitch: -8 }, chest: { pitch: -24 }, head: { tilt: 22 }, foot: { L: F(0.12, -0.2, { yaw: -8, heel: 25 }) } }),
      REC(0.5),
      P(),
    ],
  },
  {
    id: '37_PivotLeft', name: 'Pivot Left', cat: 'evasion', input: 'PIVOT_L',
    keys: [
      P(),
      P({ hips: { p: [-0.02, 0.03, -0.06], yaw: -10 }, foot: { L: F(0.12, -0.2, { yaw: 0, heel: 22 }), R: F(-0.17, 0.2, { yaw: -30, heel: 20 }) } }),
      P(pivotAboutLead(55)),
      P(pivotAboutLead(25)),
      P(),
    ],
  },
  {
    id: '38_PivotRight', name: 'Pivot Right', cat: 'evasion', input: 'PIVOT_R',
    keys: [
      P(),
      P({ hips: { p: [0.01, 0.03, -0.06], yaw: -22 }, foot: { L: F(0.12, -0.2, { yaw: -18, heel: 22 }), R: F(-0.13, 0.24, { yaw: -45, heel: 20 }) } }),
      P(pivotAboutLead(-55)),
      P(pivotAboutLead(-25)),
      P(),
    ],
  },
  {
    id: '39_StepBack', name: 'Step Back', cat: 'evasion', input: 'STEP_BACK',
    keys: [
      P(),
      P({ hips: { p: [0, 0.1, -0.05] }, chest: { pitch: 2 }, foot: { R: F(-0.15, 0.38, { yaw: -38, heel: 20 }) } }),
      P({ hips: { p: [0, 0.27, -0.05] }, foot: { L: F(0.12, 0.05, { yaw: -8, heel: 15 }), R: F(-0.15, 0.48, { yaw: -38 }) } }),
      P({ hips: { p: [0, 0.14, -0.05] }, foot: { L: F(0.12, -0.08, { yaw: -8, heel: 15 }), R: F(-0.15, 0.36, { yaw: -38 }) } }),
      P(),
    ],
  },
  {
    id: '40_SideStep', name: 'Side Step', cat: 'evasion', input: 'PIVOT_L',
    keys: [
      P(),
      P({ hips: { p: [0.1, 0.03, -0.06], yaw: -12 }, foot: { L: F(0.3, -0.2, { yaw: 0, heel: 15 }) } }),
      P({ hips: { p: [0.3, 0.03, -0.05], yaw: -5 }, foot: { L: F(0.44, -0.18, { yaw: 5, heel: 15 }), R: F(0.15, 0.22, { yaw: -30 }) } }),
      P({ hips: { p: [0.15, 0.03, -0.05], yaw: -10 }, foot: { L: F(0.28, -0.19, { yaw: -2, heel: 15 }), R: F(0.0, 0.22, { yaw: -34 }) } }),
      P(),
    ],
  },
  {
    id: '41_PullCounter', name: 'Pull Counter', cat: 'evasion', input: 'LEAN',
    keys: [
      P(),
      P({ hips: { p: [0, 0.09, -0.05], yaw: -22, pitch: -4 }, chest: { yaw: -8, pitch: -14 }, head: { tilt: 16 }, foot: { L: F(0.12, -0.2, { yaw: -8, heel: 22 }) } }),
      P({ hips: { p: [0.03, -0.06, -0.08], yaw: 26 }, chest: { yaw: 20, pitch: 8 }, head: { tilt: 12 }, clav: { R: [8, 18] }, hand: { R: W(-0.01, -0.84, 1.49, [-1, 0.2, -0.4]), L: COVER_L }, foot: { R: F(-0.13, 0.21, { yaw: 8, heel: 38 }) } }),
      REC(0.55),
      P(),
    ],
  },
];

// Defensive answers the player can give (keyboard / touch / camera)
export const INPUTS = {
  BLOCK: { label: 'Block', hint: 'High guard / elbow block', move: '25_HighGuardBlock' },
  PARRY: { label: 'Parry', hint: 'Parry the straight punch', move: '29_ParryJab' },
  CHECK: { label: 'Check', hint: 'Lift the shin to check a low kick', move: '26_LowKickCheck' },
  CATCH: { label: 'Catch', hint: 'Catch the teep or body kick', move: '28_KickCatch' },
  FRAME: { label: 'Frame', hint: 'Frame / long guard against knees and clinch', move: '31_ClinchFrame' },
  SLIP_L: { label: 'Slip L', hint: 'Slip to your left', move: '33_SlipLeft' },
  SLIP_R: { label: 'Slip R', hint: 'Slip to your right', move: '34_SlipRight' },
  DUCK: { label: 'Duck', hint: 'Duck under (bob and weave)', move: '35_Duck' },
  LEAN: { label: 'Lean', hint: 'Lean back out of range', move: '36_LeanBack' },
  STEP_BACK: { label: 'Step back', hint: 'Step out of range', move: '39_StepBack' },
  PIVOT_L: { label: 'Pivot L', hint: 'Angle off to your left', move: '37_PivotLeft' },
  PIVOT_R: { label: 'Pivot R', hint: 'Angle off to your right', move: '38_PivotRight' },
};

// Counter numbers (the player's return fire)
export const COUNTERS = { 1: 'Jab', 2: 'Cross', 3: 'Hook', 4: 'Uppercut', 5: 'Elbow', 6: 'Teep', 7: 'Kick', 8: 'Knee' };
