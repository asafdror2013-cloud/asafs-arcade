# =====================================================================================
#  MUAY THAI ARENA + FIRST-PERSON GLOVES  (Blender 4.2 - 5.0)
#  Builds the Thai ring (canvas, posts, corner pads, wrapped ropes, apron), the crowd
#  stands and the lighting truss in collection "Arena", and the player's own gloves in
#  collection "Gloves" (GloveL / GloveR, origin at the wrist, fist pointing -Y = forward,
#  and ShinL, the lead shin for first-person checks, origin at the knee).
#  Export each collection as GLB for the Fight IQ app (see tools/export_models.py).
# =====================================================================================
import bpy
import bmesh
import math
import random
from mathutils import Matrix, Vector

HALF = 3.05          # half width inside the ropes (a 6.1 m ring)
POST = 3.2           # post position (half)
ROPES = (0.45, 0.77, 1.09, 1.41)


def mat(name, col, rough=0.5, metal=0.0, emit=0.0):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        if m.node_tree is None:  # Blender 5 always has nodes; 4.x needs this
            m.use_nodes = True
        b = m.node_tree.nodes.get("Principled BSDF")
        b.inputs["Base Color"].default_value = col
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        if emit:
            key = "Emission Color" if "Emission Color" in b.inputs else "Emission"
            b.inputs[key].default_value = col
            b.inputs["Emission Strength"].default_value = emit
        m.diffuse_color = col
    return m


def collection(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


class Mesh:
    def __init__(self, name):
        self.name, self.bm, self.mats = name, bmesh.new(), []

    def _done(self, verts, m, M, smooth):
        bmesh.ops.transform(self.bm, matrix=M, verts=verts)
        if m not in self.mats:
            self.mats.append(m)
        for f in {f for v in verts for f in v.link_faces}:
            f.material_index = self.mats.index(m)
            f.smooth = smooth

    def box(self, c, size, m, rot=None):
        g = bmesh.ops.create_cube(self.bm, size=1.0)
        M = Matrix.Translation(Vector(c)) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((size[0], size[1], size[2], 1))
        self._done(g["verts"], m, M, False)

    def rod(self, a, b, r, m, seg=10, smooth=True):
        a, b = Vector(a), Vector(b)
        d = b - a
        g = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r, depth=d.length)
        q = Vector((0, 0, 1)).rotation_difference(d.normalized())
        self._done(g["verts"], m, Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4(), smooth)

    def ball(self, c, r, m, s=(1, 1, 1), seg=16, smooth=True):
        g = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=max(6, seg * 3 // 4), radius=r)
        self._done(g["verts"], m, Matrix.Translation(Vector(c)) @ Matrix.Diagonal((s[0], s[1], s[2], 1)), smooth)

    def ico(self, c, r, m, s=(1, 1, 1)):
        g = bmesh.ops.create_icosphere(self.bm, subdivisions=1, radius=r)
        self._done(g["verts"], m, Matrix.Translation(Vector(c)) @ Matrix.Diagonal((s[0], s[1], s[2], 1)), False)

    def ring(self, c, r0, r1, m, seg=48):
        vs = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            vs.append((self.bm.verts.new((r0 * math.cos(a), r0 * math.sin(a), 0)), self.bm.verts.new((r1 * math.cos(a), r1 * math.sin(a), 0))))
        for i in range(seg):
            a, b = vs[i], vs[(i + 1) % seg]
            self.bm.faces.new((a[0], b[0], b[1], a[1]))
        self._done([v for p in vs for v in p], m, Matrix.Translation(Vector(c)), False)

    def object(self, coll, origin=(0, 0, 0)):
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.translate(self.bm, verts=self.bm.verts, vec=-Vector(origin))
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(self.name, me)
        ob.location = origin
        coll.objects.link(ob)
        return ob


def build_arena():
    C = collection("Arena")
    canvas = mat("Ring_Canvas", (0.04, 0.12, 0.42, 1), 0.85)
    emblem = mat("Ring_Emblem", (0.95, 0.68, 0.12, 1), 0.6, 0.1)
    apron = mat("Ring_Apron", (0.55, 0.03, 0.05, 1), 0.6)
    chrome = mat("Ring_Post", (0.8, 0.8, 0.82, 1), 0.25, 0.9)
    pads = [mat("Ring_PadRed", (0.75, 0.02, 0.03, 1), 0.45), mat("Ring_PadWhite", (0.9, 0.9, 0.9, 1), 0.5),
            mat("Ring_PadBlue", (0.03, 0.12, 0.7, 1), 0.45), mat("Ring_PadWhite", (0.9, 0.9, 0.9, 1), 0.5)]
    ropes = [mat("Rope_Red", (0.78, 0.03, 0.04, 1), 0.5), mat("Rope_White", (0.92, 0.92, 0.9, 1), 0.55),
             mat("Rope_Blue", (0.04, 0.16, 0.75, 1), 0.5), mat("Rope_Red", (0.78, 0.03, 0.04, 1), 0.5)]
    floor = mat("Arena_Floor", (0.03, 0.03, 0.035, 1), 0.9)
    seat = mat("Arena_Seat", (0.13, 0.12, 0.14, 1), 0.8)
    truss = mat("Arena_Truss", (0.12, 0.12, 0.13, 1), 0.4, 0.7)
    lamp = mat("Arena_Lamp", (1.0, 0.92, 0.75, 1), 0.3, 0.0, emit=6.0)

    ring = Mesh("Ring")
    ring.box((0, 0, -0.53), (2 * POST + 0.6, 2 * POST + 0.6, 0.94), apron)  # top below the canvas: no z-fighting
    ring.box((0, 0, -0.03), (2 * POST + 0.5, 2 * POST + 0.5, 0.06), canvas)
    ring.ring((0, 0, 0.002), 0.85, 1.0, emblem)
    ring.ring((0, 0, 0.002), 0.25, 0.32, emblem)
    for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        ring.rod((sx * POST, sy * POST, 0), (sx * POST, sy * POST, 1.6), 0.07, chrome, 16)
        ring.box((sx * (POST - 0.12), sy * (POST - 0.12), 0.95), (0.22, 0.22, 1.2), pads[i], Matrix.Rotation(math.radians(45 if sx * sy > 0 else -45), 4, 'Z'))
    corners = ((POST, POST), (-POST, POST), (-POST, -POST), (POST, -POST))
    for k in range(4):
        a, b = corners[k], corners[(k + 1) % 4]
        for j, z in enumerate(ROPES):
            ring.rod((a[0], a[1], z), (b[0], b[1], z), 0.028, ropes[j], 10)
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        for t in (-0.33, 0.33):  # rope spacers
            p = (mid[0] + (b[0] - a[0]) * t, mid[1] + (b[1] - a[1]) * t)
            ring.rod((p[0], p[1], ROPES[0]), (p[0], p[1], ROPES[-1]), 0.02, ropes[1], 6)
    ring.object(C)

    hall = Mesh("Hall")
    hall.box((0, 0, -1.02), (40, 40, 0.04), floor)
    random.seed(11)
    shirts = [mat("Crowd_%d" % i, c, 0.8) for i, c in enumerate(((0.5, 0.05, 0.05, 1), (0.05, 0.12, 0.45, 1), (0.85, 0.75, 0.6, 1), (0.1, 0.1, 0.1, 1), (0.2, 0.35, 0.15, 1), (0.7, 0.45, 0.05, 1)))]
    skin = mat("Crowd_Skin", (0.45, 0.28, 0.18, 1), 0.7)
    for side in range(3):  # three stands: behind the opponent and both sides
        rot = Matrix.Rotation(math.radians((180, 90, -90)[side]), 4, 'Z')
        for tier in range(4):
            d = 6.4 + tier * 0.9
            h = -0.6 + tier * 0.5
            hall_c = rot @ Vector((0, -d, h))
            hall.box(tuple(hall_c), (16, 0.85, 0.5), seat, rot)
            for k in range(22):
                if random.random() < 0.18:
                    continue
                x = -7.5 + k * 0.7 + random.uniform(-0.12, 0.12)
                p = rot @ Vector((x, -d + 0.05, h + 0.25))
                hall.ball((p.x, p.y, p.z + 0.32), 0.2, random.choice(shirts), (1.0, 0.8, 1.4), 6)
                hall.ball((p.x, p.y, p.z + 0.72), 0.11, skin, (1, 1, 1), 6)
    for k in range(4):  # lighting truss
        a = Vector((POST + 0.6, POST + 0.6, 4.6))
        a.rotate(Matrix.Rotation(math.radians(90 * k), 3, 'Z'))
        b = a.copy()
        b.rotate(Matrix.Rotation(math.radians(90), 3, 'Z'))
        hall.rod(tuple(a), tuple(b), 0.09, truss, 8, smooth=False)
        for t in (0.25, 0.5, 0.75):
            p = a.lerp(b, t)
            hall.box((p.x * 0.97, p.y * 0.97, 4.45), (0.5, 0.5, 0.12), lamp)
    hall.object(C)
    return C


def build_gloves():
    C = collection("Gloves")
    glove = mat("Glove_Blue", (0.03, 0.12, 0.65, 1), 0.25, 0.08)
    trim = mat("Glove_Trim", (0.95, 0.95, 0.95, 1), 0.35)
    wrap = mat("Glove_Wrap", (0.92, 0.88, 0.8, 1), 0.85)
    skin = mat("Glove_Skin", (0.5, 0.29, 0.18, 1), 0.55)
    for name, sx in (("GloveL", 1), ("GloveR", -1)):
        g = Mesh(name)
        # fist points -Y (forward); wrist at the origin; forearm runs back along +Y
        g.ball((0, -0.075, 0.0), 0.078, glove, (1.0, 1.18, 0.95), 24)
        g.ball((-0.055 * sx, -0.07, -0.025), 0.034, glove, (1.0, 1.25, 1.0), 14)
        g.rod((0, -0.005, 0), (0, 0.04, 0), 0.064, trim, 20)
        g.rod((0, 0.04, 0), (0, 0.11, 0), 0.05, wrap, 16)
        g.rod((0, 0.11, 0), (0, 0.33, 0), 0.046, skin, 16)
        g.object(C)
    # the player's lead shin (shown in first person for checks and teeps); origin at the knee,
    # shin hanging down -Z, foot pointing -Y (forward)
    sock = mat("Shin_Sock", (0.95, 0.95, 0.93, 1), 0.8)
    shorts = mat("Shin_Shorts", (0.03, 0.1, 0.55, 1), 0.45, 0.05)
    s = Mesh("ShinL")
    s.rod((0, 0, 0.12), (0, 0, 0.02), 0.085, shorts, 18)
    s.ball((0, -0.01, 0.0), 0.062, skin, (1.0, 1.0, 1.0), 16)
    s.rod((0, -0.01, -0.01), (0, 0.0, -0.2), 0.056, skin, 16)
    s.rod((0, 0.0, -0.2), (0, 0.01, -0.34), 0.046, skin, 16)
    s.rod((0, 0.01, -0.33), (0, 0.01, -0.43), 0.052, sock, 16)
    s.ball((0, -0.07, -0.455), 0.05, skin, (0.85, 2.0, 0.6), 16)
    s.object(C)
    return C


def main():
    ob = bpy.context.view_layer.objects.active
    if ob is not None and ob.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for name in ("Arena", "Gloves"):
        c = bpy.data.collections.get(name)
        if c:
            for o in list(c.objects):
                bpy.data.objects.remove(o, do_unlink=True)
    build_arena()
    build_gloves()
    bpy.context.view_layer.update()
    print("[MuayThai] Arena and gloves built")


if __name__ == "__main__":
    main()
