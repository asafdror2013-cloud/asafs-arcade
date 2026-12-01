// Aether Forge (browser edition): boot, main loop, run flow, resizing, test hooks.
import { initGfx, resizeGfx, buildArena, updateArena, updateFlashLights, G } from './gfx.js';
import { initClips } from './anim.js';
import { Config, Arena } from './data.js';
import { V3, clamp, flatUnit, dirFromYaw, yawFromDir } from './math.js';
import { Clock } from './clock.js';
import { Input, initInput } from './input.js';
import { Cam } from './camera.js';
import * as Fx from './fx.js';
import { Sfx, updateMusic, setMusicMode } from './audio.js';
import { W, on, runTimers, clearTimers } from './world.js';
import { Player } from './player.js';
import { Enemies } from './enemies.js';
import { Threats } from './threats.js';
import { Procs } from './procs.js';
import { Crystals } from './crystals.js';
import { Waves } from './waves.js';
import { Forge } from './forge.js';
import { Profile } from './meta.js';
import { UI, initUI, show, showHud, loaded, applySettings, updateHud, refreshBuild, openForge, pickForge, closeForge, showSummary, banner, toggleHints } from './ui.js';

const q = new URLSearchParams(location.search);
const app = document.getElementById('app');
Profile.init();
initUI(app);
initGfx(document.getElementById('stage'));
initClips();
buildArena();
Fx.initFx();
initInput(G.renderer.domElement);
applySettings();

// hooks used by modules that would otherwise import each other
W.damageEnemy = (e, amount, opts) => Enemies.damage(e, amount, W.player, opts);
W.localHit = (e, hs, dir, dmg, big) => Enemies.onLocalHit(e, hs, dir, dmg, big);
W.nearbyEnemies = (pos, r, ex, max) => Enemies.nearby(pos, r, ex, max);
W.onParried = e => Enemies.onParried(e);

const player = new Player();
W.player = player;
player.mesh.setVisible(false);
Crystals.reset();

on('enemyDied', d => Waves.onEnemyDied(d.e, d.reason));
on('phase', p => setMusicMode(p === 'Wave' ? (Enemies.boss() || W.wave % Config.Waves.BossEvery === 0 ? 'boss' : 'wave') : p === 'Breather' || p === 'Countdown' ? 'breather' : 'title'));
on('bossSlain', () => setMusicMode('wave'));
let defeatAt = 0;
on('defeat', () => { defeatAt = Clock.real; });

// ------------------------------------------------------------------ run flow
let playing = false, paused = false;
function cleanWorld() {
  Enemies.killAll(true);
  Threats.reset();
  Procs.reset();
  clearTimers();
  Forge.reset();
  Fx.clearFx();
  Crystals.reset();
}
function startRun() {
  Sfx.unlock();
  cleanWorld();
  player.reset();
  player.mesh.setVisible(true);
  refreshBuild();
  playing = true;
  paused = false;
  Clock.paused = false;
  Input.enabled = true;
  Cam.orbit = false;
  Cam.snap();
  show(null);
  showHud(true);
  Waves.start();
  setMusicMode('breather');
  summaryShown = false;
}
function toTitle() {
  playing = false;
  paused = false;
  Clock.paused = false;
  cleanWorld();
  player.reset();
  player.mesh.setVisible(false);
  Waves.toLobby();
  Cam.orbit = true;
  showHud(false);
  show('title');
  setMusicMode('title');
}
function pause() {
  if (!playing || W.phase === 'Defeat') return;
  if (UI.screen === 'forge') { closeForge(); return; }
  if (paused) return resume();
  paused = true;
  Clock.paused = true;
  Input.enabled = false;
  show('pause', 'pause');
}
function resume() {
  paused = false;
  Clock.paused = false;
  Input.enabled = true;
  Input.clear();
  show(null);
}
UI.actions = {
  play: startRun,
  toTitle,
  pause,
  resume,
  quit: () => { endRun(); },
  forge: () => { if (playing && !paused) { if (UI.screen === 'forge') closeForge(); else openForge(); } },
};
Input.handlers = {
  forge: UI.actions.forge,
  pick: n => { if (playing && UI.screen === 'forge') pickForge(n); },
  pause: () => {
    if (UI.screen === 'forge') return closeForge();
    if (['perks', 'settings', 'help'].includes(UI.screen)) return show(UI.back || 'title');
    if (playing) pause();
  },
  hints: toggleHints,
  zoom: d => { Cam.zoom += d; },
  key: e => {
    if (!playing && UI.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) { startRun(); return true; }
    if (UI.screen === 'summary' && e.code === 'Enter') { startRun(); return true; }
    return false;
  },
};

let summaryShown = false;
function endRun() {
  if (!playing) return;
  const p = player;
  const s = {
    wave: W.wave, kills: p.run.kills, damage: Math.floor(p.run.damage), bestCombo: p.run.bestCombo, bosses: p.run.bosses, crystals: p.run.crystals,
    oreTotal: Object.values(p.run.ore).reduce((a, b) => a + b, 0), parries: p.run.parries, forged: p.run.forged, build: Object.assign({}, p.build), weapon: p.weaponId,
    time: Math.floor(Clock.sim - p.run.started),
  };
  const meta = Profile.onRunEnd(s);
  playing = false;
  paused = false;
  Clock.paused = false;
  Input.enabled = false;
  showHud(false);
  showSummary(s, meta);
  summaryShown = true;
  setMusicMode('title');
  W.lastSummary = s;
}

// ------------------------------------------------------------------ layout (landscape; rotate on portrait phones)
let dpr = Math.min(window.devicePixelRatio || 1, q.get('dpr') ? +q.get('dpr') : 1.5);
function layout() {
  const w = innerWidth, h = innerHeight;
  const rot = h > w * 1.05;
  const aw = rot ? h : w, ah = rot ? w : h;
  app.style.width = aw + 'px';
  app.style.height = ah + 'px';
  app.style.transform = rot ? `translateX(${w}px) rotate(90deg)` : 'none';
  const fs = clamp(Math.min(ah / 40, aw / 64), 7, 17);
  app.style.fontSize = fs + 'px';
  UI.fontPx = fs;
  UI.appW = aw; UI.appH = ah;
  Input.rotated = rot; Input.appW = aw; Input.appH = ah;
  resizeGfx(aw, ah, dpr);
  // keep the horizontal view on narrow screens
  Cam.extraDist = aw / ah < 1.5 ? (1.5 - aw / ah) * 26 : 0;
}
addEventListener('resize', layout);
layout();

// ------------------------------------------------------------------ test bot (?bot=1) — plays like tools/emu/run.luau
const bot = { on: q.get('bot') === '1', last: {}, stats: { lights: 0, heavies: 0, parries: 0, dashes: 0, forged: 0, frames: 0 } };
function botPress(a, cd) { const t = Clock.real; if (bot.last[a] && t - bot.last[a] < cd) return false; bot.last[a] = t; Input.push(a); return true; }
function botStep() {
  const p = player;
  if (!playing || p.dead) { Input.move = new V3(); return; }
  // forge during breathers
  if (W.phase === 'Breather' || (W.phase === 'Wave' && Enemies.count() === 0)) {
    if (UI.screen === 'forge') { pickForge(1 + Math.floor(Math.random() * 3)); if (UI.screen === 'forge') closeForge(); bot.stats.forged++; return; }
    const cost = Forge.baseCost().Aether;
    if (p.ore.Aether >= cost && W.phase === 'Breather') {
      const d = p.pos.flat();
      if (d.mag > 8) { Input.move = flatUnit(d.neg()); return; }
      Input.move = new V3();
      openForge();
      return;
    }
  }
  let best = null, bd = Infinity;
  for (const e of Enemies.alive()) { const d = e.pos.sub(p.pos).flat().mag; if (d < bd) { bd = d; best = e; } }
  let target = best ? best.pos : null;
  if (!best) for (const c of Crystals.alive()) { const d = c.pos.sub(p.pos).flat().mag; if (d < bd) { bd = d; target = c.pos; } }
  let move = new V3();
  if (target) {
    const flat = target.sub(p.pos).flat();
    if (flat.mag > 6) move = flat.unit;
    if (flat.mag < 9) {
      Input.mouseAim = target;
      if (botPress('Light', 0.14)) bot.stats.lights++;
      if (Math.random() < 0.01 && botPress('Heavy', 2)) bot.stats.heavies++;
    }
  }
  for (const th of Threats.active()) {
    if (th.resolved || !th.enemy || th.visualOnly) continue;
    const e = th.enemy;
    if (e.pos.sub(p.pos).mag > 14) continue;
    const left = (e.strikeT || th.t) - Clock.sim;
    if (left > 0.03 && left < 0.11) {
      if (th.parryable && Math.random() < 0.65) { if (botPress('Parry', 0.6)) bot.stats.parries++; }
      else if (botPress('Dash', 0.5)) bot.stats.dashes++;
    }
  }
  for (const pr of Threats.bolts()) {
    if (!pr.hostile || pr.resolved) continue;
    const pos = pr.origin.add(pr.dir.mul(pr.speed * (Clock.sim - pr.t0)));
    const d = pos.sub(p.pos).flat().mag;
    if (d < 5 && d > 2.5) botPress('Parry', 0.6);
  }
  Input.move = move;
}

// ------------------------------------------------------------------ main loop
let last = performance.now(), slowFrames = 0, frameAcc = 0, frameN = 0;
function frame(nowMs, fixedDt, noRender) {
  const realDt = fixedDt != null ? fixedDt : clamp((nowMs - last) / 1000, 0, 0.05);
  last = nowMs;
  Input.pollPad();
  if (bot.on) botStep(); else Input.readMove();
  if (!Input.enabled) Input.move = new V3();
  const simDt = Clock.step(realDt);
  W.now = Clock.sim;
  runTimers(Clock.sim);
  if (playing || W.phase === 'Defeat') {
    player.update(realDt, simDt);
    Enemies.update(simDt);
    Threats.update();
    Procs.update(simDt, realDt);
    Waves.update();
  }
  Enemies.updateViews(realDt, simDt);
  Crystals.update(realDt);
  if (W.phase === 'Defeat' && playing && Clock.real - defeatAt > 2.4) endRun();
  // camera follows the player (title: orbit)
  const lead = Input.move.mag > 0.1 ? Input.move : null;
  Cam.update(realDt, player.pos, lead);
  const f = Cam.focus || new V3();
  G.moon.position.set(f.x - 34, 64, f.z + 46);
  G.moon.target.position.set(f.x, 0, f.z);
  updateArena(Clock.real);
  Fx.updateFx(realDt, Clock.real);
  updateFlashLights(Clock.real);
  if (playing) updateHud(realDt);
  updateMusic();
  if (!noRender) G.composer.render();
  // adaptive quality: drop resolution if frames are slow
  if (fixedDt == null) {
    frameAcc += realDt; frameN++;
    if (frameN >= 90) {
      const avg = frameAcc / frameN;
      if (avg > 0.024 && (dpr > 0.75 || G.bloom.enabled)) {
        slowFrames++;
        if (slowFrames >= 2) {
          slowFrames = 0;
          if (dpr > 0.75) { dpr = Math.max(0.75, dpr - 0.25); layout(); } else G.bloom.enabled = false;
        }
      } else slowFrames = 0;
      frameAcc = 0; frameN = 0;
    }
  }
}
function loop(t) { frame(t); requestAnimationFrame(loop); }

// bot aim override: point "mouse" at a world target
const baseAim = Input.aimDirection.bind(Input);
Input.aimDirection = (rootPos, moveDir, facing) => {
  if (bot.on && Input.mouseAim) { const d = Input.mouseAim.sub(rootPos).flat(); if (d.mag > 0.5) return d.unit; }
  return baseAim(rootPos, moveDir, facing);
};

show('title');
showHud(false);
Profile.onChange = () => { if (UI.screen === 'title') show('title'); applySettings(); };
setTimeout(loaded, 120);
addEventListener('pointerdown', () => Sfx.unlock(), { once: false });
addEventListener('keydown', () => Sfx.unlock());
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  if (document.hidden && playing && !paused && UI.screen !== 'forge' && W.phase !== 'Defeat') pause();
});

// test hooks
window.__af = {
  G, Cam, Input, V3, Sfx, W, Clock, Enemies, Waves, Crystals, Threats, Forge, bot, Profile,
  start: startRun, toTitle,
  step(n, dt = 1 / 60) { for (let i = 0; i < n; i++) frame(last + dt * 1000, dt, i < n - 1); },
  god(v) { W.god = v; },
  spawn(kind) { Enemies.spawn(kind, player.pos.add(dirFromYaw(player.facingYaw).mul(16)).flat(), Math.max(1, W.wave)); },
};
if (q.get('manual') !== '1') requestAnimationFrame(loop);
if (q.get('autostart') === '1') startRun();
window.__ready = true;
