// Dev: renders a "webcam video" of the Blender fighter standing in front of the camera and
// performing defences, frame by frame (driven by tools/dev/make-fakecam.mjs).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const W = 640, H = 480;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H); r.outputColorSpace = THREE.SRGBColorSpace; document.body.appendChild(r.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xb9b4aa);
scene.add(new THREE.HemisphereLight(0xffffff, 0x80705a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(1, 3, 4); scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0x8a7a66 })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
const wall = new THREE.Mesh(new THREE.PlaneGeometry(20, 6), new THREE.MeshStandardMaterial({ color: 0xd8d2c6 })); wall.position.set(0, 3, -2.5); scene.add(wall);
const cam = new THREE.PerspectiveCamera(52, W / H, 0.1, 50); cam.position.set(0, 1.15, 3.3); cam.lookAt(0, 0.95, 0);

const gltf = await new Promise((res, rej) => new GLTFLoader().load('/assets/fighter.glb', res, undefined, rej));
scene.add(gltf.scene);
const mixer = new THREE.AnimationMixer(gltf.scene);
const acts = {};
for (const c of gltf.animations) { const a = mixer.clipAction(c); a.play(); a.paused = true; a.setEffectiveWeight(0); acts[c.name] = a; }

// timeline: [clip, start s]; each move: 0->1.0 clip in 0.3 s, hold 0.55 s, 1.0->2.0 in 0.4 s
export const SEQ = ['33_SlipLeft', '34_SlipRight', '35_Duck', '36_LeanBack', '25_HighGuardBlock', '26_LowKickCheck', '31_ClinchFrame', '39_StepBack', '37_PivotLeft', '38_PivotRight', '01_Jab', '02_Cross'];
const GUARD0 = 6.0, MOVE = 0.3 + 0.55 + 0.4, GAP = 1.1;
const plan = SEQ.map((id, i) => ({ id, t0: GUARD0 + i * (MOVE + GAP) }));
window.TOTAL = GUARD0 + SEQ.length * (MOVE + GAP) + 0.5;
window.PLAN = plan;

window.renderAt = (t) => {
  for (const a of Object.values(acts)) a.setEffectiveWeight(0);
  let a = acts['01_Jab'], ct = 0;
  for (const p of plan) {
    const u = t - p.t0;
    if (u >= 0 && u < MOVE) { a = acts[p.id]; ct = u < 0.3 ? (u / 0.3) * 1.0 : u < 0.85 ? 1.0 : 1.0 + ((u - 0.85) / 0.4) * 1.0; }
  }
  a.setEffectiveWeight(1); a.time = ct; mixer.update(0);
  r.render(scene, cam);
  return r.domElement.toDataURL('image/png');
};
window.READY = true;
