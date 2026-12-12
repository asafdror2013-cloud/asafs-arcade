# Build every 3D model in Blender and export the GLB files the app loads.
#   <bpy python> tools/export_models.py <fight-iq dir>
#   (or in Blender:  blender -b -P tools/export_models.py -- <fight-iq dir>)
import bpy, os, runpy, sys

ROOT = sys.argv[-1]
B = os.path.join(ROOT, "blender")
OUT = os.path.join(ROOT, "assets")
os.makedirs(OUT, exist_ok=True)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def select_only(objs):
    bpy.context.view_layer.update()
    for o in bpy.context.view_layer.objects:
        o.select_set(o in objs)
    bpy.context.view_layer.objects.active = objs[0]


def export(path, objs, anim):
    select_only(objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=False,
                              export_animations=anim, export_animation_mode='ACTIONS', export_force_sampling=True,
                              export_optimize_animation_size=True, export_frame_range=False,
                              export_cameras=False, export_lights=False, export_yup=True)
    print("[export] %s  %.0f KB" % (os.path.basename(path), os.path.getsize(path) / 1024))


# 1) fighter: mesh + rig + 41 actions
fresh()
runpy.run_path(os.path.join(B, "make_fighter.py"), run_name="__main__")
runpy.run_path(os.path.join(B, "muay_thai_all_animations.py"), run_name="__main__")
arm = bpy.data.objects["MuayThai_Rig"]
parts = [o for o in bpy.data.objects if o.name.startswith("Fighter_")]
export(os.path.join(OUT, "fighter.glb"), [arm] + parts, True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "fighter_source.blend"))

# 2) arena and gloves
fresh()
runpy.run_path(os.path.join(B, "make_arena.py"), run_name="__main__")
export(os.path.join(OUT, "arena.glb"), list(bpy.data.collections["Arena"].objects), False)
export(os.path.join(OUT, "gloves.glb"), list(bpy.data.collections["Gloves"].objects), False)

# 3) re-import check
for f in ("fighter.glb", "arena.glb", "gloves.glb"):
    fresh()
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, f))
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    print("[check] %s: %d meshes, %d actions, %d vertices" % (f, len(meshes), len(bpy.data.actions), sum(len(o.data.vertices) for o in meshes)))
