// Angled arena camera with trauma shake, directional kick, FOV punch and lead (CameraRig port).
import { Config } from './data.js';
import { V3, CF, dampV, spring, springV, noise1, clamp } from './math.js';
import { G } from './gfx.js';
import { Settings } from './fx.js';

const cfg = Config.Camera;
export const Cam = {
  trauma: 0, focus: null, focusVel: new V3(), kick: new V3(), kickVel: new V3(), fov: 0, fovVel: 0,
  lead: new V3(), zoom: 0, t: 0, orbit: true, orbitT: 0, extraDist: 0,
  shake(a) { this.trauma = clamp(this.trauma + a * Settings.shake, 0, 1); },
  kickDir(dir, s) { this.kickVel = this.kickVel.add(dir.mul(s * 60 * Settings.shake)); },
  punch(a) { this.fovVel += a * 60; },
  snap() { this.focus = null; },
  update(dt, pos, leadDir) {
    const cam = G.camera;
    this.t += dt;
    if (this.orbit) {
      this.orbitT += dt * 0.08;
      cam.position.set(Math.sin(this.orbitT) * 78, 46, Math.cos(this.orbitT) * 78);
      cam.up.set(0, 1, 0);
      cam.lookAt(0, -4, 0);
      cam.fov = 55;
      cam.updateProjectionMatrix();
      this.focus = null;
      return;
    }
    if (!pos) return;
    this.lead = dampV(this.lead, (leadDir || new V3()).mul(cfg.Lead), 4, dt);
    const goal = pos.add(this.lead);
    if (!this.focus) { this.focus = goal; this.focusVel = new V3(); }
    [this.focus, this.focusVel] = springV(this.focus, this.focusVel, goal, cfg.FollowSharpness, dt);
    [this.kick, this.kickVel] = springV(this.kick, this.kickVel, new V3(), 22, dt);
    [this.fov, this.fovVel] = spring(this.fov, this.fovVel, 0, 18, dt);
    this.trauma = Math.max(0, this.trauma - cfg.TraumaDecay * dt);
    const pitch = (cfg.Pitch * Math.PI) / 180;
    const dist = clamp(cfg.Distance + this.zoom, cfg.MinDistance, cfg.MaxDistance);
    this.zoom = dist - cfg.Distance;
    const d = dist + this.extraDist;
    const back = new V3(0, Math.sin(pitch), Math.cos(pitch)).mul(d);
    let cf = CF.lookAt(this.focus.add(back).add(this.kick), this.focus.add(this.kick));
    const s = this.trauma * this.trauma;
    if (s > 0) {
      const f = cfg.ShakeFrequency;
      const ox = noise1(this.t * f, 1) * cfg.ShakeMaxOffset * s;
      const oy = noise1(this.t * f, 2) * cfg.ShakeMaxOffset * s;
      const roll = noise1(this.t * f, 3) * ((cfg.ShakeMaxRoll * Math.PI) / 180) * s;
      cf = cf.mul(CF.at(ox, oy, 0)).mul(CF.angles(0, 0, roll));
    }
    const m = cam.matrix;
    cf.toMat4(m);
    m.decompose(cam.position, cam.quaternion, cam.scale);
    cam.fov = clamp(cfg.FOV + this.fov, 20, 100);
    cam.updateProjectionMatrix();
  },
};
