// Dev check: load the Blender-exported GLBs and show the fighter at several clip times.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const P = new URLSearchParams(location.search);
const clips = (P.get('clips') || '01_Jab,03_Hook,12_Teep,14_RoundhouseMid,15_RoundhouseHigh,23_FlyingKnee,35_Duck,26_LowKickCheck').split(',');
const t = +(P.get('t') || 1.0);
const W = 1600, Hh = 900;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(W, Hh); r.shadowMap.enabled = true; document.body.appendChild(r.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x101018);
scene.add(new THREE.HemisphereLight(0xfff4e0, 0x202030, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(2, 6, 4); scene.add(sun);
const load = (u) => new Promise((res, rej) => new GLTFLoader().load(u, res, undefined, rej));
const [fig, arena, gloves] = await Promise.all([load('assets/fighter.glb'), load('assets/arena.glb'), load('assets/gloves.glb')]);
scene.add(arena.scene);
const cam = new THREE.PerspectiveCamera(50, W / Hh, 0.05, 100);
const mode = P.get('mode') || 'row';
if (mode === 'pov') {
  const f = fig.scene; scene.add(f);
  const mixer = new THREE.AnimationMixer(f);
  const clip = fig.animations.find((a) => a.name === clips[0]);
  const act = mixer.clipAction(clip); act.play(); act.paused = true; act.time = t; mixer.update(0);
  cam.position.set(0, 1.62, 2.3); cam.lookAt(0, 1.2, 0);
  const g = gloves.scene; cam.add(g); scene.add(cam);
  g.children.forEach((o) => { o.rotation.set(0, Math.PI, 0); o.position.set(o.name === 'GloveL' ? 0.17 : -0.17, -0.2, -0.42); o.rotation.x = 0.5; });
} else {
  clips.forEach((name, i) => {
    const f = THREE.SkeletonUtils ? null : null;
  });
  const { clone } = await import('three/examples/jsm/utils/SkeletonUtils.js');
  clips.forEach((name, i) => {
    const f = clone(fig.scene); scene.add(f);
    f.position.x = (i - (clips.length - 1) / 2) * 1.25;
    f.rotation.y = 0.5;
    const mixer = new THREE.AnimationMixer(f);
    const clip = fig.animations.find((a) => a.name === name);
    if (!clip) { console.error('missing clip', name); return; }
    const act = mixer.clipAction(clip); act.play(); act.paused = true; act.time = t; mixer.update(0);
  });
  cam.position.set(0, 2.2, 7.2); cam.lookAt(0, 1.0, 0);
}
r.render(scene, cam);
window.INFO = { clips: fig.animations.length, names: fig.animations.slice(0, 3).map((a) => a.name + ':' + a.duration.toFixed(2)) };
window.DONE = true;
