// Fight IQ: the virtual opponent. Plays the 41 Blender actions from assets/fighter.glb with
// timing the trainer controls: how long the telegraph lasts, how fast the strike is, how
// visible the telegraph is, feints that stop part-way, step-ins, combinations and a rhythm.
//
// Clip layout (all actions, 30 fps): 0.0 s guard, 0.5 s telegraph, 1.0 s impact, 1.5 s recovery, 2.0 s guard.
// Every time the trainer schedules is known when an attack is launched, so the judge gets exact
// telegraph-onset and impact times (performance.now clock) rather than frame-sampled ones.
import * as THREE from 'three';

const TEL = 0.5, IMP = 1.0, END = 2.0;
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// Blender eases between keys. For the strike itself we undo that ease so the limb accelerates
// into the target instead of slowing down before impact.
const unsmooth = (u) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, Math.max(0, u))) / 3);
const accel = (u) => { const v = unsmooth(u); return v * (0.55 + 0.45 * v) / 1.0; };

export class Opponent {
  constructor(gltf, moves) {
    this.root = gltf.scene;
    this.moves = new Map(moves.map((m) => [m.id, m]));
    this.mixer = new THREE.AnimationMixer(this.root);
    this.clips = new Map(gltf.animations.map((c) => [c.name, c]));
    this.actions = new Map();
    this.idle = this.action('01_Jab');
    this.idle.time = 0;
    this.tracks = [];
    this.home = new THREE.Vector3(0, 0, -0.5);
    this.bpm = 0;               // 0 = no rhythm bounce
    this.beat0 = 0;
    this.bounce = 1;
    this.parts = new Map();     // Fighter_<Bone> -> materials (cloned, for cue glow)
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      let n = o; while (n && !(n.name || '').startsWith('Fighter_')) n = n.parent;
      if (!n) return;
      const bone = n.name.slice(8).replace(/_\d+$/, '');
      o.material = o.material.clone();
      if (!this.parts.has(bone)) this.parts.set(bone, []);
      this.parts.get(bone).push(o.material);
    });
    this.root.position.copy(this.home);
    this.mixer.update(0);
  }

  action(id) {
    let a = this.actions.get(id);
    if (!a) {
      const clip = this.clips.get(id);
      if (!clip) throw new Error('missing animation ' + id);
      a = this.mixer.clipAction(clip);
      a.play(); a.paused = true; a.setEffectiveWeight(0);
      this.actions.set(id, a);
    }
    return a;
  }

  // Shorts / trim colours for the opponent's style.
  setColors(shorts, trim) {
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      const n = o.material.name || '';
      if (n.includes('Shorts')) o.material.color.set(shorts);
      if (n.includes('Trim')) o.material.color.set(trim);
    });
  }

  busy(now) { return this.tracks.some((t) => now < t.tEnd); }

  // Launch an attack. Returns the schedule (ms, performance.now clock):
  //   { tStart, tTel (telegraph begins), tImpact (strike lands; feints: when they stop), tEnd }
  // spec: { id, feint, tele (s), strike (s), recover (s), amp (0.3..1 telegraph visibility),
  //         depth (feints: how far into the telegraph, 0..1), lunge (m), cue (0..1 glow), at (ms) }
  attack(spec, now) {
    const m = this.moves.get(spec.id);
    const t0 = spec.at ?? now;
    const tele = Math.max(0.08, spec.tele ?? 0.4) * 1000;
    const strike = Math.max(0.06, spec.strike ?? 0.25 / (m?.speed || 1)) * 1000;
    const rec = (spec.recover ?? 0.55) * 1000;
    const amp = spec.amp ?? 1;
    const segs = [];
    let tImpact;
    if (spec.feint) {
      const depth = spec.depth ?? 0.7;
      const d = tele * depth;
      segs.push({ dur: d, c0: 0, c1: TEL * depth, w0: amp, w1: amp, z0: 0, z1: 0.6 });
      segs.push({ dur: 90, c0: TEL * depth, c1: TEL * depth, w0: amp, w1: amp, z0: 0.6, z1: 0.6 });
      segs.push({ dur: 260, c0: TEL * depth, c1: 0, w0: amp, w1: amp, z0: 0.6, z1: 0 });
      tImpact = t0 + d;
    } else {
      segs.push({ dur: tele, c0: 0, c1: TEL, w0: amp, w1: Math.max(amp, 0.85), z0: 0, z1: 0.55 });
      segs.push({ dur: strike, c0: TEL, c1: IMP, w0: Math.max(amp, 0.85), w1: 1, z0: 0.55, z1: 1, ease: accel });
      segs.push({ dur: 70, c0: IMP, c1: IMP, w0: 1, w1: 1, z0: 1, z1: 1 });
      segs.push({ dur: rec, c0: IMP, c1: END, w0: 1, w1: 1, z0: 1, z1: 0 });
      tImpact = t0 + tele + strike;
    }
    let t = t0;
    for (const s of segs) { s.t0 = t; t += s.dur; }
    const track = { id: spec.id, act: this.action(spec.id), segs, tStart: t0, tTel: t0, tImpact, tEnd: t, lunge: spec.lunge ?? 0.45,
      cue: spec.cue ?? 0, cueBones: m?.cueBones || [], fade: spec.fade ?? 110, feint: !!spec.feint };
    // a new attack takes over from whatever is still recovering
    for (const o of this.tracks) if (o.tEnd > t0) o.fadeOutAt = Math.min(o.fadeOutAt ?? Infinity, t0);
    this.tracks.push(track);
    return { tStart: t0, tTel: t0, tImpact, tEnd: t, feint: track.feint };
  }

  // A quick defensive reaction (e.g. when the user lands a counter).
  react(id, now, speed = 1.6) {
    if (this.tracks.some((t) => now < t.tEnd && !t.reaction)) return;
    const d = (dur) => dur / speed;
    const segs = [{ dur: d(220), c0: 0, c1: IMP, w0: 1, w1: 1, z0: 0, z1: 0 }, { dur: d(380), c0: IMP, c1: END, w0: 1, w1: 1, z0: 0, z1: 0 }];
    let t = now; for (const s of segs) { s.t0 = t; t += s.dur; }
    this.tracks.push({ id, act: this.action(id), segs, tStart: now, tEnd: t, lunge: 0, cue: 0, cueBones: [], fade: 80, reaction: true });
  }

  update(now) {
    let wSum = 0, z = 0;
    const glow = new Map();
    for (const tr of this.tracks) {
      const s = tr.segs.find((g) => now < g.t0 + g.dur) || tr.segs[tr.segs.length - 1];
      const u = Math.min(1, Math.max(0, (now - s.t0) / s.dur));
      const e = s.ease ? s.ease(u) : u;
      tr.act.time = s.c0 + (s.c1 - s.c0) * e;
      let w = s.w0 + (s.w1 - s.w0) * u;
      w *= smooth((now - tr.tStart) / tr.fade);
      if (tr.fadeOutAt !== undefined) w *= 1 - smooth((now - tr.fadeOutAt) / 160);
      if (now >= tr.tEnd) w = 0;
      tr.w = Math.max(0, w);
      wSum += tr.w;
      z = Math.max(z, tr.lunge * smooth(s.z0 + (s.z1 - s.z0) * u));
      if (tr.cue > 0 && now < tr.tImpact && tr.act.time < IMP) {
        const g = tr.cue * Math.min(1, tr.act.time / TEL) * (0.6 + 0.4 * Math.sin(now / 45));
        for (const b of tr.cueBones) glow.set(b, Math.max(glow.get(b) || 0, g));
      }
    }
    // weights: the attack tracks, normalised, and the guard pose fills the rest
    const k = wSum > 1 ? 1 / wSum : 1;
    for (const tr of this.tracks) tr.act.setEffectiveWeight(tr.w * k);
    this.idle.setEffectiveWeight(Math.max(0, 1 - wSum * k));
    this.idle.time = 0;
    this.tracks = this.tracks.filter((tr) => now < tr.tEnd + 50 || tr.w > 0);
    for (const [id, a] of this.actions) if (!this.tracks.some((t) => t.act === a) && a !== this.idle) a.setEffectiveWeight(0);
    this.mixer.update(0);

    // rhythm: Thai-style rocking on the back leg, toned down while attacking
    const busy = Math.min(1, wSum);
    this.bounce += ((1 - busy) - this.bounce) * 0.15;
    let bx = 0, by = 0, bz = 0, ry = 0;
    if (this.bpm > 0) {
      const ph = ((now - this.beat0) / 60000) * this.bpm * Math.PI;
      bx = 0.025 * Math.sin(ph) * this.bounce;
      by = -0.018 * (0.5 - 0.5 * Math.cos(2 * ph)) * this.bounce;
      bz = 0.03 * Math.sin(ph + 0.6) * this.bounce;
      ry = 0.05 * Math.sin(ph) * this.bounce;
    }
    this.root.position.set(this.home.x + bx, this.home.y + by, this.home.z + bz + z);
    this.root.rotation.y = ry;

    for (const [bone, mats] of this.parts) {
      const g = glow.get(bone) || 0;
      for (const mt of mats) { mt.emissive.setRGB(1.0 * g, 0.42 * g, 0.05 * g); mt.emissiveIntensity = 1.2; }
    }
  }

  // Time of the next beat at or after t (ms), for rhythm-locked or rhythm-breaking attacks.
  nextBeat(t, offset = 0) {
    if (!this.bpm) return t;
    const p = 60000 / this.bpm;
    return this.beat0 + Math.ceil((t - this.beat0 - offset * p) / p) * p + offset * p;
  }
}
