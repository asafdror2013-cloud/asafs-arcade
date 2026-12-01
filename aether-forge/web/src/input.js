// Input: keyboard + mouse, touch (virtual stick + buttons), gamepad. Actions go into a short buffer
// (Config.Feel.InputBuffer) so presses slightly early still land.
import * as THREE from 'three';
import { V3 } from './math.js';
import { G } from './gfx.js';
import { Clock } from './clock.js';

export const Input = {
  buffer: [],
  move: new V3(),
  usingMouse: true,
  usingTouch: false,
  mouse: { x: 0, y: 0 },
  keys: new Set(),
  stick: null, // { id, ox, oy, x, y }
  handlers: {}, // ui hooks: forge, pick(n), pause, hints
  enabled: true,
  pad: null,
  push(action) {
    if (!this.enabled) return;
    this.buffer.push({ action, time: Clock.real });
    if (this.buffer.length > 6) this.buffer.shift();
  },
  clear() { this.buffer.length = 0; },
  // app-space conversion (the app is rotated 90deg on portrait screens)
  toApp(cx, cy) {
    if (this.rotated) return { x: cy, y: window.innerWidth - cx };
    return { x: cx, y: cy };
  },
  aimDirection(rootPos, moveDir, facing) {
    if (this.usingMouse && !this.usingTouch) {
      const w = this.appW, h = this.appH;
      const ndc = new THREE.Vector2((this.mouse.x / w) * 2 - 1, -(this.mouse.y / h) * 2 + 1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, G.camera);
      const o = ray.ray.origin, d = ray.ray.direction;
      const floorY = rootPos.y - 3;
      if (Math.abs(d.y) > 1e-3) {
        const t = (floorY - o.y) / d.y;
        if (t > 0) {
          const hx = o.x + d.x * t - rootPos.x, hz = o.z + d.z * t - rootPos.z;
          const m = Math.hypot(hx, hz);
          if (m > 0.5) return new V3(hx / m, 0, hz / m);
        }
      }
    }
    if (moveDir && moveDir.mag > 0.1) return new V3(moveDir.x, 0, moveDir.z).unit;
    return facing;
  },
  // world-space move direction from keys / stick / pad, relative to the camera's yaw
  readMove() {
    let x = 0, y = 0;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (this.stick) {
      const dx = this.stick.x - this.stick.ox, dy = this.stick.y - this.stick.oy;
      const r = this.stickRadius || 50;
      const m = Math.hypot(dx, dy);
      if (m > r * 0.18) { const s = Math.min(1, m / r); x = (dx / m) * s; y = (-dy / m) * s; }
    }
    if (this.pad) { const [px, py] = this.pad.axes; if (Math.hypot(px, py) > 0.2) { x = px; y = -py; } }
    const m = Math.hypot(x, y);
    if (m < 0.01) { this.move = new V3(); return this.move; }
    if (m > 1) { x /= m; y /= m; }
    // camera looks toward -Z: up on screen = -Z
    this.move = new V3(x, 0, -y);
    return this.move;
  },
  pollPad() {
    if (this.noPads) return;
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() || [] : []; } catch (e) { this.noPads = true; return; }
    let p = null;
    for (const g of pads) if (g && g.connected) { p = g; break; }
    if (!p) { this.pad = null; return; }
    const prev = this.padPrev || [];
    const pressed = p.buttons.map(b => b.pressed);
    const edge = i => pressed[i] && !prev[i];
    if (edge(2)) this.push('Light');
    if (edge(3)) this.push('Heavy');
    if (edge(0)) this.push('Dash');
    if (edge(1) || edge(5)) this.push('Parry');
    if (edge(4) && this.handlers.forge) this.handlers.forge();
    if (edge(9) && this.handlers.pause) this.handlers.pause();
    if (edge(14) && this.handlers.pick) this.handlers.pick(1);
    if (edge(12) && this.handlers.pick) this.handlers.pick(2);
    if (edge(15) && this.handlers.pick) this.handlers.pick(3);
    this.padPrev = pressed;
    this.pad = { axes: [p.axes[0] || 0, p.axes[1] || 0] };
    if (pressed.some(Boolean) || Math.hypot(p.axes[0] || 0, p.axes[1] || 0) > 0.3) { this.usingMouse = false; this.usingTouch = false; }
  },
};

const KEYMAP = { KeyJ: 'Light', KeyK: 'Heavy', Space: 'Dash', ShiftLeft: 'Dash', ShiftRight: 'Dash', KeyF: 'Parry', KeyL: 'Parry' };

export function initInput(canvas) {
  addEventListener('keydown', e => {
    if (e.repeat) { if (KEYMAP[e.code] || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); return; }
    Input.keys.add(e.code);
    const h = Input.handlers;
    if (h.key && h.key(e)) { e.preventDefault(); return; }
    if (KEYMAP[e.code]) { Input.push(KEYMAP[e.code]); e.preventDefault(); }
    else if (e.code === 'KeyE' && h.forge) h.forge();
    else if (e.code === 'Digit1' && h.pick) h.pick(1);
    else if (e.code === 'Digit2' && h.pick) h.pick(2);
    else if (e.code === 'Digit3' && h.pick) h.pick(3);
    else if ((e.code === 'Escape' || e.code === 'KeyP') && h.pause) h.pause();
    else if (e.code === 'KeyH' && h.hints) h.hints();
    if (e.code.startsWith('Arrow')) e.preventDefault();
    Input.usingTouch = false;
  });
  addEventListener('keyup', e => Input.keys.delete(e.code));
  addEventListener('blur', () => Input.keys.clear());
  canvas.addEventListener('mousemove', e => {
    const p = Input.toApp(e.clientX, e.clientY);
    Input.mouse.x = p.x; Input.mouse.y = p.y;
    Input.usingMouse = true;
    Input.usingTouch = false;
  });
  canvas.addEventListener('mousedown', e => {
    if (!Input.enabled) return;
    const p = Input.toApp(e.clientX, e.clientY);
    Input.mouse.x = p.x; Input.mouse.y = p.y;
    Input.usingMouse = true;
    Input.usingTouch = false;
    if (e.button === 0) Input.push('Light');
    else if (e.button === 2) Input.push('Heavy');
    else if (e.button === 1) Input.push('Parry');
    e.preventDefault();
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => {
    if (Input.handlers.zoom) Input.handlers.zoom(Math.sign(e.deltaY) * 3);
    e.preventDefault();
  }, { passive: false });
}
