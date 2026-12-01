# Aether Forge: browser edition

The Pocket Arcade version of Aether Forge (`g/aether-forge.html` at the repo root). It is a
single-player three.js port of the Roblox game in this folder, built from the same data.

- `export.luau` runs the Roblox game's shared modules (Config, Moves, Upgrades, Meta, Rigs,
  Clips, ArenaLayout) and writes `src/data.json`: rigs and joints, every animation keyframe, the
  arena parts, enemy attacks, waves, upgrades and perks. Change a number in `src/shared/*.luau`,
  re-export, rebuild, and both versions agree.
  `luaurun export.luau <aether-forge dir> src/data.json` (luaurun: see `tools/emu/README.md`)
- `src/` is the game:
  - `math.js` CFrame/Vector3, `anim.js` AnimCore + IK + RigAnimator
  - `gfx.js` renderer, bloom, lights, arena, rigid-skinned rig meshes; `fx.js` particles, trails, afterimages
  - `player.js` the move state machine, `enemies.js` AI + behaviors + visuals, `threats.js` telegraphs/bolts
  - `crystals.js`, `forge.js`, `procs.js`, `waves.js`, `meta.js` (saves), `audio.js` (synthesized sound and music)
  - `ui.js` + `ui.css` menus, HUD, touch controls; `main.js` loop and run flow
- `assemble.mjs` wraps the bundle with the arcade's copyright wrapper.

Build: `npm install` once, then `npm run build` (writes `../../g/aether-forge.html`).

Tests (headless Chromium via Playwright; they step the game manually, so they run faster than real time):
- `node test/soak.cjs 600` lets a bot play 10 minutes of game time and reports waves, deaths and errors.
- `node test/scene.cjs <prefix> '<script>'` takes screenshots of scripted moments.
- `node test/hub.cjs` opens the arcade index, clicks the card, and checks that the game loads.

URL flags: `?bot=1` (the test bot plays), `?manual=1` (no animation loop), `?dpr=0.5` (render scale).
