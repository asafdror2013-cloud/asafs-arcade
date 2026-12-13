// Fight IQ: Muay Thai instinct and reflex trainer. App shell: setup, camera calibration,
// detection check, live session and the post-session report.
import { createStage } from './stage.js';
import { Opponent } from './opponent.js';
import { PoseTracker, listCameras, MP_BASE, MODELS } from './pose/tracker.js';
import { Calibrator, MoveDetector, LABEL, L } from './pose/classifier.js';
import { Judge, satisfies } from './engine/judge.js';
import { Session, LEVELS } from './engine/session.js';
import { AttackPicker, median } from './engine/adaptive.js';
import { analyze, groupLabel } from './engine/analyst.js';
import { loadProfile, saveProfile, record, recordCounter, exportProfile } from './engine/profile.js';
import { KeyboardInput } from './keyboard.js';
import { Sfx } from './audio.js';
import { MOVES } from '../data/moves.meta.js';

const Q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmtMs = (x) => (x === null || x === undefined ? '–' : `${Math.round(x)} ms`);
const fmtClock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

const STRIKES = MOVES.filter((m) => m.cat === 'strike');
const AIRBORNE = ['20_JumpingRoundhouse', '23_FlyingKnee'];
export const GROUPS = {
  punches: { label: 'Punches', ids: STRIKES.filter((m) => m.type === 'punch').map((m) => m.id) },
  elbows: { label: 'Elbows', ids: STRIKES.filter((m) => m.type === 'elbow').map((m) => m.id) },
  kicks: { label: 'Kicks & teeps', ids: STRIKES.filter((m) => m.type === 'kick' && !AIRBORNE.includes(m.id)).map((m) => m.id) },
  knees: { label: 'Knees & clinch', ids: STRIKES.filter((m) => m.type === 'knee' && !AIRBORNE.includes(m.id)).map((m) => m.id) },
  spinning: { label: 'Spinning & flying', ids: STRIKES.filter((m) => m.type === 'spin' || AIRBORNE.includes(m.id)).map((m) => m.id) },
};

const profile = loadProfile();
const S = profile.settings;
export const MODES = {
  reflex: { label: 'Reflex rounds', hint: 'Mixed attacks, combinations, feints and rhythm changes. Defend, move, counter.' },
  telegraph: { label: 'Telegraph reading', hint: 'One attack at a time with long, clear wind-ups. The highlight on the body part that gives the strike away fades as you read it, and comes back when you miss.' },
  feints: { label: 'Feint traps', hint: 'Almost half the attacks are fakes, many of them setting up a different real strike. React only to real commitment.' },
};
const DEFAULT_DRILL = { mode: 'reflex', level: 2, groups: ['punches', 'kicks'], rounds: 3, roundSec: 120, restSec: 30, feints: 'level', cue: 0, adapt: true };
S.drill = { ...DEFAULT_DRILL, ...(S.drill || {}) };
const sfx = new Sfx();
sfx.on = S.sound;

const app = {
  state: 'setup', source: null, stage: null, opp: null, tracker: null, cal: null, det: null, judge: null, session: null,
  calib: null, lastFrame: null, peeks: [], log: [], events: [], fps: 0,
};
window.FIQ = app;

let seed = Number(Q.get('seed')) || 0;
const rng = seed ? () => ((seed = (seed * 16807) % 2147483647) / 2147483647) : Math.random;

// ------------------------------------------------------------------ boot
async function boot() {
  buildSetup();
  try {
    app.stage = await createStage($('#stage'), { base: Q.get('assets') || './assets/', onProgress: (p) => ($('#loadbar').style.width = `${Math.round(p * 100)}%`) });
  } catch (e) {
    $('#loading').textContent = 'Could not load the 3D models (assets/*.glb). ' + e.message;
    return;
  }
  $('#loading').remove();
  app.opp = new Opponent(app.stage.fighter, MOVES);
  app.opp.bpm = 80; app.opp.beat0 = performance.now();
  app.keys = new KeyboardInput((ev) => onMove(ev));
  requestAnimationFrame(frame);
  if (Q.get('auto') === 'keys') startKeyboard();
  if (Q.get('auto') === 'camera') startCamera();
}

// ------------------------------------------------------------------ per frame
function frame(now) {
  requestAnimationFrame(frame);
  const s = app.session;
  if (s) s.update(now);
  if (app.judge) {
    app.judge.tick(now);
    for (const k of [...app.peeks]) if (now >= k.at) { app.peeks.splice(app.peeks.indexOf(k), 1); provisional(k.p); }
  }
  app.opp.update(now);
  app.stage.render(now);
  if (app.state === 'session' && s) hudTick(now);
}

// ------------------------------------------------------------------ setup screen
function buildSetup() {
  const d = S.drill;
  const levelOpts = LEVELS.map((l, i) => (l ? `<option value="${i}" ${i === d.level ? 'selected' : ''}>${i}. ${l.name}</option>` : '')).join('');
  $('#setup').innerHTML = `
    <h1>FIGHT IQ <span>Muay Thai instinct &amp; reflex trainer</span></h1>
    <p class="lead">Stand in front of your webcam in your guard. The opponent on screen telegraphs, feints and strikes; you slip, duck, block, check, move and fire back for real. Every reaction is timed in milliseconds from the first movement of the telegraph.</p>
    <div class="cols">
      <section>
        <h2>Drill</h2>
        <label>Mode <select id="f-mode">${Object.entries(MODES).map(([k, m]) => `<option value="${k}" ${k === d.mode ? 'selected' : ''}>${m.label}</option>`).join('')}</select></label>
        <p class="hint" id="f-mode-hint">${MODES[d.mode].hint}</p>
        <label>Speed <select id="f-level">${levelOpts}</select></label>
        <div class="groups">${Object.entries(GROUPS).map(([k, g]) => `<label class="chk"><input type="checkbox" value="${k}" ${d.groups.includes(k) ? 'checked' : ''}> ${g.label}</label>`).join('')}</div>
        <label>Rounds <select id="f-rounds">${[1, 2, 3, 4, 5].map((n) => `<option ${n === d.rounds ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Round length <select id="f-roundSec">${[60, 90, 120, 180].map((n) => `<option value="${n}" ${n === d.roundSec ? 'selected' : ''}>${n / 60 >= 1 && n % 60 === 0 ? n / 60 + ' min' : n + ' s'}</option>`).join('')}</select></label>
        <label>Rest <select id="f-restSec">${[15, 30, 45, 60].map((n) => `<option value="${n}" ${n === d.restSec ? 'selected' : ''}>${n} s</option>`).join('')}</select></label>
        <label>Feints <select id="f-feints">${[['level', 'As the speed level'], ['0', 'None'], ['0.2', 'Some'], ['0.4', 'Many']].map(([v, t]) => `<option value="${v}" ${String(d.feints) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Telegraph highlight <select id="f-cue">${[['0', 'Off'], ['0.5', 'Subtle'], ['1', 'Strong']].map(([v, t]) => `<option value="${v}" ${String(d.cue) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="chk"><input type="checkbox" id="f-adapt" ${d.adapt ? 'checked' : ''}> Adaptive opponent (attacks your weak spots, punishes habits)</label>
      </section>
      <section>
        <h2>You</h2>
        <label>Stance <select id="f-stance"><option value="orthodox">Orthodox</option><option value="southpaw" ${S.stance === 'southpaw' ? 'selected' : ''}>Southpaw</option></select></label>
        <label>Camera <select id="f-cam"><option value="">Default camera</option></select></label>
        <label>Pose model <select id="f-model"><option value="full">Full (more accurate)</option><option value="lite" ${S.model === 'lite' ? 'selected' : ''}>Lite (faster, for slower computers)</option></select></label>
        <label>Detection sensitivity <input type="range" id="f-sens" min="0.7" max="1.4" step="0.05" value="${S.sensitivity}"> <b id="f-sens-v">${S.sensitivity}</b></label>
        <label class="chk"><input type="checkbox" id="f-sound" ${S.sound ? 'checked' : ''}> Sound</label>
        <details><summary>Latency</summary>
          <label>Camera latency (if the browser gives no capture time) <input type="number" id="f-camlat" value="${S.cameraLatency}" min="0" max="250"> ms</label>
          <label>Display latency <input type="number" id="f-displat" value="${S.displayLatency}" min="0" max="120"> ms</label>
        </details>
        <p class="hint">Set the laptop or webcam about 2.5–3 m away, at chest height, so your whole body from head to feet is in view. Good light in front of you helps. The first camera start downloads the pose-tracking AI (about 25 MB), so it needs internet.</p>
      </section>
    </div>
    <div class="go">
      <button id="b-cam" class="primary">Start with camera</button>
      <button id="b-keys">Try with keyboard (no camera)</button>
    </div>
    <p class="keys">Keyboard: ← → slip · ↓ duck · ↑ lean back · X step back · Q/E pivot · Space high guard · K check · L catch · U parry · F frame · 1–8 counters (hold Shift = drop your guard hand)</p>
    ${history()}`;
  $('#f-sens').oninput = (e) => ($('#f-sens-v').textContent = e.target.value);
  $('#f-mode').onchange = (e) => ($('#f-mode-hint').textContent = MODES[e.target.value].hint);
  $('#b-cam').onclick = () => { readSetup(); startCamera(); };
  $('#b-keys').onclick = () => { readSetup(); startKeyboard(); };
  listCameras().then((cams) => {
    for (const c of cams) { const o = document.createElement('option'); o.value = c.deviceId; o.textContent = c.label || 'Camera'; if (c.deviceId === S.cameraId) o.selected = true; $('#f-cam').appendChild(o); }
  });
  show('setup');
}

function history() {
  const ss = profile.sessions.slice(-6).reverse();
  if (!ss.length) return '';
  return `<h2>Recent sessions</h2><table class="mini"><tr><th>Date</th><th>Mode</th><th>Speed</th><th>Strikes</th><th>Defended</th><th>Median reaction</th><th>Feints held</th></tr>${ss.map((s) =>
    `<tr><td>${new Date(s.date).toLocaleDateString()}</td><td>${MODES[s.mode] ? MODES[s.mode].label : '–'}</td><td>${s.level}</td><td>${s.n}</td><td>${s.pct}%</td><td>${fmtMs(s.medianRt)}</td><td>${s.feints ? `${s.feints.n - s.feints.bit}/${s.feints.n}` : '–'}</td></tr>`).join('')}</table>`;
}

function readSetup() {
  const d = S.drill;
  d.mode = $('#f-mode').value;
  d.level = +$('#f-level').value;
  d.groups = [...document.querySelectorAll('.groups input:checked')].map((i) => i.value);
  if (!d.groups.length) d.groups = ['punches'];
  d.rounds = +$('#f-rounds').value; d.roundSec = +$('#f-roundSec').value; d.restSec = +$('#f-restSec').value;
  d.feints = $('#f-feints').value; d.cue = +$('#f-cue').value; d.adapt = $('#f-adapt').checked;
  S.stance = $('#f-stance').value; S.cameraId = $('#f-cam').value; S.model = $('#f-model').value;
  S.sensitivity = +$('#f-sens').value; S.sound = $('#f-sound').checked; sfx.on = S.sound;
  S.cameraLatency = +$('#f-camlat').value; S.displayLatency = +$('#f-displat').value;
  saveProfile(profile);
}

function drillConfig() {
  const d = S.drill, lv = LEVELS[d.level];
  const pool = d.groups.flatMap((g) => GROUPS[g].ids);
  const mode = d.mode === 'telegraph'
    ? { comboRate: 0, feintRate: 0, bpm: 0, rhythmBreak: 0, gap: [2.2, 3.4], tele: [lv.tele[0] * 1.4, lv.tele[1] * 1.4], amp: [Math.min(1, lv.amp[0] + 0.15), 1], cue: Math.max(d.cue, 1), cueFade: true }
    : d.mode === 'feints' ? { feintRate: 0.45, comboRate: 0.2 } : {};
  return {
    ...lv, pool, trapPool: STRIKES.filter((m) => !AIRBORNE.includes(m.id)).map((m) => m.id),
    rounds: +(Q.get('rounds') || d.rounds), roundSec: +(Q.get('roundSec') || d.roundSec), restSec: +(Q.get('restSec') || d.restSec),
    feintRate: d.feints === 'level' ? lv.feintRate : +d.feints, cue: d.cue, adapt: d.adapt ? 1 : 0, traps: d.adapt, maxCombo: 3,
    countdown: +(Q.get('countdown') || 3000), ...mode,
  };
}

function show(which) {
  for (const id of ['setup', 'calib', 'check', 'hud', 'report']) $('#' + id).classList.toggle('on', id === which);
  document.body.dataset.state = which;
}

// ------------------------------------------------------------------ camera
async function startCamera() {
  sfx.ensure();
  app.source = 'camera';
  app.state = 'calibrate';
  show('calib');
  setCam('big');
  $('#calib-msg').innerHTML = 'Starting camera…';
  app.cal = new Calibrator(30);
  app.tracker = new PoseTracker({
    mpBase: Q.get('mp') || MP_BASE, modelUrl: Q.get('model') || MODELS[S.model], cameraLatency: S.cameraLatency,
    onStatus: (m) => { if (m) $('#calib-msg').textContent = m; },
    onFrame: onPoseFrame,
  });
  try { await app.tracker.start($('#cam'), S.cameraId || undefined); }
  catch (e) {
    $('#calib-msg').innerHTML = `<b>Camera unavailable:</b> ${esc(e.message || e)}<br>Allow camera access for this page, or use the keyboard mode.`;
    $('#calib-actions').innerHTML = '<button onclick="location.reload()">Back</button>';
  }
}

function setCam(mode) { $('#camwrap').className = mode; }

function onPoseFrame(f) {
  app.lastFrame = f;
  drawPose(f);
  if (!f.lm) { if (app.state === 'calibrate') $('#calib-msg').textContent = 'No one in view. Step into the frame, whole body visible.'; return; }
  if (app.state === 'calibrate') {
    const st = app.cal.push(f);
    $('#calib-msg').innerHTML = st.issues.length ? st.issues.map(esc).join('<br>') : 'Hold your guard still…';
    $('#calib-bar').style.width = `${Math.round(st.progress * 100)}%`;
    if (st.ok) {
      app.calib = app.cal.result();
      app.det = new MoveDetector(app.calib, { sensitivity: S.sensitivity, gains: S.gains || {} });
      app.det.on(onMove);
      sfx.tick(true);
      if (Q.get('test') === 'detect') { app.state = 'monitor'; show('hud'); setCam('pip'); }
      else if (Q.get('skipcheck')) startSession();
      else startCheck();
    }
    return;
  }
  if (app.det) {
    const r = app.det.push(f);
    app.live = r;
    if (app.state === 'monitor' && r.s && r.s.ok) {
      const x = r.s, h = (k) => x.side[k], n = (v) => Math.round(v * 100) / 100;
      (app.trace || (app.trace = [])).push({ t: f.t, headRel: n(x.headRel), drop: n(x.drop), size: n(x.size), swR: n(x.swR), leanZ: n(x.leanZ), faceR: n(x.faceR), yaw: Math.round(x.yaw),
        L: [n(h('L').raise), n(h('L').elRaise), n(h('L').across), n(h('L').fa), n(h('L').ua), n(h('L').reach), n(h('L').kneeLift)], legR: n(x.legR), hipWR: n(x.hipWR), torsoR: n(x.torsoR),
        R: [n(h('R').raise), n(h('R').elRaise), n(h('R').across), n(h('R').fa), n(h('R').ua), n(h('R').reach), n(h('R').kneeLift)], lz: [n(f.lm[15].z), n(f.lm[16].z), n(f.lm[11].z), n(f.lm[12].z)] });
    }
    if (app.state === 'check' && app.check && app.check.i >= 0 && app.check.i < CHECKS.length) {
      for (const t of checkTypes(app.check.type)) app.check.peak = Math.max(app.check.peak || 0, r.p[t] || 0);
    }
    const act = app.det.active().filter((t) => t !== 'LOW_GUARD');
    $('#chips').innerHTML = act.map((t) => `<span>${esc(LABEL[t] || t)}</span>`).join('');
  }
}

// skeleton on the camera preview
const BONES = [[L.LSH, L.RSH], [L.LSH, L.LEL], [L.LEL, L.LWR], [L.RSH, L.REL], [L.REL, L.RWR], [L.LSH, L.LHIP], [L.RSH, L.RHIP], [L.LHIP, L.RHIP], [L.LHIP, L.LKN], [L.LKN, L.LAN], [L.RHIP, L.RKN], [L.RKN, L.RAN]];
function drawPose(f) {
  const cv = $('#camdraw'), v = $('#cam');
  if (cv.width !== v.videoWidth) { cv.width = v.videoWidth || 640; cv.height = v.videoHeight || 360; }
  const g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  if (!f.lm) return;
  const W = cv.width, H = cv.height;
  g.lineWidth = Math.max(2, W / 240); g.strokeStyle = 'rgba(80,220,255,.9)'; g.fillStyle = '#ffd34d';
  for (const [a, b] of BONES) { const p = f.lm[a], q = f.lm[b]; if ((p.visibility ?? 1) < 0.4 || (q.visibility ?? 1) < 0.4) continue; g.beginPath(); g.moveTo(p.x * W, p.y * H); g.lineTo(q.x * W, q.y * H); g.stroke(); }
  for (const i of [L.NOSE, L.LWR, L.RWR, L.LKN, L.RKN]) { const p = f.lm[i]; g.beginPath(); g.arc(p.x * W, p.y * H, W / 120, 0, 7); g.fill(); }
}

// ------------------------------------------------------------------ detection check
const CHECKS = [
  ['SLIP_L', 'Slip to your left'], ['SLIP_R', 'Slip to your right'], ['DUCK', 'Duck under'], ['LEAN', 'Lean back'],
  ['BLOCK', 'High guard: gloves and elbows up'], ['CHECK', 'Check: lift your lead knee'], ['PARRY', 'Parry: rear glove across your face'],
  ['FRAME', 'Clinch frame: both forearms forward'], ['STEP_BACK', 'Step back out of range'], ['PIVOT_L', 'Pivot or step out to your left'],
  ['PUNCH', 'Throw a jab, keep the other hand up'],
];
function startCheck() {
  app.state = 'check';
  show('check');
  setCam('big');
  app.check = { i: -1, res: [], t0: 0 };
  $('#check-actions').innerHTML = '<button id="b-skip">Skip check, start training</button>';
  $('#b-skip').onclick = () => startSession();
  nextCheck();
}
function nextCheck() {
  const c = app.check;
  c.i++;
  if (c.i >= CHECKS.length) {
    learnGains(c.res);
    const okN = c.res.filter((r) => r.ok).length;
    $('#check-prompt').innerHTML = `Detection check: ${okN}/${CHECKS.length} recognised`;
    $('#check-list').innerHTML = c.res.map((r) => `<li class="${r.ok || r.gain ? 'ok' : 'no'}">${esc(r.label)}: ${r.ok ? 'seen' : r.gain ? 'now tuned to you' : 'not recognised'}${r.gain && Math.abs(r.gain - 1) > 0.05 ? ` (sensitivity ×${r.gain.toFixed(2)})` : ''}</li>`).join('');
    $('#check-actions').innerHTML = `<button id="b-go" class="primary">Start training</button> <button id="b-redo">Run the check again</button> <button id="b-recal">Recalibrate</button>
      <p class="hint">If a movement is not recognised, make it bigger, check that your whole body is in view, or raise the sensitivity on the setup screen.</p>`;
    $('#b-go').onclick = () => startSession();
    $('#b-redo').onclick = () => startCheck();
    $('#b-recal').onclick = () => { app.det = null; app.cal.reset(); app.state = 'calibrate'; show('calib'); };
    return;
  }
  const [type, label] = CHECKS[c.i];
  c.t0 = performance.now(); c.type = type; c.label = label;
  $('#check-prompt').innerHTML = `${c.i + 1}/${CHECKS.length}: <b>${esc(label)}</b>`;
  $('#check-list').innerHTML = c.res.map((r) => `<li class="${r.ok ? 'ok' : 'no'}">${esc(r.label)} ${r.ok ? '✓' : '✗'}</li>`).join('');
  sfx.tick();
  clearTimeout(c.timer);
  c.peak = 0;
  c.timer = setTimeout(() => { c.res.push({ type, label, ok: false, peak: c.peak }); nextCheck(); }, 6000);
}
function checkEvent(ev) {
  const c = app.check;
  if (!c || c.waiting || c.i < 0 || c.i >= CHECKS.length || ev.kind !== 'start' || ev.onset < c.t0 - 100) return;
  const ok = c.type === 'PUNCH' ? ev.type.startsWith('PUNCH') : satisfies(ev.type, c.type) || ev.type === c.type;
  if (!ok) return;
  clearTimeout(c.timer);
  const type = c.type, label = c.label;
  c.waiting = true; // keep measuring the peak of this movement for a moment, stop matching
  sfx.block();
  setTimeout(() => { c.waiting = false; c.res.push({ type, label, ok: true, ms: ev.reached - ev.onset, peak: c.peak }); nextCheck(); }, 700);
}

// Which detectors a check prompt exercises (and which ones its learned scale applies to).
function checkTypes(type) {
  return { PUNCH: ['PUNCH_L', 'PUNCH_R'], PIVOT_L: ['PIVOT_L', 'STEP_L'] }[type] || [type];
}
const MIRROR = { SLIP_L: [], SLIP_R: [], PIVOT_L: ['PIVOT_R', 'STEP_R'], PUNCH: [] };
// Personal calibration: scale each detector so your own version of the movement reaches ~1.4x its
// threshold. Big movers get stricter detection (fewer false alarms), small movers get picked up.
function learnGains(res) {
  const g = { ...(S.gains || {}) };
  for (const r of res) {
    if (!r.peak || r.peak < 0.4) continue;
    const gain = Math.min(2, Math.max(0.6, 1.4 / r.peak));
    r.gain = gain;
    for (const t of [...checkTypes(r.type), ...(MIRROR[r.type] || [])]) g[t] = gain;
  }
  S.gains = g;
  if (app.det) app.det.gains = { ...g };
  saveProfile(profile);
}

// ------------------------------------------------------------------ movement events (camera or keyboard)
function onMove(ev) {
  app.events.push(ev);
  if (app.events.length > 400) app.events.shift();
  if (app.state === 'check') return checkEvent(ev);
  if (app.state === 'monitor') { app.log.push({ kind: ev.kind, type: ev.type, onset: ev.onset, reached: ev.reached, end: ev.end }); $('#chips').textContent = (LABEL[ev.type] || ev.type); return; }
  if (ev.kind === 'tracking') { $('#track').classList.toggle('lost', !ev.ok); return; }
  if (app.judge && app.state === 'session') app.judge.addEvent(ev);
}

// ------------------------------------------------------------------ session
function startKeyboard() {
  sfx.ensure();
  app.source = 'keys';
  app.keys.enabled = true;
  setCam('off');
  startSession();
}

function startSession() {
  clearTimeout(app.check && app.check.timer);
  const cfg = drillConfig();
  app.cfg = cfg;
  app.judge = new Judge({ displayLatency: S.displayLatency });
  app.judge.on(onJudge);
  app.results = [];
  app.state = 'session';
  show('hud');
  if (app.source === 'camera') setCam('pip');
  $('#log').innerHTML = '';
  $('#result').className = 'card';
  $('#result').innerHTML = '';
  app.session = new Session({
    opp: app.opp, judge: app.judge, picker: new AttackPicker(MOVES, rng), profile, moves: MOVES, cfg, rng,
    onEvent: onSessionEvent,
  });
  app.session.start(performance.now());
  $('#b-end').onclick = () => endSession();
}

function onSessionEvent(e) {
  const banner = $('#banner');
  if (e.kind === 'countdown') { banner.textContent = 'Get in your guard'; banner.className = 'on'; }
  if (e.kind === 'round') { banner.textContent = `Round ${e.round}`; banner.className = 'on'; sfx.bell(1); setTimeout(() => (banner.className = ''), 1200); }
  if (e.kind === 'closing') sfx.bell(3);
  if (e.kind === 'rest') { banner.textContent = `Rest. Round ${e.round + 1} next`; banner.className = 'on'; }
  if (e.kind === 'attack') for (const a of e.plan) app.peeks.push({ p: a.p, at: a.p.tImpact + (a.p.feint ? 260 : 110) });
  if (e.kind === 'done') endSession();
}

// instant feedback at impact from what the camera has seen so far
function provisional(p) {
  const r = app.judge.peek(p);
  p.provisional = r.outcome;
  if (r.feint) { if (r.outcome === 'bit') { app.stage.flash('rgba(255,170,0,.28)'); } return; }
  if (r.outcome === 'defended') { (/SLIP|DUCK|LEAN|STEP|PIVOT/.test(r.answer) ? sfx.evade() : sfx.block()); app.stage.flash('rgba(40,220,120,.16)'); }
  else { sfx.hit(); app.stage.shake(0.06); app.stage.flash('rgba(255,30,30,.35)'); }
}

const OUT = {
  defended: ['Defended', 'good'], late: ['Late', 'bad'], wrong: ['Wrong defence', 'bad'], hit: ['Hit', 'bad'], early: ['Too early', 'bad'],
  held: ['Feint: held', 'good'], bit: ['Feint: bit', 'warn'],
};
function onJudge(e) {
  if (e.kind === 'result') {
    const r = e.r;
    app.results.push(r);
    app.session.onResult(r);
    record(profile, r);
    const [title, cls] = OUT[r.outcome];
    let detail = '';
    const rtTxt = r.anticipated ? 'moved before the telegraph (a guess)' : fmtMs(r.rt);
    if (r.outcome === 'defended') detail = `${LABEL[r.answer]}${r.best ? ' (best answer)' : ''} · ${rtTxt} · ready ${Math.round(r.margin)} ms early`;
    else if (r.outcome === 'late') detail = `${LABEL[r.answer]} · started ${rtTxt} · ${Math.round(r.lateBy)} ms late`;
    else if (r.outcome === 'wrong') detail = `${LABEL[r.answer]} does not beat it. Use ${r.move.def.slice(0, 2).map((a) => LABEL[a] || a).join(' / ')}`;
    else if (r.outcome === 'hit') detail = `No reaction. Watch: ${r.move.cue || ''}`;
    else if (r.outcome === 'early') detail = `${LABEL[r.answer]}, but you came back before it landed`;
    else if (r.outcome === 'bit') detail = `You reacted (${LABEL[r.answer]}) to a fake`;
    else if (r.outcome === 'held') detail = 'You did not react to the fake';
    const card = $('#result');
    card.className = `card on ${cls}`;
    card.innerHTML = `<div class="atk">${esc(r.name)}${r.trap ? ' <i>trap</i>' : ''}${r.feint ? ' <i>feint</i>' : ''}</div><div class="t">${title}</div><div class="d">${esc(detail)}</div>`;
    const li = document.createElement('li');
    li.className = cls;
    li.innerHTML = `<b>${esc(r.name)}</b> ${title}${r.anticipated ? ' · guess' : r.rt !== null && r.rt !== undefined ? ` · ${fmtMs(r.rt)}` : ''}`;
    $('#log').prepend(li);
    while ($('#log').children.length > 8) $('#log').lastChild.remove();
  }
  if (e.kind === 'counter') {
    recordCounter(profile, e.r);
    if (e.r.counter) {
      const c = e.r.counter;
      const li = document.createElement('li');
      li.className = c.dropped ? 'warn' : 'good';
      li.innerHTML = `↳ counter ${esc(LABEL[c.type] || c.type)} +${Math.round(c.latency)} ms${c.dropped ? ` · ${c.guardHand === 'L' ? 'left' : 'right'} hand dropped` : ''}`;
      $('#log').prepend(li);
      if (!c.dropped) app.opp.react('25_HighGuardBlock', performance.now());
    }
  }
  if (e.kind === 'habit') { const li = document.createElement('li'); li.className = 'warn'; li.textContent = `${e.ev.hand === 'L' ? 'Left' : 'Right'} hand resting low`; $('#log').prepend(li); }
}

function hudTick(now) {
  const s = app.session;
  let label = '', clock = '';
  if (s.state === 'countdown') { label = 'Starting'; clock = fmtClock(s.tState - now); }
  else if (s.state === 'round' || s.state === 'closing') { label = `Round ${s.round}/${s.cfg.rounds}`; clock = fmtClock(s.roundEnd - now); }
  else if (s.state === 'rest') { label = 'Rest'; clock = fmtClock(s.tState - now); }
  $('#round').textContent = label;
  $('#clock').textContent = clock;
  const rs = app.results.filter((r) => r.kind === 'strike');
  const ok = rs.filter((r) => r.outcome === 'defended').length;
  $('#score').textContent = rs.length ? `${ok}/${rs.length} defended · median ${fmtMs(median(rs.filter((r) => (r.outcome === 'defended' || r.outcome === 'late') && !r.anticipated).map((r) => r.rt)))}` : '';
  const t = app.tracker;
  $('#track').textContent = app.source === 'camera' && t ? `camera ${Math.round(t.fps)} fps · model ${Math.round(t.inferMs)} ms · ${t.captureClock === 'camera' ? 'capture clock' : 'est. latency'}` : app.source === 'keys' ? 'keyboard mode' : '';
}

function endSession() {
  if (app.state !== 'session') return;
  const now = performance.now();
  app.session.state = 'done';
  app.judge.flush(now);
  app.state = 'report';
  app.keys.enabled = false;
  app.opp.bpm = 80;
  const a = analyze({ results: app.judge.results, strikes: app.judge.strikes, unprompted: app.judge.unprompted, habits: app.judge.habits, profile, stance: S.stance });
  app.report = a;
  if (a.n + a.feints.n > 0) {
    profile.sessions.push({ date: Date.now(), mode: S.drill.mode, level: S.drill.level, source: app.source, n: a.n, pct: a.pct, medianRt: a.medianRt, feints: a.feints, counters: a.counters, groups: a.groups });
    if (profile.sessions.length > 300) profile.sessions.shift();
  }
  saveProfile(profile);
  renderReport(a);
}

function renderReport(a) {
  show('report');
  setCam('off');
  const prev = profile.sessions.slice(-6, -1).map((s) => s.medianRt).filter(Number.isFinite);
  const trend = prev.length && a.medianRt ? a.medianRt - median(prev) : null;
  const rows = a.byMove.map((b) => `<tr><td>${esc(b.name)}</td><td class="mut">${esc(groupLabel(b.move))}</td><td>${b.n}</td><td>${b.defended}</td><td>${b.late}</td><td>${b.wrong}</td><td>${b.hit + b.early}</td><td>${fmtMs(b.rt)}</td><td>${b.margin === null ? '–' : Math.round(b.margin) + ' ms'}</td></tr>`).join('');
  $('#report').innerHTML = `
    <h1>Session report</h1>
    <div class="kpis">
      <div><b>${a.pct}%</b><span>defended (${a.defended}/${a.n})</span></div>
      <div><b>${fmtMs(a.medianRt)}</b><span>median reaction${trend !== null ? ` · ${trend <= 0 ? '' : '+'}${Math.round(trend)} ms vs recent` : ''}</span></div>
      <div><b>${a.counters.chances ? `${a.counters.n}/${a.counters.chances}` : '–'}</b><span>counters after a defence</span></div>
      <div><b>${a.feints.n ? `${a.feints.n - a.feints.bit}/${a.feints.n}` : '–'}</b><span>feints ignored</span></div>
    </div>
    <h2>Analyst</h2>
    <ul class="findings">${a.findings.length ? a.findings.map((f) => `<li class="${f.level}">${esc(f.text)}</li>`).join('') : '<li>Not enough data yet. Train a full round.</li>'}</ul>
    <h2>By attack</h2>
    <table><tr><th>Attack</th><th>Comes</th><th>Thrown</th><th>Defended</th><th>Late</th><th>Wrong</th><th>Hit</th><th>Median reaction</th><th>Ready before impact</th></tr>${rows}</table>
    <p class="hint">Reaction = from the first movement of the telegraph to the start of your defensive movement. "Ready before impact" = how long your defence was in place before the strike would have landed. The opponent now weights its attacks toward the ones that got through.</p>
    <div class="go"><button id="r-again" class="primary">Train again</button> <button id="r-setup">Change drill</button> <button id="r-export">Download my data</button></div>`;
  $('#r-again').onclick = () => (app.source === 'camera' ? (app.det ? startSession() : startCamera()) : startKeyboard());
  $('#r-setup').onclick = () => { if (app.tracker) { app.tracker.stop(); app.tracker = null; app.det = null; } buildSetup(); };
  $('#r-export').onclick = () => {
    const blob = new Blob([exportProfile(profile)], { type: 'application/json' });
    const u = URL.createObjectURL(blob), aEl = document.createElement('a'); aEl.href = u; aEl.download = 'fight-iq-data.json'; aEl.click(); URL.revokeObjectURL(u);
  };
}

window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && app.state === 'session') endSession(); });
boot();
