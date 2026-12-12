// Small, dependency-free 3D math used by the pose solver (Node build + browser).
// Coordinates follow Blender: X = character's left, Y = back (+) / forward (-), Z = up.
// Quaternions are [x, y, z, w]. Euler angles use Blender's 'XYZ' order: R = Rz * Ry * Rx.

export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;

export const v = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  // component of a perpendicular to unit vector n
  perp: (a, n) => { const d = a[0] * n[0] + a[1] * n[1] + a[2] * n[2]; return [a[0] - n[0] * d, a[1] - n[1] * d, a[2] - n[2] * d]; },
};

export const q = {
  id: () => [0, 0, 0, 1],
  axis: (ax, deg) => { const h = deg * D2R / 2, s = Math.sin(h); const n = v.norm(ax); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(h)]; },
  x: (deg) => q.axis([1, 0, 0], deg),
  y: (deg) => q.axis([0, 1, 0], deg),
  z: (deg) => q.axis([0, 0, 1], deg),
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  conj: (a) => [-a[0], -a[1], -a[2], a[3]],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1; return [a[0] / l, a[1] / l, a[2] / l, a[3] / l]; },
  rot: (a, p) => { // rotate vector p by quaternion a
    const [x, y, z, w] = a;
    const ix = w * p[0] + y * p[2] - z * p[1], iy = w * p[1] + z * p[0] - x * p[2];
    const iz = w * p[2] + x * p[1] - y * p[0], iw = -x * p[0] - y * p[1] - z * p[2];
    return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
  },
  slerp: (a, b, t) => {
    let [bx, by, bz, bw] = b;
    let c = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
    if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    if (c > 0.9995) return q.norm([a[0] + (bx - a[0]) * t, a[1] + (by - a[1]) * t, a[2] + (bz - a[2]) * t, a[3] + (bw - a[3]) * t]);
    const th = Math.acos(c), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return [a[0] * wa + bx * wb, a[1] * wa + by * wb, a[2] * wa + bz * wb, a[3] * wa + bw * wb];
  },
  // rotation matrix (row-major 3x3 array of rows) -> quaternion
  fromMat: (m) => {
    const t = m[0][0] + m[1][1] + m[2][2];
    let x, y, z, w;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (m[2][1] - m[1][2]) / s; y = (m[0][2] - m[2][0]) / s; z = (m[1][0] - m[0][1]) / s; }
    else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; w = (m[2][1] - m[1][2]) / s; x = s / 4; y = (m[0][1] + m[1][0]) / s; z = (m[0][2] + m[2][0]) / s; }
    else if (m[1][1] > m[2][2]) { const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; w = (m[0][2] - m[2][0]) / s; x = (m[0][1] + m[1][0]) / s; y = s / 4; z = (m[1][2] + m[2][1]) / s; }
    else { const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; w = (m[1][0] - m[0][1]) / s; x = (m[0][2] + m[2][0]) / s; y = (m[1][2] + m[2][1]) / s; z = s / 4; }
    return q.norm([x, y, z, w]);
  },
  toMat: (a) => {
    const [x, y, z, w] = a;
    return [
      [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ];
  },
  // Blender Euler 'XYZ' (degrees): X applied first, then Y, then Z  ->  q = qz * qy * qx
  fromEuler: (e) => q.mul(q.z(e[2]), q.mul(q.y(e[1]), q.x(e[0]))),
  // quaternion -> Blender Euler 'XYZ' (degrees), picking the solution closest to `compat`
  toEuler: (a, compat) => {
    const m = q.toMat(a);
    const sy = Math.max(-1, Math.min(1, -m[2][0]));
    let s1, s2;
    if (Math.abs(sy) < 0.99999) {
      const y = Math.asin(sy);
      s1 = [Math.atan2(m[2][1], m[2][2]), y, Math.atan2(m[1][0], m[0][0])];
      s2 = [s1[0] + Math.PI, Math.PI - y, s1[2] + Math.PI];
    } else { // gimbal lock
      const y = sy > 0 ? Math.PI / 2 : -Math.PI / 2;
      const x = Math.atan2(-m[1][2], m[1][1]);
      s1 = [x, y, 0]; s2 = s1;
    }
    const c = compat ? compat.map((d) => d * D2R) : [0, 0, 0];
    const wrap = (ang, ref) => ang + Math.round((ref - ang) / (2 * Math.PI)) * 2 * Math.PI;
    const fit = (s) => s.map((ang, i) => wrap(ang, c[i]));
    const f1 = fit(s1), f2 = fit(s2);
    const d1 = f1.reduce((acc, ang, i) => acc + Math.abs(ang - c[i]), 0);
    const d2 = f2.reduce((acc, ang, i) => acc + Math.abs(ang - c[i]), 0);
    return (d2 < d1 ? f2 : f1).map((r) => r * R2D);
  },
  // power of a rotation (fraction t of the way from identity)
  pow: (a, t) => q.slerp([0, 0, 0, 1], a, t),
};

// Build the rotation that takes the frame (d0, h0) onto (d, h). d is a bone direction, h a perpendicular
// reference axis (the hinge axis for elbows and knees). Both pairs are orthonormalised first.
export function frameMap(d0, h0, d, h) {
  const a1 = v.norm(d0), a2 = v.norm(v.perp(h0, a1)), a3 = v.cross(a1, a2);
  const b1 = v.norm(d), b2 = v.norm(v.perp(h, b1)), b3 = v.cross(b1, b2);
  // G = B * A^T  (columns are the frame axes)
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r][c] = b1[r] * a1[c] + b2[r] * a2[c] + b3[r] * a3[c];
  return q.fromMat(m);
}
