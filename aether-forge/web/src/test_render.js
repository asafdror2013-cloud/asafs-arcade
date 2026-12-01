import { initGfx, resizeGfx, buildArena, updateArena, RigMesh, G, updateFlashLights } from './gfx.js';
import { initClips, Clips, RigAnimator, boneWorld } from './anim.js';
import { Rigs, Weapons } from './data.js';
import { CF, V3 } from './math.js';
import { initFx, updateFx, sparks } from './fx.js';

const q = new URLSearchParams(location.search);
initGfx(document.body);
resizeGfx(innerWidth, innerHeight, 1);
buildArena();
initFx();
initClips();
const actors = [];
const kinds = ['Player', 'Brute', 'Skitter', 'Caster', 'Warden'];
kinds.forEach((k, i) => {
  const rig = Rigs[k];
  const mesh = new RigMesh(rig, { weapon: k === 'Player' ? Weapons[q.get('weapon') || 'EmberBlade'] : null });
  const anim = new RigAnimator(rig, Clips[k]);
  actors.push({ k, rig, mesh, anim, pos: new V3((i - 2) * 9, 0, 14) });
});
const clip = q.get('clip');
const t0 = parseFloat(q.get('t') || '0');
const cp = (q.get('cam') || '0,16,38').split(',').map(Number), lp = (q.get('look') || '0,3,14').split(',').map(Number);
G.camera.position.set(...cp); G.camera.lookAt(...lp);
let t = 0;
function frame(dt) {
  t += dt;
  for (const a of actors) {
    const speed = parseFloat(q.get('speed') || '0');
    if (clip && a.k === 'Player' && !a.anim.action) a.anim.play(clip, { fadeIn: 0 });
    a.anim.update(dt, { speed, moveLocal: new V3(0, 0, -1) }, q.get('stun') && a.k !== 'Player' ? Clips[a.k].stunned(t) : null);
    const rootCF = CF.at(a.pos.x, a.rig.rest[a.rig.root.name].py, a.pos.z).mul(CF.yaw(Math.PI));
    a.mesh.pose(boneWorld(a.rig, a.anim.transforms, rootCF));
  }
  updateArena(t);
  updateFx(dt, t);
  updateFlashLights(t);
  G.composer.render();
}
window.__step = (n, dt) => { for (let i = 0; i < n; i++) frame(dt); };
window.__step(Math.round(t0 * 60) + 1, 1 / 60);
window.__ready = true;
