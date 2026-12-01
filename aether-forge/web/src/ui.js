// DOM interface: title, perks, settings, how-to-play, HUD, forge cards, run summary, pause, touch.
import * as THREE from 'three';
import { Config, Weapons, Palette, css } from './data.js';
import { V3 } from './math.js';
import { G } from './gfx.js';
import { Upgrades, Meta } from './upgrades.js';
import { Profile } from './meta.js';
import { Forge } from './forge.js';
import { Input } from './input.js';
import { Clock } from './clock.js';
import { Sfx } from './audio.js';
import * as Fx from './fx.js';
import { W, on } from './world.js';
import { Enemies, setHpLayer } from './enemies.js';

const $ = id => document.getElementById(id);
const EL_COLORS = { Aether: '#46e1ff', Fire: '#ff6e28', Storm: '#be78ff', Frost: '#96dcff' };
const EL_NAME = { Aether: 'AETHER', Fire: 'FIRE', Storm: 'STORM', Frost: 'FROST' };

const HTML = `
<div id="stage"></div>
<div id="ehp"></div>
<div id="fx"></div>
<div id="hud">
  <div id="hpBox"><div id="hpTxt"><b>HP</b><span id="hpNum">100 / 100</span></div><div class="bar" id="hpBar"><i class="t" id="hpTrail"></i><i id="hpFill"></i></div>
    <div id="dash"></div><div id="rip"><i></i></div><div id="ripLbl">RIPOSTE ×1.5</div></div>
  <div id="waveBox"><div id="waveTitle" class="h">WAVE 1</div><div id="waveSub"></div></div>
  <div id="bossBox"><div id="bossName" class="h">THE SHATTERED WARDEN</div><div class="bar" id="bossBar"><i class="t" id="bossTrail"></i><i id="bossFill"></i></div><div id="bossBreak"><i></i></div><div id="bossTag">BREAK</div></div>
  <div id="oreBox"></div>
  <div id="combo"><div id="comboN">0</div><div id="comboL">HITS</div></div>
  <div id="banner"><div class="big h"></div><div class="sub"></div></div>
  <div id="toast"></div>
  <div id="prompt"><kbd>E</kbd><span id="promptTxt">Forge</span></div>
  <div id="hints"></div>
  <button id="pauseBtn" aria-label="Pause">❚❚</button>
</div>
<div id="touch"><div id="stickZone"></div><div id="stick"><div id="knob"></div></div>
  <div class="tb" id="tbSlash">SLASH</div><div class="tb" id="tbSlam">SLAM</div><div class="tb" id="tbDash">DASH</div><div class="tb" id="tbParry">PARRY</div><div class="tb" id="tbForge">FORGE</div></div>
<div class="screen" id="title">
  <div id="logo"><div class="h">AETHER FORGE</div><div class="tag">FIGHT · MINE · FORGE · SURVIVE</div></div>
  <div id="titleBtns"><div id="titleStats"></div><button class="btn main" id="playBtn">PLAY</button>
    <div class="row"><button class="btn" id="perksBtn">PERKS</button><button class="btn" id="helpBtn">HOW TO PLAY</button><button class="btn" id="setBtn">SETTINGS</button></div></div>
</div>
<div class="screen" id="perks"><div class="panel"><div class="ph h">PERKS</div><div id="shardsLine"></div><div id="perkList"></div>
  <div style="text-align:center;margin-top:.8em;font-size:1em;opacity:.7">Every run pays Aether Shards: more for deeper waves, kills, parries and bosses.</div>
  <div style="text-align:center;margin-top:.6em"><button class="btn" data-back>BACK</button></div></div></div>
<div class="screen" id="settings"><div class="panel"><div class="ph h">SETTINGS</div><div id="setList"></div><div style="text-align:center;margin-top:.8em"><button class="btn" data-back>BACK</button></div></div></div>
<div class="screen" id="help"><div class="panel"><div class="ph h">HOW TO PLAY</div>
  <div class="cols">
   <div><h3>Keyboard + mouse</h3><table>
    <tr><td>Move</td><td>WASD / arrows</td></tr><tr><td>Slash combo</td><td>Left click / J</td></tr><tr><td>Heavy Slam</td><td>Right click / K</td></tr>
    <tr><td>Dash</td><td>Space / Shift</td></tr><tr><td>Parry</td><td>F / middle click</td></tr><tr><td>Forge</td><td>E at the anvil, cards 1 2 3</td></tr><tr><td>Pause</td><td>Esc / P</td></tr></table></div>
   <div><h3>Touch</h3><table><tr><td>Move</td><td>drag on the left</td></tr><tr><td>Attack</td><td>SLASH / SLAM</td></tr><tr><td>Defend</td><td>DASH / PARRY</td></tr><tr><td>Forge</td><td>FORGE near the anvil</td></tr></table>
   </div><div><h3>Gamepad</h3><table><tr><td>Slash / Slam</td><td>X / Y</td></tr><tr><td>Dash / Parry</td><td>A / B or RB</td></tr><tr><td>Forge</td><td>LB, then D-pad</td></tr></table></div>
  </div>
  <div class="tips">
   <p><b style="color:var(--gold)">Parry the white flash.</b> Red zones can be parried: press Parry when the enemy flashes white. It stuns them, slows time, and your next hits deal ×1.5. Parry a Seer's bolt to send it back.</p>
   <p><b style="color:var(--violet)">Violet zones can't be parried.</b> Dash through them (you're invulnerable for a moment) or get out.</p>
   <p><b style="color:var(--cy)">Mine and forge.</b> Break crystals for ore, then forge at the central anvil between waves. Fire, Storm and Frost crystals at the edge unlock elemental upgrades and evolve your blade.</p>
   <p>The Heavy Slam breaks enemy windups, shatters crystals and can knock enemies off the island. Every 5th wave the Warden comes.</p>
  </div>
  <div style="text-align:center;margin-top:.5em"><button class="btn" data-back>BACK</button></div></div></div>
<div class="screen" id="forge"><div id="forgeTitle" class="h">THE AETHER ANVIL</div><div id="forgeSub"></div><div id="cards"></div><button class="btn small" id="forgeClose">CLOSE (ESC)</button></div>
<div class="screen" id="summary"><div class="panel"><div id="sumTitle" class="h">FALLEN</div><div id="sumWave"></div><div id="sumGrid"></div><div id="sumBuild"></div><div id="sumShards"></div>
  <button class="btn main" id="againBtn">PLAY AGAIN</button><button class="btn" id="toTitleBtn">TITLE</button></div></div>
<div class="screen" id="pause"><div class="panel" style="text-align:center"><div class="ph h">PAUSED</div><button class="btn main" id="resumeBtn">RESUME</button><br><button class="btn" id="pSetBtn">SETTINGS</button><button class="btn" id="pHelpBtn">HOW TO PLAY</button><button class="btn" id="quitBtn">QUIT RUN</button></div></div>
<div id="loading">FORGING…</div>`;

export const UI = { screen: null, back: null, appW: 1, appH: 1, actions: {} };
let banTimer = 0, toastTimer = 0, hpTrail = 1, bossTrail = 1;

export function initUI(app) {
  app.innerHTML = HTML;
  setHpLayer($('ehp'), worldToScreen);
  Fx.Text.number = (pos, text, color, big) => floatText(pos, text, color, big ? 'num big' : 'num');
  Fx.Text.callout = (pos, text, color) => floatText(pos.add(new V3(0, 4, 0)), text, color, 'call');
  // menu buttons
  $('playBtn').onclick = () => { Sfx.unlock(); Sfx.play('UI'); UI.actions.play(); };
  $('perksBtn').onclick = () => { Sfx.unlock(); Sfx.play('UI'); showPerks(); show('perks', 'title'); };
  $('helpBtn').onclick = () => { Sfx.unlock(); Sfx.play('UI'); show('help', 'title'); };
  $('setBtn').onclick = () => { Sfx.unlock(); Sfx.play('UI'); showSettings(); show('settings', 'title'); };
  $('pSetBtn').onclick = () => { Sfx.play('UI'); showSettings(); show('settings', 'pause'); };
  $('pHelpBtn').onclick = () => { Sfx.play('UI'); show('help', 'pause'); };
  $('resumeBtn').onclick = () => { Sfx.play('UI'); UI.actions.resume(); };
  $('quitBtn').onclick = () => { Sfx.play('UI'); UI.actions.quit(); };
  $('againBtn').onclick = () => { Sfx.play('UI'); UI.actions.play(); };
  $('toTitleBtn').onclick = () => { Sfx.play('UI'); UI.actions.toTitle(); };
  $('forgeClose').onclick = () => closeForge();
  $('pauseBtn').onclick = () => UI.actions.pause();
  for (const b of document.querySelectorAll('[data-back]')) b.onclick = () => { Sfx.play('UI'); show(UI.back || 'title'); };
  $('prompt').onclick = () => UI.actions.forge();
  buildOreBox();
  buildHints();
  initTouch();
  on('wave', d => {
    banner(d.boss ? 'THE WARDEN' : 'WAVE ' + d.wave, d.boss ? 'Boss wave. Parry the slam, dodge the violet.' : describeWave(d.counts), d.boss ? '#c58cff' : '#fff');
    Sfx.play(d.boss ? 'Boss' : 'Wave');
  });
  on('waveCleared', d => { banner('WAVE ' + d.wave + ' CLEARED', 'Mine crystals and forge at the anvil · +15 HP', '#9ff7c8'); Sfx.play('Wave', 0.6); });
  on('bossPhase', () => banner('ENRAGED', 'The Warden calls its pack', '#c58cff'));
  on('bossSlain', () => banner('WARDEN SLAIN', '+12 Aether ore, +3 of each element, full heal', '#ffd666'));
  on('combo', n => {
    const c = $('combo');
    if (n < 2) { c.classList.remove('on'); return; }
    $('comboN').textContent = n;
    c.classList.add('on');
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  });
  on('oreGain', d => { const r = document.querySelector('.ore[data-el="' + d.el + '"]'); if (r) { r.classList.remove('pulse'); void r.offsetWidth; r.classList.add('pulse'); } });
  on('forged', d => {
    const lv = Upgrades.roman[d.level - 1] || d.level;
    toast(`Forged <b style="color:${EL_COLORS[d.u.element]}">${d.u.name} ${lv}</b>`);
    if (d.evolved) banner('BLADE EVOLVED', d.evolved, '#ffd666');
    closeForge(true);
    refreshBuild();
  });
}

function describeWave(counts) {
  const names = { Brute: ['Brute', 'Brutes'], Skitter: ['Skitter', 'Skitters'], Caster: ['Seer', 'Seers'], Warden: ['Warden', 'Wardens'] };
  return Object.keys(counts).map(k => counts[k] + ' ' + names[k][counts[k] > 1 ? 1 : 0]).join(' · ');
}

export function show(id, back) {
  const ae = document.activeElement;
  if (ae && ae !== document.body && ae.blur) ae.blur();
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id);
  UI.screen = id || null;
  if (back !== undefined) UI.back = back;
  if (id === 'title') refreshTitle();
}
export function showHud(on) { $('hud').classList.toggle('on', on); $('touch').classList.toggle('on', on); $('ehp').style.display = on ? 'block' : 'none'; }
export function loaded() { $('loading').classList.add('done'); }

export function refreshTitle() {
  const d = Profile.data;
  $('titleStats').innerHTML = `<span>Aether Shards <b>${d.shards}</b></span><span>Best wave <b>${d.bestWave || '–'}</b></span><span>Runs <b>${d.runs}</b></span>`;
}
function showPerks() {
  const d = Profile.data;
  $('shardsLine').innerHTML = `Aether Shards: <b>${d.shards}</b>`;
  const list = $('perkList');
  list.innerHTML = '';
  for (const p of Meta.perks) {
    const lvl = d.perks[p.id] || 0, maxed = lvl >= p.max, cost = Meta.cost(p, lvl);
    const row = document.createElement('div');
    row.className = 'perk';
    row.innerHTML = `<div class="nm">${p.name}</div><div class="ds">${p.desc}</div><div class="lv">${Array.from({ length: p.max }, (_, i) => `<i class="${i < lvl ? 'f' : ''}"></i>`).join('')}</div>`;
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = maxed ? 'MAX' : cost + ' ◆';
    b.disabled = maxed || d.shards < cost;
    b.onclick = () => { if (Profile.buyPerk(p.id)) { Sfx.play('Forge', 0.6); showPerks(); } else Sfx.play('Deny'); };
    row.appendChild(b);
    list.appendChild(row);
  }
}
function showSettings() {
  const s = Profile.settings();
  const list = $('setList');
  list.innerHTML = '';
  const slider = (key, label, apply) => {
    const row = document.createElement('div');
    row.className = 'set';
    row.innerHTML = `<label>${label}</label><input type="range" min="0" max="100" step="5" value="${s[key]}"><span style="width:2.5em;text-align:right">${s[key]}</span>`;
    const inp = row.querySelector('input'), val = row.querySelector('span');
    inp.oninput = () => { val.textContent = inp.value; Profile.setSetting(key, +inp.value); apply(); };
    list.appendChild(row);
  };
  const toggle = (key, label, apply) => {
    const row = document.createElement('div');
    row.className = 'set';
    row.innerHTML = `<label>${label}</label><button class="tog ${s[key] ? 'on' : ''}" aria-label="${label}"></button>`;
    const b = row.querySelector('button');
    b.onclick = () => { const v = s[key] ? 0 : 1; Profile.setSetting(key, v); b.classList.toggle('on', !!v); apply(); Sfx.play('UI'); };
    list.appendChild(row);
  };
  slider('volume', 'Sound volume', applySettings);
  slider('music', 'Music', applySettings);
  slider('shake', 'Screen shake', applySettings);
  slider('flashes', 'Screen flashes', applySettings);
  toggle('numbers', 'Damage numbers', applySettings);
  toggle('hints', 'Control hints', applySettings);
}
export function applySettings() {
  const s = Profile.settings();
  Fx.Settings.shake = s.shake / 100;
  Fx.Settings.flashes = s.flashes / 100;
  Fx.Settings.numbers = !!s.numbers;
  Fx.Settings.hints = !!s.hints;
  Sfx.setVolume((s.volume / 100) * 0.9);
  Sfx.setMusic(s.music / 100);
  $('hints').style.display = s.hints ? '' : 'none';
}

// ------------------------------------------------------------------ HUD
function buildOreBox() {
  const box = $('oreBox');
  box.innerHTML = ['Aether', 'Fire', 'Storm', 'Frost'].map(el => `<div class="ore" data-el="${el}" style="color:${EL_COLORS[el]}"><b>0</b><span class="gem"></span></div>`).join('') + '<div id="buildBox"><div id="weaponName"></div><div id="chips"></div></div>';
}
export function refreshBuild() {
  const p = W.player;
  if (!p) return;
  $('weaponName').textContent = Weapons[p.weaponId].displayName.toUpperCase();
  $('chips').innerHTML = Upgrades.list.filter(u => p.build[u.id]).map(u => `<span class="chip" style="color:${EL_COLORS[u.element]}">${u.name} ${Upgrades.roman[p.build[u.id] - 1]}</span>`).join('');
}
function buildHints() {
  $('hints').innerHTML = '<div><kbd>LMB</kbd>Slash <kbd>RMB</kbd>Slam</div><div><kbd>Space</kbd>Dash <kbd>F</kbd>Parry on the flash</div><div><kbd>E</kbd>Forge at the anvil <kbd>H</kbd>hide</div>';
}
export function toggleHints() { const s = Profile.settings(); Profile.setSetting('hints', s.hints ? 0 : 1); applySettings(); }

export function banner(big, sub, color) {
  const b = $('banner');
  b.querySelector('.big').textContent = big;
  b.querySelector('.big').style.color = color || '#fff';
  b.querySelector('.sub').textContent = sub || '';
  b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
}
export function toast(html) {
  const t = $('toast');
  t.innerHTML = html;
  t.classList.add('on');
  toastTimer = 2.4;
}

const _v = new THREE.Vector3();
export function worldToScreen(p) {
  _v.set(p.x, p.y, p.z).project(G.camera);
  if (_v.z > 1) return null;
  return { x: (_v.x + 1) / 2 * UI.appW, y: (1 - _v.y) / 2 * UI.appH };
}
function floatText(pos, text, color, cls) {
  const s = worldToScreen(pos);
  if (!s) return;
  const el = document.createElement('div');
  el.className = cls;
  el.textContent = text;
  if (color && cls !== 'num big') el.style.color = css(color);
  el.style.left = s.x + 'px';
  el.style.top = s.y + 'px';
  $('fx').appendChild(el);
  setTimeout(() => el.remove(), cls === 'call' ? 950 : 800);
}

let lastDash = '';
export function updateHud(dt) {
  const p = W.player;
  if (!p) return;
  // HP
  const frac = Math.max(0, p.hp / p.maxHp);
  hpTrail += (frac - hpTrail) * (1 - Math.exp(-4 * dt));
  if (hpTrail < frac) hpTrail = frac;
  $('hpFill').style.width = frac * 100 + '%';
  $('hpTrail').style.width = hpTrail * 100 + '%';
  $('hpNum').textContent = Math.ceil(p.hp) + ' / ' + p.maxHp;
  $('hpBox').classList.toggle('low', frac < 0.3 && !p.dead);
  // dash pips
  const max = p.stats.dashCharges;
  const key = max + ':' + Math.floor(p.dashCharge * 20);
  if (key !== lastDash) {
    lastDash = key;
    let h = '';
    for (let i = 0; i < max; i++) { const f = Math.max(0, Math.min(1, p.dashCharge - i)); h += `<div class="pip"><i style="height:${f * 100}%"></i></div>`; }
    $('dash').innerHTML = h + '<span id="dashLbl">DASH</span>';
  }
  // riposte
  const left = p.riposteUntil - Clock.sim;
  const rip = left > 0;
  $('rip').classList.toggle('on', rip);
  $('ripLbl').classList.toggle('on', rip);
  if (rip) $('rip').firstChild.style.width = (left / Config.Player.RiposteDuration) * 100 + '%';
  // wave
  const ph = W.phase;
  let title = 'WAVE ' + Math.max(W.wave, 1), sub = '';
  if (ph === 'Countdown') { title = 'GET READY'; sub = '<b>' + Math.max(0, Math.ceil(W.phaseEnds - Clock.sim)) + '</b>'; }
  else if (ph === 'Wave') sub = W.enemiesLeft + (W.enemiesLeft === 1 ? ' enemy left' : ' enemies left');
  else if (ph === 'Breather') { sub = 'Next wave in <b>' + Math.max(0, Math.ceil(W.phaseEnds - Clock.sim)) + '</b> · forge at the anvil'; }
  else if (ph === 'Defeat') { title = 'FALLEN'; sub = 'Wave ' + W.wave; }
  $('waveTitle').textContent = title;
  $('waveSub').innerHTML = sub;
  // boss
  const boss = Enemies.boss();
  const bb = $('bossBox');
  bb.classList.toggle('on', !!boss);
  if (boss) {
    const bf = Math.max(0, boss.hp / boss.maxHp);
    bossTrail += (bf - bossTrail) * (1 - Math.exp(-4 * dt));
    $('bossFill').style.width = bf * 100 + '%';
    $('bossTrail').style.width = bossTrail * 100 + '%';
    const broken = boss.state === 'Stunned' && boss.broken;
    bb.classList.toggle('broken', broken);
    $('bossBreak').firstChild.style.width = (broken ? 100 : (boss.breakMeter / boss.cfg.BreakMax) * 100) + '%';
    $('bossTag').textContent = broken ? 'BROKEN · +50% DAMAGE' : boss.phase >= 2 ? 'ENRAGED · BREAK' : 'BREAK';
  } else bossTrail = 1;
  // ore
  for (const row of document.querySelectorAll('.ore')) {
    const el = row.dataset.el, n = p.ore[el];
    const b = row.firstChild;
    if (b.textContent !== String(n)) b.textContent = n;
    row.classList.toggle('dim', n === 0 && el !== 'Aether');
  }
  // forge prompt
  const pr = $('prompt');
  const near = Forge.near() && UI.screen !== 'forge' && W.phase !== 'Lobby';
  pr.classList.toggle('on', near);
  $('tbForge').classList.toggle('on', near);
  if (near) {
    const s = worldToScreen(new V3(0, 8.6, 0));
    if (s) pr.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%)`;
    const cost = Forge.baseCost().Aether;
    const poor = p.ore.Aether < cost;
    pr.classList.toggle('poor', poor);
    $('promptTxt').innerHTML = poor ? `Forge · need ${cost} <span style="color:var(--cy)">◆</span>` : `Forge · ${cost} <span style="color:var(--cy)">◆</span>`;
    pr.querySelector('kbd').style.display = Input.usingTouch ? 'none' : '';
  }
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('on'); }
}

// ------------------------------------------------------------------ forge cards
export function openForge() {
  if (UI.screen && UI.screen !== 'forge') return;
  if (!Forge.near()) return;
  const r = Forge.open();
  if (r.denied) { toast(r.denied); Sfx.play('Deny'); return; }
  const p = W.player;
  $('forgeSub').innerHTML = `Forge #${p.forgeCount + 1} · pick one (1 / 2 / 3)`;
  const cards = $('cards');
  cards.innerHTML = '';
  r.offers.forEach((o, i) => {
    const u = o.u, color = EL_COLORS[u.element];
    const afford = Upgrades.canAfford(p.ore, o.cost);
    const c = document.createElement('button');
    c.className = 'card' + (afford ? '' : ' poor');
    c.style.setProperty('--c', color);
    const costHtml = Object.keys(o.cost).map(el => `<span style="color:${EL_COLORS[el]}"><span class="gem" style="display:inline-block"></span>${o.cost[el]}</span>`).join('');
    c.innerHTML = `<div class="k">${Input.usingTouch ? '' : '[' + (i + 1) + ']'}</div><div class="el">${EL_NAME[u.element]}</div><div class="nm">${u.name}</div><div class="lv">${o.level > 0 ? 'Level ' + Upgrades.roman[o.level] + ' / ' + Upgrades.roman[u.max - 1] : 'New · max ' + Upgrades.roman[u.max - 1]}</div><div class="ds">${u.descs[o.level]}</div><div class="cost">${costHtml}</div>`;
    c.onclick = () => pickForge(i + 1);
    cards.appendChild(c);
  });
  show('forge');
  Sfx.play('UI');
}
export function pickForge(n) {
  if (UI.screen !== 'forge') return false;
  const r = Forge.pick(n - 1);
  if (r && r.denied) { toast(r.denied); Sfx.play('Deny'); }
  return true;
}
export function closeForge(keep) {
  if (UI.screen !== 'forge') return;
  if (!keep) Forge.close();
  show(null);
}

// ------------------------------------------------------------------ summary
export function showSummary(s, meta) {
  $('sumWave').textContent = 'You reached wave ' + s.wave;
  const m = Math.floor(s.time / 60), sec = String(s.time % 60).padStart(2, '0');
  const cells = [['Kills', s.kills], ['Damage', s.damage], ['Best combo', s.bestCombo], ['Parries', s.parries], ['Crystals', s.crystals], ['Ore mined', s.oreTotal], ['Bosses', s.bosses], ['Time', m + ':' + sec]];
  $('sumGrid').innerHTML = cells.map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
  const build = Upgrades.list.filter(u => s.build[u.id]).map(u => `<span style="color:${EL_COLORS[u.element]}">${u.name} ${Upgrades.roman[s.build[u.id] - 1]}</span>`).join(' · ');
  $('sumBuild').innerHTML = `<span style="color:var(--gold)">${Weapons[s.weapon].displayName}</span>${build ? ' — ' + build : ''}`;
  $('sumShards').innerHTML = `+<b>${meta.shards}</b> Aether Shards <span style="opacity:.6">(total ${meta.total})</span>${meta.newBest ? '<span class="best">NEW BEST WAVE</span>' : ''}`;
  show('summary');
}

// ------------------------------------------------------------------ touch
function initTouch() {
  const app = $('app') || document.body;
  const zone = $('stickZone'), stick = $('stick'), knob = $('knob');
  const setTouch = () => { if (!Input.usingTouch) { Input.usingTouch = true; Input.usingMouse = false; document.getElementById('app').classList.add('touch'); } };
  addEventListener('touchstart', setTouch, { passive: true, capture: true });
  addEventListener('mousemove', e => { if (e.movementX || e.movementY) { if (Input.usingTouch && Date.now() - lastTouch > 800) { Input.usingTouch = false; document.getElementById('app').classList.remove('touch'); } } });
  let lastTouch = 0;
  zone.addEventListener('touchstart', e => {
    e.preventDefault();
    lastTouch = Date.now();
    const t = e.changedTouches[0];
    if (Input.stick) return;
    const p = Input.toApp(t.clientX, t.clientY);
    Input.stick = { id: t.identifier, ox: p.x, oy: p.y, x: p.x, y: p.y };
    Input.stickRadius = UI.fontPx * 4.5;
    stick.style.left = p.x + 'px'; stick.style.top = p.y + 'px';
    stick.classList.add('on');
    knob.style.transform = '';
  }, { passive: false });
  const move = e => {
    lastTouch = Date.now();
    for (const t of e.changedTouches) {
      if (Input.stick && t.identifier === Input.stick.id) {
        const p = Input.toApp(t.clientX, t.clientY);
        Input.stick.x = p.x; Input.stick.y = p.y;
        let dx = p.x - Input.stick.ox, dy = p.y - Input.stick.oy;
        const r = Input.stickRadius, m = Math.hypot(dx, dy);
        if (m > r) { dx *= r / m; dy *= r / m; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        e.preventDefault();
      }
    }
  };
  const end = e => {
    for (const t of e.changedTouches) if (Input.stick && t.identifier === Input.stick.id) { Input.stick = null; stick.classList.remove('on'); }
  };
  zone.addEventListener('touchmove', move, { passive: false });
  addEventListener('touchmove', move, { passive: false });
  addEventListener('touchend', end);
  addEventListener('touchcancel', end);
  const btn = (id, fn) => {
    const b = $(id);
    b.addEventListener('touchstart', e => { e.preventDefault(); lastTouch = Date.now(); b.classList.add('down'); Sfx.unlock(); fn(); }, { passive: false });
    b.addEventListener('touchend', () => b.classList.remove('down'));
    b.addEventListener('mousedown', e => { e.preventDefault(); fn(); });
  };
  btn('tbSlash', () => Input.push('Light'));
  btn('tbSlam', () => Input.push('Heavy'));
  btn('tbDash', () => Input.push('Dash'));
  btn('tbParry', () => Input.push('Parry'));
  btn('tbForge', () => UI.actions.forge());
  void app;
}
