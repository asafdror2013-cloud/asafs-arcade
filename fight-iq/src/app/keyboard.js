// Fight IQ: keyboard stand-in for the camera (to try the trainer without a webcam, and for tests).
// It produces the same movement events the pose classifier does. Hold a key = hold the position.
export const KEYMAP = {
  ArrowLeft: 'SLIP_L', KeyA: 'SLIP_L', ArrowRight: 'SLIP_R', KeyD: 'SLIP_R', ArrowDown: 'DUCK', KeyS: 'DUCK', ArrowUp: 'LEAN', KeyW: 'LEAN',
  KeyX: 'STEP_BACK', KeyQ: 'PIVOT_L', KeyE: 'PIVOT_R', Space: 'BLOCK', KeyJ: 'BLOCK', KeyK: 'CHECK', KeyL: 'CATCH', KeyU: 'PARRY', KeyF: 'FRAME', KeyI: 'FRAME',
  Digit1: 'PUNCH_L', Digit2: 'PUNCH_R', Digit3: 'HOOK_L', Digit4: 'UPPERCUT_R', Digit5: 'ELBOW_R', Digit6: 'TEEP_L', Digit7: 'KICK_R', Digit8: 'KNEE_R',
};
const GUARD = { PUNCH_L: 'R', PUNCH_R: 'L', HOOK_L: 'R', UPPERCUT_R: 'L', ELBOW_R: 'L', TEEP_L: 'R', KICK_R: 'L', KNEE_R: null };

export class KeyboardInput {
  constructor(emit) {
    this.emit = emit; this.down = new Map(); this.enabled = false;
    this.kd = (e) => {
      if (!this.enabled) return;
      const type = KEYMAP[e.code];
      if (!type) return;
      e.preventDefault();
      if (this.down.has(e.code)) return;
      const t = e.timeStamp || performance.now();
      const ev = { kind: 'start', type, onset: t, reached: t + 70, t: t + 70, source: 'key' };
      if (type in GUARD) { ev.guardHand = GUARD[type]; ev.guardDrop = e.shiftKey ? 0.8 : 0.1; }
      this.down.set(e.code, ev);
      this.emit(ev);
    };
    this.ku = (e) => {
      const ev = this.down.get(e.code);
      if (!ev) return;
      this.down.delete(e.code);
      ev.end = Math.max(ev.reached + 30, e.timeStamp || performance.now());
      if (ev.guardHand) ev.dropped = ev.guardDrop > 0.5;
      this.emit({ ...ev, kind: 'end' });
    };
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
  }
  active() { return [...this.down.values()].map((e) => e.type); }
}
