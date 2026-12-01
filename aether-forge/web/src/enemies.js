// Enemies: the AI core (EnemyService), the four behaviors (Brute, Skitter, Seer, Warden) and what
// the player sees of them (EnemyViews): hit flash, flinch, windup glow, stun stars, ice, fire, death.
import * as THREE from 'three';
import { Config, Rigs, Arena, Palette, VIOLET, WHITE } from './data.js';
import { V3, CF, IDENTITY, UP, clamp, dirFromYaw, yawFromDir, flatUnit, dampAngle, rand, flatDist } from './math.js';
import { Clips, RigAnimator, boneWorld } from './anim.js';
import { RigMesh, lin, G } from './gfx.js';
import * as Fx from './fx.js';
import { Cam } from './camera.js';
import { Clock } from './clock.js';
import { Sfx } from './audio.js';
import { W, emit } from './world.js';
import { Threats } from './threats.js';
import { Procs } from './procs.js';

const MOLTEN = Palette.Molten, GOLD = Palette.Gold;
const now = () => Clock.sim;
const ARENA_R = Arena.Radius;

// ------------------------------------------------------------------ enemy object
class Enemy {
  constructor(kind, position, wave, opts = {}) {
    const cfg = Config.Enemy[kind];
    this.kind = kind;
    this.cfg = cfg;
    this.rig = Rigs[kind];
    this.restY = this.rig.rest[this.rig.root.name].py;
    wave = Math.max(1, wave || 1);
    this.wave = wave;
    const hpScale = 1 + (wave - 1) * Config.Waves.HPScale;
    this.maxHp = this.hp = Math.floor(cfg.MaxHP * hpScale * (opts.hpMult || 1) + 0.5);
    this.pos = new V3(position.x, this.restY, position.z);
    this.vy = 0;
    this.yaw = yawFromDir(flatUnit(new V3().sub(position)));
    this.vel = new V3();
    this.windupScale = Math.max(Config.Waves.MinWindupScale, 1 - (wave - 1) * Config.Waves.WindupScale);
    this.damageScale = 1 + (wave - 1) * Config.Waves.DamageScale;
    this.cooldownUntil = now() + (cfg.SpawnTime || 1) + Math.random() * 0.6;
    this.knock = new V3();
    this.flinchUntil = 0; this.stunUntil = 0; this.slowUntil = 0;
    this.attack = null; this.attackName = null; this.threat = null; this.strikeT = null;
    this.burnUntil = 0; this.burnNext = 0; this.burnDmg = 0;
    this.chillUntil = 0; this.frozenUntil = 0;
    this.breakMeter = 0; this.phase = 1; this.broken = false;
    this.mem = {};
    this.state = null;
    this.stateT = now();
    // view
    this.mesh = new RigMesh(this.rig);
    this.anim = new RigAnimator(this.rig, Clips[kind]);
    this.clips = Clips[kind];
    this.boss = cfg.Boss === true;
    this.height = this.rig.root.size.y + 0.6;
    this.glow = this.mesh.neonColor || MOLTEN;
    this.view = { lastState: null, freezeUntil: 0, flashUntil: 0, stars: null, dead: false, ice: null, hpShown: 0, trail: 1, deadAt: 0 };
    this.setState('Spawn');
    const b = Behaviors[kind];
    if (b && b.onSpawn) b.onSpawn(this);
    this.spawnFx();
  }
  alive() { return this.state !== 'Dead'; }
  get rootCF() { return CF.at(this.pos.x, this.pos.y, this.pos.z).mul(CF.yaw(this.yaw)); }
  setState(state) {
    const prev = this.state;
    if (prev === 'Windup' && state !== 'Strike' && this.threat) { Threats.cancel(this.threat); this.threat = null; }
    this.state = state;
    this.stateT = now();
  }
  spawnFx() {
    const p = new V3(this.pos.x, 0.2, this.pos.z);
    Fx.shockwave(p, this.boss ? 14 : 5, MOLTEN, 0.5);
    Fx.sparks(p.add(UP), UP, MOLTEN, this.boss ? 30 : 12, 1);
    Fx.flash(p.add(UP.mul(2)), MOLTEN, this.boss ? 12 : 5, 0.25);
  }
}

// ------------------------------------------------------------------ behaviors
const api = {
  nearestPlayer(pos) {
    const p = W.player;
    if (!p || p.dead) return [null, Infinity];
    return [p, p.pos.sub(pos).mag];
  },
  face(e, pos, sharp, dt) { e.yaw = dampAngle(e.yaw, yawFromDir(flatUnit(pos.sub(e.pos))), sharp, dt); },
  steer(e, targetPos, away) {
    const pos = e.pos;
    let desired = flatUnit(targetPos.sub(pos));
    if (away) desired = desired.neg();
    const toAnvil = new V3(Arena.AnvilPos.x - pos.x, 0, Arena.AnvilPos.z - pos.z);
    const ad = toAnvil.mag, avoidR = Arena.AnvilRadius + e.cfg.Radius + 1;
    if (ad < avoidR + 6 && desired.dot(toAnvil.div(Math.max(ad, 1e-3))) > 0.3) {
      let side = new V3(-toAnvil.z, 0, toAnvil.x).unit;
      if (side.dot(desired) < 0) side = side.neg();
      const w = clamp((avoidR + 6 - ad) / 6, 0, 1);
      desired = desired.mul(1 - w).add(side.mul(w));
    }
    const fp = pos.flat();
    const edge = fp.mag - (ARENA_R - 6);
    if (edge > 0) desired = desired.add(fp.unit.neg().mul(clamp(edge / 4, 0, 1.5)));
    let sep = new V3();
    for (const o of W.enemies) {
      if (o === e || o.state === 'Dead') continue;
      const d = new V3(pos.x - o.pos.x, 0, pos.z - o.pos.z), m = d.mag, minD = e.cfg.Radius + o.cfg.Radius + 1.5;
      if (m > 1e-3 && m < minD) sep = sep.add(d.div(m).mul((minD - m) / minD));
    }
    desired = desired.add(sep.mul(1.6));
    return desired.mag > 1e-3 ? desired.unit : desired;
  },
  startAttack(e, name, target) {
    const a = e.cfg.Attacks[name];
    const windup = a.windup * e.windupScale * (e.phase >= 2 ? 0.85 : 1);
    e.attack = a;
    e.attackName = name;
    e.target = target;
    e.strikeT = now() + windup;
    e.setState('Windup');
    e.threat = Threats.strike({
      enemy: e, shape: a.shape, range: a.range, arc: a.arc, length: a.length, width: a.width, radius: a.radius, inner: a.inner, outer: a.outer,
      t: e.strikeT, damage: Math.floor(a.damage * e.damageScale + 0.5), parryable: a.parryable, visualOnly: a.visualOnly, attack: name,
    });
  },
};

const Behaviors = {
  Brute: {
    chase(e, dt) {
      const [target, dist] = api.nearestPlayer(e.pos);
      if (!target) return null;
      api.face(e, target.pos, e.cfg.TurnSharpness, dt);
      if (dist <= e.cfg.Engage && now() >= e.cooldownUntil && !W.passive) { api.startAttack(e, 'Smash', target); return null; }
      if (dist > e.cfg.Engage) return api.steer(e, target.pos).mul(e.cfg.MoveSpeed);
      return api.steer(e, e.pos).mul(e.cfg.MoveSpeed * 0.3);
    },
  },
  Skitter: {
    onSpawn(e) { e.mem.orbit = Math.random() < 0.5 ? 1 : -1; e.mem.flipAt = 0; },
    chase(e, dt) {
      const [target, dist] = api.nearestPlayer(e.pos);
      if (!target) return null;
      const cfg = e.cfg, tpos = target.pos, t = now();
      api.face(e, tpos, cfg.TurnSharpness, dt);
      if (dist <= cfg.Engage && t >= e.cooldownUntil && !W.passive) { api.startAttack(e, 'Pounce', target); return null; }
      if (dist > cfg.OrbitRadius + 5) return api.steer(e, tpos).mul(cfg.MoveSpeed);
      if (t > e.mem.flipAt) { e.mem.flipAt = t + 1.5 + Math.random() * 2; if (Math.random() < 0.35) e.mem.orbit = -e.mem.orbit; }
      const toT = new V3(tpos.x - e.pos.x, 0, tpos.z - e.pos.z);
      const radial = toT.mag > 1e-3 ? toT.unit : new V3(0, 0, -1);
      const tangent = new V3(-radial.z, 0, radial.x).mul(e.mem.orbit);
      const dir = tangent.add(radial.mul(clamp((dist - cfg.OrbitRadius) / 3, -1, 1)));
      return api.steer(e, e.pos.add(dir.mul(5))).mul(cfg.MoveSpeed * 0.8);
    },
    onStrike(e) { e.mem.lungeUntil = e.stateT + e.attack.strike; },
    strike(e) {
      if (now() < (e.mem.lungeUntil || 0)) return dirFromYaw(e.yaw).mul(e.attack.lungeSpeed);
      return null;
    },
  },
  Caster: {
    onSpawn(e) { e.mem.casts = 0; e.mem.blinkReady = 0; e.mem.strafe = Math.random() < 0.5 ? 1 : -1; },
    chase(e, dt) {
      const [target, dist] = api.nearestPlayer(e.pos);
      if (!target) return null;
      const cfg = e.cfg, tpos = target.pos, t = now();
      api.face(e, tpos, cfg.TurnSharpness, dt);
      if (dist < 9 && t >= e.mem.blinkReady) {
        e.mem.blinkReady = t + cfg.BlinkCooldown;
        blink(e, tpos);
        e.cooldownUntil = Math.max(e.cooldownUntil, t + 0.6);
        return null;
      }
      if (t >= e.cooldownUntil && dist < 44 && !W.passive) { e.mem.casts++; api.startAttack(e, e.mem.casts % 3 === 0 ? 'Volley' : 'Bolt', target); return null; }
      if (dist < cfg.PreferredRange - 5) return api.steer(e, tpos, true).mul(cfg.MoveSpeed);
      if (dist > cfg.PreferredRange + 6) return api.steer(e, tpos).mul(cfg.MoveSpeed);
      const toT = flatUnit(tpos.sub(e.pos));
      const tangent = new V3(-toT.z, 0, toT.x).mul(e.mem.strafe);
      return api.steer(e, e.pos.add(tangent.mul(5))).mul(cfg.MoveSpeed * 0.6);
    },
    onStrike(e) {
      const a = e.attack, proj = a.projectile, target = e.target;
      const origin = e.pos.add(new V3(0, 0.8, 0)).add(dirFromYaw(e.yaw).mul(1.6));
      let baseYaw = e.yaw;
      if (target && !target.dead) baseYaw = yawFromDir(flatUnit(target.pos.sub(origin)));
      for (let i = 1; i <= proj.count; i++) {
        const off = (i - (proj.count + 1) / 2) * (proj.spread * Math.PI / 180);
        Threats.projectile({ owner: e, origin: new V3(origin.x, 2.6, origin.z), dir: dirFromYaw(baseYaw + off), speed: proj.speed, range: proj.range, radius: proj.radius, damage: Math.floor(a.damage * e.damageScale + 0.5), parryable: true, hostile: true });
      }
    },
  },
  Warden: {
    onSpawn(e) {
      e.mem.summonReady = 0;
      e.mem.lastAttack = null;
      emit('bossIntro', { enemy: e, name: e.cfg.DisplayName });
    },
    onDamaged(e) {
      if (e.phase === 1 && e.hp <= e.maxHp * 0.5) {
        e.phase = 2;
        e.mem.summonReady = now() + 3;
        emit('bossPhase', { enemy: e, phase: 2 });
        Fx.shockwave(new V3(e.pos.x, 0.3, e.pos.z), 20, VIOLET, 0.6, 8);
        Fx.screenFlash(VIOLET, 0.6, 0.4);
        Cam.shake(0.8);
        Sfx.play('Boss');
      }
    },
    chase(e, dt) {
      const [target, dist] = api.nearestPlayer(e.pos);
      if (!target) return null;
      api.face(e, target.pos, e.cfg.TurnSharpness, dt);
      if (now() >= e.cooldownUntil && !W.passive) {
        const name = wardenChoose(e, dist);
        if (name !== 'Barrage' || dist > e.cfg.Engage - 2 || Math.random() < 0.3) {
          e.mem.lastAttack = name;
          if (name === 'Summon') e.mem.summonReady = now() + 22;
          api.startAttack(e, name, target);
          return null;
        }
      }
      if (dist > e.cfg.Engage - 1.5) return api.steer(e, target.pos).mul(e.cfg.MoveSpeed * (e.phase >= 2 ? 1.25 : 1));
      return null;
    },
    onStrike(e) {
      const name = e.attackName, t = now();
      if (name === 'Slam' && e.phase >= 2) {
        Threats.strike({ shape: 'ring', center: e.pos.add(dirFromYaw(e.yaw).mul(6)), inner: 7, outer: 12.5, t: t + 0.45, damage: Math.floor(16 * e.damageScale + 0.5), parryable: false });
      } else if (name === 'Barrage') {
        const count = e.phase >= 2 ? e.attack.meteorsPhase2 : e.attack.meteors;
        const p = W.player;
        for (let i = 1; i <= count; i++) {
          let center;
          if (p && !p.dead && i <= 2) {
            const a = Math.random() * Math.PI * 2, r = i <= 1 ? 0.5 : 4 + Math.random() * 4;
            center = new V3(p.pos.x + Math.sin(a) * r, 0, p.pos.z + Math.cos(a) * r);
          } else {
            const a = Math.random() * Math.PI * 2, r = 8 + Math.random() * 38;
            center = new V3(Math.sin(a) * r, 0, Math.cos(a) * r);
          }
          Threats.strike({ shape: 'circle', center, radius: e.attack.meteorRadius, t: t + 0.85 + i * 0.13, damage: Math.floor(e.attack.damage * e.damageScale + 0.5), parryable: false, element: 'Meteor' });
        }
      } else if (name === 'Summon') {
        for (let i = 1; i <= 2; i++) {
          const a = e.yaw + (i === 1 ? 1.2 : -1.2);
          let f = new V3(e.pos.x + Math.sin(a) * 7, 0, e.pos.z + Math.cos(a) * 7);
          if (f.mag > 50) f = f.unit.mul(50);
          Enemies.spawn('Skitter', f, e.wave);
        }
      }
    },
    onDeath(e) { emit('bossSlain', { pos: e.pos, name: e.cfg.DisplayName }); },
  },
};

function wardenChoose(e, dist) {
  const opts = [];
  if (dist <= e.cfg.Engage) { opts.push(['Slam', 5]); opts.push(['Sweep', dist < 9 ? 4 : 2]); }
  else opts.push(['Barrage', 4]);
  if (dist > 6) opts.push(['Barrage', 1]);
  if (e.phase >= 2 && now() >= e.mem.summonReady) opts.push(['Summon', 3]);
  let total = 0;
  for (const o of opts) { if (o[0] === e.mem.lastAttack) o[1] *= 0.4; total += o[1]; }
  let r = Math.random() * total;
  for (const o of opts) { r -= o[1]; if (r <= 0) return o[0]; }
  return opts[0][0];
}

function blink(e, awayFrom) {
  let best = null, bestScore = -Infinity;
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2, r = 16 + Math.random() * 10;
    const p = new V3(awayFrom.x + Math.sin(a) * r, 0, awayFrom.z + Math.cos(a) * r);
    const m = p.flat().mag;
    if (m < 50 && m > 8) {
      const score = p.sub(awayFrom).flat().mag - p.sub(e.pos).flat().mag * 0.2;
      if (score > bestScore) { best = p; bestScore = score; }
    }
  }
  if (!best) return;
  const from = e.pos;
  e.pos = new V3(best.x, e.restY, best.z);
  e.knock = new V3();
  e.vy = 0;
  // blink visuals
  for (const p of [from, e.pos]) {
    Fx.flash(p.add(UP.mul(1.5)), { r: 0.3, g: 1, b: 0.85 }, 6, 0.2);
    Fx.sparks(p.add(UP), UP, { r: 0.3, g: 1, b: 0.85 }, 14, 0.8);
  }
  Fx.beam(from.add(UP.mul(1.5)), e.pos.add(UP.mul(1.5)), { r: 0.3, g: 1, b: 0.85 }, 0.2, 0.25);
  Sfx.play('Glint', 0.7);
}

// ------------------------------------------------------------------ service
export const Enemies = {
  list: W.enemies,
  spawn(kind, pos, wave, opts) {
    const e = new Enemy(kind, pos, wave, opts);
    W.enemies.push(e);
    return e;
  },
  alive() { return W.enemies.filter(e => e.state !== 'Dead'); },
  count() { let n = 0; for (const e of W.enemies) if (e.state !== 'Dead') n++; return n; },
  boss() { return W.enemies.find(e => e.boss && e.state !== 'Dead') || null; },
  nearby(pos, radius, exclude, max) {
    const list = [];
    for (const e of W.enemies) if (e !== exclude && e.state !== 'Dead') { const d = e.pos.sub(pos).mag; if (d <= radius) list.push([e, d]); }
    list.sort((a, b) => a[1] - b[1]);
    return list.slice(0, max || list.length).map(x => x[0]);
  },
  killAll(silent) {
    for (const e of W.enemies) if (e.state !== 'Dead') die(e, null, 'Debug');
    if (silent) { for (const e of W.enemies) e.mesh.dispose(), cleanupView(e); W.enemies.length = 0; }
  },
  applyStatus(e, kind, opts) {
    if (e.state === 'Dead') return;
    const t = now();
    if (kind === 'burn') { e.burnUntil = t + opts.duration; e.burnDmg = Math.max(e.burnDmg, opts.tick); if (e.burnNext < t) e.burnNext = t + 0.5; }
    else if (kind === 'chill') e.chillUntil = Math.max(e.chillUntil, t + opts.duration);
    else if (kind === 'freeze') {
      if (e.boss) { Enemies.applyStatus(e, 'chill', { duration: opts.duration }); return; }
      const was = t < e.frozenUntil;
      e.frozenUntil = Math.max(e.frozenUntil, t + opts.duration);
      if (!was && (e.state === 'Windup' || e.state === 'Strike')) e.setState('Chase');
    }
  },
  // returns the damage actually dealt
  damage(e, amount, player, opts = {}) {
    if (e.state === 'Dead' || e.state === 'Spawn') return 0;
    if (e.state === 'Stunned') amount *= e.boss ? 1.5 : 1.25;
    if (now() < e.frozenUntil) amount *= 1.25;
    amount = Math.floor(amount + 0.5);
    e.hp -= amount;
    e.view.hpShown = 3;
    if (player) { if (opts.dot || opts.proc) player.run.damage += amount; else player.noteHit(amount); }
    if (e.hp <= 0) {
      die(e, player, 'Killed');
      e.knock = (opts.knockDir || new V3()).mul((opts.knockback || 0) * 0.5);
      return amount;
    }
    const b = Behaviors[e.kind];
    if (b.onDamaged) b.onDamaged(e, amount);
    if (e.boss && !opts.dot) addBreak(e, opts.heavy ? e.cfg.BreakHeavy : e.cfg.BreakLight);
    const massScale = 30 / (e.cfg.Mass || 30);
    e.knock = e.knock.add((opts.knockDir || new V3()).mul((opts.knockback || 0) * massScale));
    if (opts.launch && opts.launch > 0 && massScale > 0.2) e.vy = opts.launch * Math.min(massScale, 1.6);
    const stagger = opts.stagger || 0;
    if (opts.dot || now() < e.frozenUntil) return amount;
    if (e.state === 'Windup' && !opts.breaksWindup) return amount;
    if (e.state === 'Stunned') return amount;
    if (stagger > 0 && stagger >= (e.cfg.StaggerThreshold || 0)) {
      e.flinchUntil = now() + stagger;
      if (e.state !== 'Flinch') e.setState('Flinch'); else e.stateT = now();
    }
    return amount;
  },
  onParried(e) {
    if (e.state === 'Dead') return;
    const p = W.player;
    if (e.boss) {
      e.knock = e.knock.add(flatUnit(e.pos.sub(p.pos)).mul(6));
      addBreak(e, e.cfg.BreakParry);
      if (e.state !== 'Stunned') e.setState('Recover');
    } else {
      e.stunUntil = now() + e.cfg.ParryStun;
      e.setState('Stunned');
      e.knock = e.knock.add(flatUnit(e.pos.sub(p.pos)).mul(18));
    }
    Procs.onParry(e);
  },
  onLocalHit(e, hitstop, dirWorld, damage, isBig) {
    const v = e.view;
    if (v.dead) return;
    v.flashUntil = Clock.real + 0.07;
    v.freezeUntil = Clock.real + hitstop;
    e.anim.freeze(true, (isBig ? 0.35 : 0.18) * (e.boss ? 0.5 : 1));
    const l = e.rootCF.vecToObj(dirWorld);
    e.anim.addFlinch(new V3(l.x, 0, l.z), (isBig ? 1.2 : 0.7) * (e.boss ? 0.3 : 1));
    if (damage) Fx.number(e.pos.add(new V3(0, e.height - e.rig.root.size.y / 2 - 1, 0)), String(Math.floor(damage + 0.5)), isBig ? GOLD : WHITE, isBig);
  },
  update(dt) { for (const e of W.enemies.slice()) updateAI(e, dt); },
  updateViews(dt, simDt) {
    for (let i = W.enemies.length - 1; i >= 0; i--) {
      const e = W.enemies[i];
      updateView(e, dt, simDt);
      if (e.state === 'Dead' && Clock.sim - e.view.deadAt > (e.boss ? 1.6 : 0.8)) {
        cleanupView(e);
        e.mesh.dispose();
        W.enemies.splice(i, 1);
      }
    }
  },
};

function addBreak(e, amount) {
  if (!e.boss || e.state === 'Stunned' || e.state === 'Dead') return;
  e.breakMeter = Math.min(e.cfg.BreakMax, e.breakMeter + amount);
  if (e.breakMeter >= e.cfg.BreakMax) {
    e.breakMeter = 0;
    e.stunUntil = now() + e.cfg.BrokenTime;
    e.broken = true;
    e.setState('Stunned');
    emit('bossBroken', e);
    Fx.callout(e.pos.add(UP.mul(6)), 'BROKEN!', GOLD);
    Fx.shockwave(new V3(e.pos.x, 0.3, e.pos.z), 16, GOLD, 0.5, 6);
    Fx.screenFlash(GOLD, 0.6, 0.3);
    Cam.shake(0.7);
    Sfx.play('Parry', 1.2);
  }
}

function die(e, killer, reason) {
  if (e.state === 'Dead') return;
  e.setState('Dead');
  e.hp = 0;
  e.view.deadAt = Clock.sim;
  emit('enemyDied', { e, reason });
  if (killer) { killer.addOre(1); killer.run.kills++; }
  if (reason === 'RingOut') Fx.callout(e.pos.add(UP.mul(4)), 'RING OUT!', GOLD);
  const b = Behaviors[e.kind];
  if (b.onDeath && reason !== 'Debug') b.onDeath(e, killer);
}

function updateAI(e, dt) {
  if (dt <= 0) return;
  if (e.state === 'Dead') {
    e.knock = e.knock.mul(Math.exp(-4 * dt));
    integrate(e, e.knock, dt);
    return;
  }
  const t = now(), cfg = e.cfg, b = Behaviors[e.kind];
  if (e.pos.y < Arena.KillY) { die(e, null, 'RingOut'); return; }
  if (t < e.burnUntil && t >= e.burnNext) {
    e.burnNext = t + 0.5;
    Enemies.damage(e, e.burnDmg, W.player, { dot: true, stagger: 0 });
    Fx.number(e.pos.add(new V3(0, e.height * 0.6, 0)), String(Math.floor(e.burnDmg + 0.5)), { r: 1, g: 0.55, b: 0.2 }, false);
    if (e.state === 'Dead') return;
  }
  if (t < e.frozenUntil) {
    e.stateT += dt; e.cooldownUntil += dt; e.stunUntil += dt; e.flinchUntil += dt;
    if (e.strikeT) e.strikeT += dt;
    e.knock = e.knock.mul(Math.exp(-10 * dt));
    integrate(e, e.knock, dt);
    return;
  }
  let timeScale = 1;
  if (t < e.chillUntil) timeScale *= 0.65;
  const sdt = dt * timeScale;
  let move = null;
  const s = e.state;
  if (s === 'Spawn') { if (t - e.stateT >= (cfg.SpawnTime || 1)) e.setState('Chase'); }
  else if (s === 'Chase') move = b.chase(e, sdt);
  else if (s === 'Windup') {
    const a = e.attack;
    const progress = (t - e.stateT) / Math.max(e.strikeT - e.stateT, 0.01);
    const tgt = e.target;
    if (a && progress < (a.track || 0) && tgt && !tgt.dead) api.face(e, tgt.pos, cfg.TurnSharpness * 0.9, sdt);
    if (b.windup) move = b.windup(e, sdt);
    if (t >= e.strikeT) {
      e.setState('Strike');
      e.threat = null;
      if (a && a.lurch) e.knock = e.knock.add(dirFromYaw(e.yaw).mul(a.lurch));
      if (b.onStrike) b.onStrike(e);
      if (e.attackName === 'Smash' || e.attackName === 'Slam') strikeFx(e);
    }
  } else if (s === 'Strike') {
    if (b.strike) move = b.strike(e, sdt);
    if (t - e.stateT >= ((e.attack && e.attack.strike) || 0.25)) e.setState('Recover');
  } else if (s === 'Recover') {
    if (t - e.stateT >= ((e.attack && e.attack.recover) || 0.6)) {
      e.cooldownUntil = t + cfg.Cooldown * (0.7 + Math.random() * 0.6) * (e.phase >= 2 ? 0.75 : 1);
      e.setState('Chase');
    }
  } else if (s === 'Stunned') {
    if (t >= e.stunUntil) { e.cooldownUntil = t + 0.6; e.broken = false; e.setState('Chase'); }
  } else if (s === 'Flinch') {
    if (t >= e.flinchUntil) e.setState('Chase');
  }
  if (timeScale < 1) {
    const lost = dt - sdt;
    e.stateT += lost;
    if (e.strikeT && e.state === 'Windup') e.strikeT += lost;
    e.stunUntil += lost; e.flinchUntil += lost;
  }
  e.knock = e.knock.mul(Math.exp(-6 * dt));
  if (e.knock.mag < 0.3) e.knock = new V3();
  const v = (move || new V3()).mul(timeScale).add(e.knock);
  integrate(e, v, dt);
}

// kinematic body: horizontal velocity + gravity, floor at y=0 inside the arena, falls off the edge
function integrate(e, v, dt) {
  e.vel = v;
  let p = e.pos.add(new V3(v.x * dt, 0, v.z * dt));
  const fd = Math.hypot(p.x, p.z);
  const onIsland = fd < ARENA_R + e.cfg.Radius * 0.2;
  e.vy -= 196.2 * dt;
  let y = p.y + e.vy * dt;
  if (onIsland && y <= e.restY && p.y >= e.restY - 1.5) { y = e.restY; e.vy = 0; }
  p = new V3(p.x, y, p.z);
  // anvil pedestal is solid
  const ad = Math.hypot(p.x, p.z), minA = 3.4 + e.cfg.Radius * 0.8;
  if (ad < minA && p.y < e.restY + 2) p = ad > 1e-3 ? new V3(p.x / ad * minA, p.y, p.z / ad * minA) : new V3(0, p.y, minA);
  e.pos = p;
}

function strikeFx(e) {
  const f = dirFromYaw(e.yaw), k = e.boss ? 2 : 1;
  const p = new V3(e.pos.x, 0.3, e.pos.z).add(f.mul(4 * k));
  Fx.dust(p, 10 * k, null, 1.2 * k);
  Sfx.play('Slam', e.boss ? 1 : 0.6);
  if (e.boss) { Fx.shockwave(new V3(p.x, 0.2, p.z), 10, VIOLET, 0.35, 6); Cam.shake(0.45); }
  else Cam.shake(0.12);
}

// ------------------------------------------------------------------ views
const starGeo = new THREE.OctahedronGeometry(0.32, 0);
let starMat = null, iceMat = null;
function makeStars(e, n) {
  if (!starMat) starMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...lin(GOLD, 2.5)) });
  e.view.stars = [];
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(starGeo, starMat); G.scene.add(m); e.view.stars.push(m); }
}
function removeStars(e) {
  if (e.view.stars) { for (const s of e.view.stars) G.scene.remove(s); e.view.stars = null; }
}
function cleanupView(e) {
  removeStars(e);
  if (e.view.ice) { G.scene.remove(e.view.ice); e.view.ice = null; }
  if (e.view.hpEl) { e.view.hpEl.remove(); e.view.hpEl = null; }
}
function shatter(e) {
  const v = e.view;
  if (v.dead) return;
  v.dead = true;
  removeStars(e);
  if (v.ice) { G.scene.remove(v.ice); v.ice = null; }
  e.mesh.setVisible(false);
  const pos = e.pos, k = e.boss ? 2.2 : e.cfg.Radius / 2;
  Fx.flash(pos.add(new V3(0, 3 * k, 0)), e.glow, 9 * k, 0.22);
  Fx.debris(pos.add(new V3(0, 2 * k, 0)), [{ r: 0.165, g: 0.15, b: 0.19 }, { r: 0.3, g: 0.27, b: 0.3 }], Math.floor(14 * Math.max(k, 0.6)), 1.3 * k, 38);
  Fx.debris(pos.add(new V3(0, 3 * k, 0)), [e.glow], Math.floor(8 * Math.max(k, 0.6)), 0.6 * k, 46, true);
  Fx.sparks(pos.add(new V3(0, 3 * k, 0)), UP, e.glow, 30, 1.3);
  if (pos.y > -5) Fx.shockwave(new V3(pos.x, 0, pos.z), 10 * Math.max(k, 0.7), e.glow, 0.4);
  if (e.boss) { Cam.shake(0.9); Fx.screenFlash(WHITE, 0.3, 0.4); Clock.slowmo(0.25, 1.4); }
  Sfx.play('EnemyDie', e.boss ? 1.6 : 1);
}

function attackClips(e, attack) {
  const entry = e.clips.attackClips && attack && e.clips.attackClips[attack];
  return entry || ['Windup', 'Strike', 'Recover'];
}

function updateView(e, dt, simDt) {
  const v = e.view;
  if (e.state === 'Dead') { shatter(e); updateHp(e, dt); return; }
  const t = now(), elapsed = t - e.stateT, cfg = e.cfg, state = e.state;
  if (state !== v.lastState) {
    if (v.lastState === 'Stunned') removeStars(e);
    if (state === 'Stunned') makeStars(e, e.boss ? 5 : 3);
    e.anim.stop(0.1);
    v.lastState = state;
  }
  // status effects
  const frozen = t < e.frozenUntil, burning = t < e.burnUntil, chilled = t < e.chillUntil;
  if (burning && Math.random() < dt * 40) Fx.fire(e.pos.add(new V3(0, -e.restY + 1, 0)), e.cfg.Radius * 0.7, 1);
  if (frozen && !v.ice) {
    if (!iceMat) iceMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(...lin({ r: 0.73, g: 0.9, b: 1 })), roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55, emissive: new THREE.Color(0.05, 0.15, 0.3) });
    const h = e.rig.root.size.y + 1.6;
    v.ice = new THREE.Mesh(new THREE.BoxGeometry(cfg.Radius * 2.6, h, cfg.Radius * 2.6), iceMat);
    G.scene.add(v.ice);
    e.anim.freeze(true, 0);
    Fx.sparks(e.pos, UP, { r: 0.8, g: 0.94, b: 1 }, 20, 0.8);
    Sfx.play('CrystalHit', 0.8);
  } else if (!frozen && v.ice) {
    G.scene.remove(v.ice);
    v.ice.geometry.dispose();
    v.ice = null;
    e.anim.freeze(false);
    Fx.debris(e.pos.add(new V3(0, 1, 0)), [{ r: 0.73, g: 0.9, b: 1 }, { r: 0.9, g: 0.97, b: 1 }], 10, 0.8, 26, true);
  }
  if (v.ice) { v.ice.position.set(e.pos.x, e.pos.y + 0.8, e.pos.z); v.ice.rotation.y = e.yaw; }

  if (v.freezeUntil > Clock.real || frozen) e.anim.update(0);
  else {
    if (e.anim.frozen) e.anim.freeze(false);
    const speed = e.vel.flat().mag;
    const loco = { speed };
    const [wc, sc, rc] = attackClips(e, e.attackName);
    if (state === 'Spawn' && e.clips.clips.Spawn) { e.anim.setTime('Spawn', elapsed / (cfg.SpawnTime || 1)); e.anim.update(simDt, loco); }
    else if (state === 'Windup') {
      const u = clamp(elapsed / Math.max(e.strikeT - e.stateT, 0.05), 0, 1);
      e.anim.setTime(wc, u);
      const amp = 0.12 * u * (e.boss ? 2 : 1);
      e.anim.lean = simDt > 0 ? CF.at((Math.random() - 0.5) * amp, 0, (Math.random() - 0.5) * amp) : e.anim.lean;
      e.anim.update(simDt, { speed: 0 });
    } else if (state === 'Strike') { e.anim.lean = IDENTITY; e.anim.setTime(sc, elapsed); e.anim.update(simDt, { speed: 0 }); }
    else if (state === 'Recover') { e.anim.setTime(rc, elapsed); e.anim.update(simDt, { speed: 0 }); }
    else if (state === 'Stunned') { e.anim.lean = IDENTITY; e.anim.update(simDt, loco, e.clips.stunned(Clock.real)); }
    else { e.anim.lean = IDENTITY; e.anim.update(simDt, loco); }
  }
  e.mesh.pose(boneWorld(e.rig, e.anim.transforms, e.rootCF));

  if (v.stars) {
    const head = e.pos.add(new V3(0, e.height - e.rig.root.size.y / 2 + 0.6, 0));
    const r = e.boss ? 4 : 1.8;
    v.stars.forEach((s, i) => {
      const a = Clock.real * 5 + (i * Math.PI * 2) / v.stars.length;
      s.position.set(head.x + Math.cos(a) * r, head.y + Math.sin(a * 2) * 0.2, head.z + Math.sin(a) * r);
      s.rotation.set(a, a, 0);
    });
  }
  // tint: white hit flash > windup glow > stun shimmer > chill
  if (Clock.real < v.flashUntil) e.mesh.tint([1, 1, 1], 1.1);
  else if (state === 'Windup') {
    const u = clamp(1 - (e.strikeT - t) / 0.8, 0, 1);
    const a = cfg.Attacks[e.attackName || ''];
    const parryable = !a || a.parryable;
    e.mesh.tint(lin(parryable ? MOLTEN : VIOLET), 0.32 * u * u + (u > 0.9 ? 0.1 : 0));
  } else if (state === 'Stunned') e.mesh.tint(lin(GOLD), 0.12 + 0.08 * Math.sin(Clock.real * 12));
  else if (chilled || frozen) e.mesh.tint(lin({ r: 0.59, g: 0.86, b: 1 }), 0.3);
  else if (burning) e.mesh.tint(lin({ r: 1, g: 0.4, b: 0.1 }), 0.15 + 0.1 * Math.sin(Clock.real * 20));
  else e.mesh.tint([0, 0, 0], 0);
  updateHp(e, dt);
}

// HP bar over the enemy (DOM); bosses use the big HUD bar
let hpLayer = null, project = null;
export function setHpLayer(el, projector) { hpLayer = el; project = projector; }
function updateHp(e, dt) {
  const v = e.view;
  if (e.boss || !hpLayer) return;
  if (!v.hpEl) {
    v.hpEl = document.createElement('div');
    v.hpEl.className = 'ehp';
    v.hpEl.innerHTML = '<i class="t"></i><i class="f"></i>';
    hpLayer.appendChild(v.hpEl);
    v.fillEl = v.hpEl.children[1];
    v.trailEl = v.hpEl.children[0];
  }
  const frac = clamp(e.hp / e.maxHp, 0, 1);
  v.hpShown -= dt;
  const show = !v.dead && (v.hpShown > 0 || frac < 1) && e.state !== 'Spawn';
  const s = show ? project(e.pos.add(new V3(0, e.height - e.restY + 0.8, 0))) : null;
  if (!s) { v.hpEl.style.display = 'none'; return; }
  v.hpEl.style.display = 'block';
  v.hpEl.style.transform = `translate(${s.x}px,${s.y}px)`;
  v.trail += (frac - v.trail) * (1 - Math.exp(-5 * dt));
  v.fillEl.style.width = frac * 100 + '%';
  v.trailEl.style.width = v.trail * 100 + '%';
}

export { api as EnemyApi };
