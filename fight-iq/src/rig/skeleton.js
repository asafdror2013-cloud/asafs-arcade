// The 20-bone Mixamo-named skeleton everything is authored against (Blender axes, metres, T-pose,
// character faces -Y, ground at Z = 0). The Blender script builds exactly this rig when none exists,
// and the game builds the same skeleton in three.js, so a pose looks the same in both.

export const BONES = [
  // name,           head,                 tail,                 parent
  ['Hips',          [0, 0, 0.98],         [0, 0, 1.08],         null],
  ['Spine',         [0, 0, 1.08],         [0, 0, 1.2],          'Hips'],
  ['Spine1',        [0, 0, 1.2],          [0, 0, 1.32],         'Spine'],
  ['Spine2',        [0, 0, 1.32],         [0, 0, 1.45],         'Spine1'],
  ['Neck',          [0, 0, 1.45],         [0, 0, 1.56],         'Spine2'],
  ['Head',          [0, 0, 1.56],         [0, 0, 1.76],         'Neck'],
  ['LeftShoulder',  [0.03, 0, 1.42],      [0.17, 0, 1.43],      'Spine2'],
  ['LeftArm',       [0.17, 0, 1.43],      [0.45, 0, 1.43],      'LeftShoulder'],
  ['LeftForeArm',   [0.45, 0, 1.43],      [0.7, 0, 1.43],       'LeftArm'],
  ['LeftHand',      [0.7, 0, 1.43],       [0.8, 0, 1.43],       'LeftForeArm'],
  ['RightShoulder', [-0.03, 0, 1.42],     [-0.17, 0, 1.43],     'Spine2'],
  ['RightArm',      [-0.17, 0, 1.43],     [-0.45, 0, 1.43],     'RightShoulder'],
  ['RightForeArm',  [-0.45, 0, 1.43],     [-0.7, 0, 1.43],      'RightArm'],
  ['RightHand',     [-0.7, 0, 1.43],      [-0.8, 0, 1.43],      'RightForeArm'],
  ['LeftUpLeg',     [0.09, 0, 0.95],      [0.09, 0, 0.52],      'Hips'],
  ['LeftLeg',       [0.09, 0, 0.52],      [0.09, 0, 0.09],      'LeftUpLeg'],
  ['LeftFoot',      [0.09, 0, 0.09],      [0.09, -0.14, 0.02],  'LeftLeg'],
  ['RightUpLeg',    [-0.09, 0, 0.95],     [-0.09, 0, 0.52],     'Hips'],
  ['RightLeg',      [-0.09, 0, 0.52],     [-0.09, 0, 0.09],     'RightUpLeg'],
  ['RightFoot',     [-0.09, 0, 0.09],     [-0.09, -0.14, 0.02], 'RightLeg'],
];

export const BONE_NAMES = BONES.map((b) => b[0]);
export const REST = Object.fromEntries(BONES.map(([n, h, t, p]) => [n, { head: h, tail: t, parent: p }]));
export const ANKLE_Z = 0.09; // rest height of the ankle (LeftFoot head) above the floor
export const LEG_LEN = 0.86; // hip joint to ankle
