"""
Build, rig, render, and animate Titan Goop (Tall Heavy enemy) in Blender 4.2 LTS.
Same cartoon-crisp space-goop language as Goopy & Brute Goop, with a tall,
broad, armored silhouette in deep emerald-teal & warm gold/brass that pops
against the deep purple space arena.

Outputs:
  - /workspace/goopy-game/art/enemies/heavy/enemy_heavy.blend
  - /workspace/goopy-game/art/enemies/heavy/enemy_heavy.glb
  - /workspace/goopy-game/art/enemies/heavy/renders/{front,three_quarter,side,slam_pose}.png
  - /workspace/goopy-game/public/models/enemy_heavy.glb (animated, 20 clips)
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

REPO_DIR = "/workspace/goopy-game"
BASE_DIR = os.path.join(REPO_DIR, "art", "enemies", "heavy")
RENDER_DIR = os.path.join(BASE_DIR, "renders")
OUT_GAME_GLB = os.path.join(REPO_DIR, "public", "models", "enemy_heavy.glb")
FPS = 30

os.makedirs(RENDER_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_GAME_GLB), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_principled_mat(
    name,
    color=(0.5, 0.5, 0.5, 1.0),
    roughness=0.45,
    metallic=0.0,
    coat_weight=0.0,
    coat_roughness=0.2,
    specular_ior=0.35,
    emission_color=None,
    emission_strength=0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular_ior
    if emission_color is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission_color
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_outline_mat():
    mat = bpy.data.materials.new(name="Mat_Heavy_Outline")
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    ink = nt.nodes.new("ShaderNodeBsdfPrincipled")
    ink.inputs["Base Color"].default_value = (0.002, 0.002, 0.003, 1.0)
    ink.inputs["Roughness"].default_value = 0.98
    if "Specular IOR Level" in ink.inputs:
        ink.inputs["Specular IOR Level"].default_value = 0.0
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(geom.outputs["Backfacing"], mix.inputs["Fac"])
    nt.links.new(ink.outputs["BSDF"], mix.inputs[1])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


def set_smooth(obj):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = True


def create_mesh_obj(name, bm, mat=None, col=None):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    (col if col else bpy.context.scene.collection).objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def add_uv_sphere(bm, center, rx, ry, rz, u_segs=28, v_segs=18):
    mat = Matrix.Translation(center) @ Matrix.Diagonal((rx, ry, rz, 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=1.0, matrix=mat)


def add_box(bm, center, sx, sy, sz, rot_deg=(0, 0, 0)):
    rot = Euler([math.radians(a) for a in rot_deg], "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation(center) @ rot @ Matrix.Diagonal((sx, sy, sz, 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    bmesh.ops.bevel(bm, geom=res["verts"], offset=0.025, segments=2, affect="EDGES", clamp_overlap=True)


def add_tube(bm, points, radii, segs=12):
    rings = []
    for i, (pt, r) in enumerate(zip(points, radii)):
        p = Vector(pt)
        if i == 0:
            t = (Vector(points[1]) - p).normalized()
        elif i == len(points) - 1:
            t = (p - Vector(points[i - 1])).normalized()
        else:
            t = (Vector(points[i + 1]) - Vector(points[i - 1])).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
        n1 = t.cross(up).normalized()
        n2 = t.cross(n1).normalized()
        ring = []
        for k in range(segs):
            a = k * math.tau / segs
            v = bm.verts.new(p + (n1 * math.cos(a) + n2 * math.sin(a)) * r)
            ring.append(v)
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


# ============================================================================
# MODELING TITAN GOOP (TALL HEAVY)
# ============================================================================

def build_body(mat_body, mat_trim, col):
    bm = bmesh.new()
    # Tall, broad capsule-oval goop torso
    add_uv_sphere(bm, (0.0, 0.0, 0.78), 0.48, 0.44, 0.52, 36, 24)
    # Slight lower belly fullness
    add_uv_sphere(bm, (0.0, -0.02, 0.56), 0.42, 0.40, 0.28, 28, 16)
    body_obj = create_mesh_obj("Heavy_Body", bm, mat_body, col)

    # Armored space belt / waist ring
    bm_belt = bmesh.new()
    belt_pts = []
    for k in range(28):
        a = k * math.tau / 28
        belt_pts.append((0.44 * math.cos(a), 0.41 * math.sin(a), 0.46))
    belt_pts.append(belt_pts[0])
    add_tube(bm_belt, belt_pts, [0.055] * len(belt_pts), segs=10)
    # Front buckle plate
    add_uv_sphere(bm_belt, (0.0, -0.43, 0.46), 0.13, 0.06, 0.09, 16, 12)
    belt_obj = create_mesh_obj("Heavy_Belt", bm_belt, mat_trim, col)
    return body_obj, belt_obj


def build_helmet(mat_gold, mat_dark, mat_glow, col):
    # Tall crested space-titan dome helmet
    bm_h = bmesh.new()
    add_uv_sphere(bm_h, (0.0, 0.02, 1.12), 0.47, 0.45, 0.34, 34, 20)
    # Thick wide helmet rim
    rim_pts = []
    for k in range(28):
        a = k * math.tau / 28
        rim_pts.append((0.49 * math.cos(a), 0.02 + 0.47 * math.sin(a), 1.00))
    rim_pts.append(rim_pts[0])
    add_tube(bm_h, rim_pts, [0.055] * len(rim_pts), segs=10)

    # Bold central tall crest / fin (gives unmistakable tall silhouette!)
    crest_pts = [
        (0.0, -0.26, 1.32),
        (0.0, -0.05, 1.56),
        (0.0, 0.20, 1.52),
        (0.0, 0.36, 1.30),
    ]
    add_tube(bm_h, crest_pts, [0.045, 0.065, 0.055, 0.040], segs=10)
    # Twin side antenna horns
    for sx in (-1.0, 1.0):
        horn_pts = [
            (sx * 0.38, 0.02, 1.24),
            (sx * 0.50, 0.04, 1.44),
            (sx * 0.44, 0.06, 1.56),
        ]
        add_tube(bm_h, horn_pts, [0.065, 0.045, 0.022], segs=10)
    helmet_obj = create_mesh_obj("Heavy_Helmet", bm_h, mat_gold, col)

    # Dark obsidian brow visor plate & side ear-pods
    bm_d = bmesh.new()
    visor_pts = [
        (-0.34, -0.34, 1.01),
        (-0.18, -0.46, 0.99),
        (0.0, -0.49, 0.96),
        (0.18, -0.46, 0.99),
        (0.34, -0.34, 1.01),
    ]
    add_tube(bm_d, visor_pts, [0.048, 0.056, 0.062, 0.056, 0.048], segs=10)
    for sx in (-1.0, 1.0):
        add_uv_sphere(bm_d, (sx * 0.48, 0.02, 1.04), 0.09, 0.11, 0.11, 14, 10)
    visor_obj = create_mesh_obj("Heavy_Helmet_Visor", bm_d, mat_dark, col)

    # Glowing teal space core gem on forehead of helmet
    bm_g = bmesh.new()
    add_uv_sphere(bm_g, (0.0, -0.43, 1.15), 0.085, 0.05, 0.085, 16, 12)
    gem_obj = create_mesh_obj("Heavy_Helmet_Gem", bm_g, mat_glow, col)
    return helmet_obj, visor_obj, gem_obj


def build_face(mat_sclera, mat_iris, mat_pupil, mat_line, mat_brow, col):
    bm_s = bmesh.new()
    bm_i = bmesh.new()
    bm_p = bmesh.new()
    bm_l = bmesh.new()
    brow_objs = {}
    eye_centers = {}

    for side_name, sx in [("L", 1.0), ("R", -1.0)]:
        cx, cy, cz = sx * 0.165, -0.435, 0.84
        eye_centers[side_name] = Vector((cx, cy, cz))
        # Wide intense eyes
        add_uv_sphere(bm_s, (cx, cy, cz), 0.115, 0.055, 0.095, 22, 16)
        add_uv_sphere(bm_i, (cx, cy - 0.036, cz - 0.008), 0.062, 0.036, 0.062, 18, 12)
        add_uv_sphere(bm_p, (cx, cy - 0.056, cz - 0.008), 0.032, 0.022, 0.036, 14, 10)

        # Eye outline ring
        ring_pts = []
        for k in range(20):
            a = k * math.tau / 20
            ring_pts.append((cx + 0.116 * math.cos(a), cy - 0.015, cz + 0.096 * math.sin(a)))
        ring_pts.append(ring_pts[0])
        add_tube(bm_l, ring_pts, [0.013] * len(ring_pts), segs=6)

        # Heavy furrowed stern brow
        bm_b = bmesh.new()
        b_pts = [
            (cx - sx * 0.125, cy - 0.055, cz + 0.030),
            (cx, cy - 0.065, cz + 0.072),
            (cx + sx * 0.130, cy - 0.045, cz + 0.108),
        ]
        add_tube(bm_b, b_pts, [0.044, 0.050, 0.042], segs=10)
        brow_objs[side_name] = create_mesh_obj(f"Heavy_Brow_{side_name}", bm_b, mat_brow, col)

    # Stern heavy scowl mouth
    m_pts = [
        (-0.12, -0.425, 0.65),
        (-0.045, -0.445, 0.675),
        (0.045, -0.445, 0.675),
        (0.12, -0.425, 0.65),
    ]
    add_tube(bm_l, m_pts, [0.016, 0.019, 0.019, 0.016], segs=8)

    sclera_obj = create_mesh_obj("Heavy_Eyes_Sclera", bm_s, mat_sclera, col)
    iris_obj = create_mesh_obj("Heavy_Eyes_Iris", bm_i, mat_iris, col)
    pupil_obj = create_mesh_obj("Heavy_Eyes_Pupil", bm_p, mat_pupil, col)
    face_lines_obj = create_mesh_obj("Heavy_Face_Lines", bm_l, mat_line, col)
    return sclera_obj, iris_obj, pupil_obj, face_lines_obj, brow_objs, eye_centers


def build_arms_and_gauntlets(mat_black, mat_gold, mat_dark, mat_glow, col):
    bm_arms = bmesh.new()
    bm_pauldrons = bmesh.new()
    bm_mitts = bmesh.new()
    bm_bands = bmesh.new()
    arm_joints = {}

    for side_name, sx in [("L", 1.0), ("R", -1.0)]:
        # Broad hunched shoulders and long reach arms!
        sh = Vector((sx * 0.52, -0.02, 0.86))
        el = Vector((sx * 0.74, -0.08, 0.58))
        wr = Vector((sx * 0.68, -0.24, 0.36))
        fi = Vector((sx * 0.64, -0.35, 0.30))
        arm_joints[side_name] = {"shoulder": sh, "elbow": el, "wrist": wr, "fist": fi}

        # Thick black arm segments
        add_tube(bm_arms, [sh, el, wr], [0.062, 0.055, 0.060], segs=12)

        # Big armored gold shoulder pauldron dome + ridge
        add_uv_sphere(bm_pauldrons, sh + Vector((sx * 0.04, 0.0, 0.06)), 0.19, 0.17, 0.16, 18, 12)
        add_tube(
            bm_pauldrons,
            [sh + Vector((sx * 0.02, -0.08, 0.18)), sh + Vector((sx * 0.14, 0.0, 0.22)), sh + Vector((sx * 0.02, 0.08, 0.18))],
            [0.035, 0.045, 0.035],
            segs=8,
        )

        # Glowing energy cuff band at wrist
        add_tube(bm_bands, [wr + (el - wr).normalized() * 0.045, wr], [0.088, 0.098], segs=14)

        # Massive oversized crushing gold gauntlet fist!
        add_uv_sphere(bm_mitts, fi, 0.175, 0.195, 0.168, 22, 16)
        # Chunky knuckle ridge plate
        add_uv_sphere(bm_mitts, fi + Vector((0, -0.14, 0.01)), 0.145, 0.065, 0.115, 16, 10)

    arms_obj = create_mesh_obj("Heavy_Arms", bm_arms, mat_black, col)
    pauldrons_obj = create_mesh_obj("Heavy_Pauldrons", bm_pauldrons, mat_gold, col)
    mitts_obj = create_mesh_obj("Heavy_Gauntlets", bm_mitts, mat_gold, col)
    bands_obj = create_mesh_obj("Heavy_WristBands", bm_bands, mat_glow, col)
    return arms_obj, pauldrons_obj, mitts_obj, bands_obj, arm_joints


def build_legs_and_boots(mat_black, mat_gold, mat_dark, col):
    bm_legs = bmesh.new()
    bm_boots = bmesh.new()
    bm_guards = bmesh.new()
    leg_joints = {}

    for side_name, sx in [("L", 1.0), ("R", -1.0)]:
        th = Vector((sx * 0.23, 0.0, 0.42))
        kn = Vector((sx * 0.25, -0.01, 0.24))
        an = Vector((sx * 0.27, -0.01, 0.10))
        toe = Vector((sx * 0.28, -0.16, 0.04))
        leg_joints[side_name] = {"thigh": th, "knee": kn, "ankle": an, "toe": toe}

        # Thick pillar-like black legs
        add_tube(bm_legs, [th, kn, an], [0.125, 0.140, 0.155], segs=14)
        # Gold knee guard cap
        add_uv_sphere(bm_guards, kn + Vector((0, -0.12, 0.02)), 0.095, 0.055, 0.090, 14, 10)
        # Heavy stomping boots
        add_uv_sphere(bm_boots, (sx * 0.27, -0.075, 0.058), 0.155, 0.205, 0.068, 18, 12)

    legs_obj = create_mesh_obj("Heavy_Legs", bm_legs, mat_black, col)
    boots_obj = create_mesh_obj("Heavy_Boots", bm_boots, mat_dark, col)
    guards_obj = create_mesh_obj("Heavy_KneeGuards", bm_guards, mat_gold, col)
    return legs_obj, boots_obj, guards_obj, leg_joints


def build_rig(arm_joints, leg_joints, eye_centers, col):
    arm_data = bpy.data.armatures.new("Heavy_Rig")
    arm_obj = bpy.data.objects.new("Heavy_Rig", arm_data)
    col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, use_connect=False, deform=True):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.use_deform = deform
        if parent:
            b.parent = eb[parent]
            b.use_connect = use_connect
        return b

    add_bone("root", (0, 0, 0.0), (0, 0, 0.22), deform=False)
    add_bone("hips", (0, 0, 0.36), (0, 0, 0.52), parent="root")
    add_bone("body", (0, 0, 0.78), (0, 0, 1.05), parent="hips")
    add_bone("hat", (0, 0, 1.05), (0, 0, 1.56), parent="body")

    for side in ("L", "R"):
        c = eye_centers[side]
        add_bone(f"eyelid.{side}", c, c + Vector((0, -0.10, 0.0)), parent="body")
        aj = arm_joints[side]
        sx = 1.0 if side == "L" else -1.0
        add_bone(f"shoulder.{side}", (sx * 0.34, 0.0, 0.86), aj["shoulder"], parent="body")
        add_bone(f"upper_arm.{side}", aj["shoulder"], aj["elbow"], parent=f"shoulder.{side}", use_connect=True)
        add_bone(f"lower_arm.{side}", aj["elbow"], aj["wrist"], parent=f"upper_arm.{side}", use_connect=True)
        fdir = (aj["fist"] - aj["wrist"]).normalized()
        add_bone(f"hand.{side}", aj["wrist"], aj["fist"] + fdir * 0.07, parent=f"lower_arm.{side}", use_connect=True)
        add_bone(f"hand_socket.{side}", aj["fist"], aj["fist"] + Vector((0, -0.08, 0)), parent=f"hand.{side}", deform=False)

        lj = leg_joints[side]
        add_bone(f"thigh.{side}", lj["thigh"], lj["knee"], parent="hips")
        add_bone(f"shin.{side}", lj["knee"], lj["ankle"], parent=f"thigh.{side}", use_connect=True)
        add_bone(f"foot.{side}", lj["ankle"], lj["toe"], parent=f"shin.{side}", use_connect=True)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def assign_rigid(obj, arm_obj, bone_name):
    obj.parent = arm_obj
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj


def weight_by_side_and_bones(obj, arm_obj, joints_dict, mode="arm"):
    obj.parent = arm_obj
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    vgs = {}
    for side in ("L", "R"):
        if mode == "arm":
            for bn in (f"upper_arm.{side}", f"lower_arm.{side}", f"hand.{side}"):
                vgs[bn] = obj.vertex_groups.new(name=bn)
        elif mode == "pauldron":
            vgs[f"shoulder.{side}"] = obj.vertex_groups.new(name=f"shoulder.{side}")
        elif mode == "mitt":
            vgs[f"hand.{side}"] = obj.vertex_groups.new(name=f"hand.{side}")
        elif mode == "leg":
            for bn in (f"thigh.{side}", f"shin.{side}"):
                vgs[bn] = obj.vertex_groups.new(name=bn)
        elif mode == "knee":
            vgs[f"shin.{side}"] = obj.vertex_groups.new(name=f"shin.{side}")
        elif mode == "boot":
            vgs[f"foot.{side}"] = obj.vertex_groups.new(name=f"foot.{side}")

    for v in obj.data.vertices:
        side = "L" if v.co.x >= 0 else "R"
        if mode == "pauldron":
            vgs[f"shoulder.{side}"].add([v.index], 1.0, "REPLACE")
        elif mode == "mitt":
            vgs[f"hand.{side}"].add([v.index], 1.0, "REPLACE")
        elif mode == "knee":
            vgs[f"shin.{side}"].add([v.index], 1.0, "REPLACE")
        elif mode == "boot":
            vgs[f"foot.{side}"].add([v.index], 1.0, "REPLACE")
        elif mode == "arm":
            aj = joints_dict[side]
            d_u = (v.co - (aj["shoulder"] + aj["elbow"]) * 0.5).length
            d_l = (v.co - (aj["elbow"] + aj["wrist"]) * 0.5).length
            if d_u <= d_l:
                vgs[f"upper_arm.{side}"].add([v.index], 1.0, "REPLACE")
            else:
                vgs[f"lower_arm.{side}"].add([v.index], 1.0, "REPLACE")
        elif mode == "leg":
            lj = joints_dict[side]
            if v.co.z >= lj["knee"].z:
                vgs[f"thigh.{side}"].add([v.index], 1.0, "REPLACE")
            else:
                vgs[f"shin.{side}"].add([v.index], 1.0, "REPLACE")


def build_outline(source_specs, outline_mat, arm_obj, col):
    dups = []
    for src, thickness in source_specs:
        dup = src.copy()
        dup.data = src.data.copy()
        col.objects.link(dup)
        dup.modifiers.clear()
        dup.data.materials.clear()
        dup.data.materials.append(outline_mat)
        bm = bmesh.new()
        bm.from_mesh(dup.data)
        bm.normal_update()
        for v in bm.verts:
            v.co += v.normal * thickness
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()
        bm.to_mesh(dup.data)
        bm.free()
        dups.append(dup)

    bpy.ops.object.select_all(action="DESELECT")
    for d in dups:
        d.select_set(True)
    bpy.context.view_layer.objects.active = dups[0]
    if len(dups) > 1:
        bpy.ops.object.join()
    out_obj = bpy.context.view_layer.objects.active
    out_obj.name = "Heavy_Outline"
    out_obj.parent = arm_obj
    mod = out_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    out_obj.visible_shadow = False
    return out_obj


# ============================================================================
# STUDIO RENDERS (kept strictly in render_col, NEVER exported!)
# ============================================================================

def setup_studio(render_col):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 40
    scene.render.resolution_x = 800
    scene.render.resolution_y = 800
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.14, 0.08, 0.24, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=2, y_segments=2, size=8.0)
    floor_mat = make_principled_mat("Mat_Studio_Floor", (0.18, 0.12, 0.30, 1.0), roughness=0.85, specular_ior=0.12)
    floor = create_mesh_obj("Studio_Floor", bm, floor_mat, render_col)
    floor.location = (0, 0, -0.002)

    def add_light(name, loc, tgt, energy, size, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name=name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        render_col.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    add_light("Key", (-2.2, -3.0, 2.8), (0, 0, 0.82), 280, 2.2, (1.0, 0.98, 0.95))
    add_light("Fill", (2.6, -2.2, 1.5), (0, 0, 0.78), 160, 2.8, (0.90, 0.95, 1.0))
    add_light("Rim", (1.4, 2.6, 2.5), (0, 0, 0.85), 240, 1.6, (0.85, 0.95, 1.0))

    cam_d = bpy.data.cameras.new("Studio_Cam")
    cam_o = bpy.data.objects.new("Studio_Cam", cam_d)
    render_col.objects.link(cam_o)
    scene.camera = cam_o
    return cam_o


def render_view(cam_obj, loc, target, out_path, lens=65.0):
    cam_obj.data.lens = lens
    cam_obj.location = Vector(loc)
    cam_obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print(f"Rendered {out_path}")


# ============================================================================
# ANIMATION HELPERS & 20 CLIPS FOR TITAN GOOP
# ============================================================================

def reset_pose(arm_obj):
    for b in arm_obj.pose.bones:
        b.location = Vector((0, 0, 0))
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = (1, 0, 0, 0)
        b.scale = Vector((1, 1, 1))
    bpy.context.view_layer.update()


def set_rot(arm_obj, name, deg_xyz):
    b = arm_obj.pose.bones[name]
    b.rotation_mode = "QUATERNION"
    b.rotation_quaternion = Euler([math.radians(a) for a in deg_xyz], "XYZ").to_quaternion()


def set_loc(arm_obj, name, xyz):
    arm_obj.pose.bones[name].location = Vector(xyz)


def set_scale(arm_obj, name, s):
    v = (s, s, s) if isinstance(s, (int, float)) else s
    arm_obj.pose.bones[name].scale = Vector(v)


def aim_world(arm_obj, name, dir_xyz, stretch=1.0):
    bpy.context.view_layer.update()
    b = arm_obj.pose.bones[name]
    b.rotation_mode = "QUATERNION"
    cur = (b.tail - b.head).normalized()
    tgt = Vector(dir_xyz).normalized()
    q = cur.rotation_difference(tgt)
    hp = b.matrix.translation.copy()
    b.matrix = Matrix.Translation(hp) @ q.to_matrix().to_4x4() @ Matrix.Translation(-hp) @ b.matrix
    if stretch != 1.0:
        b.scale = Vector((1.0, stretch, 1.0))
    bpy.context.view_layer.update()


def key_all(arm_obj, frame):
    for b in arm_obj.pose.bones:
        b.rotation_mode = "QUATERNION"
        b.keyframe_insert(data_path="location", frame=frame)
        b.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        b.keyframe_insert(data_path="scale", frame=frame)


def titan_guard(arm, high=False):
    if high:
        aim_world(arm, "upper_arm.L", (0.42, -0.82, 0.36), 1.05)
        aim_world(arm, "lower_arm.L", (-0.28, -0.68, 0.68), 1.05)
        aim_world(arm, "upper_arm.R", (-0.42, -0.82, 0.36), 1.05)
        aim_world(arm, "lower_arm.R", (0.28, -0.68, 0.68), 1.05)
        set_scale(arm, "hand.L", 1.24)
        set_scale(arm, "hand.R", 1.24)
    else:
        aim_world(arm, "upper_arm.L", (0.68, -0.45, -0.35), 1.02)
        aim_world(arm, "lower_arm.L", (0.20, -0.85, 0.25), 1.02)
        aim_world(arm, "upper_arm.R", (-0.68, -0.45, -0.35), 1.02)
        aim_world(arm, "lower_arm.R", (-0.20, -0.85, 0.25), 1.02)
        set_scale(arm, "hand.L", 1.08)
        set_scale(arm, "hand.R", 1.08)


def make_clip(arm_obj, name, end, fn):
    act = bpy.data.actions.new(name=name)
    act.use_fake_user = True
    arm_obj.animation_data.action = act
    reset_pose(arm_obj)
    fn(arm_obj, end)
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, act)
    strip.action_frame_start = 1
    strip.action_frame_end = end
    track.mute = True
    arm_obj.animation_data.action = None
    return act


def anim_idle(arm, end):
    for f, p in [(1, 0.0), (9, 0.5), (17, 1.0), (25, 0.5), (end, 0.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0, -0.04 * p))
        set_rot(arm, "body", (4 + 3 * p, 0, -2 + 4 * p))
        set_rot(arm, "hat", (-2 - 2 * p, 0, 0))
        set_scale(arm, "body", (1 + 0.03 * p, 1 - 0.03 * p, 1 + 0.03 * p))
        titan_guard(arm)
        key_all(arm, f)


def anim_walk(arm, end):
    # Heavy stomping march
    for f, phase in [(1, 0.0), (7, 0.25), (13, 0.5), (19, 0.75), (end, 1.0)]:
        reset_pose(arm)
        s = math.sin(phase * math.tau)
        c = math.cos(phase * math.tau)
        set_loc(arm, "hips", (0.04 * s, 0, -0.05 + 0.05 * abs(s)))
        set_rot(arm, "body", (8, 5 * s, -8 * s))
        set_rot(arm, "hat", (-4 * abs(s), -3 * s, 0))
        set_rot(arm, "thigh.L", (26 * s, 0, 0))
        set_rot(arm, "shin.L", (max(0, -22 * s), 0, 0))
        set_rot(arm, "thigh.R", (-26 * s, 0, 0))
        set_rot(arm, "shin.R", (max(0, 22 * s), 0, 0))
        titan_guard(arm)
        aim_world(arm, "upper_arm.L", (0.65, -0.45 - 0.28 * s, -0.35 + 0.15 * c), 1.02)
        aim_world(arm, "upper_arm.R", (-0.65, -0.45 + 0.28 * s, -0.35 - 0.15 * c), 1.02)
        key_all(arm, f)


def anim_strafe(arm, end, sign):
    for f, phase in [(1, 0.0), (6, 0.25), (11, 0.5), (16, 0.75), (end, 1.0)]:
        reset_pose(arm)
        s = math.sin(phase * math.tau)
        set_loc(arm, "hips", (0.06 * sign * s, 0, -0.04 + 0.03 * abs(s)))
        set_rot(arm, "body", (6, -7 * sign, 6 * sign * s))
        set_rot(arm, "thigh.L", (14 * s, 0, 12 * sign * s))
        set_rot(arm, "thigh.R", (-14 * s, 0, -12 * sign * s))
        titan_guard(arm)
        key_all(arm, f)


def anim_overhead_windup(arm, end):
    # Huge slow two-handed raise high overhead!
    for f, t in [(1, 0.0), (7, 0.45), (15, 0.92), (end, 1.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0.06 * t, -0.05 * t + 0.08 * t * t))
        set_rot(arm, "body", (-24 * t, 0, 0))
        set_rot(arm, "hat", (-10 * t, 0, 0))
        set_rot(arm, "thigh.L", (-14 * t, 0, 6 * t))
        set_rot(arm, "thigh.R", (10 * t, 0, -6 * t))
        aim_world(arm, "upper_arm.L", (0.36 - 0.14 * t, 0.10 + 0.25 * t, 0.92), 1.08)
        aim_world(arm, "lower_arm.L", (-0.18, 0.15, 0.96), 1.08)
        aim_world(arm, "upper_arm.R", (-0.36 + 0.14 * t, 0.10 + 0.25 * t, 0.92), 1.08)
        aim_world(arm, "lower_arm.R", (0.18, 0.15, 0.96), 1.08)
        set_scale(arm, "hand.L", 1.0 + 0.34 * t)
        set_scale(arm, "hand.R", 1.0 + 0.34 * t)
        key_all(arm, f)


def anim_overhead_slam(arm, end):
    # Explosive two-hand slam down to ground + heavy held impact + slow rise
    # Frame 1: peak overhead
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.06, 0.03))
    set_rot(arm, "body", (-24, 0, 0))
    aim_world(arm, "upper_arm.L", (0.22, 0.35, 0.92), 1.08)
    aim_world(arm, "lower_arm.L", (-0.18, 0.15, 0.96), 1.08)
    aim_world(arm, "upper_arm.R", (-0.22, 0.35, 0.92), 1.08)
    aim_world(arm, "lower_arm.R", (0.18, 0.15, 0.96), 1.08)
    set_scale(arm, "hand.L", 1.34)
    set_scale(arm, "hand.R", 1.34)
    key_all(arm, 1)

    # Frame 4 & 8: CRUSHING IMPACT HELD
    for f in (4, 8):
        reset_pose(arm)
        set_loc(arm, "hips", (0, -0.18, -0.16))
        set_rot(arm, "body", (36, 0, 0))
        set_rot(arm, "hat", (14, 0, 0))
        set_rot(arm, "thigh.L", (-22, 0, 12))
        set_rot(arm, "thigh.R", (26, 0, -12))
        aim_world(arm, "upper_arm.L", (0.22, -0.82, -0.52), 1.18)
        aim_world(arm, "lower_arm.L", (-0.12, -0.78, -0.62), 1.18)
        aim_world(arm, "upper_arm.R", (-0.22, -0.82, -0.52), 1.18)
        aim_world(arm, "lower_arm.R", (0.12, -0.78, -0.62), 1.18)
        set_scale(arm, "hand.L", 1.38)
        set_scale(arm, "hand.R", 1.38)
        key_all(arm, f)

    # Recovery
    reset_pose(arm)
    set_rot(arm, "body", (6, 0, 0))
    titan_guard(arm)
    key_all(arm, end)


def anim_sweep_windup(arm, end, side):
    sx = 1.0 if side == "L" else -1.0
    other = "R" if side == "L" else "L"
    for f, t in [(1, 0.0), (6, 0.5), (12, 0.94), (end, 1.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (-0.05 * sx * t, 0.04 * t, -0.06 * t))
        set_rot(arm, "body", (8 * t, 6 * sx * t, -42 * sx * t))
        set_rot(arm, "hat", (-4 * t, 0, -12 * sx * t))
        aim_world(arm, f"upper_arm.{side}", (sx * 0.86, 0.45 * t, 0.12 * t), 1.08)
        aim_world(arm, f"lower_arm.{side}", (sx * 0.90, 0.35 * t, 0.05), 1.08)
        aim_world(arm, f"upper_arm.{other}", (-sx * 0.42, -0.78, 0.18), 1.0)
        aim_world(arm, f"lower_arm.{other}", (sx * 0.15, -0.82, 0.35), 1.0)
        set_scale(arm, f"hand.{side}", 1.0 + 0.30 * t)
        key_all(arm, f)


def anim_sweep_strike(arm, end, side):
    sx = 1.0 if side == "L" else -1.0
    other = "R" if side == "L" else "L"
    # Frame 1: coiled
    reset_pose(arm)
    set_rot(arm, "body", (8, 6 * sx, -42 * sx))
    aim_world(arm, f"upper_arm.{side}", (sx * 0.86, 0.45, 0.12), 1.08)
    aim_world(arm, f"lower_arm.{side}", (sx * 0.90, 0.35, 0.05), 1.08)
    set_scale(arm, f"hand.{side}", 1.30)
    key_all(arm, 1)

    # Frame 4 & 7: huge wide sweep across front
    for f, yaw in [(4, 48 * sx), (7, 56 * sx)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0.06 * sx, -0.14, -0.07))
        set_rot(arm, "body", (16, -8 * sx, yaw))
        set_rot(arm, "hat", (6, 0, 14 * sx))
        aim_world(arm, f"upper_arm.{side}", (-sx * 0.52, -0.85, 0.04), 1.24)
        aim_world(arm, f"lower_arm.{side}", (-sx * 0.72, -0.68, 0.02), 1.24)
        aim_world(arm, f"upper_arm.{other}", (-sx * 0.72, 0.32, -0.25), 1.0)
        aim_world(arm, f"lower_arm.{other}", (-sx * 0.55, 0.25, -0.15), 1.0)
        set_scale(arm, f"hand.{side}", 1.38)
        key_all(arm, f)

    reset_pose(arm)
    titan_guard(arm)
    key_all(arm, end)


def anim_delayed_windup(arm, end):
    # Snaps up fast by frame 8, then HOLDS tense with micro-quiver to bait early parries!
    def pose_at(t, quiver=0.0):
        reset_pose(arm)
        set_loc(arm, "hips", (0.05 * t, 0.08 * t, -0.08 * t))
        set_rot(arm, "body", (-16 * t + quiver * 2.5, -8 * t, 38 * t + quiver * 3.0))
        set_rot(arm, "hat", (-8 * t, 0, 10 * t))
        aim_world(arm, "upper_arm.R", (-0.72, 0.42 + 0.06 * quiver, 0.58 + 0.04 * quiver), 1.10)
        aim_world(arm, "lower_arm.R", (-0.42, 0.55, 0.72), 1.10)
        aim_world(arm, "upper_arm.L", (0.55, -0.78, 0.22), 1.04)
        aim_world(arm, "lower_arm.L", (0.15, -0.88, 0.32), 1.04)
        set_scale(arm, "hand.R", 1.0 + 0.36 * t)

    pose_at(0.0); key_all(arm, 1)
    pose_at(0.85); key_all(arm, 6)
    pose_at(1.0, 0.0); key_all(arm, 10)
    pose_at(1.0, 1.0); key_all(arm, 16)
    pose_at(1.0, -0.8); key_all(arm, 22)
    pose_at(1.05, 0.5); key_all(arm, end)


def anim_delayed_strike(arm, end):
    reset_pose(arm)
    set_rot(arm, "body", (-16, -8, 38))
    aim_world(arm, "upper_arm.R", (-0.72, 0.45, 0.60), 1.10)
    aim_world(arm, "lower_arm.R", (-0.42, 0.55, 0.72), 1.10)
    set_scale(arm, "hand.R", 1.36)
    key_all(arm, 1)

    for f in (4, 7):
        reset_pose(arm)
        set_loc(arm, "hips", (-0.06, -0.22, -0.10))
        set_rot(arm, "body", (24, 10, -48))
        set_rot(arm, "hat", (10, 0, -14))
        aim_world(arm, "upper_arm.R", (0.28, -0.94, -0.18), 1.26)
        aim_world(arm, "lower_arm.R", (0.20, -0.96, -0.15), 1.26)
        aim_world(arm, "upper_arm.L", (0.75, 0.38, -0.22), 1.0)
        aim_world(arm, "lower_arm.L", (0.58, 0.25, -0.12), 1.0)
        set_scale(arm, "hand.R", 1.44)
        key_all(arm, f)

    reset_pose(arm)
    titan_guard(arm)
    key_all(arm, end)


def anim_unblockable_windup(arm, end):
    # Deep squat then towering double-fist raise (red telegraph!)
    for f, squat, rise in [(1, 0.0, 0.0), (8, 1.0, 0.2), (17, 0.2, 0.95), (end, 0.0, 1.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0.05 * rise, -0.16 * squat + 0.14 * rise))
        set_rot(arm, "body", (12 * squat - 28 * rise, 0, 0))
        set_rot(arm, "hat", (-14 * rise, 0, 0))
        set_rot(arm, "thigh.L", (-24 * squat, 0, 14 * squat))
        set_rot(arm, "thigh.R", (-24 * squat, 0, -14 * squat))
        aim_world(arm, "upper_arm.L", (0.52, -0.15 + 0.35 * rise, 0.85 * rise - 0.2 * squat), 1.12)
        aim_world(arm, "lower_arm.L", (0.15, 0.15 * rise, 0.95 * rise + 0.1), 1.12)
        aim_world(arm, "upper_arm.R", (-0.52, -0.15 + 0.35 * rise, 0.85 * rise - 0.2 * squat), 1.12)
        aim_world(arm, "lower_arm.R", (-0.15, 0.15 * rise, 0.95 * rise + 0.1), 1.12)
        set_scale(arm, "hand.L", 1.0 + 0.42 * rise)
        set_scale(arm, "hand.R", 1.0 + 0.42 * rise)
        key_all(arm, f)


def anim_unblockable_pound(arm, end):
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.05, 0.14))
    set_rot(arm, "body", (-28, 0, 0))
    aim_world(arm, "upper_arm.L", (0.52, 0.20, 0.85), 1.12)
    aim_world(arm, "lower_arm.L", (0.15, 0.15, 0.95), 1.12)
    aim_world(arm, "upper_arm.R", (-0.52, 0.20, 0.85), 1.12)
    aim_world(arm, "lower_arm.R", (-0.15, 0.15, 0.95), 1.12)
    set_scale(arm, "hand.L", 1.42)
    set_scale(arm, "hand.R", 1.42)
    key_all(arm, 1)

    # Frame 4 & 10: MASSIVE GROUND POUND IMPACT!
    for f in (4, 10):
        reset_pose(arm)
        set_loc(arm, "hips", (0, -0.16, -0.24))
        set_rot(arm, "body", (42, 0, 0))
        set_rot(arm, "hat", (18, 0, 0))
        set_scale(arm, "body", (1.10, 0.88, 1.10))
        set_rot(arm, "thigh.L", (-32, 0, 18))
        set_rot(arm, "thigh.R", (-32, 0, -18))
        aim_world(arm, "upper_arm.L", (0.42, -0.68, -0.62), 1.22)
        aim_world(arm, "lower_arm.L", (0.18, -0.65, -0.74), 1.22)
        aim_world(arm, "upper_arm.R", (-0.42, -0.68, -0.62), 1.22)
        aim_world(arm, "lower_arm.R", (-0.18, -0.65, -0.74), 1.22)
        set_scale(arm, "hand.L", 1.48)
        set_scale(arm, "hand.R", 1.48)
        key_all(arm, f)

    reset_pose(arm)
    titan_guard(arm)
    key_all(arm, end)


def anim_block(arm, end):
    for f, p in [(1, 0.0), (10, 1.0), (end, 0.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0.04, -0.08 - 0.02 * p))
        set_rot(arm, "body", (10, 0, 0))
        set_rot(arm, "hat", (4, 0, 0))
        titan_guard(arm, high=True)
        key_all(arm, f)


def anim_deflect_shove(arm, end):
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.05, -0.08))
    titan_guard(arm, high=True)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, -0.16, -0.04))
    set_rot(arm, "body", (18, 0, 0))
    aim_world(arm, "upper_arm.L", (0.35, -0.92, 0.12), 1.18)
    aim_world(arm, "lower_arm.L", (0.15, -0.98, 0.08), 1.18)
    aim_world(arm, "upper_arm.R", (-0.35, -0.92, 0.12), 1.18)
    aim_world(arm, "lower_arm.R", (-0.15, -0.98, 0.08), 1.18)
    set_scale(arm, "hand.L", 1.32)
    set_scale(arm, "hand.R", 1.32)
    key_all(arm, 5)

    reset_pose(arm)
    titan_guard(arm)
    key_all(arm, end)


def anim_hit_react(arm, end):
    reset_pose(arm)
    titan_guard(arm)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.08, -0.05))
    set_rot(arm, "body", (-16, 4, 8))
    set_rot(arm, "hat", (-10, 0, 6))
    titan_guard(arm)
    key_all(arm, 3)

    reset_pose(arm)
    titan_guard(arm)
    key_all(arm, end)


def anim_parried(arm, end):
    # Big dramatic parry recoil — arms flung wide open!
    reset_pose(arm)
    titan_guard(arm)
    key_all(arm, 1)

    for f, yaw, pitch in [(5, -46, -24), (14, -54, -20), (20, -32, -10)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0.08, 0.16, -0.08))
        set_rot(arm, "body", (pitch, 10, yaw))
        set_rot(arm, "hat", (-14, 0, yaw * 0.3))
        aim_world(arm, "upper_arm.L", (0.92, 0.25, 0.32), 1.05)
        aim_world(arm, "lower_arm.L", (0.85, 0.35, 0.38), 1.05)
        aim_world(arm, "upper_arm.R", (-0.92, 0.25, 0.32), 1.05)
        aim_world(arm, "lower_arm.R", (-0.85, 0.35, 0.38), 1.05)
        key_all(arm, f)

    reset_pose(arm)
    titan_guard(arm)
    key_all(arm, end)


def anim_stagger(arm, end):
    for f, phase in [(1, 0.0), (10, 0.25), (19, 0.5), (28, 0.75), (end, 1.0)]:
        reset_pose(arm)
        s = math.sin(phase * math.tau)
        c = math.cos(phase * math.tau)
        set_loc(arm, "hips", (0.06 * s, 0.04 * c, -0.14))
        set_rot(arm, "body", (20 + 6 * c, 12 * s, 10 * s))
        set_rot(arm, "hat", (12 + 8 * c, -10 * s, 0))
        aim_world(arm, "upper_arm.L", (0.55, -0.35, -0.78), 1.0)
        aim_world(arm, "lower_arm.L", (0.35, -0.25, -0.90), 1.0)
        aim_world(arm, "upper_arm.R", (-0.55, -0.35, -0.78), 1.0)
        aim_world(arm, "lower_arm.R", (-0.35, -0.25, -0.90), 1.0)
        key_all(arm, f)


def anim_death(arm, end):
    reset_pose(arm)
    titan_guard(arm)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.14, -0.06))
    set_rot(arm, "body", (-32, 6, 12))
    aim_world(arm, "upper_arm.L", (0.85, 0.25, 0.45), 1.0)
    aim_world(arm, "upper_arm.R", (-0.85, 0.25, 0.45), 1.0)
    key_all(arm, 8)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.48, -0.32))
    set_rot(arm, "hips", (-82, 0, 8))
    set_rot(arm, "body", (-10, 0, 0))
    set_rot(arm, "hat", (-18, 0, 10))
    aim_world(arm, "upper_arm.L", (0.92, 0.35, -0.10), 1.0)
    aim_world(arm, "upper_arm.R", (-0.92, 0.35, -0.10), 1.0)
    key_all(arm, 20)

    # Small heavy bounce settle
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.50, -0.34))
    set_rot(arm, "hips", (-86, 0, 8))
    set_rot(arm, "body", (-6, 0, 0))
    set_rot(arm, "hat", (-14, 0, 10))
    aim_world(arm, "upper_arm.L", (0.92, 0.35, -0.12), 1.0)
    aim_world(arm, "upper_arm.R", (-0.92, 0.35, -0.12), 1.0)
    key_all(arm, end)


# ============================================================================
# MAIN
# ============================================================================

def main():
    clear_scene()
    scene = bpy.context.scene
    scene.render.fps = FPS

    char_col = bpy.data.collections.new("TitanGoop")
    scene.collection.children.link(char_col)
    render_col = bpy.data.collections.new("Studio")
    scene.collection.children.link(render_col)

    # Crisp emerald-teal & brass-gold palette (pops cleanly against purple space!)
    mat_body = make_principled_mat("Mat_Heavy_Body", (0.04, 0.54, 0.45, 1.0), roughness=0.40, coat_weight=0.14)
    mat_gold = make_principled_mat("Mat_Heavy_Gold", (0.88, 0.62, 0.12, 1.0), roughness=0.28, metallic=0.42, coat_weight=0.20)
    mat_dark = make_principled_mat("Mat_Heavy_Dark", (0.06, 0.08, 0.12, 1.0), roughness=0.48, metallic=0.15)
    mat_glow = make_principled_mat(
        "Mat_Heavy_Glow",
        (0.10, 0.92, 0.85, 1.0),
        roughness=0.20,
        emission_color=(0.10, 0.95, 0.88, 1.0),
        emission_strength=1.4,
    )
    mat_black = make_principled_mat("Mat_Heavy_Black", (0.025, 0.025, 0.032, 1.0), roughness=0.62)
    mat_sclera = make_principled_mat("Mat_Heavy_Sclera", (0.98, 0.95, 0.85, 1.0), roughness=0.72)
    mat_iris = make_principled_mat(
        "Mat_Heavy_Iris",
        (0.98, 0.62, 0.04, 1.0),
        roughness=0.35,
        emission_color=(0.98, 0.55, 0.04, 1.0),
        emission_strength=0.6,
    )
    mat_pupil = make_principled_mat("Mat_Heavy_Pupil", (0.03, 0.01, 0.01, 1.0), roughness=0.30)
    mat_line = make_principled_mat("Mat_Heavy_Line", (0.012, 0.012, 0.016, 1.0), roughness=0.88)
    mat_brow = make_principled_mat("Mat_Heavy_Brow", (0.04, 0.24, 0.22, 1.0), roughness=0.52)
    mat_outline = make_outline_mat()

    body_obj, belt_obj = build_body(mat_body, mat_gold, char_col)
    helmet_obj, visor_obj, gem_obj = build_helmet(mat_gold, mat_dark, mat_glow, char_col)
    sclera_obj, iris_obj, pupil_obj, face_lines_obj, brow_objs, eye_centers = build_face(
        mat_sclera, mat_iris, mat_pupil, mat_line, mat_brow, char_col
    )
    arms_obj, pauldrons_obj, mitts_obj, bands_obj, arm_joints = build_arms_and_gauntlets(
        mat_black, mat_gold, mat_dark, mat_glow, char_col
    )
    legs_obj, boots_obj, guards_obj, leg_joints = build_legs_and_boots(
        mat_black, mat_gold, mat_dark, char_col
    )

    arm_obj = build_rig(arm_joints, leg_joints, eye_centers, char_col)

    for o in (body_obj, belt_obj, sclera_obj, iris_obj, pupil_obj, face_lines_obj):
        assign_rigid(o, arm_obj, "body")
    for o in (helmet_obj, visor_obj, gem_obj):
        assign_rigid(o, arm_obj, "hat")
    for side in ("L", "R"):
        assign_rigid(brow_objs[side], arm_obj, f"eyelid.{side}")

    weight_by_side_and_bones(arms_obj, arm_obj, arm_joints, mode="arm")
    weight_by_side_and_bones(pauldrons_obj, arm_obj, arm_joints, mode="pauldron")
    weight_by_side_and_bones(mitts_obj, arm_obj, arm_joints, mode="mitt")
    weight_by_side_and_bones(bands_obj, arm_obj, arm_joints, mode="mitt")
    weight_by_side_and_bones(legs_obj, arm_obj, leg_joints, mode="leg")
    weight_by_side_and_bones(guards_obj, arm_obj, leg_joints, mode="knee")
    weight_by_side_and_bones(boots_obj, arm_obj, leg_joints, mode="boot")

    # Bold cartoon inverted-hull outline
    build_outline(
        [
            (body_obj, 0.026),
            (belt_obj, 0.020),
            (helmet_obj, 0.024),
            (visor_obj, 0.018),
            (pauldrons_obj, 0.022),
            (mitts_obj, 0.024),
            (arms_obj, 0.018),
            (legs_obj, 0.020),
            (boots_obj, 0.020),
        ],
        mat_outline,
        arm_obj,
        char_col,
    )

    # Studio preview renders
    cam = setup_studio(render_col)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    reset_pose(arm_obj)
    titan_guard(arm_obj)
    bpy.context.view_layer.update()

    render_view(cam, (0.0, -3.5, 0.92), (0.0, 0.0, 0.80), os.path.join(RENDER_DIR, "front.png"))
    render_view(cam, (-2.3, -2.8, 1.35), (0.0, 0.0, 0.80), os.path.join(RENDER_DIR, "three_quarter.png"))
    render_view(cam, (-3.4, -0.3, 0.95), (0.0, 0.0, 0.80), os.path.join(RENDER_DIR, "side.png"))

    # Dynamic Overhead Slam pose render
    reset_pose(arm_obj)
    set_loc(arm_obj, "hips", (0, 0.06, 0.04))
    set_rot(arm_obj, "body", (-20, 0, -10))
    aim_world(arm_obj, "upper_arm.L", (0.28, 0.25, 0.92), 1.08)
    aim_world(arm_obj, "lower_arm.L", (-0.12, 0.15, 0.96), 1.08)
    aim_world(arm_obj, "upper_arm.R", (-0.28, 0.25, 0.92), 1.08)
    aim_world(arm_obj, "lower_arm.R", (0.12, 0.15, 0.96), 1.08)
    set_scale(arm_obj, "hand.L", 1.35)
    set_scale(arm_obj, "hand.R", 1.35)
    bpy.context.view_layer.update()
    render_view(cam, (-2.4, -3.0, 1.45), (0.0, 0.0, 0.92), os.path.join(RENDER_DIR, "slam_pose.png"))

    # Build all 20 combat animations
    reset_pose(arm_obj)
    arm_obj.animation_data_create()

    clips = [
        ("Idle", 32, anim_idle),
        ("Walk", 24, anim_walk),
        ("Strafe_L", 20, lambda a, e: anim_strafe(a, e, 1)),
        ("Strafe_R", 20, lambda a, e: anim_strafe(a, e, -1)),
        ("Overhead_Windup", 22, anim_overhead_windup),
        ("Overhead_Slam", 14, anim_overhead_slam),
        ("Sweep_Windup_R", 17, lambda a, e: anim_sweep_windup(a, e, "R")),
        ("Sweep_Strike_R", 13, lambda a, e: anim_sweep_strike(a, e, "R")),
        ("Sweep_Windup_L", 15, lambda a, e: anim_sweep_windup(a, e, "L")),
        ("Sweep_Strike_L", 13, lambda a, e: anim_sweep_strike(a, e, "L")),
        ("Delayed_Windup", 28, anim_delayed_windup),
        ("Delayed_Strike", 13, anim_delayed_strike),
        ("Unblockable_Windup", 24, anim_unblockable_windup),
        ("Unblockable_Pound", 16, anim_unblockable_pound),
        ("Block", 20, anim_block),
        ("Deflect_Shove", 12, anim_deflect_shove),
        ("Hit_React", 8, anim_hit_react),
        ("Parried", 26, anim_parried),
        ("Stagger", 36, anim_stagger),
        ("Death", 28, anim_death),
    ]

    for name, end, fn in clips:
        make_clip(arm_obj, name, end, fn)
        print(f"  Built Titan Goop clip: {name} ({end}f)")

    reset_pose(arm_obj)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Save .blend (with Studio collection intact for future re-renders)
    blend_path = os.path.join(BASE_DIR, "enemy_heavy.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    # Remove Studio collection objects before GLB export so NO studio floor/lights/cameras ever leak!
    for obj in list(render_col.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in char_col.objects:
        obj.select_set(True)

    for out_p in (os.path.join(BASE_DIR, "enemy_heavy.glb"), OUT_GAME_GLB):
        bpy.ops.export_scene.gltf(
            filepath=out_p,
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_apply=False,
            export_skins=True,
            export_def_bones=False,
            export_materials="EXPORT",
            export_texcoords=True,
            export_normals=True,
            export_animations=True,
            export_animation_mode="NLA_TRACKS",
            export_bake_animation=True,
            export_force_sampling=True,
        )
        print(f"EXPORTED {out_p} with {len(clips)} clips!")


if __name__ == "__main__":
    main()
