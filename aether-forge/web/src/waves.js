// The run loop (WaveService port) as a state machine on sim time:
// Lobby -> Countdown -> Wave -> Breather (forge!) -> next wave ... every 5th wave is the boss.
import { Config, Arena } from './data.js';
import { V3, randInt } from './math.js';
import { Clock } from './clock.js';
import { W, emit } from './world.js';
import { Enemies } from './enemies.js';
import { Crystals } from './crystals.js';

const cfg = Config.Waves;
const R = { queue: [], nextSpawn: 0, bossDelay: 0 };

export function composition(wave) {
  if (wave % cfg.BossEvery === 0) {
    const list = ['Warden'];
    if (wave >= cfg.BossEvery * 2) list.push('Skitter', 'Skitter');
    return list;
  }
  let budget = Math.floor(cfg.BudgetBase + (wave - 1) * cfg.BudgetPerWave + 0.5);
  const groups = [['Brute']];
  budget -= 2;
  while (budget >= 2) {
    const r = Math.random();
    if (wave >= 3 && r < 0.3) groups.push(['Caster']);
    else if (wave >= 2 && r < 0.65) groups.push(['Skitter', 'Skitter']);
    else groups.push(['Brute']);
    budget -= 2;
  }
  for (let i = groups.length - 1; i > 0; i--) { const j = randInt(0, i); [groups[i], groups[j]] = [groups[j], groups[i]]; }
  return groups.flat();
}

function pickPortal() {
  let best = Arena.Portals[0], bestScore = -Infinity;
  for (const portal of Arena.Portals) {
    let score = Math.random() * 12;
    if (W.player) score += Math.min(W.player.pos.sub(portal).flat().mag, 40);
    if (score > bestScore) { best = portal; bestScore = score; }
  }
  return best;
}

function setPhase(p, duration) {
  W.phase = p;
  W.phaseEnds = duration ? Clock.sim + duration : 0;
  emit('phase', p);
}

export const Waves = {
  paused: false,
  composition,
  start() {
    W.wave = 0;
    setPhase('Countdown', cfg.FirstDelay);
    emit('countdown', cfg.FirstDelay);
  },
  toLobby() { W.wave = 0; R.queue = []; setPhase('Lobby'); },
  beginWave() {
    W.wave++;
    const list = composition(W.wave);
    const boss = list[0] === 'Warden';
    R.queue = list;
    R.nextSpawn = Clock.sim + (boss ? 1.2 : 0);
    setPhase('Wave');
    const counts = {};
    for (const k of list) counts[k] = (counts[k] || 0) + 1;
    emit('wave', { wave: W.wave, count: list.length, counts, boss });
    Crystals.onWave();
  },
  update() {
    const t = Clock.sim, p = W.player;
    W.enemiesLeft = Enemies.count() + R.queue.length;
    if (W.phase === 'Lobby' || W.phase === 'Defeat') return;
    if (p && p.dead && W.phase !== 'Defeat') {
      R.queue = [];
      setPhase('Defeat');
      emit('defeat', { wave: W.wave });
      return;
    }
    if (W.phase === 'Countdown') { if (t >= W.phaseEnds) this.beginWave(); return; }
    if (W.phase === 'Breather') { if (t >= W.phaseEnds && !this.paused) this.beginWave(); return; }
    if (W.phase === 'Wave') {
      if (R.queue.length && t >= R.nextSpawn && Enemies.count() < cfg.MaxAlive) {
        const kind = R.queue.shift();
        let pos;
        if (kind === 'Warden') pos = new V3(0, 0, -36);
        else {
          pos = R.lastPortal && kind === 'Skitter' && R.lastKind === 'Skitter' && R.packOpen ? R.lastPortal.add(new V3(randInt(-3, 3), 0, randInt(-3, 3))) : pickPortal();
        }
        Enemies.spawn(kind, pos, W.wave);
        // packs arrive together
        R.packOpen = kind === 'Skitter' && R.queue[0] === 'Skitter' && !(R.lastKind === 'Skitter' && R.packOpen);
        R.lastPortal = pos; R.lastKind = kind;
        R.nextSpawn = t + (R.packOpen ? 0 : cfg.SpawnInterval);
      }
      if (!R.queue.length && Enemies.count() === 0) {
        setPhase('Breather', cfg.Breather);
        if (p) p.heal(15);
        emit('waveCleared', { wave: W.wave, breather: cfg.Breather });
      }
    }
  },
  onEnemyDied(e, reason) {
    if (e.boss && reason !== 'Debug' && W.player && !W.player.dead) {
      const p = W.player;
      p.run.bosses++;
      p.addOre(12, 'Aether');
      for (const el of ['Fire', 'Storm', 'Frost']) p.addOre(3, el);
      p.heal(10000);
    }
  },
};
