# Fight IQ: Muay Thai Instinct & Reflex Trainer

A training tool, not a game. Stand in front of your webcam and shadowbox against a 3D Muay Thai opponent. It telegraphs, feints, breaks rhythm and strikes. The camera tracks your real body: slips, ducks, lean-backs, high guard, parries, kick checks, clinch frames, pivots, step-backs and counters. Every reaction is timed in milliseconds. After the session, an analyst tells you where you are slow, what gets through, which habits the opponent will exploit, and whether your guard drops when you fire back.

**Quickest way to try it:** download [`dist/FightIQ.html`](dist/FightIQ.html) (one 3 MB file with the app, the 3D opponent and the ring inside) and double-click it. Use Chrome or Edge. Allow the camera when asked. The first time you start the camera, the browser downloads the pose-tracking AI (MediaPipe, about 25 MB), so that step needs internet. Keyboard mode works offline.

Or serve this folder: `python3 -m http.server`, then open http://localhost:8000 (camera access needs `https://`, `localhost` or a local file).

## Setup

- Put the webcam about 2.5 to 3 m away at chest height, so your whole body (head to feet) is in view, with light in front of you.
- **Calibration:** stand in your guard and hold still for a second. Everything is measured against your own guard, in units of your shoulder width, so distance and body size do not matter.
- **Detection check:** the app asks for each movement once and scales each detector to the size of *your* movements (big movers get stricter detection, small movers get picked up). Run it again whenever you move the camera.
- **Keyboard mode:** try the trainer without a camera (arrows slip/duck/lean, Space high guard, K check, 1–8 counters).

## Modes

| Mode | What it trains |
|---|---|
| Reflex rounds | Mixed strikes, combinations, feints and rhythm breaks. Defend, move, counter. |
| Telegraph reading | One attack at a time with long, clear wind-ups. The body part that gives the strike away glows, and the glow fades as you read it. |
| Feint traps | Almost half the attacks are fakes, many setting up a different real strike. React only to real commitment. |

Speed levels 1 to 5 shorten the telegraph (0.75 s down to 0.12 s), speed up the strike, make the telegraph subtler and add feints, combinations and rhythm changes.

## Architecture

```
 webcam ──> PoseTracker ──> MoveDetector ──┐ movement events {type, onset, reached, end}
            (MediaPipe       (calibrated     │
             Pose, capture    signals ->     ▼
             timestamps)      detectors)   Judge ──> results ──> Analyst ──> report
                                             ▲          │
 Session ──> Opponent.attack() ──> schedule ─┘          └──> Profile (localStorage) ──> AttackPicker
 (rounds,     (Blender clips,     {tTel, tImpact}                                     (weak spots,
  rhythm)      timing, feints)                                                         habit traps)
```

| File | Role |
|---|---|
| `src/app/stage.js` | three.js scene: the ring and fighter exported from Blender (`assets/*.glb`), camera at sparring distance |
| `src/app/opponent.js` | Plays the 41 Blender actions with trainer-controlled timing: telegraph length, strike speed (eased to accelerate into impact), telegraph visibility (blended with the guard), feints that stop part-way, step-ins, combinations, rhythm bounce, cue glow on the body part that telegraphs |
| `src/app/pose/tracker.js` | Webcam + MediaPipe Pose Landmarker (loaded from its CDN). Stamps each frame with the camera's capture time, so model latency does not count against you |
| `src/app/pose/classifier.js` | Calibration and movement detection. Signals are body-relative (head vs hips, gloves vs face, elbows vs shoulders, leg and shoulder size for distance, 2D forearm foreshortening for punches and frames, shoulder-line rotation for pivots), smoothed with a One-Euro filter. Each detector reports *onset* (when the movement started) and *reached* (when it was complete). Also checks the guard hand during every strike and flags hands resting low |
| `src/app/engine/judge.js` | Reaction timing engine. Per attack: defended (correct defence in place at impact), late, wrong defence, too early (came back before impact), or hit. Feints: held or bit. Counters within 1.4 s with guard check. Panic reactions when nothing was thrown |
| `src/app/engine/session.js` | Rounds, rest, attack timing on or off the beat, speed presets, cue fading |
| `src/app/engine/adaptive.js` | The opponent's choices: more of what gets through and what you are slow on, and traps for predictable answers (always slipping right on the jab brings the lead hook) |
| `src/app/engine/analyst.js` | Post-session findings, e.g. "You react 145 ms slower to high kicks from your left", "You drop your right hand when throwing a jab (4 of 5 times)" |
| `src/app/engine/profile.js` | Per-attack history, habits and sessions, kept in the browser (export as JSON from the report) |

Timing: the opponent's times are scheduled, not sampled per frame, and include the display latency. Camera times are capture times. Reaction time runs from the first movement of the telegraph to the start of your movement. Movements that start before the telegraph count as guesses and stay out of reaction-time statistics.

## Build and test

```
npm install                 # three.js and esbuild (dev)
node tools/build.mjs        # solve the move library, write the Blender script and app data, bundle app.js and dist/FightIQ.html
node tools/test-core.mjs    # classifier (synthetic bodies), judge, adaptive opponent, analyst
```

`tools/dev/` contains the browser checks:
- `run-keys.mjs`: a bot plays a keyboard session in Chromium.
- `make-fakecam.mjs` and `run-fakecam.mjs`: render the Blender fighter performing defences as a video, feed it to Chromium as a fake webcam, and run the real MediaPipe pipeline on it.

The 3D models are built in Blender (`blender/`, see its README) and exported with `tools/export_models.py`.

## Planned

Peripheral vision and cognitive load, fatigue rounds and arena pressure (accelerating Sarama, crowd and corner calls), custom drill builder, timing drills (teep on the step-in), heart-rate strap, and an optional AI write-up of the analyst's data.
