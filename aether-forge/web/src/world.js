// Shared world state and a tiny event bus (UI and audio listen; gameplay emits).
export const W = {
  player: null,
  enemies: [],
  crystals: [],
  wave: 0,
  phase: 'Lobby', // Lobby | Countdown | Wave | Breather | Defeat
  phaseEnds: 0,
  enemiesLeft: 0,
  passive: false,
  god: false,
  bot: null,
};

const listeners = {};
export function on(name, fn) { (listeners[name] = listeners[name] || []).push(fn); }
export function emit(name, data) {
  const l = listeners[name];
  if (l) for (const fn of l) fn(data);
}

// timers in sim time (replacement for task.delay on the server)
const timers = [];
export function after(delay, fn, tag) { timers.push({ at: W.now + delay, fn, tag }); }
export function runTimers(now) {
  for (let i = 0; i < timers.length; i++) {
    if (now >= timers[i].at) { const t = timers[i]; timers.splice(i, 1); i--; t.fn(); }
  }
}
export function clearTimers(tag) {
  for (let i = timers.length - 1; i >= 0; i--) if (!tag || timers[i].tag === tag) timers.splice(i, 1);
}
W.now = 0;
