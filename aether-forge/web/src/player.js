// The warrior-smith: move state machine and feel (Combat.luau) + HP/ore/build (CharacterService).
// States: Free | Attack | Dash | Parry | Riposte | Hurt | Dead
import { Config, Moves, Rigs, Weapons, Palette, WHITE } from './data.js';
import { V3, CF, IDENTITY, UP, clamp, dirFromYaw, yawFromDir, flatUnit, dampAngle, flatDist, Ease, rand } from './math.js';
import { Clips, RigAnimator, boneWorld } from './anim.js';
import { RigMesh, lin } from './gfx.js';
import * as Fx from './fx.js';
import { Cam } from './camera.js';
import { Clock } from './clock.js';
import { Input } from './input.js';
import { Upgrades } from './upgrades.js';
import { Sfx } from './audio.js';
import { W, emit } from './world.js';
import { Enemies } from './enemies.js';
import { Crystals } from './crystals.js';
import { Procs } from './procs.js';
import { Profile } from './meta.js';

const AETHER = Palette.Aether, GOLD = Palette.Gold, DANGER = Palette.Danger;
const REST_Y = Rigs.Player.rest[Rigs.Player.root.name].py;
const rad = Math.PI / 180;

function scaledWeapon(def, scale) {
  if (scale === 1) return def;
  const GUARD = -0.5;
  const sz = z => (z < GUARD ? GUARD + (z - GUARD) * scale : z);
  const parts = def.parts.map(p => {
    const pos = p.cf.pos;
    if (pos.z < GUARD) return Object.assign({}, p, { cf: CF.at(pos.x, pos.y, sz(pos.z)).mul(p.cf.rot), size: new V3(p.size.x, p.size.y, p.size.z * scale) });
    return p;
  });
  return Object.assign({}, def, { parts, trailTip: new V3(def.trailTip.x, def.trailTip.y, sz(def.trailTip.z)) });
}

export class Player {
  constructor() {
    this.rig = Rigs.Player;
    this.mesh = new RigMesh(this.rig, { weapon: Weapons.EmberBlade });
    this.anim = new RigAnimator(this.rig, Clips.Player);
    this.trail = new Fx.Trail(26);
    this.pos = new V3(0, REST_Y, 20);
    this.vel = new V3();
    this.prevVel = new V3();
    this.leanCF = IDENTITY;
    this.world = null;
    this.reset();
  }

  // ------------------------------------------------------------ run state (CharacterService.resetPlayer)
  reset() {
    const perks = Profile.perks();
    this.metaHp = 10 * (perks.vitality || 0);
    this.metaDamage = 1 + 0.05 * (perks.edge || 0);
    this.metaSpeed = 1 + 0.04 * (perks.fleet || 0);
    this.discount = perks.smith || 0;
    this.maxHp = Config.Player.MaxHP + this.metaHp;
    this.hp = this.maxHp;
    this.ore = { Aether: 3 * (perks.prospector || 0), Fire: 0, Storm: 0, Frost: 0 };
    this.dead = false;
    this.build = {};
    this.stats = Upgrades.stats({});
    this.forgeCount = 0;
    this.weaponId = 'EmberBlade';
    this.run = { kills: 0, damage: 0, crystals: 0, ore: { Aether: 0, Fire: 0, Storm: 0, Frost: 0 }, parries: 0, forged: 0, bestCombo: 0, combo: 0, comboAt: -100, bosses: 0, started: Clock.sim };
    this.applyWeapon();
    // combat state
    this.state = 'Free';
    this.move = null;
    this.moveT = 0;
    this.swingId = 0;
    this.hitSet = new Set();
    this.attackYaw = 0;
    this.facingYaw = 0;
    this.lockTarget = null;
    this.comboNext = null;
    this.comboExpire = 0;
    this.lastDashReal = -100;
    this.lastParryReal = -100;
    this.dashDir = new V3(0, 0, -1);
    this.dashT = -100;
    this.parryT = -100;
    this.hurtUntil = 0;
    this.riposteUntil = 0;
    this.knockVel = new V3();
    this.lastAfterimage = 0;
    this.swingSoundDone = false;
    this.slamDone = false;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.dashCharge = 1;
    this.pos = new V3(0, REST_Y, 20);
    this.vel = new V3();
    this.anim.stop(0);
    this.anim.lean = IDENTITY;
    this.trail.enabled = false;
    Input.clear();
    Cam.snap();
  }

  applyWeapon() {
    const id = Upgrades.weaponFor(this.build);
    const def = scaledWeapon(Weapons[id], this.stats.reach);
    this.weaponDef = def;
    this.weaponId = id;
    this.glow = def.glow || AETHER;
    this.mesh.build(def);
  }
  applyBuild() {
    const oldWeapon = this.weaponId, oldReach = this.stats.reach;
    this.stats = Upgrades.stats(this.build);
    this.maxHp = Config.Player.MaxHP + this.stats.maxHpBonus + this.metaHp;
    this.dashCharge = Math.min(this.dashCharge, this.stats.dashCharges);
    if (Upgrades.weaponFor(this.build) !== oldWeapon || this.stats.reach !== oldReach) this.applyWeapon();
  }
  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }
  addOre(n, el = 'Aether') { this.ore[el] += n; this.run.ore[el] += n; emit('ore', { el, n }); }
  noteHit(dmg) {
    const r = this.run;
    r.damage += dmg;
    if (Clock.sim - r.comboAt > 2.4) r.combo = 0;
    r.combo += 1;
    r.comboAt = Clock.sim;
    r.bestCombo = Math.max(r.bestCombo, r.combo);
  }
  alive() { return !this.dead; }
  get rootCF() { return CF.at(this.pos.x, this.pos.y, this.pos.z).mul(CF.yaw(this.facingYaw)); }
  facingDir() { return dirFromYaw(this.facingYaw); }

  // ------------------------------------------------------------ targeting
  findLock(aimDir) {
    const rp = this.pos;
    let best = null, bestScore = Infinity;
    const range = Config.Feel.SoftLockRange, maxAng = Config.Feel.SoftLockAngle;
    const consider = (target, pos, radius, bias) => {
      const d = pos.sub(rp).flat();
      const dist = d.mag;
      if (dist > range + radius || dist < 0.05) return;
      const ang = Math.acos(clamp(aimDir.dot(d.div(dist)), -1, 1)) / rad;
      if (ang > maxAng) return;
      const score = ang / maxAng + (dist / range) * 0.7 + bias;
      if (score < bestScore) { best = { target, radius }; bestScore = score; }
    };
    for (const e of Enemies.alive()) consider(e, e.pos, e.cfg.Radius, 0);
    for (const c of Crystals.alive()) consider(c, c.pos, 2, 0.35);
    return best;
  }
  aimFor(useLock) {
    let aim = Input.aimDirection(this.pos, Input.move, this.facingDir());
    aim = flatUnit(aim, this.facingDir());
    this.lockTarget = null;
    if (useLock) {
      this.lockTarget = this.findLock(aim);
      if (this.lockTarget) aim = flatUnit(this.lockTarget.target.pos.sub(this.pos), aim);
    }
    return aim;
  }

  // ------------------------------------------------------------ hitboxes
  inHitbox(m, pos, radius) {
    const rp = this.pos;
    if (Math.abs(pos.y - rp.y) > 8) return false;
    const f = dirFromYaw(this.attackYaw);
    const h = m.hit, st = this.stats;
    if (h.shape === 'arc') {
      const d = pos.sub(rp).flat();
      const dist = d.mag;
      if (dist - radius > h.range * st.reach) return false;
      if (dist < radius + 1) return true;
      const ang = Math.acos(clamp(f.dot(d.div(dist)), -1, 1)) / rad;
      const widen = Math.asin(clamp(radius / dist, 0, 1)) / rad;
      return ang <= h.arc / 2 + widen;
    }
    const c = rp.add(f.mul((h.offset || 0) * st.reach));
    const r = h.radius * st.reach * (m.kind === 'Heavy' ? st.slamRadius : 1);
    return pos.sub(c).flat().mag - radius <= r;
  }
  cutAcross(m, f) {
    const across = f.cross(UP);
    if (m.name === 'Light1') return across.add(UP.mul(0.3)).unit;
    if (m.name === 'Light2') return across.sub(UP.mul(0.3)).unit;
    if (m.kind === 'Heavy') return UP.add(across.mul(0.25)).unit;
    return across;
  }
  detectHits() {
    const m = this.move;
    if (!m || !m.hit || this.moveT < m.active[0] || this.moveT > m.active[1]) return;
    const newEnemies = [], newCrystals = [];
    for (const e of Enemies.alive()) {
      if (!this.hitSet.has(e) && this.inHitbox(m, e.pos, e.cfg.Radius)) { this.hitSet.add(e); newEnemies.push(e); }
    }
    for (const c of Crystals.alive()) {
      if (!this.hitSet.has(c) && this.inHitbox(m, c.pos, 2)) { this.hitSet.add(c); newCrystals.push(c); }
    }
    if (!newEnemies.length && !newCrystals.length) return;
    const f = dirFromYaw(this.attackYaw);
    const isBig = m.kind === 'Heavy' || m.name === 'Light3';
    const riposte = Clock.sim < this.riposteUntil;
    const st = this.stats;
    if (newEnemies.length) {
      const hs = Config.Feel[m.hitstop] || 0.05;
      Clock.hitstop(hs);
      Cam.shake(Config.Feel[m.shake] || 0.2);
      Cam.kickDir(f, isBig ? 0.6 : 0.25);
      if (isBig) { Cam.punch(-4); Fx.grade(0.1, 0.25, 0.04, 0.2); }
      let mult = riposte ? Config.Player.RiposteDamageMult + st.riposteBonus : 1;
      mult *= m.kind === 'Heavy' ? st.heavyMult : st.lightMult;
      mult *= this.metaDamage;
      for (const e of newEnemies) {
        const epos = e.pos;
        const dir = flatUnit(epos.sub(this.pos), f);
        const knockDir = flatUnit(epos.sub(m.hit.shape === 'circle' ? this.pos.add(f.mul((m.hit.offset || 0) * st.reach)) : this.pos), f);
        const dealt = Enemies.damage(e, m.damage * mult, this, {
          knockDir, knockback: m.knockback, launch: m.launch, stagger: m.stagger, breaksWindup: m.breaksWindup, heavy: m.kind === 'Heavy',
        });
        Enemies.onLocalHit(e, hs, dir, dealt, isBig || riposte);
        if (e.state !== 'Dead') {
          if (st.ignite > 0) Enemies.applyStatus(e, 'burn', { tick: 4 * (1 + 0.5 * (st.ignite - 1)), duration: 2 });
          if (st.frostEdge > 0) Enemies.applyStatus(e, 'chill', { duration: 2 });
          if (m.kind === 'Heavy' && st.frostSlam > 0) Enemies.applyStatus(e, 'freeze', { duration: 1.5 + 0.75 * (st.frostSlam - 1) });
          Procs.onHit(e, st);
        }
        const impact = epos.add(UP.mul(1.2)).sub(dir.mul(1.4));
        const color = riposte ? GOLD : this.glow;
        Fx.sparks(impact, dir.neg().add(UP.mul(0.4)).unit, color, isBig ? 28 : 16, isBig ? 1.4 : 1);
        Fx.flash(impact, WHITE, isBig ? 7 : 3.6, 0.1);
        Fx.cutLine(impact, this.cutAcross(m, f), color, isBig ? 10 : 7, 0.16);
      }
      if (st.leech > 0) this.heal(newEnemies.length * st.leech);
      Sfx.play(isBig ? 'HitBig' : 'Hit');
      this.comboCount += newEnemies.length;
      this.comboTimer = 2.4;
      emit('combo', this.comboCount);
    }
    for (const c of newCrystals) {
      const dir = flatUnit(c.pos.sub(this.pos), f);
      if (!newEnemies.length) { Clock.hitstop(Config.Feel.HitstopCrystal); Cam.shake(0.14); }
      Fx.sparks(c.pos.sub(dir.mul(1.5)), dir.neg().add(UP).unit, c.color, 14, 0.9);
      Fx.flash(c.pos.sub(dir.mul(1.2)), c.color, 3, 0.1);
      Sfx.play('CrystalHit');
      Crystals.damage(c, m.crystalDamage || 1, this, dir);
    }
  }

  // ------------------------------------------------------------ moves
  setTrail(on, gold) {
    if (on && !this.trail.enabled) this.trail.color = lin(gold ? GOLD : this.glow, 2.2);
    this.trail.enabled = on;
  }
  startAttack(name) {
    const m = Moves[name];
    this.move = m;
    this.state = 'Attack';
    this.moveT = 0;
    this.swingId++;
    this.hitSet = new Set();
    this.swingSoundDone = false;
    this.slamDone = false;
    const aim = this.aimFor(true);
    this.attackYaw = yawFromDir(aim);
    this.facingYaw = this.attackYaw;
    this.anim.play(m.clip, { fadeIn: 0.035, speed: this.stats.attackSpeed });
    if (name === 'Light3') Procs.shockwave(this);
    this.comboNext = m.next;
    this.comboExpire = Clock.sim + m.length / this.stats.attackSpeed + (m.comboGrace || 0);
  }
  startDash() {
    const md = Input.move;
    this.dashDir = md.mag > 0.1 ? flatUnit(md) : this.aimFor(false);
    this.move = Moves.Dash;
    this.state = 'Dash';
    this.moveT = 0;
    this.facingYaw = yawFromDir(this.dashDir);
    this.lastDashReal = Clock.real;
    this.dashCharge -= 1;
    this.dashT = Clock.sim;
    Procs.emberTrail(this);
    this.anim.play('Dash', { fadeIn: 0.02 });
    this.setTrail(false);
    Sfx.play('Dash');
    Cam.punch(3);
    Fx.afterimage(this.mesh, this.glow, 0.3);
    Fx.dust(new V3(this.pos.x, 0.3, this.pos.z), 6);
    this.lastAfterimage = Clock.real;
  }
  startParry() {
    const aim = this.aimFor(true);
    this.facingYaw = yawFromDir(aim);
    this.move = Moves.Parry;
    this.state = 'Parry';
    this.moveT = 0;
    this.lastParryReal = Clock.real;
    this.parryT = Clock.sim;
    this.anim.play('Parry', { fadeIn: 0.025 });
    this.setTrail(false);
    Sfx.play('Swing', 0.5);
  }
  canDashCancel() {
    const s = this.state;
    if (s === 'Free' || s === 'Riposte') return true;
    if (s === 'Attack') {
      const dc = this.move.dashCancel;
      if (dc === 'any') return true;
      if (Array.isArray(dc)) for (const w of dc) if (this.moveT >= w[0] && this.moveT <= w[1]) return true;
      return false;
    }
    if (s === 'Hurt') return this.moveT >= Config.Player.HurtStun;
    return false;
  }
  tryAction(action) {
    const s = this.state, m = this.move;
    if (s === 'Dead') return false;
    if (s === 'Hurt' && this.moveT < Config.Player.HurtStun) return false;
    if (action === 'Dash') {
      if (this.dashCharge < 1 || Clock.real - this.lastDashReal < 0.12 || !this.canDashCancel()) return false;
      this.startDash();
      return true;
    }
    if (action === 'Light') {
      let next = 'Light1';
      if (this.comboNext && Clock.sim <= this.comboExpire) next = this.comboNext;
      if (s === 'Free' || s === 'Riposte' || s === 'Hurt') { this.startAttack(next); return true; }
      if (s === 'Attack') { if (this.moveT >= m.chainFrom) { this.startAttack(m.next || 'Light1'); return true; } }
      else if (s === 'Dash') { if (this.moveT >= Moves.Dash.attackFrom) { this.startAttack('Light1'); return true; } }
      return false;
    }
    if (action === 'Heavy') {
      const can = s === 'Free' || s === 'Riposte' || s === 'Hurt' || (s === 'Attack' && m.kind === 'Light' && this.moveT >= m.chainFrom) || (s === 'Dash' && this.moveT >= Moves.Dash.attackFrom);
      if (can) this.startAttack('Heavy');
      return can;
    }
    if (action === 'Parry') {
      if (Clock.real - this.lastParryReal < Moves.Parry.cooldown) return false;
      const can = s === 'Free' || s === 'Riposte' || s === 'Hurt' || (s === 'Attack' && m.kind === 'Light' && this.moveT >= m.active[1]);
      if (can) this.startParry();
      return can;
    }
    return false;
  }
  processInput() {
    const buf = Input.buffer;
    for (let i = 0; i < buf.length; i++) {
      const entry = buf[i];
      if (Clock.real - entry.time > Config.Feel.InputBuffer) { buf.splice(i, 1); i--; }
      else if (this.tryAction(entry.action)) { buf.splice(i, 1); return; }
    }
  }

  // ------------------------------------------------------------ incoming strikes
  parrySuccess(epos, enemy, deflect) {
    this.comboNext = null;
    this.state = 'Riposte';
    this.move = Moves.Riposte;
    this.moveT = 0;
    this.anim.play('Riposte', { fadeIn: 0 });
    this.riposteUntil = Clock.sim + Config.Player.RiposteDuration;
    this.run.parries++;
    Clock.hitstop(Config.Feel.HitstopParry);
    Clock.slowmo(Config.Feel.ParrySlowmoScale, deflect ? Config.Feel.ParrySlowmoDuration * 0.6 : Config.Feel.ParrySlowmoDuration);
    const mid = deflect ? epos : this.pos.lerp(epos, 0.45).add(UP.mul(1.5));
    Fx.sparks(mid, UP, GOLD, 40, 1.5);
    Fx.sparks(mid, flatUnit(this.pos.sub(epos)), WHITE, 20, 1.2);
    Fx.flash(mid, WHITE, 7, 0.16);
    Fx.screenFlash(WHITE, 0.35, 0.2);
    Fx.grade(-0.75, 0.25, 0.05, Config.Feel.ParrySlowmoDuration + 0.25);
    if (!deflect) Fx.shockwave(new V3(epos.x, 0, epos.z), 9, GOLD, 0.4);
    Fx.callout(deflect ? this.pos : epos, deflect ? 'DEFLECT!' : 'PARRY!', GOLD);
    Cam.shake(Config.Feel.ShakeParry);
    Cam.punch(-8);
    if (enemy) Enemies.onLocalHit(enemy, Config.Feel.HitstopParry + 0.05, flatUnit(epos.sub(this.pos)), null, true);
    Sfx.play('Parry');
    this.setTrail(true, true);
    emit('parry', this.riposteUntil);
  }
  takeHit(fromPos, amount) {
    if (W.god) return;
    this.state = 'Hurt';
    this.move = Moves.Hurt;
    this.moveT = 0;
    this.anim.play('Hurt', { fadeIn: 0 });
    this.setTrail(false);
    this.hurtUntil = Clock.sim + Config.Player.HurtIFrames;
    const dir = fromPos ? flatUnit(this.pos.sub(fromPos), this.facingDir().neg()) : this.facingDir().neg();
    this.knockVel = dir.mul(Config.Player.HurtKnockback);
    Clock.hitstop(0.06);
    Fx.vignette(DANGER, 0.65, 0.55);
    Fx.screenFlash(DANGER, 0.78, 0.14);
    Fx.sparks(this.pos.add(UP), dir, DANGER, 14, 1);
    Cam.shake(Config.Feel.ShakeHurt);
    Cam.kickDir(dir, 0.5);
    Sfx.play('Hurt');
    Input.clear();
    this.hp = Math.max(0, this.hp - amount);
    emit('hurt', { amount });
    if (this.hp <= 0) this.die();
  }
  die() {
    this.dead = true;
    this.state = 'Dead';
    this.move = null;
    this.setTrail(false);
    this.anim.play('Hurt', { fadeIn: 0.05, hold: true });
    this.anim.lean = CF.at(0, -0.6, 0).mul(CF.angles(0.5, 0, 0));
    Fx.screenFlash(DANGER, 0.5, 0.6);
    Clock.slowmo(0.3, 1.2);
    Cam.shake(0.7);
    emit('playerDied');
  }
  dodgeFlourish() {
    Fx.afterimage(this.mesh, WHITE, 0.35);
    Fx.callout(this.pos, 'DODGE', WHITE);
  }
  // info = { inside, parryable, strikeT, sourcePos, enemy, damage }
  resolveThreat(info) {
    if (this.dead) return null;
    if (!info.inside) return info.near ? 'miss' : null;
    const sinceParry = info.strikeT - this.parryT, sinceDash = info.strikeT - this.dashT;
    if (info.parryable && sinceParry >= -0.05 && sinceParry <= Moves.Parry.active[1] + this.stats.parryBonus + 0.02) {
      this.parrySuccess(info.sourcePos, info.enemy, false);
      return 'parry';
    }
    if (sinceDash >= -0.03 && sinceDash <= Moves.Dash.iframes[1] + 0.02) { this.dodgeFlourish(); return 'dodge'; }
    if (Clock.sim < this.hurtUntil || W.god) return 'dodge';
    this.takeHit(info.sourcePos, info.damage);
    return 'hurt';
  }
  resolveProjectile(info) {
    if (this.dead) return 'dodge';
    const now = Clock.sim, sinceParry = now - this.parryT, sinceDash = now - this.dashT;
    if (info.parryable && sinceParry >= 0 && sinceParry <= Moves.Parry.active[1] + this.stats.parryBonus + 0.06) { this.parrySuccess(info.pos, null, true); return 'parry'; }
    if (sinceDash >= 0 && sinceDash <= Moves.Dash.iframes[1] + 0.02) { this.dodgeFlourish(); return 'dodge'; }
    if (now < this.hurtUntil || W.god) return 'dodge';
    this.takeHit(info.pos.sub(info.dir.mul(3)), info.damage);
    return 'hurt';
  }

  // ------------------------------------------------------------ per frame
  stepState(simDt) {
    this.moveT += simDt * (this.state === 'Attack' ? this.stats.attackSpeed : 1);
    const st = this.stats;
    if (this.dashCharge < st.dashCharges) this.dashCharge = Math.min(st.dashCharges, this.dashCharge + Clock.realDt / (Moves.Dash.cooldown * st.dashCooldownMult));
    const m = this.move;
    if (this.state === 'Attack') {
      if (!this.swingSoundDone && this.moveT >= m.active[0] - 0.03) { this.swingSoundDone = true; Sfx.play(m.swingSound || 'Swing'); }
      if (m.kind === 'Heavy' && !this.slamDone && this.moveT >= m.active[0]) {
        this.slamDone = true;
        const f = dirFromYaw(this.attackYaw);
        const pos = new V3(this.pos.x, 0, this.pos.z).add(f.mul(m.hit.offset));
        Fx.shockwave(pos, m.hit.radius * st.slamRadius + 3, this.glow, 0.42, 7);
        Fx.dust(pos.add(UP.mul(0.3)), 16);
        Fx.sparks(pos.add(UP.mul(0.4)), UP, this.glow, 26, 1.3);
        Fx.flash(pos.add(UP), this.glow, 6, 0.14);
        Cam.shake(Config.Feel.ShakeSlamWhiff);
        Cam.punch(-6);
        Sfx.play('Slam');
      }
      const tw = m.trail;
      this.setTrail(tw != null && this.moveT >= tw[0] && this.moveT <= tw[1], Clock.sim < this.riposteUntil);
      this.detectHits();
      if (this.moveT >= m.length) { this.state = 'Free'; this.move = null; this.setTrail(false); }
    } else if (this.state === 'Dash') {
      if (Clock.real - this.lastAfterimage > 0.045 && this.moveT < Moves.Dash.length * 0.85) { this.lastAfterimage = Clock.real; Fx.afterimage(this.mesh, this.glow, 0.25); }
      if (this.moveT >= Moves.Dash.length) { this.state = 'Free'; this.move = null; }
    } else if (this.state === 'Parry') {
      if (this.moveT >= Moves.Parry.length) { this.state = 'Free'; this.move = null; }
    } else if (this.state === 'Riposte') {
      this.setTrail(this.moveT >= 0.02 && this.moveT <= 0.14, true);
      if (this.moveT >= Moves.Riposte.length) { this.state = 'Free'; this.move = null; this.setTrail(false); }
    } else if (this.state === 'Hurt') {
      this.knockVel = this.knockVel.mul(Math.exp(-9 * simDt));
      if (this.moveT >= Moves.Hurt.length) { this.state = 'Free'; this.move = null; }
    }
  }
  controlBody(simDt) {
    let walk = Config.Player.WalkSpeed * this.metaSpeed;
    let drive = null;
    const md = Input.move;
    const s = this.state;
    if (s === 'Free') {
      if (md.mag > 0.1) this.facingYaw = dampAngle(this.facingYaw, yawFromDir(md), Config.Player.TurnSharpness, simDt);
    } else if (s === 'Attack') {
      walk = Config.Player.AttackWalkSpeed;
      this.facingYaw = this.attackYaw;
      const l = this.move.lunge;
      if (l && this.moveT >= l.from && this.moveT <= l.to) {
        let speed = l.speed;
        const lt = this.lockTarget;
        if (lt && lt.target.alive()) {
          const gap = lt.target.pos.sub(this.pos).flat().mag - lt.radius - 2.4;
          const left = Math.max((l.to - this.moveT) / this.stats.attackSpeed, 0.02);
          speed = gap > Config.Feel.LungeMagnet ? l.speed : clamp(gap / left, 0, l.speed * 1.6);
        }
        drive = dirFromYaw(this.attackYaw).mul(speed);
      }
    } else if (s === 'Dash') {
      const k = Ease.outQuad(clamp(this.moveT / Moves.Dash.length, 0, 1));
      drive = this.dashDir.mul(Moves.Dash.speedStart + (Moves.Dash.speedEnd - Moves.Dash.speedStart) * k);
    } else if (s === 'Hurt') drive = this.knockVel;
    else drive = new V3();
    let target = drive ? drive : md.mul(walk);
    // humanoid-style quick acceleration; drives are exact
    this.vel = drive ? target : this.vel.lerp(target, 1 - Math.exp(-22 * simDt));
    let p = this.pos.add(this.vel.mul(simDt));
    // soft body: slide out of enemies (not while dashing)
    if (s !== 'Dash') {
      let push = new V3();
      for (const e of Enemies.alive()) {
        const d = p.sub(e.pos).flat();
        const minD = Config.Player.BodyRadius + e.cfg.Radius, m = d.mag;
        if (m < minD && m > 1e-3) push = push.add(d.div(m).mul(minD - m));
      }
      if (push.mag > 0.01) p = p.add(push.mul(Math.min(1, 0.35 * simDt * 60)));
    }
    // anvil pedestal and the arena's invisible barrier
    const a = p.flat(), ad = a.mag, minA = 3.4 + Config.Player.BodyRadius;
    if (ad < minA) p = ad > 1e-3 ? new V3(a.x / ad * minA, p.y, a.z / ad * minA) : new V3(0, p.y, minA);
    const lim = 60.5 - 0.5 - Config.Player.BodyRadius;
    const pd = Math.hypot(p.x, p.z);
    if (pd > lim) p = new V3(p.x / pd * lim, p.y, p.z / pd * lim);
    for (const c of Crystals.alive()) {
      const d = p.sub(c.pos).flat(), m = d.mag, minD = 1.7 + Config.Player.BodyRadius;
      if (m < minD && m > 1e-3) p = p.add(d.div(m).mul(minD - m));
    }
    p.y = REST_Y;
    this.pos = p;
  }
  animate(dt, simDt) {
    const vel = this.vel.flat();
    const speed = vel.mag;
    const rcf = this.rootCF;
    const ml = speed > 0.5 ? rcf.vecToObj(vel.div(speed)) : new V3(0, 0, -1);
    if (dt > 0 && simDt > 0) {
      const acc = vel.sub(this.prevVel).div(simDt);
      const a = rcf.vecToObj(acc);
      const k = 0.0022;
      let target = CF.angles(clamp(a.z * k, -0.18, 0.18), 0, clamp(-a.x * k, -0.18, 0.18));
      if (this.state !== 'Free') target = IDENTITY;
      this.leanCF = this.leanCF.lerp(target, clamp(dt * 10, 0, 1));
      this.prevVel = vel;
    }
    if (this.state !== 'Dead') this.anim.lean = this.leanCF;
    const frozen = Clock.inHitstop();
    if (frozen && !this.anim.frozen) this.anim.freeze(true, 0.08);
    else if (!frozen && this.anim.frozen) this.anim.freeze(false);
    this.anim.update(simDt, { speed: this.state === 'Free' ? speed : speed * 0.3, moveLocal: new V3(ml.x, 0, ml.z) });
    this.world = boneWorld(this.rig, this.anim.transforms, rcf);
    this.mesh.pose(this.world);
    // trail sampling + weapon fx
    const wcf = this.world.Weapon;
    if (wcf) {
      const base = wcf.point(this.weaponDef.trailBase), tip = wcf.point(this.weaponDef.trailTip);
      this.trail.push(base, tip, Clock.real);
      const fx = this.weaponDef.fx;
      if (fx && Math.random() < dt * (fx === 'Fire' ? 26 : 14)) {
        const p = base.lerp(tip, rand(0.2, 1));
        if (fx === 'Fire') Fx.fire(p, 0.1, 1);
        else if (fx === 'Storm') Fx.sparks(p, UP, { r: 0.75, g: 0.5, b: 1 }, 1, 0.3);
        else Fx.mist(p, 0.15, 1, { r: 0.7, g: 0.88, b: 1 });
      }
    }
    // hurt i-frames blink
    const blink = Clock.sim < this.hurtUntil && this.state !== 'Dead' && Math.floor(Clock.real * 18) % 2 === 0;
    this.mesh.tint(lin(DANGER), blink ? 0.35 : Clock.sim < this.riposteUntil ? 0 : 0);
    if (Clock.sim < this.riposteUntil && !blink) this.mesh.tint(lin(GOLD), 0.05 + 0.04 * Math.sin(Clock.real * 14));
  }
  update(dt, simDt) {
    if (!this.dead) this.processInput();
    this.stepState(simDt);
    this.controlBody(simDt);
    this.animate(dt, simDt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) { this.comboCount = 0; emit('combo', 0); }
    }
  }
  // world position of a bone (for UI anchoring, ore flying)
  chestPos() { return this.pos.add(new V3(0, 1.2, 0)); }
}
