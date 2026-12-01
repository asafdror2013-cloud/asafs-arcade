// Threats: every danger that can hit the player. Strikes are shaped zones that land at a scheduled
// time (arc / line / circle / ring) drawn as filling telegraphs; parryable ones flash a glint right
// when you should react. Projectiles are Seer bolts: parry to send them back.
import * as THREE from 'three';
import { Config, Palette, VIOLET, WHITE } from './data.js';
import { V3, UP, clamp, dirFromYaw, yawFromDir, flatUnit, Ease, rand } from './math.js';
import { G, lin } from './gfx.js';
import * as Fx from './fx.js';
import { Cam } from './camera.js';
import { Clock } from './clock.js';
import { Sfx } from './audio.js';
import { W } from './world.js';

const DANGER = Palette.Danger, MOLTEN = Palette.Molten, GOLD = Palette.Gold;
const Y = 0.24;
const now = () => Clock.sim;
const strikes = [];
const projectiles = [];
const meteors = [];

// ------------------------------------------------------------------ telegraph meshes
const unitSector = {};
function sectorGeo(arcDeg) {
  if (!unitSector[arcDeg]) {
    // fan centered on -Z (forward), radius 1
    const g = new THREE.CircleGeometry(1, 28, 0, (arcDeg * Math.PI) / 180);
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.PI / 2 - (arcDeg * Math.PI) / 360);
    unitSector[arcDeg] = g;
  }
  return unitSector[arcDeg];
}
const discGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
const planeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
const ringEdge = new THREE.RingGeometry(0.965, 1, 64).rotateX(-Math.PI / 2);
function ringGeo(inner, outer) { return new THREE.RingGeometry(inner, outer, 64).rotateX(-Math.PI / 2); }
function arcEdgeGeo(arcDeg) {
  const g = new THREE.RingGeometry(0.955, 1, 28, 1, 0, (arcDeg * Math.PI) / 180);
  g.rotateX(-Math.PI / 2);
  g.rotateY(Math.PI / 2 - (arcDeg * Math.PI) / 360);
  return g;
}
function mat(color, opacity, additive) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(...lin(color, additive ? 1.6 : 1)), transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide, toneMapped: false });
}

function build(th) {
  const fillColor = th.parryable ? DANGER : VIOLET;
  const edgeColor = th.parryable ? MOLTEN : VIOLET;
  const grp = new THREE.Group();
  grp.renderOrder = 3;
  th.fillMat = mat(fillColor, 0.3, false);
  th.edgeMat = mat(edgeColor, 0.85, true);
  if (th.shape === 'arc') {
    th.fill = new THREE.Mesh(sectorGeo(th.arc), th.fillMat);
    th.edge = new THREE.Mesh(arcEdgeGeo(th.arc), th.edgeMat);
    th.edge.scale.setScalar(th.range);
    grp.add(th.fill, th.edge);
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(planeGeo, th.edgeMat);
      side.scale.set(0.22, 1, th.range);
      side.rotation.y = (s * th.arc * Math.PI) / 360;
      grp.add(side);
    }
  } else if (th.shape === 'line') {
    th.fill = new THREE.Mesh(planeGeo, th.fillMat);
    grp.add(th.fill);
    if (!th.visualOnly) {
      for (const s of [-1, 1]) {
        const side = new THREE.Mesh(planeGeo, th.edgeMat);
        side.scale.set(0.2, 1, th.length);
        side.position.x = (s * th.width) / 2;
        grp.add(side);
      }
      const end = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), th.edgeMat);
      end.scale.set(th.width, 1, 0.2);
      end.position.z = -th.length;
      grp.add(end);
    }
  } else if (th.shape === 'circle') {
    th.fill = new THREE.Mesh(discGeo, th.fillMat);
    th.edge = new THREE.Mesh(ringEdge, th.edgeMat);
    th.edge.scale.setScalar(th.radius);
    grp.add(th.fill, th.edge);
  } else if (th.shape === 'ring') {
    th.fillGeo = ringGeo(th.inner, th.outer);
    th.fill = new THREE.Mesh(th.fillGeo, th.fillMat);
    const e1 = new THREE.Mesh(ringEdge, th.edgeMat); e1.scale.setScalar(th.inner);
    const e2 = new THREE.Mesh(ringEdge, th.edgeMat); e2.scale.setScalar(th.outer);
    grp.add(th.fill, e1, e2);
  }
  G.scene.add(grp);
  th.grp = grp;
}
function destroy(th) {
  if (th.grp) { G.scene.remove(th.grp); th.fillMat.dispose(); th.edgeMat.dispose(); if (th.fillGeo) th.fillGeo.dispose(); th.grp = null; }
}

// geometry follows the enemy until the strike lands
function geometry(th) {
  const g = { center: th.center };
  const e = th.enemy;
  if (e) {
    g.origin = e.pos;
    g.facing = dirFromYaw(e.yaw);
    if (!th.center) g.center = th.shape === 'ring' ? g.origin.add(g.facing.mul(th.offset || 0)) : g.origin;
  }
  return g;
}

function draw(th, g, progress, hot) {
  const k = clamp(progress, 0, 1);
  const fillA = hot ? 0.5 : 0.16 + 0.22 * k;
  th.fillMat.opacity = th.visualOnly ? 0.14 + 0.16 * k : fillA;
  if (hot && !th.hotSet) { th.hotSet = true; th.fillMat.color.setRGB(...lin(th.parryable ? { r: 1, g: 0.86, b: 0.7 } : { r: 0.85, g: 0.68, b: 1 }, 1)); }
  th.edgeMat.opacity = hot ? 1 : 0.75;
  const grp = th.grp;
  if (th.shape === 'arc' && g.origin) {
    grp.position.set(g.origin.x, Y, g.origin.z);
    grp.rotation.y = yawFromDir(g.facing);
    th.fill.scale.setScalar(Math.max(0.01, th.range * Ease.outQuad(k)));
  } else if (th.shape === 'line' && g.origin) {
    grp.position.set(g.origin.x, Y, g.origin.z);
    grp.rotation.y = yawFromDir(g.facing);
    const len = th.length * (th.visualOnly ? 1 : Ease.outQuad(k));
    th.fill.scale.set(th.width, 1, Math.max(len, 0.1));
  } else if (th.shape === 'circle' && g.center) {
    grp.position.set(g.center.x, Y, g.center.z);
    th.fill.scale.setScalar(Math.max(0.01, th.radius * Ease.outQuad(k)));
  } else if (th.shape === 'ring' && g.center) {
    grp.position.set(g.center.x, Y, g.center.z);
    th.fillMat.opacity = fillA * (0.4 + 0.6 * k);
  }
}

function inside(th, g, pos) {
  const body = Config.Player.BodyRadius;
  const p = pos.flat();
  if (th.shape === 'arc') {
    const v = p.sub(g.origin.flat()), dist = v.mag;
    if (dist > th.range + body) return false;
    if (dist < 1.5) return true;
    return (Math.acos(clamp(g.facing.dot(v.div(dist)), -1, 1)) * 180) / Math.PI <= th.arc / 2;
  }
  if (th.shape === 'line') {
    const v = p.sub(g.origin.flat()), along = v.dot(g.facing);
    if (along < -1 || along > th.length + body) return false;
    return v.sub(g.facing.mul(along)).mag <= th.width / 2 + body;
  }
  if (th.shape === 'circle') return p.sub(g.center.flat()).mag <= th.radius + body;
  if (th.shape === 'ring') { const r = p.sub(g.center.flat()).mag; return r >= th.inner - body && r <= th.outer + body; }
  return false;
}

// ------------------------------------------------------------------ meteors (Warden barrage)
const rockGeo = new THREE.OctahedronGeometry(1.6, 0);
let rockMat = null;
function meteor(center, t) {
  if (!rockMat) rockMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...lin(VIOLET, 2.2)) });
  const m = new THREE.Mesh(rockGeo, rockMat);
  m.scale.set(1, 1.5, 1);
  m.visible = false;
  G.scene.add(m);
  meteors.push({ m, center, t, start: new V3(center.x + 6, 70, center.z + 10), done: false });
}
function updateMeteors() {
  for (let i = meteors.length - 1; i >= 0; i--) {
    const mt = meteors[i];
    const u = 1 - (mt.t - now()) / 0.45;
    if (u < 0) continue;
    if (u >= 1) {
      G.scene.remove(mt.m);
      meteors.splice(i, 1);
      const c = new V3(mt.center.x, 0.2, mt.center.z);
      Fx.flash(c.add(new V3(0, 1.5, 0)), VIOLET, 9, 0.2);
      Fx.shockwave(c, 7, VIOLET, 0.35, 5);
      Fx.debris(c.add(UP), [VIOLET, { r: 0.24, g: 0.2, b: 0.31 }], 7, 0.9, 30, true);
      Fx.dust(c, 10, { r: 0.47, g: 0.39, b: 0.59 });
      Cam.shake(0.18);
      Sfx.play('Slam', 0.5);
      continue;
    }
    const p = mt.start.lerp(new V3(mt.center.x, 1.5, mt.center.z), u * u);
    mt.m.visible = true;
    mt.m.position.set(p.x, p.y, p.z);
    mt.m.rotation.set(u * 6, u * 4, 0);
    if (Math.random() < 0.6) Fx.glowBit(p, new V3(rand(-2, 2), 6, rand(-2, 2)), VIOLET, 0.5, 0.25);
  }
}

// ------------------------------------------------------------------ projectiles
const boltGeo = new THREE.BoxGeometry(0.9, 0.9, 2.2), coreGeo = new THREE.BoxGeometry(0.45, 0.45, 1.4);
function makeBolt(pr) {
  const color = pr.hostile ? { r: 0.27, g: 1, b: 0.82 } : GOLD;
  pr.color = color;
  pr.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...lin(color, 2.4)) });
  pr.part = new THREE.Mesh(boltGeo, pr.mat);
  pr.core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4) }));
  G.scene.add(pr.part, pr.core);
}
function removeProjectile(pr, pos) {
  const i = projectiles.indexOf(pr);
  if (i >= 0) projectiles.splice(i, 1);
  if (pos) { Fx.flash(pos, pr.color, 4, 0.14); Fx.sparks(pos, UP, pr.color, 12, 0.8); }
  G.scene.remove(pr.part, pr.core);
  pr.mat.dispose();
}

// ------------------------------------------------------------------ API
let nextId = 0;
export const Threats = {
  strike(spec) {
    const th = Object.assign({}, spec);
    th.id = ++nextId;
    th.start = now();
    th.glinted = false;
    th.resolved = false;
    th.fadeUntil = 0;
    build(th);
    strikes.push(th);
    if (th.element === 'Meteor') meteor(th.center, th.t);
    return th;
  },
  cancel(th) {
    const i = strikes.indexOf(th);
    if (i >= 0 && !th.resolved) { strikes.splice(i, 1); destroy(th); }
  },
  projectile(spec) {
    const pr = Object.assign({ hostile: true }, spec);
    pr.t0 = now();
    pr.resolved = !pr.hostile;
    pr.lastTrail = 0;
    makeBolt(pr);
    projectiles.push(pr);
    Fx.flash(pr.origin, pr.color, 3, 0.12);
    Sfx.play(pr.hostile ? 'Glint' : 'SwingBig', pr.hostile ? 0.6 : 0.8);
    return pr;
  },
  reset() {
    for (const th of strikes) destroy(th);
    strikes.length = 0;
    for (const pr of projectiles.slice()) removeProjectile(pr, null);
    for (const m of meteors) G.scene.remove(m.m);
    meteors.length = 0;
  },
  active() { return strikes; },
  bolts() { return projectiles; },
  update() {
    const t0 = now();
    const player = W.player;
    for (let i = strikes.length - 1; i >= 0; i--) {
      const th = strikes[i];
      if (th.fadeUntil) { if (Clock.real >= th.fadeUntil) { destroy(th); strikes.splice(i, 1); } continue; }
      if (th.enemy && th.enemy.state === 'Dead') { destroy(th); strikes.splice(i, 1); continue; }
      const t = th.enemy && th.enemy.strikeT ? th.enemy.strikeT : th.t;
      const g = geometry(th);
      const total = Math.max(t - th.start, 0.05);
      const progress = 1 - (t - t0) / total;
      const hot = t0 >= t - Config.Feel.GlintLead;
      draw(th, g, progress, hot);
      if (th.parryable && th.enemy && !th.glinted && hot) {
        th.glinted = true;
        const e = th.enemy;
        const headY = e.kind === 'Warden' ? 13 : 6.5;
        const head = new V3(e.pos.x, headY + 0.5, e.pos.z).add(dirFromYaw(e.yaw).mul(1.2));
        Fx.flash(head, WHITE, 3.4, 0.15);
        Fx.sparks(head, UP, GOLD, 10, 0.6);
        Sfx.play('Glint');
      }
      if (t0 >= t && !th.resolved) {
        th.resolved = true;
        if (!th.visualOnly && player && (g.origin || g.center)) {
          const src = g.origin || g.center;
          const outcome = player.resolveThreat({
            inside: inside(th, g, player.pos), parryable: th.parryable, strikeT: t, sourcePos: src, enemy: th.enemy,
            near: player.pos.sub(src).mag < 40, damage: th.damage,
          });
          if (outcome === 'parry' && th.enemy) W.onParried(th.enemy);
        }
        th.fillMat.color.setRGB(1, 1, 1);
        th.fillMat.opacity = 0.55;
        th.fadeUntil = Clock.real + 0.12;
      }
    }
    updateMeteors();
    for (const pr of projectiles.slice()) {
      const age = t0 - pr.t0;
      const pos = pr.origin.add(pr.dir.mul(pr.speed * age));
      if (age * pr.speed >= pr.range || Math.abs(pos.x) > 200 || Math.abs(pos.z) > 200) { removeProjectile(pr, null); continue; }
      pr.part.position.set(pos.x, pos.y, pos.z);
      pr.part.rotation.set(0, yawFromDir(pr.dir), Clock.real * 8, 'YXZ');
      pr.core.position.copy(pr.part.position);
      pr.core.rotation.copy(pr.part.rotation);
      if (Clock.real - pr.lastTrail > 0.03) { pr.lastTrail = Clock.real; Fx.glowBit(pos.sub(pr.dir.mul(0.8)), new V3(), pr.color, 0.7, 0.18); }
      if (pr.hostile) {
        if (!pr.resolved && player && !player.dead) {
          const rp = player.pos;
          const close = Math.hypot(pos.x - rp.x, pos.z - rp.z) <= pr.radius + Config.Player.BodyRadius + 0.2 && Math.abs(pos.y - rp.y) < 4;
          if (close) {
            pr.resolved = true;
            const outcome = player.resolveProjectile({ parryable: pr.parryable, pos, dir: pr.dir, damage: pr.damage });
            if (outcome === 'parry') {
              removeProjectile(pr, rp);
              const owner = pr.owner && pr.owner.state !== 'Dead' ? pr.owner : null;
              const dir = owner ? flatUnit(owner.pos.sub(rp), pr.dir.neg()) : pr.dir.neg();
              Threats.projectile({ owner: null, origin: new V3(rp.x, pr.origin.y, rp.z).add(dir.mul(2)), dir, speed: pr.speed * 1.4, range: 70, radius: pr.radius + 0.6, damage: pr.damage * 3 + 10, hostile: false, parryable: false });
            } else if (outcome === 'hurt') removeProjectile(pr, pos);
          }
        }
      } else {
        for (const e of W.enemies) {
          if (e.state !== 'Dead' && Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) <= pr.radius + e.cfg.Radius) {
            const dealt = W.damageEnemy(e, pr.damage, { knockDir: pr.dir, knockback: 30, stagger: 0.8, breaksWindup: true, proc: true });
            W.localHit(e, 0.08, pr.dir, dealt, true);
            Cam.shake(0.3);
            removeProjectile(pr, pos);
            break;
          }
        }
      }
    }
  },
};
