// Effects: particles (instanced glow boxes + lit chunks), flashes, rings, trails, afterimages,
// floating text and screen grading. Everything runs on real time so it keeps moving through hitstop.
import * as THREE from 'three';
import { G, lin, flashLight } from './gfx.js';
import { V3, UP, rand, clamp } from './math.js';
import { Palette } from './data.js';

export const Settings = { shake: 1, flashes: 1, numbers: true, hints: true };

const GLOW_MAX = 1800, CHUNK_MAX = 320;
let glow, chunk, glowGeo, now = 0;
const P = { glow: null, chunk: null };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(0, 0, 1), _e = new THREE.Euler();

function pool(max) {
  return {
    n: 0, max,
    pos: new Float32Array(max * 3), vel: new Float32Array(max * 3), size: new Float32Array(max * 3),
    col: new Float32Array(max * 3), life: new Float32Array(max), age: new Float32Array(max),
    grav: new Float32Array(max), drag: new Float32Array(max), mode: new Uint8Array(max),
    rot: new Float32Array(max * 3), spin: new Float32Array(max * 3), quat: new Float32Array(max * 4), fade: new Uint8Array(max),
  };
}

export function initFx() {
  glowGeo = new THREE.BoxGeometry(1, 1, 1);
  const gm = new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: true });
  glow = new THREE.InstancedMesh(glowGeo, gm, GLOW_MAX);
  glow.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(GLOW_MAX * 3), 3);
  glow.frustumCulled = false;
  glow.count = 0;
  glow.renderOrder = 5;
  G.scene.add(glow);
  const cm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.05 });
  chunk = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.6, 0), cm, CHUNK_MAX);
  chunk.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CHUNK_MAX * 3), 3);
  chunk.frustumCulled = false;
  chunk.count = 0;
  chunk.castShadow = true;
  G.scene.add(chunk);
  P.glow = pool(GLOW_MAX);
  P.chunk = pool(CHUNK_MAX);
  initSprites();
  initRings();
}

// mode: 0 = stretch along velocity, 1 = tumble, 2 = fixed orientation (quat)
function emit(pl, o) {
  if (pl.n >= pl.max) return -1;
  const i = pl.n++;
  pl.pos[i * 3] = o.pos.x; pl.pos[i * 3 + 1] = o.pos.y; pl.pos[i * 3 + 2] = o.pos.z;
  const v = o.vel || UP.mul(0);
  pl.vel[i * 3] = v.x; pl.vel[i * 3 + 1] = v.y; pl.vel[i * 3 + 2] = v.z;
  const s = o.size;
  pl.size[i * 3] = s[0]; pl.size[i * 3 + 1] = s[1]; pl.size[i * 3 + 2] = s[2];
  pl.col[i * 3] = o.color[0]; pl.col[i * 3 + 1] = o.color[1]; pl.col[i * 3 + 2] = o.color[2];
  pl.life[i] = o.life; pl.age[i] = 0; pl.grav[i] = o.gravity || 0; pl.drag[i] = o.drag || 0;
  pl.mode[i] = o.mode || 0; pl.fade[i] = o.fade == null ? 1 : o.fade;
  pl.rot[i * 3] = rand(0, 6); pl.rot[i * 3 + 1] = rand(0, 6); pl.rot[i * 3 + 2] = rand(0, 6);
  const sp = o.spin || 0;
  pl.spin[i * 3] = rand(-sp, sp); pl.spin[i * 3 + 1] = rand(-sp, sp); pl.spin[i * 3 + 2] = rand(-sp, sp);
  if (o.quat) { pl.quat[i * 4] = o.quat.x; pl.quat[i * 4 + 1] = o.quat.y; pl.quat[i * 4 + 2] = o.quat.z; pl.quat[i * 4 + 3] = o.quat.w; }
  return i;
}
function kill(pl, i) {
  const j = --pl.n;
  if (i === j) return;
  for (const k of ['pos', 'vel', 'size', 'col', 'rot', 'spin']) { const a = pl[k]; a[i * 3] = a[j * 3]; a[i * 3 + 1] = a[j * 3 + 1]; a[i * 3 + 2] = a[j * 3 + 2]; }
  for (const k of ['life', 'age', 'grav', 'drag', 'mode', 'fade']) pl[k][i] = pl[k][j];
  for (let c = 0; c < 4; c++) pl.quat[i * 4 + c] = pl.quat[j * 4 + c];
}
function stepPool(pl, mesh, dt, floorBounce) {
  for (let i = pl.n - 1; i >= 0; i--) {
    pl.age[i] += dt;
    if (pl.age[i] >= pl.life[i]) { kill(pl, i); continue; }
    const d = Math.exp(-pl.drag[i] * dt);
    pl.vel[i * 3] *= d; pl.vel[i * 3 + 2] *= d;
    pl.vel[i * 3 + 1] = pl.vel[i * 3 + 1] * d - pl.grav[i] * dt;
    pl.pos[i * 3] += pl.vel[i * 3] * dt; pl.pos[i * 3 + 1] += pl.vel[i * 3 + 1] * dt; pl.pos[i * 3 + 2] += pl.vel[i * 3 + 2] * dt;
    if (floorBounce && pl.pos[i * 3 + 1] < 0.3 && Math.hypot(pl.pos[i * 3], pl.pos[i * 3 + 2]) < 60) {
      pl.pos[i * 3 + 1] = 0.3;
      if (pl.vel[i * 3 + 1] < 0) pl.vel[i * 3 + 1] *= -0.35;
      pl.vel[i * 3] *= 0.7; pl.vel[i * 3 + 2] *= 0.7;
      pl.spin[i * 3] *= 0.8; pl.spin[i * 3 + 2] *= 0.8;
    }
    for (let c = 0; c < 3; c++) pl.rot[i * 3 + c] += pl.spin[i * 3 + c] * dt;
  }
  for (let i = 0; i < pl.n; i++) {
    const u = pl.age[i] / pl.life[i];
    const k = pl.fade[i] ? 1 - u : 1;
    _p.set(pl.pos[i * 3], pl.pos[i * 3 + 1], pl.pos[i * 3 + 2]);
    const m = pl.mode[i];
    if (m === 0) {
      _a.set(pl.vel[i * 3], pl.vel[i * 3 + 1], pl.vel[i * 3 + 2]);
      const sp = _a.length();
      if (sp > 1e-3) _q.setFromUnitVectors(_b, _a.multiplyScalar(1 / sp)); else _q.identity();
      const stretch = clamp(sp / 30, 0.3, 1.6);
      _s.set(pl.size[i * 3] * k, pl.size[i * 3 + 1] * k, pl.size[i * 3 + 2] * stretch * (0.4 + 0.6 * k));
    } else if (m === 1) {
      _q.setFromEuler(_e.set(pl.rot[i * 3], pl.rot[i * 3 + 1], pl.rot[i * 3 + 2]));
      const sk = pl.fade[i] ? Math.min(1, (1 - u) * 3) : 1;
      _s.set(pl.size[i * 3] * sk, pl.size[i * 3 + 1] * sk, pl.size[i * 3 + 2] * sk);
    } else {
      _q.set(pl.quat[i * 4], pl.quat[i * 4 + 1], pl.quat[i * 4 + 2], pl.quat[i * 4 + 3]);
      _s.set(pl.size[i * 3] * (pl.fade[i] === 2 ? 1 : k), pl.size[i * 3 + 1], pl.size[i * 3 + 2]);
    }
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(i, _m);
    const ck = mesh === glow ? (pl.fade[i] === 2 ? 1 - u : k) : 1;
    _c.setRGB(pl.col[i * 3] * ck, pl.col[i * 3 + 1] * ck, pl.col[i * 3 + 2] * ck);
    mesh.setColorAt(i, _c);
  }
  mesh.count = pl.n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

const hdr = (c, k = 2.2) => lin(c, k);
const randDir = () => new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).unit;

export function sparks(pos, dir, color, count, speed = 1) {
  const c = hdr(color, 3);
  const n = Math.min(count, 60);
  for (let i = 0; i < n; i++) {
    const d = dir.add(randDir().mul(0.9)).unit;
    const sp = rand(14, 38) * speed;
    emit(P.glow, { pos, vel: d.mul(sp), size: [0.12, 0.12, rand(0.6, 1.4)], color: Math.random() < 0.3 ? [3, 3, 3] : c, life: rand(0.18, 0.42), gravity: 40, drag: 3 });
  }
}
export function dust(pos, count, color, size = 1) {
  const col = color || { r: 0.5, g: 0.46, b: 0.56 };
  for (let i = 0; i < Math.min(count, 30); i++) {
    const a = rand(0, Math.PI * 2);
    const v = new V3(Math.cos(a) * rand(6, 14), rand(1, 5), Math.sin(a) * rand(6, 14)).mul(size);
    const s = rand(0.5, 1.1) * size;
    emit(P.chunk, { pos: pos.add(new V3(rand(-0.5, 0.5), 0.2, rand(-0.5, 0.5))), vel: v, size: [s, s * 0.7, s], color: lin(col), life: rand(0.35, 0.7), gravity: -2, drag: 5, mode: 1, spin: 4 });
  }
}
export function debris(pos, colors, count, size = 1, speed = 30, glowing) {
  for (let i = 0; i < Math.min(count, 40); i++) {
    const col = colors[i % colors.length];
    const d = new V3(rand(-1, 1), rand(0.3, 1.3), rand(-1, 1)).unit;
    const s = rand(0.35, 1) * size;
    const o = { pos: pos.add(randDir().mul(0.6 * size)), vel: d.mul(rand(0.35, 1) * speed), size: [s, s * rand(0.7, 1.6), s], life: rand(0.9, 1.6), gravity: 70, drag: 0.5, mode: 1, spin: 12 };
    if (glowing) emit(P.glow, Object.assign(o, { color: hdr(col, 2.4), fade: 1 }));
    else emit(P.chunk, Object.assign(o, { color: lin(col), fade: 1 }));
  }
}
// A one-off trail of glowing particles along a ray (bolts, lightning, beams).
export function beam(a, b, color, width, life, jag = 0) {
  const d = b.sub(a), len = d.mag;
  if (len < 0.01) return;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(d.x / len, d.y / len, d.z / len));
  emit(P.glow, { pos: a.add(b).mul(0.5), size: [width, width, len], color: hdr(color, 3), life, mode: 2, quat: q, fade: 2 });
}
export function lightning(from, tos, color = { r: 0.75, g: 0.55, b: 1 }) {
  for (const to of tos) {
    let prev = from;
    const n = 7;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      let p = from.lerp(to, u);
      if (i < n) p = p.add(new V3(rand(-1.4, 1.4), rand(-1, 1), rand(-1.4, 1.4)));
      beam(prev, p, Math.random() < 0.5 ? color : { r: 1, g: 1, b: 1 }, 0.28, 0.22);
      prev = p;
    }
    flash(to.add(UP.mul(1)), color, 5, 0.18);
    sparks(to.add(UP), UP, color, 10, 0.8);
  }
}
export function fire(pos, radius, count, color) {
  const c = color || { r: 1, g: 0.45, b: 0.12 };
  for (let i = 0; i < count; i++) {
    const p = pos.add(new V3(rand(-radius, radius), rand(0, 0.6), rand(-radius, radius)));
    emit(P.glow, { pos: p, vel: new V3(rand(-1, 1), rand(4, 9), rand(-1, 1)), size: [0.35, 0.35, 0.35], color: hdr(Math.random() < 0.3 ? { r: 1, g: 0.85, b: 0.4 } : c, 2.6), life: rand(0.25, 0.55), gravity: -4, drag: 1.5, mode: 1, spin: 6 });
  }
}
export function mist(pos, radius, count, color) {
  for (let i = 0; i < count; i++) {
    const p = pos.add(new V3(rand(-radius, radius), rand(0, 1), rand(-radius, radius)));
    emit(P.glow, { pos: p, vel: new V3(rand(-0.6, 0.6), rand(-0.5, 0.8), rand(-0.6, 0.6)), size: [0.5, 0.5, 0.5], color: hdr(color, 0.9), life: rand(0.5, 0.9), drag: 1, mode: 1, spin: 2 });
  }
}
export function glowBit(pos, vel, color, size, life, gravity = 0) {
  emit(P.glow, { pos, vel, size: [size, size, size], color: hdr(color, 2.6), life, gravity, drag: 2, mode: 1, spin: 5 });
}

// ---------------------------------------------------------------- sprites (flashes) and rings
let spriteTex, sprites = [], rings = [], ringGeo, crackMat;
function initSprites() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.65)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  spriteTex = new THREE.CanvasTexture(cv);
  for (let i = 0; i < 24; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: spriteTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.visible = false;
    s.renderOrder = 6;
    G.scene.add(s);
    sprites.push({ s, until: 0, start: 0, size: 1, col: [1, 1, 1] });
  }
}
export function flash(pos, color, size, duration) {
  let best = sprites[0];
  for (const f of sprites) if (f.until < best.until) best = f;
  best.s.position.set(pos.x, pos.y, pos.z);
  best.col = hdr(color, 1.05);
  best.size = size;
  best.start = now;
  best.until = now + duration;
  best.s.visible = true;
  if (size >= 3) flashLight(pos, color, size * 2.4, size * 2.2 + 5, duration * 1.6, now);
}
function initRings() {
  ringGeo = new THREE.RingGeometry(0.86, 1, 64, 1);
  ringGeo.rotateX(-Math.PI / 2);
  crackMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false });
}
export function shockwave(pos, radius, color, duration, cracks = 0) {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...hdr(color, 2.4)), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const m = new THREE.Mesh(ringGeo, mat);
  m.position.set(pos.x, Math.max(pos.y, 0.25), pos.z);
  m.renderOrder = 4;
  G.scene.add(m);
  const crackList = [];
  for (let i = 0; i < cracks; i++) {
    const a = (i / cracks) * Math.PI * 2 + rand(-0.3, 0.3);
    const len = radius * rand(0.45, 0.8);
    const c = new THREE.Mesh(glowGeo, crackMat);
    c.scale.set(rand(0.12, 0.25), 0.04, len);
    c.position.set(pos.x + Math.sin(a) * len * 0.5, 0.21, pos.z + Math.cos(a) * len * 0.5);
    c.rotation.y = a;
    G.scene.add(c);
    crackList.push(c);
  }
  rings.push({ m, mat, start: now, dur: duration, radius, cracks: crackList, crackUntil: now + 1.4 });
}
export function cutLine(pos, across, color, length, duration) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(across.x, across.y, across.z).normalize());
  emit(P.glow, { pos, size: [0.22, 0.22, length], color: hdr(color, 3.4), life: duration, mode: 2, quat: q, fade: 1 });
  emit(P.glow, { pos, size: [0.08, 0.08, length * 1.15], color: [4, 4, 4], life: duration * 0.7, mode: 2, quat: q, fade: 1 });
}

// ---------------------------------------------------------------- afterimages
const ghosts = [];
export function afterimage(rigMesh, color, duration) {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...hdr(color, 1.2)), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.55 });
  const grp = rigMesh.ghost(mat);
  ghosts.push({ grp, mat, start: now, dur: duration });
}

// ---------------------------------------------------------------- weapon trail ribbon
export class Trail {
  constructor(max = 24) {
    this.max = max;
    this.samples = [];
    this.geo = new THREE.BufferGeometry();
    this.posArr = new Float32Array(max * 2 * 3);
    this.colArr = new Float32Array(max * 2 * 3);
    const idx = [];
    for (let i = 0; i < max - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colArr, 3));
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    G.scene.add(this.mesh);
    this.enabled = false;
    this.color = [1, 1, 1];
    this.life = 0.13;
  }
  push(base, tip, t) {
    if (this.enabled) {
      this.samples.unshift({ b: base, t: tip, time: t });
      if (this.samples.length > this.max) this.samples.pop();
    }
    while (this.samples.length && t - this.samples[this.samples.length - 1].time > this.life) this.samples.pop();
    const n = this.samples.length;
    for (let i = 0; i < this.max; i++) {
      const s = this.samples[Math.min(i, n - 1)];
      const o = i * 6;
      if (!s) { this.posArr.fill(0, o, o + 6); this.colArr.fill(0, o, o + 6); continue; }
      const k = i < n ? clamp(1 - (t - s.time) / this.life, 0, 1) : 0;
      const w = 0.35 + 0.65 * k;
      // tighten the ribbon toward the tip as it fades (width scale)
      const bx = s.t.x + (s.b.x - s.t.x) * w, by = s.t.y + (s.b.y - s.t.y) * w, bz = s.t.z + (s.b.z - s.t.z) * w;
      this.posArr[o] = bx; this.posArr[o + 1] = by; this.posArr[o + 2] = bz;
      this.posArr[o + 3] = s.t.x; this.posArr[o + 4] = s.t.y; this.posArr[o + 5] = s.t.z;
      // newest samples are white-hot, older ones fade through the glow color (like a Roblox Trail)
      const white = Math.max(0, k * 2 - 1);
      const r = (this.color[0] * 0.55 * (1 - white) + 1.1 * white) * k, g2 = (this.color[1] * 0.55 * (1 - white) + 1.1 * white) * k, b2 = (this.color[2] * 0.55 * (1 - white) + 1.1 * white) * k;
      this.colArr[o] = r * 0.25; this.colArr[o + 1] = g2 * 0.25; this.colArr[o + 2] = b2 * 0.25;
      this.colArr[o + 3] = r; this.colArr[o + 4] = g2; this.colArr[o + 5] = b2;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- screen-space layers
export const Screen = { flashAmt: 0, flashColor: [1, 1, 1], flashDecay: 0, vigAmt: 0, vigColor: [1, 0, 0], vigDecay: 0, gradeUntil: 0, gradeStart: 0, grade: [0, 0, 0] };
export function screenFlash(color, startTransparency, duration) {
  const a = (1 - startTransparency) * Settings.flashes;
  if (a <= 0.01) return;
  Screen.flashAmt = Math.max(Screen.flashAmt, a);
  Screen.flashColor = lin(color);
  Screen.flashDecay = a / duration;
}
export function vignette(color, strength, duration) {
  Screen.vigAmt = Math.max(Screen.vigAmt, strength * Math.max(Settings.flashes, 0.4));
  Screen.vigColor = lin(color);
  Screen.vigDecay = Screen.vigAmt / duration;
}
export function grade(saturation, contrast, brightness, duration) {
  Screen.grade = [saturation, contrast, brightness];
  Screen.gradeStart = now;
  Screen.gradeUntil = now + duration;
}

// floating numbers / callouts are DOM (set by ui.js)
export const Text = { number: null, callout: null };
export function number(pos, text, color, big) { if (Settings.numbers && Text.number) Text.number(pos, text, color, big); }
export function callout(pos, text, color) { if (Text.callout) Text.callout(pos, text, color); }

export function oreFly(from, getTarget, color, count, onArrive) {
  for (let i = 0; i < count; i++) {
    flyers.push({ p: from.add(new V3(rand(-1, 1), rand(0.5, 2), rand(-1, 1))), v: new V3(rand(-12, 12), rand(10, 20), rand(-12, 12)), t: 0, delay: i * 0.05, getTarget, color, onArrive: i === count - 1 ? onArrive : null });
  }
}
const flyers = [];

export function updateFx(dt, t) {
  now = t;
  stepPool(P.glow, glow, dt, false);
  stepPool(P.chunk, chunk, dt, true);
  for (const f of sprites) {
    if (!f.s.visible) continue;
    if (now >= f.until) { f.s.visible = false; continue; }
    const u = (now - f.start) / (f.until - f.start);
    const k = 1 - u;
    f.s.scale.setScalar(f.size * 0.5 * (0.75 + 0.5 * Math.sqrt(u)));
    f.s.material.color.setRGB(f.col[0] * k, f.col[1] * k, f.col[2] * k);
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    const u = (now - r.start) / r.dur;
    if (u < 1) {
      const e = 1 - Math.pow(1 - u, 3);
      r.m.scale.setScalar(Math.max(0.01, r.radius * e));
      r.mat.opacity = 1 - u;
    } else if (r.m.parent) { G.scene.remove(r.m); r.mat.dispose(); }
    if (now > r.crackUntil || u >= 1 && !r.cracks.length) {
      for (const c of r.cracks) G.scene.remove(c);
      r.cracks = [];
      if (!r.m.parent) rings.splice(i, 1);
    }
  }
  for (let i = ghosts.length - 1; i >= 0; i--) {
    const g = ghosts[i];
    const u = (now - g.start) / g.dur;
    if (u >= 1) { G.scene.remove(g.grp); g.mat.dispose(); ghosts.splice(i, 1); continue; }
    g.mat.opacity = 0.55 * (1 - u);
  }
  for (let i = flyers.length - 1; i >= 0; i--) {
    const f = flyers[i];
    if (f.delay > 0) { f.delay -= dt; continue; }
    f.t += dt;
    const target = f.getTarget();
    if (!target) { flyers.splice(i, 1); continue; }
    const to = target.sub(f.p);
    const pull = clamp(f.t * 3, 0, 1);
    f.v = f.v.mul(Math.exp(-3 * dt)).add(to.unit.mul(90 * pull * dt));
    if (pull > 0.6) f.v = f.v.lerp(to.unit.mul(Math.max(30, f.v.mag)), 0.2);
    f.p = f.p.add(f.v.mul(dt));
    emit(P.glow, { pos: f.p, size: [0.32, 0.32, 0.32], color: hdr(f.color, 3), life: 0.08, mode: 1 });
    if (to.mag < 1.4 || f.t > 1.5) {
      flyers.splice(i, 1);
      if (f.onArrive) f.onArrive();
    }
  }
  // screen grade
  Screen.flashAmt = Math.max(0, Screen.flashAmt - Screen.flashDecay * dt);
  Screen.vigAmt = Math.max(0, Screen.vigAmt - Screen.vigDecay * dt);
  const gu = G.grade.uniforms;
  gu.flashAmt.value = Screen.flashAmt;
  gu.flashColor.value.setRGB(...Screen.flashColor);
  gu.vigAmt.value = Screen.vigAmt;
  gu.vigColor.value.setRGB(...Screen.vigColor);
  let sat = 1.12, con = 1.14, bri = 0;
  if (now < Screen.gradeUntil) {
    const k = 1 - (now - Screen.gradeStart) / (Screen.gradeUntil - Screen.gradeStart);
    sat += Screen.grade[0] * k; con += Screen.grade[1] * k; bri += Screen.grade[2] * k;
  }
  gu.sat.value = sat; gu.contrast.value = con; gu.bright.value = bri;
}

export function clearFx() {
  P.glow.n = 0; P.chunk.n = 0;
  for (const g of ghosts) G.scene.remove(g.grp);
  ghosts.length = 0;
  flyers.length = 0;
}

export const GOLD = Palette.Gold, AETHER = Palette.Aether, DANGER = Palette.Danger, MOLTEN = Palette.Molten;
