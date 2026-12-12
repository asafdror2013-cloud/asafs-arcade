# Muay Thai animation library for Blender (41 Actions)

`muay_thai_all_animations.py` is the corrected, complete script. Paste it into Blender's
**Scripting** workspace and press **Run Script**. It needs Blender **4.2 or newer**.
It was tested headless in **4.2 LTS, 4.5 LTS and 5.0** (`tools/test_blender.py`).

## What it does

- Uses the armature named `MuayThai_Rig`. If there isn't one, it uses the **active armature** and
  renames it; this is how you apply it to an imported Mixamo character. It works with
  `mixamorig:` / `mixamorig1:` bone names. If there's no armature at all, it builds the 20-bone
  rig (B-Bone display, so you can see it without a mesh).
- Creates **41 Actions**, 30 fps, frames 0–60:
  `0 guard · 15 telegraph · 30 impact · 45 recovery · 60 guard`
- Keys `rotation_euler` (XYZ mode) on all 20 bones at every key, plus `location` on Hips
  (for ducking, stepping and jumping).
- Kicks turn the hips 72–80° and the spine counter-rotates. The non-striking hand stays at the
  face on every strike. On kicks, the arm on the kicking side swings down as in real Thai
  technique, and the other hand guards.
- Feet stay on the floor on every key except the impact of the Flying Knee and the Jumping Roundhouse.
  On rigs with other leg proportions the script snaps the hips height per key.
- Every Action gets a **fake user** (so it's saved) and its own **muted NLA track** (so exporters see it).
  Running the script again replaces the 41 Actions instead of duplicating them.

## What was wrong in the original script

1. **Mixamo bone names never matched.** Mixamo bones are called `mixamorig:Hips` and so on, and
   `if bone_name in pose_bones` skipped every one, so you got empty Actions on a real Mixamo rig.
2. **Raw local Euler angles.** Each bone has its own local axes, and they differ between this rig
   and Mixamo. So `LeftArm: (-90, 0, -10)` didn't throw a jab, and `RightUpLeg Z` twisted the leg
   instead of lifting it. The new script stores rotations in *character space* and converts them
   to each bone's axes.
3. **Feet pointed backwards** (foot tails at +Y while the character faces −Y).
4. **Most bones were never keyed.** Each key only set 1–4 bones, so poses leaked between keys and
   between Actions. The guard hand was never keyed, so it drifted.
5. **No real recovery pose.** Frame 45 was always the plain guard.
6. **Hips rotated but never moved.** A duck tilted the legs instead of bending the knees, and the
   feet left the floor.
7. **Actions without fake users or NLA tracks** were lost on save and missing from exports. The
   scene stayed at 24 fps.
8. **Dead code.** `create_animation` was never called, and `full_kfs` and `HipsLoc` did nothing.
9. **Spins unwound backwards** (0 → 180 → 0). They now keep turning (0 → −205 → −375).

## Export checklist

### FBX with all 41 Actions (Unity, or back to Mixamo-style pipelines)
1. Select the `MuayThai_Rig` armature (and the character mesh if you have one).
2. **File ▸ Export ▸ FBX**
   - *Include:* Limit to **Selected Objects**; Object Types **Armature** (+ **Mesh**)
   - *Transform:* Scale 1.0, Apply Scalings **FBX All**, Forward **−Z**, Up **Y**
   - *Armature:* **Add Leaf Bones: OFF**; Primary/Secondary bone axis Y / X (defaults)
   - *Bake Animation:* **ON** · **All Actions: ON** · NLA Strips: OFF · **Force Start/End Keying: ON**
     · Simplify: 0 (keeps the telegraph timing exact)
3. In **Unity**: Rig ▸ Animation Type **Humanoid** (Avatar from this model). Animation tab: every
   clip appears as `MuayThai_Rig|01_Jab` etc. Set **Loop Time OFF** for strikes and keep **Root
   Transform Position (Y)** "Based Upon: Feet" for the Flying Knee and the Jumping Roundhouse.

### GLB for the web app
1. Select the rig (+ mesh). **File ▸ Export ▸ glTF 2.0**, Format **glTF Binary (.glb)**
2. *Include:* Selected Objects · *Data ▸ Armature:* Export Deformation Bones Only OFF (keeps all 20)
3. *Animation:* **Mode: Actions** · Always Sample Animations **ON** · Sampling Rate 1 ·
   Group by NLA Track ON · Export all Armature Actions **ON**
4. Load the `.glb` in the web app with three.js `GLTFLoader`. Each clip's `name` is the Action name
   (`01_Jab` …). The telegraph is at 0.5 s and the impact at 1.0 s in every clip.

### File naming convention
```
MuayThai_<Character>_All41_v<NN>.fbx       e.g. MuayThai_Nak_All41_v03.fbx
MuayThai_<Character>_All41_v<NN>.glb       e.g. MuayThai_Nak_All41_v03.glb
Actions:  NN_PascalCaseName                e.g. 01_Jab, 13_RoundhouseLow, 33_SlipLeft
          01–24 strikes · 25–32 defenses · 33–41 evasions
Single-clip exports:  MuayThai_<Character>_<NN>_<Name>.fbx   e.g. MuayThai_Nak_15_RoundhouseHigh.fbx
```

## Regenerating

The poses live in `../src/data/moves-src.js` as readable targets (hand and foot positions, hip and
chest turn). `node tools/build.mjs` solves them with IK and writes this script, plus the identical
keyframes the game uses. `python tools/test_blender.py . <outdir>` (in a bpy-enabled Python)
re-checks everything against real Blender.
