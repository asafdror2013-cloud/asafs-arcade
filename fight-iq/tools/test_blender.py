# Headless test of the generated Blender script (run with a bpy-enabled Python):
#   python tools/test_blender.py <fight-iq dir> <out dir>
# 1) fresh scene: the script builds MuayThai_Rig and 41 actions; every key is compared with the
#    game's own forward kinematics (fk_check.json)
# 2) a fake Mixamo import (mixamorig: names, random bone rolls, Y-up data, object rotated 90 deg
#    and scaled 0.01): same comparison, proving the axis conversion
# 3) FBX (all actions) and GLB (actions) export + re-import
import bpy, json, math, os, random, runpy, sys
from mathutils import Vector

ROOT, OUT = sys.argv[-2], sys.argv[-1]
SCRIPT = os.path.join(ROOT, "blender", "muay_thai_all_animations.py")
FK = json.load(open(os.path.join(ROOT, "tools", "out", "fk_check.json")))
ORDER = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
         "RightShoulder", "RightArm", "RightForeArm", "RightHand", "LeftUpLeg", "LeftLeg", "LeftFoot",
         "RightUpLeg", "RightLeg", "RightFoot"]
FRAMES = [0, 15, 30, 45, 60]
AIR = {"20_JumpingRoundhouse": [30], "23_FlyingKnee": [30]}
fails = []


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def run_script():
    runpy.run_path(SCRIPT, run_name="__main__")


def compare(arm, prefix, label, tol):
    W = arm.matrix_world
    worst = (0, "")
    acts = [a for a in bpy.data.actions if a.name in FK]
    if len(acts) != 41:
        fails.append("%s: %d actions, expected 41" % (label, len(acts)))
    for act in acts:
        arm.animation_data.action = act
        for ki, f in enumerate(FRAMES):
            bpy.context.scene.frame_set(f)
            ref = FK[act.name][ki]
            for n in ORDER:
                pb = arm.pose.bones[prefix + n]
                for got, exp in ((W @ pb.head, ref[n][0]), (W @ pb.tail, ref[n][1])):
                    d = (got - Vector(exp)).length
                    if d > worst[0]:
                        worst = (d, "%s f%d %s" % (act.name, f, n))
            # feet on the floor
            low = min((W @ arm.pose.bones[prefix + s].head).z for s in ("LeftFoot", "RightFoot"))
            low = min([low] + [(W @ arm.pose.bones[prefix + s].tail).z for s in ("LeftFoot", "RightFoot")])
            if f not in AIR.get(act.name, []) and not (-0.006 < low < 0.04):
                fails.append("%s %s f%d: lowest foot point at %.3f m" % (label, act.name, f, low))
    print("%s: worst joint error %.2f mm at %s" % (label, worst[0] * 1000, worst[1]))
    if worst[0] > tol:
        fails.append("%s: joint error %.1f mm" % (label, worst[0] * 1000))


def check_structure(arm, prefix, label):
    sc = bpy.context.scene
    if sc.render.fps != 30:
        fails.append(label + ": fps is %d" % sc.render.fps)
    for act in [a for a in bpy.data.actions if a.name in FK]:
        if not act.use_fake_user:
            fails.append(label + ": %s has no fake user" % act.name)
        if tuple(act.frame_range) != (0.0, 60.0):
            fails.append(label + ": %s frame range %s" % (act.name, tuple(act.frame_range)))
    tracks = [t.name for t in arm.animation_data.nla_tracks]
    if len(tracks) != 41:
        fails.append(label + ": %d NLA tracks" % len(tracks))
    for pb in arm.pose.bones:
        if pb.name.replace(prefix, "") in ORDER and pb.rotation_mode != 'XYZ':
            fails.append(label + ": %s rotation mode %s" % (pb.name, pb.rotation_mode))


# ---------------------------------------------------------------- 1) fresh scene
fresh()
run_script()
arm = bpy.data.objects["MuayThai_Rig"]
check_structure(arm, "", "own rig")
compare(arm, "", "own rig", 5e-3)  # a few mm come from the floor snap
# run twice: must replace, not duplicate
run_script()
if len([a for a in bpy.data.actions if a.name in FK]) != 41:
    fails.append("second run duplicated actions")

# exports
os.makedirs(OUT, exist_ok=True)
for o in bpy.context.view_layer.objects:
    o.select_set(o == arm)
bpy.context.view_layer.objects.active = arm
fbx = os.path.join(OUT, "MuayThai_All41.fbx")
glb = os.path.join(OUT, "MuayThai_All41.glb")
bpy.ops.export_scene.fbx(filepath=fbx, use_selection=True, object_types={'ARMATURE'}, add_leaf_bones=False,
                         bake_anim=True, bake_anim_use_all_actions=True, bake_anim_use_nla_strips=False,
                         bake_anim_force_startend_keying=True, bake_anim_simplify_factor=0.0, armature_nodetype='NULL')
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_animations=True,
                          export_animation_mode='ACTIONS', export_force_sampling=True, export_frame_range=False)
for path, kind in ((fbx, "fbx"), (glb, "glb")):
    fresh()
    if kind == "fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    names = sorted(a.name for a in bpy.data.actions)
    n = sum(1 for a in names if any(k in a for k in FK))
    print("%s re-import: %d actions (%d match move names), file %.0f KB" % (kind, len(names), n, os.path.getsize(path) / 1024))
    if n < 41:
        fails.append("%s export holds %d of 41 actions" % (kind, n))

# ---------------------------------------------------------------- 2) fake Mixamo import
fresh()
import importlib
spec_ns = runpy.run_path(SCRIPT, run_name="not_main")  # read BONES without running main()
fresh()
data = bpy.data.armatures.new("Armature")
mix = bpy.data.objects.new("Armature", data)
bpy.context.scene.collection.objects.link(mix)
bpy.context.view_layer.objects.active = mix
mix.select_set(True)
mix.rotation_euler = (math.radians(90), 0, 0)
mix.scale = (0.01, 0.01, 0.01)
bpy.ops.object.mode_set(mode='EDIT')
random.seed(7)
made = {}
yup = lambda p: Vector((p[0] * 100, p[2] * 100, -p[1] * 100))  # world (x, y, z) -> Y-up data in cm
for name, head, tail, parent in spec_ns["BONES"]:
    b = data.edit_bones.new("mixamorig:" + name)
    b.head, b.tail = yup(head), yup(tail)
    b.roll = random.uniform(-math.pi, math.pi)
    if parent:
        b.parent = made[parent]
    made[name] = b
for extra, par in (("LeftToeBase", "LeftFoot"), ("RightToeBase", "RightFoot"), ("LeftHandIndex1", "LeftHand")):
    b = data.edit_bones.new("mixamorig:" + extra)
    b.head = made[par].tail.copy(); b.tail = b.head + Vector((0, 0, 5)); b.parent = made[par]
bpy.ops.object.mode_set(mode='OBJECT')
run_script()
arm = bpy.data.objects["MuayThai_Rig"]
check_structure(arm, "mixamorig:", "mixamo rig")
compare(arm, "mixamorig:", "mixamo rig", 5e-3)

print("RESULT:", "PASS" if not fails else "FAIL")
for f in fails[:40]:
    print("  -", f)
