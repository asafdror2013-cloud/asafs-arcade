// Rendering: renderer + bloom, lights, the arena, and rig meshes (rigid-skinned, 3 draw calls each).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { CF, V3, IDENTITY } from './math.js';
import { Arena, Rigs } from './data.js';

export const G = {}; // renderer, scene, camera, composer, ...

const tmpColor = new THREE.Color();
export function lin(c, k = 1) {
  tmpColor.setRGB(c.r, c.g, c.b, THREE.SRGBColorSpace);
  return [tmpColor.r * k, tmpColor.g * k, tmpColor.b * k];
}
export function color3(c, k = 1) { const l = lin(c, k); return new THREE.Color(l[0], l[1], l[2]); }

// ---------------------------------------------------------------- part geometry (Roblox shapes)
function tri(out, a, b, c) { out.push(a, b, c); }
function boxTris(w, h, d) {
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, z0 = -d / 2, z1 = d / 2;
  const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const quads = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
  const t = [];
  for (const q of quads) { tri(t, P[q[0]], P[q[1]], P[q[2]]); tri(t, P[q[0]], P[q[2]], P[q[3]]); }
  return t;
}
function wedgeTris(w, h, d) {
  // Roblox WedgePart: full bottom and back (+Z) faces, slope rising from the front-bottom edge.
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, z0 = -d / 2, z1 = d / 2;
  const A = [x0, y0, z0], B = [x1, y0, z0], C = [x0, y0, z1], D = [x1, y0, z1], E = [x0, y1, z1], F = [x1, y1, z1];
  const t = [];
  tri(t, A, B, D); tri(t, A, D, C); // bottom
  tri(t, C, D, F); tri(t, C, F, E); // back
  tri(t, A, E, F); tri(t, A, F, B); // slope
  tri(t, A, C, E); tri(t, B, F, D); // sides
  return t;
}
function cornerWedgeTris(w, h, d) {
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, z0 = -d / 2, z1 = d / 2;
  const A = [x0, y0, z0], B = [x1, y0, z0], C = [x0, y0, z1], D = [x1, y0, z1], T = [x1, y1, z0];
  const t = [];
  tri(t, A, B, D); tri(t, A, D, C); tri(t, A, T, B); tri(t, B, T, D); tri(t, A, C, T); tri(t, C, D, T);
  return t;
}
function cylTris(len, r, seg) {
  const t = [], x0 = -len / 2, x1 = len / 2;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const p0 = [Math.cos(a0) * r, Math.sin(a0) * r], p1 = [Math.cos(a1) * r, Math.sin(a1) * r];
    tri(t, [x0, p0[0], p0[1]], [x1, p0[0], p0[1]], [x1, p1[0], p1[1]]);
    tri(t, [x0, p0[0], p0[1]], [x1, p1[0], p1[1]], [x0, p1[0], p1[1]]);
    tri(t, [x1, 0, 0], [x1, p1[0], p1[1]], [x1, p0[0], p0[1]]);
    tri(t, [x0, 0, 0], [x0, p0[0], p0[1]], [x0, p1[0], p1[1]]);
  }
  return t;
}
function ballTris(r, seg) {
  const t = [], rings = Math.max(6, Math.floor(seg * 0.6));
  const pt = (i, j) => { const th = (i / rings) * Math.PI, ph = (j / seg) * Math.PI * 2; return [Math.sin(th) * Math.cos(ph) * r, Math.cos(th) * r, Math.sin(th) * Math.sin(ph) * r]; };
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
    if (i > 0) tri(t, a, b, d);
    if (i < rings - 1) tri(t, b, c, d);
  }
  return t;
}
const triCache = new Map();
export function shapeTris(shape, size, smooth) {
  const key = shape + size.x.toFixed(3) + ',' + size.y.toFixed(3) + ',' + size.z.toFixed(3);
  let t = triCache.get(key);
  if (t) return t;
  if (shape === 'Wedge') t = wedgeTris(size.x, size.y, size.z);
  else if (shape === 'CornerWedge') t = cornerWedgeTris(size.x, size.y, size.z);
  else if (shape === 'Cylinder') { const r = Math.min(size.y, size.z) / 2; t = cylTris(size.x, r, r > 20 ? 72 : r > 6 ? 40 : r > 2 ? 22 : 14); }
  else if (shape === 'Ball') t = ballTris(Math.min(size.x, size.y, size.z) / 2, 14);
  else t = boxTris(size.x, size.y, size.z);
  // make every triangle face outward (all shapes are convex and centered)
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i], b = t[i + 1], c = t[i + 2];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
    if (nx * cx + ny * cy + nz * cz < 0) { t[i + 1] = c; t[i + 2] = b; }
  }
  t.smoothCyl = shape === 'Cylinder' || shape === 'Ball';
  triCache.set(key, t);
  return t;
}

// Material classes (Roblox materials -> a few shaded looks)
export function matClass(m, transparency) {
  if (m === 'Neon') return 'neon';
  if (m === 'Glass' || (transparency && transparency > 0.05)) return 'glass';
  if (m === 'Metal' || m === 'DiamondPlate') return 'metal';
  return 'matte';
}

// Geometry builder: accumulates triangles with vertex colors (and an optional bone index).
export class GeoBuilder {
  constructor() { this.pos = []; this.nrm = []; this.col = []; this.bone = []; }
  add(shape, size, cf, color, boneIndex = 0, jitter = 0) {
    const t = shapeTris(shape || 'Block', size);
    const r = cf.r;
    let [cr, cg, cb] = lin(color);
    if (jitter) { const k = 1 + (Math.random() - 0.5) * jitter; cr *= k; cg *= k; cb *= k; }
    const smooth = t.smoothCyl;
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i], b = t[i + 1], c = t[i + 2];
      let nx, ny, nz;
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      for (const p of [a, b, c]) {
        this.pos.push(r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + cf.px, r[3] * p[0] + r[4] * p[1] + r[5] * p[2] + cf.py, r[6] * p[0] + r[7] * p[1] + r[8] * p[2] + cf.pz);
        let mx = nx, my = ny, mz = nz;
        if (smooth) {
          // smooth sides on round shapes: radial normal (cylinder axis = X), caps stay flat
          if (shape === 'Ball') { const l = Math.hypot(p[0], p[1], p[2]) || 1; mx = p[0] / l; my = p[1] / l; mz = p[2] / l; }
          else if (Math.abs(nx) < 0.5) { const l = Math.hypot(p[1], p[2]) || 1; mx = 0; my = p[1] / l; mz = p[2] / l; }
        }
        this.nrm.push(r[0] * mx + r[1] * my + r[2] * mz, r[3] * mx + r[4] * my + r[5] * mz, r[6] * mx + r[7] * my + r[8] * mz);
        this.col.push(cr, cg, cb);
        this.bone.push(boneIndex);
      }
    }
  }
  get empty() { return this.pos.length === 0; }
  build(skinned) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (skinned) {
      const n = this.bone.length, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = this.bone[i]; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    }
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------- materials
export const NEON_K = 1.7;
export function makeMaterials() {
  return {
    matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.62 }),
    neon: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(NEON_K, NEON_K, NEON_K) }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false }),
  };
}

// ---------------------------------------------------------------- rig meshes
// One SkinnedMesh per material class; bone i's world matrix is written straight from the CFrames.
export class RigMesh {
  constructor(rig, opts = {}) {
    this.rig = rig;
    this.names = [rig.root.name, ...rig.bones.map(b => b.name)];
    this.index = {};
    this.names.forEach((n, i) => (this.index[n] = i));
    this.bones = this.names.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
    this.skeleton = new THREE.Skeleton(this.bones, this.names.map(() => new THREE.Matrix4()));
    this.group = new THREE.Group();
    this.mats = makeMaterials();
    this.meshes = [];
    this.scale = opts.scale || 1;
    this.weapon = null;
    this.build(opts.weapon || null);
    G.scene.add(this.group);
  }
  build(weapon) {
    for (const m of this.meshes) { this.group.remove(m); m.geometry.dispose(); }
    this.meshes = [];
    this.weapon = weapon;
    const builders = { matte: new GeoBuilder(), metal: new GeoBuilder(), neon: new GeoBuilder(), glass: new GeoBuilder() };
    const rig = this.rig;
    this.neonColor = null;
    for (const b of rig.bones) {
      if (b.invisible) continue;
      const cls = matClass(b.material, b.transparency);
      builders[cls].add(b.shape, b.size, IDENTITY, b.color, this.index[b.name]);
      if (cls === 'neon' && !this.neonColor) this.neonColor = b.color;
    }
    for (const d of rig.decor) {
      const cls = matClass(d.material, d.transparency);
      builders[cls].add(d.shape, d.size, d.offset, d.color, this.index[d.bone]);
      if (cls === 'neon' && !this.neonColor) this.neonColor = d.color;
    }
    if (weapon && rig.weaponBone) {
      const wi = this.index[rig.weaponBone];
      for (const d of weapon.parts) builders[matClass(d.material, d.transparency)].add(d.shape, d.size, d.cf, d.color, wi);
    }
    for (const cls in builders) {
      if (builders[cls].empty) continue;
      const mesh = new THREE.SkinnedMesh(builders[cls].build(true), this.mats[cls]);
      mesh.bind(this.skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      mesh.castShadow = cls !== 'neon' && cls !== 'glass';
      mesh.receiveShadow = cls !== 'neon';
      mesh.userData.cls = cls;
      this.group.add(mesh);
      this.meshes.push(mesh);
    }
  }
  // world = { boneName: CF } from anim.boneWorld
  pose(world) {
    for (let i = 0; i < this.names.length; i++) {
      const cf = world[this.names[i]];
      if (cf) cf.toMat4(this.bones[i].matrixWorld);
    }
  }
  // emissive tint for hit flash / windup glow / stun (rgb linear 0..x, strength)
  tint(c, k) {
    for (const cls of ['matte', 'metal']) {
      const m = this.mats[cls];
      if (k <= 0.001) m.emissive.setRGB(0, 0, 0);
      else m.emissive.setRGB(c[0] * k, c[1] * k, c[2] * k);
    }
  }
  setVisible(v) { this.group.visible = v; }
  dispose() {
    G.scene.remove(this.group);
    for (const m of this.meshes) m.geometry.dispose();
    for (const k in this.mats) this.mats[k].dispose();
  }
  // a frozen copy of the current pose, drawn with one glowing material (afterimages)
  ghost(material) {
    const bones = this.bones.map(b => { const nb = new THREE.Bone(); nb.matrixAutoUpdate = false; nb.matrixWorld.copy(b.matrixWorld); return nb; });
    const skel = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
    const grp = new THREE.Group();
    for (const m of this.meshes) {
      if (m.userData.cls === 'glass') continue;
      const gm = new THREE.SkinnedMesh(m.geometry, material);
      gm.bind(skel, new THREE.Matrix4());
      gm.frustumCulled = false;
      grp.add(gm);
    }
    G.scene.add(grp);
    return grp;
  }
}

// ---------------------------------------------------------------- static meshes from part lists
export function staticMesh(parts, opts = {}) {
  const builders = { matte: new GeoBuilder(), metal: new GeoBuilder(), neon: new GeoBuilder(), glass: new GeoBuilder() };
  for (const p of parts) builders[matClass(p.material, p.transparency)].add(p.shape, p.size, p.cf, p.color, 0, opts.jitter || 0);
  const grp = new THREE.Group();
  const mats = opts.mats || G.mats;
  for (const cls in builders) {
    if (builders[cls].empty) continue;
    const mesh = new THREE.Mesh(builders[cls].build(false), mats[cls]);
    mesh.castShadow = opts.castShadow !== false && cls !== 'neon' && cls !== 'glass';
    mesh.receiveShadow = cls !== 'neon';
    mesh.userData.cls = cls;
    grp.add(mesh);
  }
  return grp;
}

// ---------------------------------------------------------------- scene setup
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 1.12 }, contrast: { value: 1.14 }, bright: { value: 0 }, vignette: { value: 0.32 }, vigColor: { value: new THREE.Color(0, 0, 0) }, vigAmt: { value: 0 }, flashColor: { value: new THREE.Color(1, 1, 1) }, flashAmt: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float sat, contrast, bright, vignette, vigAmt, flashAmt; uniform vec3 vigColor, flashColor; varying vec2 vUv;
  void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 col = c.rgb;
    float l = dot(col, vec3(0.2126,0.7152,0.0722)); col = mix(vec3(l), col, sat);
    col = (col - 0.5) * contrast + 0.5 + bright;
    vec2 d = vUv - 0.5; float v = smoothstep(0.35, 0.85, length(d * vec2(1.25, 1.0)));
    col *= 1.0 - v * vignette;
    col = mix(col, vigColor, v * vigAmt);
    col = mix(col, flashColor, flashAmt);
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a); }`,
};

export function initGfx(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const fogColor = color3({ r: 0.2, g: 0.15, b: 0.34 });
  scene.fog = new THREE.Fog(fogColor, 85, 290);
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.5, 900);
  G.renderer = renderer; G.scene = scene; G.camera = camera;
  G.mats = makeMaterials();

  // sky dome: violet haze at the horizon, deep night above, with stars
  const skyGeo = new THREE.SphereGeometry(700, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: color3({ r: 0.035, g: 0.03, b: 0.09 }) }, mid: { value: color3({ r: 0.2, g: 0.13, b: 0.36 }) }, low: { value: color3({ r: 0.09, g: 0.05, b: 0.18 }) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, mid, low; varying vec3 vP; void main(){ float h = vP.y;
      vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h*1.6,0.0,1.0), 0.7)) : mix(mid, low, clamp(-h*3.0,0.0,1.0));
      gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10;
  scene.add(sky);
  G.sky = sky;
  const starPos = [], starCol = [];
  for (let i = 0; i < 1600; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2;
    const y = 0.05 + Math.pow(Math.random(), 0.7) * 0.95, r = Math.sqrt(1 - y * y);
    starPos.push(Math.cos(a) * r * 650, y * 650, Math.sin(a) * r * 650);
    const k = 0.6 + Math.random() * 1.6;
    starCol.push(k, k, k * (1 + u * 0.2));
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  sg.setAttribute('color', new THREE.Float32BufferAttribute(starCol, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
  stars.renderOrder = -9;
  scene.add(stars);
  G.stars = stars;

  // lights: moonlight with shadows, violet sky fill, warm forge, cyan core
  const hemi = new THREE.HemisphereLight(color3({ r: 0.66, g: 0.64, b: 0.86 }), color3({ r: 0.3, g: 0.24, b: 0.34 }), 3.0);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(color3({ r: 1, g: 0.96, b: 0.92 }), 3.2);
  moon.position.set(-34, 64, 46);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  const sc = moon.shadow.camera;
  sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 200;
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.04;
  scene.add(moon);
  scene.add(moon.target);
  G.moon = moon;
  const rim = new THREE.DirectionalLight(color3({ r: 0.62, g: 0.45, b: 1 }), 0.55);
  rim.position.set(40, 20, -60);
  scene.add(rim);

  // dynamic flash lights (fixed count so shaders never recompile)
  G.flashLights = [];
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 14, 1.6);
    l.position.set(0, -100, 0);
    scene.add(l);
    G.flashLights.push({ light: l, until: 0, start: 0, peak: 0 });
  }

  // post: HDR render -> bloom -> grade -> tone map
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.5, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  G.composer = composer; G.bloom = bloom; G.grade = grade;
  return G;
}

export function resizeGfx(w, h, dpr) {
  G.renderer.setPixelRatio(dpr);
  G.renderer.setSize(w, h);
  G.composer.setPixelRatio(dpr);
  G.composer.setSize(w, h);
  G.bloom.resolution.set(w * dpr * 0.5, h * dpr * 0.5);
  G.camera.aspect = w / h;
  G.camera.updateProjectionMatrix();
}

// A flash of light at a point (pooled point lights).
export function flashLight(pos, c, intensity, range, duration, now) {
  let best = G.flashLights[0];
  for (const f of G.flashLights) if (f.until < best.until) best = f;
  best.light.position.set(pos.x, pos.y, pos.z);
  const l = lin(c);
  best.light.color.setRGB(l[0], l[1], l[2]);
  best.light.distance = range;
  best.peak = intensity;
  best.start = now;
  best.until = now + duration;
}
export function updateFlashLights(now) {
  for (const f of G.flashLights) {
    if (now >= f.until) { f.light.intensity = 0; continue; }
    const k = 1 - (now - f.start) / (f.until - f.start);
    f.light.intensity = f.peak * k * k;
  }
}

// ---------------------------------------------------------------- arena
export function buildArena() {
  const animated = [];
  const statics = [];
  const lights = [];
  for (const p of Arena.parts) {
    if (p.kind) animated.push(p);
    else statics.push(p);
    if (p.light && (p.name === 'AnvilGlow' || p.kind === 'ForgeCore' || p.kind === 'Portal')) lights.push(p);
  }
  const grp = staticMesh(statics, { jitter: 0.08 });
  for (const m of grp.children) if (m.userData.cls !== 'neon') m.castShadow = true;
  G.scene.add(grp);
  const anim = [];
  for (const p of animated) {
    const g = staticMesh([{ ...p, cf: IDENTITY }], { castShadow: false });
    const m4 = new THREE.Matrix4();
    p.cf.toMat4(m4);
    g.matrixAutoUpdate = false;
    g.matrix.copy(m4);
    G.scene.add(g);
    anim.push({ part: p, obj: g, speed: 0.6 + Math.random() * 0.6 });
  }
  for (const p of lights) {
    const l = new THREE.PointLight(color3(p.light.color), p.light.brightness * (p.kind === 'Portal' ? 8 : 9), p.light.range * 1.4, 1.5);
    l.position.set(p.cf.px, p.cf.py + (p.kind === 'Portal' ? 2 : 0.6), p.cf.pz);
    G.scene.add(l);
  }
  G.arenaAnim = anim;
}

export function updateArena(t) {
  for (const a of G.arenaAnim) {
    const base = a.part.cf;
    let cf;
    if (a.part.kind === 'Spin') cf = CF.at(base.px, base.py + Math.sin(t * 1.2 + a.speed * 5) * 0.6, base.pz).mul(CF.angles(0, t * a.speed, 0)).mul(base.rot);
    else if (a.part.kind === 'ForgeCore') cf = CF.at(base.px, base.py + Math.sin(t * 1.6) * 0.5, base.pz).mul(CF.angles(t * 0.7, t * 1.1, 0));
    else {
      const s = 1 + 0.15 * Math.sin(t * 3 + a.speed * 7);
      cf = base;
      cf.toMat4(a.obj.matrix);
      a.obj.matrix.scale(new THREE.Vector3(1, s, s));
      continue;
    }
    cf.toMat4(a.obj.matrix);
  }
}

export { THREE, Rigs, V3 };
