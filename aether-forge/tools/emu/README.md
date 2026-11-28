# Headless Roblox emulator

Runs the game's real server and client scripts in one Luau process, with a bot player, to catch
crashes and API mistakes without Studio.

- `roblox.luau`: the emulator. Instances, services, signals, `task` scheduler, loopback
  RemoteEvents (one-frame latency, serialization checks, server/client contexts with separate module
  caches), DataStores, a camera with real projection, simple kinematic physics. Every member access
  is validated against the API dump: unknown members, read-only writes, wrong value types,
  unregistered collision groups and infinite `WaitForChild` yields are reported as errors.
  Deprecated members are reported as warnings.
- `gen_api.py`: turns Roblox's `API-Dump.json` (from the Roblox-Client-Tracker project) into the
  member table the emulator reads.
- `gen_tree.py`: mirrors `default.project.json` and `src/` into the emulator's place tree
  (Rojo rules).
- `run.luau`: boots the place, joins a player, drives a bot, and prints a summary.
  `luaurun run.luau <aether-forge dir> <api.luau> <tree.luau> [seconds] [good|none] [zoo|offline]`
  - `good` parries and dashes, `none` never defends
  - `zoo` spawns every enemy type and the boss early, and forces boss attacks
  - `offline` makes DataStores fail
- `scenario.luau`: extra bot behaviour (press Play, forge during breathers, buy perks).

`luaurun` is a tiny Luau runner (built on the mlua crate) that exposes `readfile`, `writefile`,
`loadchunk` and `ARGS`.
