// Fight IQ: what the trainer remembers about you between sessions (browser localStorage only).
const KEY = 'fightiq.profile.v1';

export function newProfile() {
  return {
    v: 1, created: Date.now(),
    settings: { stance: 'orthodox', sensitivity: 1, cameraLatency: 45, displayLatency: 25, model: 'full', mirror: true, sound: true, cameraId: '' },
    stats: {},    // per attack id: { n, defended, late, wrong, hit, early, best, rts: [] }
    feints: {},   // per attack id: { n, bit }
    habits: {},   // per attack id: last answers (detected movement types)
    counters: { n: 0, chances: 0, byType: {} }, // byType: { PUNCH_L: { n, dropped } }
    sessions: [], // summaries
  };
}

export function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY));
    if (p && p.v === 1) { const d = newProfile(); return { ...d, ...p, settings: { ...d.settings, ...p.settings } }; }
  } catch (e) { /* first run */ }
  return newProfile();
}

export function saveProfile(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* storage full or blocked */ } }

const push = (arr, x, max) => { arr.push(x); if (arr.length > max) arr.splice(0, arr.length - max); };

export function record(p, r) {
  if (r.kind === 'feint') {
    const f = p.feints[r.id] || (p.feints[r.id] = { n: 0, bit: 0 });
    f.n++; if (r.outcome === 'bit') f.bit++;
    return;
  }
  const s = p.stats[r.id] || (p.stats[r.id] = { n: 0, defended: 0, late: 0, wrong: 0, hit: 0, early: 0, best: 0, rts: [] });
  s.n++; s[r.outcome] = (s[r.outcome] || 0) + 1;
  if (r.best) s.best++;
  if (r.rt !== null && r.rt !== undefined && !r.anticipated && (r.outcome === 'defended' || r.outcome === 'late')) push(s.rts, Math.round(r.rt), 40);
  if (r.answer) push(p.habits[r.id] || (p.habits[r.id] = []), r.answer, 12);
}

export function recordCounter(p, r) {
  if (r.outcome !== 'defended') return;
  p.counters.chances++;
  if (!r.counter) return;
  p.counters.n++;
  const b = p.counters.byType[r.counter.type] || (p.counters.byType[r.counter.type] = { n: 0, dropped: 0 });
  b.n++; if (r.counter.dropped) b.dropped++;
}

export function exportProfile(p) { return JSON.stringify(p, null, 1); }
