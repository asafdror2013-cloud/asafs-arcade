// Roblox-style math (Vector3, CFrame) so the game logic ports 1:1 from the Luau version.
// CFrame: position + row-major 3x3 rotation, identical semantics to tools/preview/shim.luau.

export class V3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  add(b) { return new V3(this.x + b.x, this.y + b.y, this.z + b.z); }
  sub(b) { return new V3(this.x - b.x, this.y - b.y, this.z - b.z); }
  mul(s) { return new V3(this.x * s, this.y * s, this.z * s); }
  mulV(b) { return new V3(this.x * b.x, this.y * b.y, this.z * b.z); }
  div(s) { return new V3(this.x / s, this.y / s, this.z / s); }
  neg() { return new V3(-this.x, -this.y, -this.z); }
  dot(b) { return this.x * b.x + this.y * b.y + this.z * b.z; }
  cross(b) { return new V3(this.y * b.z - this.z * b.y, this.z * b.x - this.x * b.z, this.x * b.y - this.y * b.x); }
  get mag() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); }
  get unit() { const m = this.mag; return m > 0 ? new V3(this.x / m, this.y / m, this.z / m) : new V3(0, 0, 0); }
  lerp(b, t) { return new V3(this.x + (b.x - this.x) * t, this.y + (b.y - this.y) * t, this.z + (b.z - this.z) * t); }
  flat() { return new V3(this.x, 0, this.z); }
  clone() { return new V3(this.x, this.y, this.z); }
}
export const v3 = (x, y, z) => new V3(x, y, z);
export const ZERO = new V3(0, 0, 0);
export const UP = new V3(0, 1, 0);

const IDR = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function matmul(a, b) {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}
function rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
function rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
function rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }

function toQuat(r) {
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = r;
  const tr = m00 + m11 + m22;
  let w, x, y, z, s;
  if (tr > 0) { s = Math.sqrt(tr + 1) * 2; w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
  else { s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  return [w, x, y, z];
}
function fromQuat(w, x, y, z) {
  const n = Math.sqrt(w * w + x * x + y * y + z * z);
  w /= n; x /= n; y /= n; z /= n;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}

export class CF {
  constructor(px = 0, py = 0, pz = 0, r = IDR) { this.px = px; this.py = py; this.pz = pz; this.r = r; }
  static at(x, y, z) { return new CF(x, y, z, IDR); }
  static atV(v) { return new CF(v.x, v.y, v.z, IDR); }
  static angles(rx, ry, rz) { return new CF(0, 0, 0, matmul(matmul(rotX(rx), rotY(ry)), rotZ(rz))); }
  static yxz(rx, ry, rz) { return new CF(0, 0, 0, matmul(matmul(rotY(ry), rotX(rx)), rotZ(rz))); }
  static yaw(a) { return new CF(0, 0, 0, rotY(a)); }
  static fromMatrix(pos, vx, vy, vz) {
    vz = vz || vx.cross(vy).unit;
    return new CF(pos.x, pos.y, pos.z, [vx.x, vy.x, vz.x, vx.y, vy.y, vz.y, vx.z, vy.z, vz.z]);
  }
  static lookAt(at, target, up = UP) {
    const look = target.sub(at).unit;
    let right = look.cross(up);
    right = right.mag < 1e-6 ? new V3(1, 0, 0) : right.unit;
    const upv = right.cross(look).unit;
    return CF.fromMatrix(at, right, upv, look.neg());
  }
  get pos() { return new V3(this.px, this.py, this.pz); }
  get rot() { return new CF(0, 0, 0, this.r); }
  get look() { const r = this.r; return new V3(-r[2], -r[5], -r[8]); }
  get right() { const r = this.r; return new V3(r[0], r[3], r[6]); }
  get upv() { const r = this.r; return new V3(r[1], r[4], r[7]); }
  mul(b) {
    const r = this.r;
    return new CF(
      r[0] * b.px + r[1] * b.py + r[2] * b.pz + this.px,
      r[3] * b.px + r[4] * b.py + r[5] * b.pz + this.py,
      r[6] * b.px + r[7] * b.py + r[8] * b.pz + this.pz,
      matmul(r, b.r));
  }
  point(v) {
    const r = this.r;
    return new V3(r[0] * v.x + r[1] * v.y + r[2] * v.z + this.px, r[3] * v.x + r[4] * v.y + r[5] * v.z + this.py, r[6] * v.x + r[7] * v.y + r[8] * v.z + this.pz);
  }
  vec(v) {
    const r = this.r;
    return new V3(r[0] * v.x + r[1] * v.y + r[2] * v.z, r[3] * v.x + r[4] * v.y + r[5] * v.z, r[6] * v.x + r[7] * v.y + r[8] * v.z);
  }
  // rotation^-1 * v
  vecToObj(v) {
    const r = this.r;
    return new V3(r[0] * v.x + r[3] * v.y + r[6] * v.z, r[1] * v.x + r[4] * v.y + r[7] * v.z, r[2] * v.x + r[5] * v.y + r[8] * v.z);
  }
  pointToObj(v) { return this.vecToObj(new V3(v.x - this.px, v.y - this.py, v.z - this.pz)); }
  inv() {
    const r = this.r;
    const t = [r[0], r[3], r[6], r[1], r[4], r[7], r[2], r[5], r[8]];
    const { px, py, pz } = this;
    return new CF(-(t[0] * px + t[1] * py + t[2] * pz), -(t[3] * px + t[4] * py + t[5] * pz), -(t[6] * px + t[7] * py + t[8] * pz), t);
  }
  addPos(v) { return new CF(this.px + v.x, this.py + v.y, this.pz + v.z, this.r); }
  lerp(b, t) {
    let [aw, ax, ay, az] = toQuat(this.r);
    let [bw, bx, by, bz] = toQuat(b.r);
    let dot = aw * bw + ax * bx + ay * by + az * bz;
    if (dot < 0) { bw = -bw; bx = -bx; by = -by; bz = -bz; dot = -dot; }
    let w, x, y, z;
    if (dot > 0.9995) { w = aw + (bw - aw) * t; x = ax + (bx - ax) * t; y = ay + (by - ay) * t; z = az + (bz - az) * t; }
    else {
      const th = Math.acos(dot), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
      w = aw * wa + bw * wb; x = ax * wa + bx * wb; y = ay * wa + by * wb; z = az * wa + bz * wb;
    }
    return new CF(this.px + (b.px - this.px) * t, this.py + (b.py - this.py) * t, this.pz + (b.pz - this.pz) * t, fromQuat(w, x, y, z));
  }
  isIdentity() {
    const r = this.r;
    return this.px === 0 && this.py === 0 && this.pz === 0 && r[0] === 1 && r[4] === 1 && r[8] === 1 && r[1] === 0 && r[2] === 0 && r[3] === 0 && r[5] === 0 && r[6] === 0 && r[7] === 0;
  }
  // write into a THREE.Matrix4 (column-major elements)
  toMat4(m) {
    const r = this.r, e = m.elements;
    e[0] = r[0]; e[1] = r[3]; e[2] = r[6]; e[3] = 0;
    e[4] = r[1]; e[5] = r[4]; e[6] = r[7]; e[7] = 0;
    e[8] = r[2]; e[9] = r[5]; e[10] = r[8]; e[11] = 0;
    e[12] = this.px; e[13] = this.py; e[14] = this.pz; e[15] = 1;
    return m;
  }
}
export const IDENTITY = new CF();

// ---------------------------------------------------------------- MathUtil port
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;
export function angleDiff(a, b) { return ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI; }
export function damp(cur, target, sharp, dt) { return cur + (target - cur) * (1 - Math.exp(-sharp * dt)); }
export function dampV(cur, target, sharp, dt) { return cur.lerp(target, 1 - Math.exp(-sharp * dt)); }
export function dampAngle(cur, target, sharp, dt) { return cur + angleDiff(cur, target) * (1 - Math.exp(-sharp * dt)); }
export function yawFromDir(d) { return Math.atan2(-d.x, -d.z); }
export function dirFromYaw(y) { return new V3(-Math.sin(y), 0, -Math.cos(y)); }
export function flatUnit(v, fallback) {
  const m = Math.sqrt(v.x * v.x + v.z * v.z);
  if (m < 1e-4) return fallback || new V3(0, 0, -1);
  return new V3(v.x / m, 0, v.z / m);
}
export function flatDist(a, b) { const dx = a.x - b.x, dz = a.z - b.z; return Math.sqrt(dx * dx + dz * dz); }
export function rotateAround(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return v.mul(c).add(k.cross(v).mul(s)).add(k.mul(k.dot(v) * (1 - c)));
}
// critically damped spring for numbers
export function spring(x, v, target, omega, dt) {
  const f = 1 + 2 * dt * omega, oo = omega * omega, hoo = dt * oo, hhoo = dt * hoo, det = 1 / (f + hhoo);
  return [(x * f + v * dt + target * hhoo) * det, (v + (target - x) * hoo) * det];
}
export function springV(x, v, target, omega, dt) {
  const f = 1 + 2 * dt * omega, oo = omega * omega, hoo = dt * oo, hhoo = dt * hoo, det = 1 / (f + hhoo);
  return [x.mul(f).add(v.mul(dt)).add(target.mul(hhoo)).mul(det), v.add(target.sub(x).mul(hoo)).mul(det)];
}

export const Ease = {
  linear: t => t,
  inQuad: t => t * t,
  outQuad: t => 1 - (1 - t) * (1 - t),
  inOut: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: t => t * t * t,
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuart: t => 1 - Math.pow(1 - t, 4),
  inQuart: t => Math.pow(t, 4),
  outExpo: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: t => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outBack: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  step: t => (t >= 1 ? 1 : 0),
};

// smooth 1D value noise in -1..1 (camera shake)
function hash(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
export function noise1(t, seed) {
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return (lerp(hash(i + seed * 57.3), hash(i + 1 + seed * 57.3), u) * 2 - 1);
}

export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// Decode the exported JSON ({$v}, {$c}, {$m} tags).
export function decode(o) {
  if (Array.isArray(o)) return o.map(decode);
  if (o && typeof o === 'object') {
    if (o.$v) return new V3(o.$v[0], o.$v[1], o.$v[2]);
    if (o.$c) return { r: o.$c[0], g: o.$c[1], b: o.$c[2], isColor: true };
    if (o.$m) { const m = o.$m; return new CF(m[0], m[1], m[2], m.slice(3, 12)); }
    const out = {};
    for (const k in o) out[k] = decode(o[k]);
    return out;
  }
  return o;
}
