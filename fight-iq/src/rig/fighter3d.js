// A stylised Muay Thai fighter built on the same 20-bone skeleton (three.js, Y up, faces +Z).
// Each bone carries rigid body parts, so no skinning is needed and every pose reads clearly.
import * as THREE from 'three';
import { BONES, REST } from './skeleton.js';

// Blender axes (X left, Y back, Z up) -> three.js axes (X left, Y up, Z forward)
export const b2t = (p) => new THREE.Vector3(p[0], p[2], -p[1]);
export const qb2t = (qq) => new THREE.Quaternion(qq[0], qq[2], -qq[1], qq[3]);

const D2R = Math.PI / 180;
// Blender Euler 'XYZ' (deg, character axes) -> quaternion in three.js axes
const _qx = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _qz = new THREE.Quaternion();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 0, -1), AZ = new THREE.Vector3(0, 1, 0); // Blender X,Y,Z in three
export function eulerToQuat(e, out) {
  _qx.setFromAxisAngle(AX, e[0] * D2R);
  _qy.setFromAxisAngle(AY, e[1] * D2R);
  _qz.setFromAxisAngle(AZ, e[2] * D2R);
  return out.copy(_qz).multiply(_qy).multiply(_qx);
}

export const PALETTES = {
  red: { skin: 0xc68b62, shorts: 0xd8232a, trim: 0xffd23f, glove: 0xc8102e, band: 0xf2f2f2, wrap: 0xf5f0e6 },
  blue: { skin: 0xa8714c, shorts: 0x1f4fd6, trim: 0xf2f2f2, glove: 0x1d3fbf, band: 0xd8232a, wrap: 0xf5f0e6 },
  gold: { skin: 0x8d5a3b, shorts: 0x111111, trim: 0xf5c542, glove: 0xf5c542, band: 0xf5c542, wrap: 0xf5f0e6 },
  green: { skin: 0xd6a07a, shorts: 0x0f8a4c, trim: 0xffffff, glove: 0x0b6e3d, band: 0xffffff, wrap: 0xf5f0e6 },
  purple: { skin: 0xb07b55, shorts: 0x6b2bd6, trim: 0xff6bd6, glove: 0x5a1fb8, band: 0xff6bd6, wrap: 0xf5f0e6 },
  ghost: { skin: 0x7fe7ff, shorts: 0x3ad0ff, trim: 0xffffff, glove: 0x3ad0ff, band: 0xffffff, wrap: 0xbff6ff, ghost: true },
  shadow: { skin: 0x1a1a22, shorts: 0x0b0b10, trim: 0xff3355, glove: 0x0b0b10, band: 0xff3355, wrap: 0x2a2a35 },
};

export class Fighter3D {
  constructor(palette = PALETTES.red) {
    this.root = new THREE.Group();
    this.bones = {};
    this.parts = {}; // bone name -> meshes (for cue highlighting)
    this.mats = [];
    const pal = palette;
    const mat = (color, o = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: o.r ?? 0.62, metalness: o.m ?? 0.02, transparent: !!pal.ghost, opacity: pal.ghost ? 0.55 : 1, emissive: pal.ghost ? color : 0x000000, emissiveIntensity: pal.ghost ? 0.35 : 0 });
      m.userData.baseEmissive = m.emissive.clone();
      m.userData.baseIntensity = m.emissiveIntensity;
      this.mats.push(m);
      return m;
    };
    const M = { skin: mat(pal.skin, { r: 0.55 }), shorts: mat(pal.shorts, { r: 0.4, m: 0.08 }), trim: mat(pal.trim, { r: 0.35, m: 0.2 }), glove: mat(pal.glove, { r: 0.28, m: 0.1 }), band: mat(pal.band, { r: 0.5 }), wrap: mat(pal.wrap, { r: 0.8 }), dark: mat(0x1b1410, { r: 0.7 }) };
    this.M = M;

    // skeleton with identity rest rotations: a bone's local quaternion is then exactly the
    // parent-relative rotation stored in the move data
    for (const [name, head, , parent] of BONES) {
      const b = new THREE.Bone();
      b.name = name;
      const p = parent ? b2t(head).sub(b2t(REST[parent].head)) : b2t(head);
      b.position.copy(p);
      b.userData.rest = p.clone();
      (parent ? this.bones[parent] : this.root).add(b);
      this.bones[name] = b;
      this.parts[name] = [];
    }

    const add = (bone, geo, m, pos, rot, scale) => {
      const mesh = new THREE.Mesh(geo, m);
      if (pos) mesh.position.copy(pos);
      if (rot) mesh.quaternion.copy(rot);
      if (scale) mesh.scale.copy(scale);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      this.bones[bone].add(mesh);
      this.parts[bone].push(mesh);
      return mesh;
    };
    // a capsule from a to b (bone-local, three axes)
    const limb = (bone, a, b, r, m, r2) => {
      const A = b2t(a).sub(b2t(REST[bone].head)), B = b2t(b).sub(b2t(REST[bone].head));
      const dir = B.clone().sub(A), L = dir.length();
      const geo = r2 ? new THREE.CylinderGeometry(r2, r, L, 14, 1) : new THREE.CapsuleGeometry(r, Math.max(0.001, L - r * 0.4), 6, 14);
      const qq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      return add(bone, geo, m, A.clone().add(B).multiplyScalar(0.5), qq);
    };
    const sphere = (bone, at, r, m, sx = 1, sy = 1, sz = 1, seg = 18) => add(bone, new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), m, b2t(at).sub(b2t(REST[bone].head)), null, new THREE.Vector3(sx, sy, sz));
    const Rr = REST;

    // torso: pelvis, belly, ribcage, chest (skin) + Thai shorts on the hips
    sphere('Hips', [0, 0.0, 1.02], 0.155, M.shorts, 1.05, 0.62, 0.78);
    add('Hips', new THREE.CylinderGeometry(0.152, 0.165, 0.05, 20), M.trim, b2t([0, 0, 1.075]).sub(b2t(Rr.Hips.head)));
    sphere('Spine', [0, 0.005, 1.15], 0.135, M.skin, 1.0, 0.85, 0.78);
    sphere('Spine1', [0, 0.0, 1.27], 0.15, M.skin, 1.08, 0.9, 0.78);
    sphere('Spine2', [0, -0.005, 1.37], 0.165, M.skin, 1.15, 0.78, 0.8);
    sphere('Spine2', [0.065, -0.07, 1.36], 0.07, M.skin, 1.25, 0.8, 0.6); // pecs
    sphere('Spine2', [-0.065, -0.07, 1.36], 0.07, M.skin, 1.25, 0.8, 0.6);
    limb('Neck', [0, 0, 1.44], [0, 0, 1.57], 0.05, M.skin);
    // head + mongkol headband
    sphere('Head', [0, -0.015, 1.665], 0.105, M.skin, 0.92, 1.08, 1.0, 22);
    sphere('Head', [0, -0.085, 1.62], 0.045, M.skin, 1.1, 0.8, 0.6); // jaw
    const mong = add('Head', new THREE.TorusGeometry(0.1, 0.017, 8, 28), M.band, b2t([0, -0.01, 1.715]).sub(b2t(Rr.Head.head)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 + 0.18));
    mong.scale.set(0.95, 1.05, 1);
    limb('Head', [0, 0.1, 1.71], [0, 0.2, 1.6], 0.012, M.band); // mongkol tail
    sphere('Head', [0.03, -0.095, 1.675], 0.012, M.dark); // eyes
    sphere('Head', [-0.03, -0.095, 1.675], 0.012, M.dark);

    for (const S of ['Left', 'Right']) {
      const sx = S === 'Left' ? 1 : -1;
      limb(S + 'Shoulder', [0.04 * sx, 0, 1.425], [0.16 * sx, 0, 1.43], 0.065, M.skin);
      sphere(S + 'Arm', [0.18 * sx, 0, 1.43], 0.07, M.skin); // deltoid
      limb(S + 'Arm', [0.18 * sx, 0, 1.43], [0.44 * sx, 0, 1.43], 0.052, M.skin);
      add(S + 'Arm', new THREE.TorusGeometry(0.055, 0.012, 6, 16), M.band, b2t([0.26 * sx, 0, 1.43]).sub(b2t(Rr[S + 'Arm'].head)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)); // prajioud
      limb(S + 'ForeArm', [0.45 * sx, 0, 1.43], [0.68 * sx, 0, 1.43], 0.042, M.skin, 0.036);
      limb(S + 'ForeArm', [0.62 * sx, 0, 1.43], [0.7 * sx, 0, 1.43], 0.04, M.wrap);
      sphere(S + 'Hand', [0.765 * sx, 0, 1.43], 0.075, M.glove, 1.15, 0.95, 1.0, 20); // glove
      sphere(S + 'Hand', [0.745 * sx, -0.055, 1.43], 0.032, M.glove, 1.2, 1, 1); // thumb
      // legs: Thai shorts flare over the thighs
      add(S + 'UpLeg', new THREE.CylinderGeometry(0.105, 0.125, 0.25, 16, 1, true), M.shorts, b2t([0.1 * sx, 0, 0.84]).sub(b2t(Rr[S + 'UpLeg'].head)));
      add(S + 'UpLeg', new THREE.TorusGeometry(0.11, 0.008, 6, 18), M.trim, b2t([0.1 * sx, 0, 0.72]).sub(b2t(Rr[S + 'UpLeg'].head)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
      limb(S + 'UpLeg', [0.09 * sx, 0, 0.92], [0.09 * sx, 0, 0.53], 0.078, M.skin, 0.06);
      sphere(S + 'Leg', [0.09 * sx, -0.01, 0.52], 0.058, M.skin);
      limb(S + 'Leg', [0.09 * sx, 0, 0.51], [0.09 * sx, 0, 0.1], 0.058, M.skin, 0.038);
      limb(S + 'Leg', [0.09 * sx, 0, 0.17], [0.09 * sx, 0, 0.08], 0.046, M.wrap); // ankle support
      add(S + 'Foot', new THREE.BoxGeometry(0.085, 0.05, 0.2), M.skin, b2t([0.09 * sx, -0.06, 0.035]).sub(b2t(Rr[S + 'Foot'].head)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.46));
    }
    this._q = new THREE.Quaternion();
  }

  // eul: { Bone: [x,y,z] } character-space parent-relative Eulers; loc: hips offset (Blender axes)
  applyPose(eul, loc) {
    for (const n in this.bones) {
      const e = eul[n];
      if (e) eulerToQuat(e, this.bones[n].quaternion); else this.bones[n].quaternion.identity();
    }
    const h = this.bones.Hips;
    h.position.copy(h.userData.rest);
    if (loc) h.position.add(b2t(loc));
  }

  // cue highlighting: glow on the bones that give the strike away (0..1)
  highlight(names, k, color = 0xff2a2a) {
    const want = new Set(names || []);
    for (const n in this.parts) {
      const on = want.has(n) && k > 0;
      for (const mesh of this.parts[n]) {
        const m = mesh.material;
        if (on) {
          if (!mesh.userData.hl) { mesh.userData.hl = m.clone(); mesh.userData.base = m; }
          mesh.material = mesh.userData.hl;
          mesh.material.emissive.setHex(color);
          mesh.material.emissiveIntensity = 0.9 * k;
        } else if (mesh.userData.base) {
          mesh.material = mesh.userData.base;
        }
      }
    }
  }

  worldPos(bone, out = new THREE.Vector3()) { return this.bones[bone].getWorldPosition(out); }
}
