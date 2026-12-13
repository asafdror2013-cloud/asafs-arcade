// Fight IQ: the 3D view. Loads the Blender-exported ring and fighter and frames the opponent the
// way you would see them across the ring at kicking range, whole body visible (feet and hips are
// where kicks and knees telegraph).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export async function createStage(canvas, { base = './assets/', onProgress = () => {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06070b);
  scene.fog = new THREE.Fog(0x06070b, 10, 28);
  scene.add(new THREE.HemisphereLight(0xfff2df, 0x161822, 1.0));
  const key = new THREE.DirectionalLight(0xfff4e6, 2.6);
  key.position.set(1.2, 6, 3.5);
  key.target.position.set(0, 1, -0.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 14 });
  key.shadow.bias = -0.0005;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x9ab4ff, 1.4);
  rim.position.set(-2, 3.5, -5);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(56, 1, 0.05, 60);
  const eye = new THREE.Vector3(0, 1.52, 1.85), look = new THREE.Vector3(0, 0.98, -0.4);
  camera.position.copy(eye);
  camera.lookAt(look);

  const loader = new GLTFLoader();
  const files = ['arena.glb', 'fighter.glb'];
  const done = new Array(files.length).fill(0);
  const load = (f, i) => new Promise((res, rej) => {
    // Single-file build: the models are embedded in the page as base64.
    const tag = document.querySelector(`script[data-asset="${f}"]`);
    if (tag) {
      const bin = atob(tag.textContent.trim()), buf = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) buf[k] = bin.charCodeAt(k);
      done[i] = 1; onProgress(done.reduce((a, b) => a + b, 0) / files.length);
      return loader.parse(buf.buffer, '', res, rej);
    }
    loader.load(base + f, res, (e) => {
      if (e.total) { done[i] = e.loaded / e.total; onProgress(done.reduce((a, b) => a + b, 0) / files.length); }
    }, rej);
  });
  const [arena, fighter] = await Promise.all(files.map(load));
  arena.scene.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  scene.add(arena.scene);
  scene.add(fighter.scene);

  let shakeT = 0, shakeA = 0, flash = 0;
  const flashEl = document.createElement('div');
  flashEl.className = 'hitflash';
  canvas.parentElement.appendChild(flashEl);

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole opponent in view on narrow screens
    camera.fov = w / h < 1 ? 68 : 56;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  return {
    renderer, scene, camera, fighter,
    shake(a = 0.03) { shakeA = a; shakeT = performance.now(); },
    flash(color) { flashEl.style.background = color; flashEl.style.opacity = '1'; flash = performance.now(); },
    render(now) {
      const k = Math.max(0, 1 - (now - shakeT) / 260);
      camera.position.set(eye.x + (Math.random() - 0.5) * shakeA * k, eye.y + (Math.random() - 0.5) * shakeA * k, eye.z);
      camera.lookAt(look);
      if (flash && now - flash > 90) { flashEl.style.opacity = '0'; flash = 0; }
      renderer.render(scene, camera);
    },
    resize,
  };
}
