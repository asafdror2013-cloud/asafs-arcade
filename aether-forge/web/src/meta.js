// Saved profile (Aether Shards, perks, best wave, settings) in localStorage. Inside the arcade the
// hub wrapper's cloud saves are used when available.
import { Meta } from './upgrades.js';

const KEY = 'aetherforge_v1';
const def = () => ({ version: 1, shards: 0, bestWave: 0, runs: 0, totalKills: 0, bosses: 0, perks: {}, settings: { shake: 100, numbers: 1, flashes: 100, hints: 1, volume: 80, music: 60 } });
let data = def();

function load() {
  try {
    const s = localStorage.getItem(KEY);
    if (s) {
      const d = JSON.parse(s);
      data = Object.assign(def(), d);
      data.settings = Object.assign(def().settings, d.settings || {});
      data.perks = d.perks || {};
    }
  } catch (e) { /* private mode */ }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  if (cloud) cloud.set(data).catch(() => {});
}

let cloud = null;
async function tryCloud() {
  try {
    const c = window.__asafClaude || window.claude;
    if (!c || !c.use) return;
    const db = await c.use('db');
    const user = await c.use('user');
    if (!db || !user) return;
    const uid = await user.id();
    if (!uid) return;
    const doc = db.doc('data/users/' + uid + '/save');
    let timer = 0;
    const snap = await Promise.race([doc.get(), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), 10000); })]);
    clearTimeout(timer);
    if (snap && snap.exists) {
      const d = snap.data();
      // keep whichever profile has more progress
      if (d && (d.runs || 0) + (d.shards || 0) > data.runs + data.shards) {
        data = Object.assign(def(), d);
        data.settings = Object.assign(def().settings, d.settings || {});
        try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
        if (Profile.onChange) Profile.onChange();
      }
    }
    cloud = doc;
    if (!snap || !snap.exists || (snap.data().runs || 0) + (snap.data().shards || 0) < data.runs + data.shards) save();
  } catch (e) { cloud = null; }
}

export const Profile = {
  onChange: null,
  init() { load(); tryCloud(); },
  get data() { return data; },
  perks() { return data.perks; },
  settings() { return data.settings; },
  setSetting(k, v) { data.settings[k] = v; save(); },
  buyPerk(id) {
    const p = Meta.byId[id];
    const lvl = data.perks[id] || 0;
    if (!p || lvl >= p.max) return false;
    const cost = Meta.cost(p, lvl);
    if (data.shards < cost) return false;
    data.shards -= cost;
    data.perks[id] = lvl + 1;
    save();
    return true;
  },
  onRunEnd(summary) {
    const shards = Meta.shardsFor(summary);
    const prevBest = data.bestWave;
    data.shards += shards;
    data.runs += 1;
    data.totalKills += summary.kills || 0;
    data.bosses += summary.bosses || 0;
    data.bestWave = Math.max(data.bestWave, summary.wave || 0);
    save();
    return { shards, total: data.shards, newBest: (summary.wave || 0) > prevBest, bestWave: data.bestWave };
  },
};
