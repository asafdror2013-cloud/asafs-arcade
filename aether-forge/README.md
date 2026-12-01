# Aether Forge

An action-combat and mining arena roguelite for Roblox. You're a warrior-smith on a floating
arena: fight waves with combos, dodges and parries, mine glowing crystals between attacks, forge
upgrades at the central anvil, and survive escalating waves with a boss every 5th wave. Every run
pays Aether Shards toward permanent perks.

![Warrior-smith](docs/preview-player.png)

*Images come from my offline renderer (same rigs and animation code, simple lighting). In Roblox it
renders with Future lighting, bloom and neon glow.*

## Play it in the browser

Aether Forge is also in Pocket Arcade (`g/aether-forge.html`): a single-player browser version
with the same arena, moves, enemies, forge, boss and perks, built from the same data. It works with
mouse and keyboard, touch, or a gamepad, and saves your shards and perks in the browser. See
`web/README.md`.

## Play it in Studio

1. Download `build/AetherForge.rbxlx` and open it in Roblox Studio (**File → Open from File…**).
2. Press **Play** (F5). The arena, characters and lighting are built by scripts when the game
   starts, so the place looks empty in edit mode. That's expected.
3. On the title screen press **PLAY** (or Enter).

To test saving (Aether Shards, perks, best wave) in Studio, publish the place once, then turn on
**Game Settings → Security → Enable Studio Access to API Services**. Without it the game runs
normally and the title screen says progress won't be saved.

Co-op: **Test → Clients and Servers** with 2–4 players.

### Publishing

1. **File → Publish to Roblox** (create a new experience).
2. **Game Settings → Security**: enable *Studio Access to API Services* (saving works in live games
   either way).
3. **Game Settings → Places**: 4 max players fits the arena.
4. Add an icon and thumbnails (play, take screenshots), then set the experience to Public.

## Controls

| Action | Mouse + keyboard | Gamepad | Touch |
|---|---|---|---|
| Slash combo (3 hits, the 3rd spins) | Left click | X | Slash |
| Heavy Slam | Right click | Y | Slam |
| Dash (invulnerable, cancels slashes) | Space / Shift | A | Dash |
| Parry (on the white flash) | F | B / RB | Parry |
| Forge at the anvil | E | L1 | tap the prompt |
| Pick a forge card | 1 / 2 / 3 or click | | tap |
| Zoom | Mouse wheel | | |
| Hide control hints | H | | |
| Tuning + debug panel (Studio only) | T | | |

Attacks aim at your cursor and snap to the nearest enemy (or crystal) inside a cone.

## The game

**Loop:** fight the wave → mine crystals for ore → forge at the anvil during the breather (12s) → the
next wave is bigger, tougher and faster. Every 5th wave is the boss. Die and you get a run summary,
your Aether Shards, and the title screen to spend them.

**Combat**
- *Slash combo:* fast and dash-cancelable at any frame. The 3rd hit is a spinning finisher.
- *Heavy Slam:* slow but huge. It shatters crystals, interrupts enemy windups, and can knock enemies
  off the edge for a RING OUT.
- *Dash:* invulnerable for 0.21s. You can attack straight out of it.
- *Parry:* a tight window. When an enemy flashes white, press F. The attacker is stunned, time slows,
  and your next hits deal ×1.5. Parrying a Seer's bolt sends it back.
- *Violet attacks* can't be parried. Dash through them or get out.

**Enemies**

| | |
|---|---|
| ![Skitter](docs/preview-skitter.png) | **Shard Skitter.** Fast, comes in pairs, circles you and pounces in a straight line. Anything staggers it. |
| ![Seer](docs/preview-seer.png) | **Shard Seer.** Floats at range and fires crystal bolts, a volley every third cast. Blinks away if you get close. Parry its bolts back at it. |
| ![Brute](docs/preview-brute.png) | **Shard Brute.** Heavy. Slashes don't interrupt it; parry its smash, slam it, or use the finisher. |
| ![Warden](docs/preview-warden.png) | **The Shattered Warden** (boss, waves 5/10/15…). Parryable slam, violet 360° spin, meteor barrage on marked circles. Below 50% HP it enrages: faster, shockwave rings, summons Skitters. Parries and slams fill its Break meter. Break it to stun it with +50% damage taken. |

**Mining:** Common (Aether) crystals grow on the inner rings. Fire, Storm and Frost crystals grow at
the risky edge between the portals and pay the ore that elemental upgrades need. A Heavy Slam
one-shots common crystals.

**Forging:** press E at the anvil to see 3 random upgrades you can afford, and pick one. Costs rise
with every forge. 16 upgrades in all:

| Aether | Fire | Storm | Frost |
|---|---|---|---|
| Tempered Edge (+20% slash dmg), Heavier Strike (+25% slam dmg, wider), Quickened Grip (+10% attack speed), Longer Blade (+12% reach, the blade grows), Shockwave Finisher, Aether Core (+25 HP), Second Wind (2 dash charges), Riposte Mastery, Vampiric Steel (lifesteal), Ore Sense | Ember Trail (dash leaves fire), Inferno Edge (burning hits) | Stormcaller (parries call lightning), Arc Edge (chain lightning) | Glacial Slam (slam freezes), Frost Bite (hits chill) |

**Weapon evolution:** the blade changes as you forge: Ember Blade → Aether Reaver (3 upgrades), or
Flame Greatsword / Storm Cleaver / Frost Fang once one element reaches level 2.

![Weapons](docs/preview-weapons.png)

**Permanent progress:** each run pays Aether Shards (waves, kills, parries, bosses). On the title
screen buy perks: Vitality (+HP), Keen Edge (+damage), Prospector (start with ore), Fleet Foot
(+speed), Master Smith (cheaper forging). Best wave and shards show on the player list.

**Settings** (title screen): screen shake, screen flashes, damage numbers, control hints. They're
saved with your profile.

## Tuning and debugging (Studio)

Press **T** while playing for the tuning panel:
- Change hitstop, shake, the parry window, the glint timing, dash i-frames, aim assist, camera and
  walk speed live.
- Debug tools: slow-mo ×0.25, show hitboxes, pause waves, passive enemies, God mode.
- Spawn any enemy or the boss, force the boss's barrage or spin, give ore, heal, kill all, reset
  the run.
- **Print values to Output** dumps your tuned numbers.

| Want to change… | File |
|---|---|
| Feel (hitstop, shake, slow-mo, aim assist), camera, player, enemy stats and attacks, waves, crystals | `src/shared/Config.luau` |
| Move timings, damage, hitboxes, cancel windows | `src/shared/Moves.luau` |
| Upgrades and forge costs | `src/shared/Upgrades.luau` |
| Perks and shard payouts | `src/shared/Meta.luau` |
| Animations (keyframes: hand positions, blade direction, body angles) | `src/shared/Clips.luau` |
| Models: characters, enemies, weapons | `src/shared/Rigs.luau` |
| Arena layout | `src/shared/ArenaLayout.luau` |
| Enemy AI | `src/server/Enemies/*.luau` |
| Sounds | `src/client/Sfx.luau` |

**Sounds are the best next upgrade.** The placeholders are sounds built into Roblox. Pick swing,
impact, parry, crystal and boss sounds from the Creator Store (many are free) and paste their ids
into `Sfx.luau`.

## How it's built

```
src/shared/   ReplicatedStorage.AetherForge
  Config, Moves, Upgrades, Meta     data and tuning
  Rigs, RigBuilder                  geometric models -> Parts + Motor6Ds (weapons swap at runtime)
  AnimCore, Clips                   procedural animation: keyframes + IK for legs, arms and wrist
  ArenaLayout, Net
src/server/   ServerScriptService.AetherForgeServer
  ArenaBuilder, CharacterService (HP, ore, build, weapon), EnemyService + Enemies/ (Brute, Skitter,
  Caster, Warden), Threats (every attack zone and projectile), CombatService (validates hits),
  CrystalService, ForgeService, Procs (shockwave, ember, lightning), WaveService, MetaService (saves)
src/client/   StarterPlayerScripts.AetherForgeClient
  Combat (move state machine), RigAnimator, CameraRig, Effects, EnemyViews, Threats (telegraphs,
  glint, projectiles), Hud, ForgeUI, RunSummary, TitleScreen, Settings, Input, Clock, OtherPlayers,
  TuningPanel, Sfx
src/character/  overrides Roblox's default Animate/Health scripts
```

- **No animation or mesh assets.** Every model is built from parts and every animation is code
  (keyframes + IK), so nothing has to be uploaded.
- **Responsive and server-checked.** Your client decides hits, parries and dodges instantly. The
  server checks every claim (range, swing rate, parry/dash timestamps) before applying it.
- **Co-op ready.** Enemies, waves, damage and saves run on the server, and other players are
  animated on every client.

Rojo project: `rojo serve` live-syncs into Studio, and `rojo build default.project.json -o
build/AetherForge.rbxlx` rebuilds the place.

### Testing tools

- `tools/emu/`: a headless Roblox emulator I built because I can't run Studio here. It runs the
  real server and client scripts together with a bot player that fights, parries, dashes, mines,
  forges, dies, buys perks and presses Play again. Every property, method and enum the game uses is
  checked against Roblox's official API dump, so it catches typos, wrong types, deprecated APIs and
  runtime errors. The final soak ran 800 simulated seconds to wave 12, through two boss fights,
  with zero errors. See `tools/emu/README.md`.
- `tools/preview/`: an offline renderer for the models, poses and arena, plus an animation test
  that checks for NaNs, snapping joints and IK flips.

## Known limits

- I couldn't run this in Roblox Studio itself. It's heavily tested in the emulator, but real
  physics and rendering can still surprise. If something errors, copy the red text from Studio's
  Output window and send it to me.
- Online, enemy knockback lands about your ping after the hit (it's instant in Studio).
- Sounds are placeholders (see above).
