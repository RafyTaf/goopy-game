"""
Build, rig, render, and animate Zip Goop (Quick Trickster enemy) in Blender 4.2 LTS.
Small, nimble, mischievous space-goop in electric lime-chartreuse & vivid cyan-turquoise
with swept-back lightning-fin space cap, bold black outlines, compact speed-mitts, and
pointed speed-boots. Pops cleanly against the deep purple space arena.

Outputs:
  - /workspace/goopy-game/art/enemies/trickster/enemy_trickster.blend
  - /workspace/goopy-game/art/enemies/trickster/enemy_trickster.glb
  - /workspace/goopy-game/art/enemies/trickster/renders/{front,three_quarter,side,lunge_pose}.png
  - /workspace/goopy-game/public/models/enemy_trickster.glb (animated, 21 clips)
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

REPO_DIR = "/workspace/goopy-game"
BASE_DIR = os.path.join(REPO_DIR, "art", "enemies", "trickster")
RENDER_DIR = os.path.join(BASE_DIR, "renders")
OUT_GAME_GLB = os.path.join(REPO_DIR, "public", "models", "enemy_trickster.glb")
FPS = 30

os.makedirs(RENDER_DIR, exist_ok=True)
os.makedirs(os.path.dirname(OUT_GAME_GLB), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_principled_mat(
    name,
    color=(0.5, 0.5, 0.5, 1.0),
    roughness=0.42,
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
    mat = bpy.data.materials.new(name="Mat_Trickster_Outline")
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


def add_uv_sphere(bm, center, rx, ry, rz, u_segs=26, v_segs=16):
    mat = Matrix.Translation(center) @ Matrix.Diagonal((rx, ry, rz, 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=1.0, matrix=mat)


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
# MODELING ZIP GOOP (QUICK TRICKSTER)
# ============================================================================

def build_body(mat_body, mat_accent, col):
    bm = bmesh.new()
    # Compact, nimble, slightly forward-tilted round goop body
    add_uv_sphere(bm, (0.0, -0.01, 0.48), 0.31, 0.30, 0.28, 32, 20)
    body_obj = create_mesh_obj("Trickster_Body", bm, mat_body, col)

    # Sleek cyan energy scarf / collar band around lower torso
    bm_s = bmesh.new()
    pts = []
    for k in range(24):
        a = k * math.tau / 24
        pts.append((0.28 * math.cos(a), -0.01 + 0.27 * math.sin(a), 0.33))
    pts.append(pts[0])
    add_tube(bm_s, pts, [0.032] * len(pts), segs=8)
    # Little trailing speed-scarf tail in back
    add_tube(
        bm_s,
        [(0.0, 0.25, 0.34), (0.05, 0.40, 0.30), (0.10, 0.54, 0.25)],
        [0.036, 0.028, 0.014],
        segs=8,
    )
    scarf_obj = create_mesh_obj("Trickster_Scarf", bm_s, mat_accent, col)
    return body_obj, scarf_obj


def build_cap(mat_cyan, mat_dark, mat_glow, col):
    # Sleek swept-back space beanie cap with twin angled lightning-ear fins!
    bm_c = bmesh.new()
    add_uv_sphere(bm_c, (0.0, 0.02, 0.68), 0.315, 0.315, 0.21, 30, 18)
    # Swept-back visor brim
    rim_pts = []
    for k in range(24):
        a = k * math.tau / 24
        rim_pts.append((0.325 * math.cos(a), 0.02 + 0.325 * math.sin(a), 0.60))
    rim_pts.append(rim_pts[0])
    add_tube(bm_c, rim_pts, [0.034] * len(rim_pts), segs=8)

    # Twin swept-back lightning ear-fins (smooth gentle curve, no pinch!)
    for sx in (-1.0, 1.0):
        fin_pts = [
            (sx * 0.24, 0.04, 0.76),
            (sx * 0.34, 0.16, 0.89),
            (sx * 0.40, 0.28, 1.00),
        ]
        add_tube(bm_c, fin_pts, [0.052, 0.036, 0.016], segs=10)
    # Cute little top antenna bobble
    add_tube(bm_c, [(0.0, 0.04, 0.86), (0.0, 0.12, 0.96)], [0.024, 0.018], segs=8)
    cap_obj = create_mesh_obj("Trickster_Cap", bm_c, mat_cyan, col)

    # Dark goggle strap across cap front
    bm_d = bmesh.new()
    strap_pts = [
        (-0.28, -0.15, 0.67),
        (-0.16, -0.29, 0.67),
        (0.0, -0.32, 0.67),
        (0.16, -0.29, 0.67),
        (0.28, -0.15, 0.67),
    ]
    add_tube(bm_d, strap_pts, [0.030, 0.034, 0.034, 0.034, 0.030], segs=8)
    strap_obj = create_mesh_obj("Trickster_GoggleStrap", bm_d, mat_dark, col)

    # Glowing twin goggle lenses perched on the cap!
    bm_g = bmesh.new()
    for sx in (-1.0, 1.0):
        add_uv_sphere(bm_g, (sx * 0.12, -0.29, 0.69), 0.075, 0.042, 0.058, 16, 12)
    goggles_obj = create_mesh_obj("Trickster_Goggles", bm_g, mat_glow, col)
    return cap_obj, strap_obj, goggles_obj


def build_face(mat_sclera, mat_iris, mat_pupil, mat_line, mat_brow, col):
    bm_s = bmesh.new()
    bm_i = bmesh.new()
    bm_p = bmesh.new()
    bm_l = bmesh.new()
    brow_objs = {}
    eye_centers = {}

    for side_name, sx in [("L", 1.0), ("R", -1.0)]:
        cx, cy, cz = sx * 0.108, -0.292, 0.495
        eye_centers[side_name] = Vector((cx, cy, cz))
        # Big expressive mischievous eyes
        add_uv_sphere(bm_s, (cx, cy, cz), 0.092, 0.042, 0.082, 22, 14)
        add_uv_sphere(bm_i, (cx, cy - 0.028, cz - 0.005), 0.050, 0.028, 0.052, 16, 12)
        add_uv_sphere(bm_p, (cx, cy - 0.044, cz - 0.005), 0.025, 0.018, 0.030, 12, 10)

        ring_pts = []
        for k in range(18):
            a = k * math.tau / 18
            ring_pts.append((cx + 0.093 * math.cos(a), cy - 0.012, cz + 0.083 * math.sin(a)))
        ring_pts.append(ring_pts[0])
        add_tube(bm_l, ring_pts, [0.010] * len(ring_pts), segs=6)

        # Cheeky slanted trickster brow
        bm_b = bmesh.new()
        b_pts = [
            (cx - sx * 0.085, cy - 0.038, cz + 0.035),
            (cx, cy - 0.045, cz + 0.068),
            (cx + sx * 0.095, cy - 0.032, cz + 0.092),
        ]
        add_tube(bm_b, b_pts, [0.026, 0.030, 0.024], segs=8)
        brow_objs[side_name] = create_mesh_obj(f"Trickster_Brow_{side_name}", bm_b, mat_brow, col)

    # Mischievous crooked smirk!
    m_pts = [
        (-0.085, -0.282, 0.388),
        (-0.020, -0.298, 0.376),
        (0.045, -0.296, 0.384),
        (0.098, -0.278, 0.408),
    ]
    add_tube(bm_l, m_pts, [0.011, 0.013, 0.013, 0.011], segs=8)

    sclera_obj = create_mesh_obj("Trickster_Eyes_Sclera", bm_s, mat_sclera, col)
    iris_obj = create_mesh_obj("Trickster_Eyes_Iris", bm_i, mat_iris, col)
    pupil_obj = create_mesh_obj("Trickster_Eyes_Pupil", bm_p, mat_pupil, col)
    face_lines_obj = create_mesh_obj("Trickster_Face_Lines", bm_l, mat_line, col)
    return sclera_obj, iris_obj, pupil_obj, face_lines_obj, brow_objs, eye_centers


def build_arms_and_mitts(mat_black, mat_cyan, mat_glow, col):
    bm_arms = bmesh.new()
    bm_mitts = bmesh.new()
    bm_bands = bmesh.new()
    arm_joints = {}

    for side_name, sx in [("L", 1.0), ("R", -1.0)]:
        sh = Vector((sx * 0.295, -0.02, 0.49))
        el = Vector((sx * 0.42, -0.06, 0.35))
        wr = Vector((sx * 0.35, -0.18, 0.27))
        fi = Vector((sx * 0.32, -0.25, 0.25))
        arm_joints[side_name] = {"shoulder": sh, "elbow": el, "wrist": wr, "fist": fi}

        add_tube(bm_arms, [sh, el, wr], [0.028, 0.025, 0.028], segs=10)
        add_tube(bm_bands, [wr + (el - wr).normalized() * 0.025, wr], [0.040, 0.046], segs=10)
        # Compact crisp cyan speed-mitts
        add_uv_sphere(bm_mitts, fi, 0.088, 0.098, 0.084, 16, 12)

    arms_obj = create_mesh_obj("Trickster_Arms", bm_arms, mat_black, col)
    mitts_obj = create_mesh_obj("Trickster_Mitts", bm_mitts, mat_cyan, col)
    bands_obj = create_mesh_obj("Trickster_WristBands", bm_bands, mat_glow, col)
    return arms_obj, mitts_obj, bands_obj, arm_joints


def build_legs_and_boots(mat_black, mat_cyan, col):
    bm_legs = bmesh.new()
    bm_boots = bmesh.new()
    leg_joints = {}

    for side_name, sx in [("L", 1.0), ("R", -1.0)]:
        th = Vector((sx * 0.145, 0.0, 0.23))
        kn = Vector((sx * 0.165, -0.02, 0.14))
        an = Vector((sx * 0.175, -0.01, 0.06))
        toe = Vector((sx * 0.185, -0.13, 0.03))
        leg_joints[side_name] = {"thigh": th, "knee": kn, "ankle": an, "toe": toe}

        add_tube(bm_legs, [th, kn, an], [0.062, 0.068, 0.078], segs=12)
        # Sleek pointed speed-boots
        add_uv_sphere(bm_boots, (sx * 0.175, -0.065, 0.038), 0.088, 0.138, 0.042, 16, 10)

    legs_obj = create_mesh_obj("Trickster_Legs", bm_legs, mat_black, col)
    boots_obj = create_mesh_obj("Trickster_Boots", bm_boots, mat_cyan, col)
    return legs_obj, boots_obj, leg_joints


def build_rig(arm_joints, leg_joints, eye_centers, col):
    arm_data = bpy.data.armatures.new("Trickster_Rig")
    arm_obj = bpy.data.objects.new("Trickster_Rig", arm_data)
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

    add_bone("root", (0, 0, 0.0), (0, 0, 0.14), deform=False)
    add_bone("hips", (0, 0, 0.20), (0, 0, 0.30), parent="root")
    add_bone("body", (0, 0, 0.48), (0, 0, 0.64), parent="hips")
    add_bone("hat", (0, 0, 0.64), (0, 0, 0.96), parent="body")

    for side in ("L", "R"):
        c = eye_centers[side]
        add_bone(f"eyelid.{side}", c, c + Vector((0, -0.08, 0.0)), parent="body")
        aj = arm_joints[side]
        sx = 1.0 if side == "L" else -1.0
        add_bone(f"shoulder.{side}", (sx * 0.20, 0.0, 0.49), aj["shoulder"], parent="body")
        add_bone(f"upper_arm.{side}", aj["shoulder"], aj["elbow"], parent=f"shoulder.{side}", use_connect=True)
        add_bone(f"lower_arm.{side}", aj["elbow"], aj["wrist"], parent=f"upper_arm.{side}", use_connect=True)
        fdir = (aj["fist"] - aj["wrist"]).normalized()
        add_bone(f"hand.{side}", aj["wrist"], aj["fist"] + fdir * 0.04, parent=f"lower_arm.{side}", use_connect=True)
        add_bone(f"hand_socket.{side}", aj["fist"], aj["fist"] + Vector((0, -0.05, 0)), parent=f"hand.{side}", deform=False)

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
        elif mode == "mitt":
            vgs[f"hand.{side}"] = obj.vertex_groups.new(name=f"hand.{side}")
        elif mode == "leg":
            for bn in (f"thigh.{side}", f"shin.{side}"):
                vgs[bn] = obj.vertex_groups.new(name=bn)
        elif mode == "boot":
            vgs[f"foot.{side}"] = obj.vertex_groups.new(name=f"foot.{side}")

    for v in obj.data.vertices:
        side = "L" if v.co.x >= 0 else "R"
        if mode == "mitt":
            vgs[f"hand.{side}"].add([v.index], 1.0, "REPLACE")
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
    out_obj.name = "Trickster_Outline"
    out_obj.parent = arm_obj
    mod = out_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    out_obj.visible_shadow = False
    return out_obj


# ============================================================================
# STUDIO RENDERS (kept in render_col, removed before GLB export!)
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

    add_light("Key", (-2.0, -2.4, 2.2), (0, 0, 0.50), 220, 1.8, (1.0, 0.98, 0.96))
    add_light("Fill", (2.2, -1.8, 1.2), (0, 0, 0.48), 140, 2.4, (0.90, 0.96, 1.0))
    add_light("Rim", (1.2, 2.2, 2.0), (0, 0, 0.55), 210, 1.4, (0.85, 0.98, 1.0))

    cam_d = bpy.data.cameras.new("Studio_Cam")
    cam_o = bpy.data.objects.new("Studio_Cam", cam_d)
    render_col.objects.link(cam_o)
    scene.camera = cam_o
    return cam_o


def render_view(cam_obj, loc, target, out_path, lens=70.0):
    cam_obj.data.lens = lens
    cam_obj.location = Vector(loc)
    cam_obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print(f"Rendered {out_path}")


# ============================================================================
# ANIMATION HELPERS & 21 CLIPS FOR ZIP GOOP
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


def zip_stance(arm, high=False):
    if high:
        aim_world(arm, "upper_arm.L", (0.45, -0.82, 0.30), 1.04)
        aim_world(arm, "lower_arm.L", (-0.25, -0.72, 0.62), 1.04)
        aim_world(arm, "upper_arm.R", (-0.45, -0.82, 0.30), 1.04)
        aim_world(arm, "lower_arm.R", (0.25, -0.72, 0.62), 1.04)
    else:
        aim_world(arm, "upper_arm.L", (0.62, -0.62, 0.12), 1.04)
        aim_world(arm, "lower_arm.L", (0.12, -0.88, 0.44), 1.04)
        aim_world(arm, "upper_arm.R", (-0.62, -0.62, 0.12), 1.04)
        aim_world(arm, "lower_arm.R", (-0.12, -0.88, 0.44), 1.04)
        set_scale(arm, "hand.L", 1.10)
        set_scale(arm, "hand.R", 1.10)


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
    # Bouncy, energetic boxer bounce!
    for f, phase in [(1, 0.0), (5, 0.25), (9, 0.5), (13, 0.75), (end, 1.0)]:
        reset_pose(arm)
        s = math.sin(phase * math.tau)
        c = math.cos(phase * math.tau)
        set_loc(arm, "hips", (0.03 * s, 0, -0.04 + 0.045 * abs(s)))
        set_rot(arm, "body", (12 + 4 * c, 4 * s, -6 * s))
        set_rot(arm, "hat", (-5 * abs(s), -4 * s, 0))
        zip_stance(arm)
        key_all(arm, f)


def anim_walk(arm, end):
    # Fast nimble dash-jog!
    for f, phase in [(1, 0.0), (4, 0.25), (7, 0.5), (10, 0.75), (end, 1.0)]:
        reset_pose(arm)
        s = math.sin(phase * math.tau)
        set_loc(arm, "hips", (0.02 * s, 0, -0.05 + 0.06 * abs(s)))
        set_rot(arm, "body", (22, 6 * s, -12 * s))
        set_rot(arm, "hat", (-10 * abs(s), 0, 0))
        set_rot(arm, "thigh.L", (42 * s, 0, 0))
        set_rot(arm, "shin.L", (max(0, -35 * s), 0, 0))
        set_rot(arm, "thigh.R", (-42 * s, 0, 0))
        set_rot(arm, "shin.R", (max(0, 35 * s), 0, 0))
        zip_stance(arm)
        aim_world(arm, "upper_arm.L", (0.55, -0.55 - 0.35 * s, 0.10), 1.04)
        aim_world(arm, "upper_arm.R", (-0.55, -0.55 + 0.35 * s, 0.10), 1.04)
        key_all(arm, f)


def anim_strafe(arm, end, sign):
    for f, phase in [(1, 0.0), (4, 0.25), (7, 0.5), (10, 0.75), (end, 1.0)]:
        reset_pose(arm)
        s = math.sin(phase * math.tau)
        set_loc(arm, "hips", (0.06 * sign * s, 0, -0.04 + 0.05 * abs(s)))
        set_rot(arm, "body", (14, -12 * sign, 10 * sign * s))
        set_rot(arm, "thigh.L", (22 * s, 0, 16 * sign * s))
        set_rot(arm, "thigh.R", (-22 * s, 0, -16 * sign * s))
        zip_stance(arm)
        key_all(arm, f)


def anim_flurry_windup(arm, end, side):
    sx = 1.0 if side == "L" else -1.0
    other = "R" if side == "L" else "L"
    for f, t in [(1, 0.0), (int(end * 0.6), 0.85), (end, 1.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (-0.03 * sx * t, 0.04 * t, -0.05 * t))
        set_rot(arm, "body", (12 * t, 6 * sx * t, -34 * sx * t))
        aim_world(arm, f"upper_arm.{side}", (sx * 0.72, 0.52 * t, 0.22 * t), 1.06)
        aim_world(arm, f"lower_arm.{side}", (sx * 0.52, 0.35 * t, 0.45), 1.06)
        aim_world(arm, f"upper_arm.{other}", (-sx * 0.50, -0.82, 0.18), 1.0)
        aim_world(arm, f"lower_arm.{other}", (sx * 0.10, -0.85, 0.42), 1.0)
        set_scale(arm, f"hand.{side}", 1.10 + 0.26 * t)
        key_all(arm, f)


def anim_flurry_strike(arm, end, side):
    sx = 1.0 if side == "L" else -1.0
    other = "R" if side == "L" else "L"
    reset_pose(arm)
    set_rot(arm, "body", (12, 6 * sx, -34 * sx))
    aim_world(arm, f"upper_arm.{side}", (sx * 0.72, 0.52, 0.22), 1.06)
    aim_world(arm, f"lower_arm.{side}", (sx * 0.52, 0.35, 0.45), 1.06)
    key_all(arm, 1)

    for f in (3, 5):
        reset_pose(arm)
        set_loc(arm, "hips", (0.04 * sx, -0.14, -0.04))
        set_rot(arm, "body", (20, -6 * sx, 42 * sx))
        set_rot(arm, "hat", (8, 0, 12 * sx))
        aim_world(arm, f"upper_arm.{side}", (-sx * 0.10, -0.98, 0.08), 1.30)
        aim_world(arm, f"lower_arm.{side}", (-sx * 0.08, -0.99, 0.06), 1.30)
        aim_world(arm, f"upper_arm.{other}", (-sx * 0.68, 0.35, -0.15), 1.0)
        aim_world(arm, f"lower_arm.{other}", (-sx * 0.48, 0.20, 0.10), 1.0)
        set_scale(arm, f"hand.{side}", 1.42)
        key_all(arm, f)

    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, end)


def anim_dash_windup(arm, end):
    # Deep sprinter coil — unmistakable low crouch before rocket lunge!
    for f, t in [(1, 0.0), (5, 0.65), (10, 0.96), (end, 1.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0.08 * t, -0.14 * t))
        set_rot(arm, "body", (36 * t, 0, 18 * t))
        set_rot(arm, "hat", (-14 * t, 0, 0))
        set_rot(arm, "thigh.L", (-32 * t, 0, 10 * t))
        set_rot(arm, "thigh.R", (28 * t, 0, -10 * t))
        aim_world(arm, "upper_arm.R", (-0.65, 0.72, 0.12), 1.08)
        aim_world(arm, "lower_arm.R", (-0.42, 0.85, 0.25), 1.08)
        aim_world(arm, "upper_arm.L", (0.45, -0.82, -0.25), 1.04)
        aim_world(arm, "lower_arm.L", (0.15, -0.88, -0.10), 1.04)
        set_scale(arm, "hand.R", 1.10 + 0.32 * t)
        key_all(arm, f)


def anim_dash_lunge(arm, end):
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.08, -0.14))
    set_rot(arm, "body", (36, 0, 18))
    aim_world(arm, "upper_arm.R", (-0.65, 0.72, 0.12), 1.08)
    aim_world(arm, "lower_arm.R", (-0.42, 0.85, 0.25), 1.08)
    key_all(arm, 1)

    # Full horizontal torpedo punch!
    for f in (3, 7):
        reset_pose(arm)
        set_loc(arm, "hips", (0, -0.24, 0.06))
        set_rot(arm, "body", (46, 0, -38))
        set_rot(arm, "hat", (-18, 0, -12))
        set_rot(arm, "thigh.L", (-42, 0, 0))
        set_rot(arm, "thigh.R", (48, 0, 0))
        aim_world(arm, "upper_arm.R", (0.08, -0.99, 0.04), 1.38)
        aim_world(arm, "lower_arm.R", (0.05, -0.99, 0.02), 1.38)
        aim_world(arm, "upper_arm.L", (0.68, 0.68, -0.18), 1.0)
        aim_world(arm, "lower_arm.L", (0.52, 0.78, -0.15), 1.0)
        set_scale(arm, "hand.R", 1.48)
        key_all(arm, f)

    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, end)


def anim_feint_fake(arm, end):
    # Quick pump-fake jab that pulls right back into a cocked left hook!
    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, 1)

    # Fake right shoulder twitch forward
    reset_pose(arm)
    set_loc(arm, "hips", (-0.04, -0.08, -0.04))
    set_rot(arm, "body", (18, 8, -28))
    aim_world(arm, "upper_arm.R", (-0.25, -0.92, 0.18), 1.12)
    aim_world(arm, "lower_arm.R", (-0.15, -0.95, 0.22), 1.12)
    aim_world(arm, "upper_arm.L", (0.65, 0.45, 0.25), 1.05)
    aim_world(arm, "lower_arm.L", (0.45, 0.35, 0.55), 1.05)
    set_scale(arm, "hand.R", 1.24)
    key_all(arm, 5)

    # Snap back & coil left hand for real hit!
    reset_pose(arm)
    set_loc(arm, "hips", (0.06, 0.06, -0.08))
    set_rot(arm, "body", (10, -10, 42))
    aim_world(arm, "upper_arm.L", (0.80, 0.48, 0.20), 1.10)
    aim_world(arm, "lower_arm.L", (0.62, 0.38, 0.42), 1.10)
    aim_world(arm, "upper_arm.R", (-0.52, -0.78, 0.22), 1.0)
    set_scale(arm, "hand.L", 1.32)
    key_all(arm, end)


def anim_feint_strike(arm, end):
    # Real snapping left cross right after the feint!
    reset_pose(arm)
    set_rot(arm, "body", (10, -10, 42))
    aim_world(arm, "upper_arm.L", (0.80, 0.48, 0.20), 1.10)
    aim_world(arm, "lower_arm.L", (0.62, 0.38, 0.42), 1.10)
    set_scale(arm, "hand.L", 1.32)
    key_all(arm, 1)

    for f in (3, 6):
        reset_pose(arm)
        set_loc(arm, "hips", (-0.05, -0.18, -0.05))
        set_rot(arm, "body", (22, 10, -48))
        aim_world(arm, "upper_arm.L", (-0.18, -0.96, 0.06), 1.34)
        aim_world(arm, "lower_arm.L", (-0.14, -0.98, 0.04), 1.34)
        aim_world(arm, "upper_arm.R", (-0.72, 0.42, -0.12), 1.0)
        set_scale(arm, "hand.L", 1.46)
        key_all(arm, f)

    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, end)


def anim_hop_back(arm, end):
    # Crisp acrobatic back-hop out of range!
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0, -0.08))
    set_rot(arm, "body", (16, 0, 0))
    zip_stance(arm)
    key_all(arm, 1)

    # Mid-air tuck
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.14, 0.20))
    set_rot(arm, "body", (-18, 0, 0))
    set_rot(arm, "hat", (14, 0, 0))
    set_rot(arm, "thigh.L", (-42, 0, 10))
    set_rot(arm, "shin.L", (48, 0, 0))
    set_rot(arm, "thigh.R", (-42, 0, -10))
    set_rot(arm, "shin.R", (48, 0, 0))
    aim_world(arm, "upper_arm.L", (0.75, -0.45, 0.45), 1.0)
    aim_world(arm, "upper_arm.R", (-0.75, -0.45, 0.45), 1.0)
    key_all(arm, 5)

    # Soft landing crouch
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.04, -0.08))
    set_rot(arm, "body", (18, 0, 0))
    zip_stance(arm)
    key_all(arm, 9)

    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, end)


def anim_unblockable_windup(arm, end):
    # Spring-loaded high leap windup (red telegraph!)
    for f, t in [(1, 0.0), (6, 0.5), (12, 0.95), (end, 1.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0.08 * t, -0.14 * (1 - t) + 0.18 * t))
        set_rot(arm, "body", (-24 * t, 0, 0))
        set_rot(arm, "hat", (-14 * t, 0, 0))
        set_rot(arm, "thigh.L", (-35 * t, 0, 12 * t))
        set_rot(arm, "thigh.R", (-35 * t, 0, -12 * t))
        aim_world(arm, "upper_arm.L", (0.55, 0.35 * t, 0.85 * t), 1.10)
        aim_world(arm, "upper_arm.R", (-0.55, 0.35 * t, 0.85 * t), 1.10)
        set_scale(arm, "hand.L", 1.10 + 0.32 * t)
        set_scale(arm, "hand.R", 1.10 + 0.32 * t)
        key_all(arm, f)


def anim_unblockable_dive(arm, end):
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.08, 0.18))
    set_rot(arm, "body", (-24, 0, 0))
    key_all(arm, 1)

    for f in (4, 8):
        reset_pose(arm)
        set_loc(arm, "hips", (0, -0.26, 0.04))
        set_rot(arm, "body", (52, 0, 0))
        set_rot(arm, "hat", (-16, 0, 0))
        aim_world(arm, "upper_arm.L", (0.18, -0.96, -0.18), 1.32)
        aim_world(arm, "lower_arm.L", (0.10, -0.98, -0.18), 1.32)
        aim_world(arm, "upper_arm.R", (-0.18, -0.96, -0.18), 1.32)
        aim_world(arm, "lower_arm.R", (-0.10, -0.98, -0.18), 1.32)
        set_scale(arm, "hand.L", 1.44)
        set_scale(arm, "hand.R", 1.44)
        key_all(arm, f)

    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, end)


def anim_block(arm, end):
    for f, p in [(1, 0.0), (8, 1.0), (end, 0.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0.04, -0.06 - 0.02 * p))
        set_rot(arm, "body", (14, 0, 0))
        zip_stance(arm, high=True)
        key_all(arm, f)


def anim_deflect_shove(arm, end):
    reset_pose(arm)
    zip_stance(arm, high=True)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, -0.14, -0.02))
    set_rot(arm, "body", (22, 0, 0))
    aim_world(arm, "upper_arm.L", (0.30, -0.94, 0.12), 1.18)
    aim_world(arm, "lower_arm.L", (0.12, -0.98, 0.08), 1.18)
    aim_world(arm, "upper_arm.R", (-0.30, -0.94, 0.12), 1.18)
    aim_world(arm, "lower_arm.R", (-0.12, -0.98, 0.08), 1.18)
    key_all(arm, 4)

    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, end)


def anim_hit_react(arm, end):
    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.12, -0.04))
    set_rot(arm, "body", (-28, 8, 16))
    set_rot(arm, "hat", (-18, 0, 12))
    aim_world(arm, "upper_arm.L", (0.85, 0.25, 0.45), 1.0)
    aim_world(arm, "upper_arm.R", (-0.85, 0.25, 0.45), 1.0)
    key_all(arm, 3)

    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, end)


def anim_parried(arm, end):
    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, 1)

    for f, yaw, pitch in [(4, -56, -28), (11, -64, -22), (17, -36, -10)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0.08, 0.16, -0.06))
        set_rot(arm, "body", (pitch, 12, yaw))
        set_rot(arm, "hat", (-18, 0, yaw * 0.35))
        aim_world(arm, "upper_arm.L", (0.94, 0.25, 0.38), 1.05)
        aim_world(arm, "upper_arm.R", (-0.94, 0.25, 0.38), 1.05)
        key_all(arm, f)

    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, end)


def anim_stagger(arm, end):
    for f, phase in [(1, 0.0), (8, 0.25), (15, 0.5), (22, 0.75), (end, 1.0)]:
        reset_pose(arm)
        s = math.sin(phase * math.tau)
        c = math.cos(phase * math.tau)
        set_loc(arm, "hips", (0.06 * s, 0.04 * c, -0.10))
        set_rot(arm, "body", (22 + 8 * c, 14 * s, 12 * s))
        set_rot(arm, "hat", (14 + 10 * c, -12 * s, 0))
        aim_world(arm, "upper_arm.L", (0.55, -0.25, -0.78), 1.0)
        aim_world(arm, "upper_arm.R", (-0.55, -0.25, -0.78), 1.0)
        key_all(arm, f)


def anim_death(arm, end):
    reset_pose(arm)
    zip_stance(arm)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.16, 0.08))
    set_rot(arm, "body", (-44, 10, 22))
    aim_world(arm, "upper_arm.L", (0.90, 0.35, 0.55), 1.0)
    aim_world(arm, "upper_arm.R", (-0.90, 0.35, 0.55), 1.0)
    key_all(arm, 6)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.36, -0.20))
    set_rot(arm, "hips", (-86, 0, 14))
    set_rot(arm, "body", (-8, 0, 0))
    set_rot(arm, "hat", (-20, 0, 12))
    aim_world(arm, "upper_arm.L", (0.92, 0.40, -0.10), 1.0)
    aim_world(arm, "upper_arm.R", (-0.92, 0.40, -0.10), 1.0)
    key_all(arm, end)


# ============================================================================
# MAIN
# ============================================================================

def main():
    clear_scene()
    scene = bpy.context.scene
    scene.render.fps = FPS

    char_col = bpy.data.collections.new("ZipGoop")
    scene.collection.children.link(char_col)
    render_col = bpy.data.collections.new("Studio")
    scene.collection.children.link(render_col)

    # Electric lime-chartreuse & vivid cyan-turquoise palette!
    mat_body = make_principled_mat("Mat_Trickster_Body", (0.58, 0.90, 0.10, 1.0), roughness=0.38, coat_weight=0.16)
    mat_cyan = make_principled_mat("Mat_Trickster_Cyan", (0.04, 0.78, 0.92, 1.0), roughness=0.34, coat_weight=0.18)
    mat_dark = make_principled_mat("Mat_Trickster_Dark", (0.06, 0.08, 0.14, 1.0), roughness=0.50)
    mat_glow = make_principled_mat(
        "Mat_Trickster_Glow",
        (0.18, 0.96, 1.0, 1.0),
        roughness=0.18,
        emission_color=(0.15, 0.96, 1.0, 1.0),
        emission_strength=1.5,
    )
    mat_black = make_principled_mat("Mat_Trickster_Black", (0.025, 0.025, 0.032, 1.0), roughness=0.62)
    mat_sclera = make_principled_mat("Mat_Trickster_Sclera", (0.98, 0.99, 0.96, 1.0), roughness=0.72)
    mat_iris = make_principled_mat(
        "Mat_Trickster_Iris",
        (0.05, 0.85, 0.96, 1.0),
        roughness=0.30,
        emission_color=(0.05, 0.88, 0.98, 1.0),
        emission_strength=0.6,
    )
    mat_pupil = make_principled_mat("Mat_Trickster_Pupil", (0.02, 0.02, 0.04, 1.0), roughness=0.30)
    mat_line = make_principled_mat("Mat_Trickster_Line", (0.012, 0.012, 0.016, 1.0), roughness=0.88)
    mat_brow = make_principled_mat("Mat_Trickster_Brow", (0.18, 0.42, 0.04, 1.0), roughness=0.50)
    mat_outline = make_outline_mat()

    body_obj, scarf_obj = build_body(mat_body, mat_cyan, char_col)
    cap_obj, strap_obj, goggles_obj = build_cap(mat_cyan, mat_dark, mat_glow, char_col)
    sclera_obj, iris_obj, pupil_obj, face_lines_obj, brow_objs, eye_centers = build_face(
        mat_sclera, mat_iris, mat_pupil, mat_line, mat_brow, char_col
    )
    arms_obj, mitts_obj, bands_obj, arm_joints = build_arms_and_mitts(mat_black, mat_cyan, mat_glow, char_col)
    legs_obj, boots_obj, leg_joints = build_legs_and_boots(mat_black, mat_cyan, char_col)

    arm_obj = build_rig(arm_joints, leg_joints, eye_centers, char_col)

    for o in (body_obj, scarf_obj, sclera_obj, iris_obj, pupil_obj, face_lines_obj):
        assign_rigid(o, arm_obj, "body")
    for o in (cap_obj, strap_obj, goggles_obj):
        assign_rigid(o, arm_obj, "hat")
    for side in ("L", "R"):
        assign_rigid(brow_objs[side], arm_obj, f"eyelid.{side}")

    weight_by_side_and_bones(arms_obj, arm_obj, arm_joints, mode="arm")
    weight_by_side_and_bones(mitts_obj, arm_obj, arm_joints, mode="mitt")
    weight_by_side_and_bones(bands_obj, arm_obj, arm_joints, mode="mitt")
    weight_by_side_and_bones(legs_obj, arm_obj, leg_joints, mode="leg")
    weight_by_side_and_bones(boots_obj, arm_obj, leg_joints, mode="boot")

    build_outline(
        [
            (body_obj, 0.020),
            (scarf_obj, 0.015),
            (cap_obj, 0.018),
            (mitts_obj, 0.018),
            (arms_obj, 0.014),
            (legs_obj, 0.015),
            (boots_obj, 0.016),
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
    set_rot(arm_obj, "body", (10, 0, -6))
    zip_stance(arm_obj)
    bpy.context.view_layer.update()

    render_view(cam, (0.0, -2.5, 0.62), (0.0, 0.0, 0.50), os.path.join(RENDER_DIR, "front.png"))
    render_view(cam, (-1.65, -2.0, 0.92), (0.0, 0.0, 0.50), os.path.join(RENDER_DIR, "three_quarter.png"))
    render_view(cam, (-2.4, -0.2, 0.62), (0.0, 0.0, 0.50), os.path.join(RENDER_DIR, "side.png"))

    # Dynamic Dash Lunge pose render
    reset_pose(arm_obj)
    set_loc(arm_obj, "hips", (0, -0.18, 0.05))
    set_rot(arm_obj, "body", (42, 0, -35))
    set_rot(arm_obj, "thigh.L", (-38, 0, 0))
    set_rot(arm_obj, "thigh.R", (44, 0, 0))
    aim_world(arm_obj, "upper_arm.R", (0.08, -0.99, 0.04), 1.35)
    aim_world(arm_obj, "lower_arm.R", (0.05, -0.99, 0.02), 1.35)
    aim_world(arm_obj, "upper_arm.L", (0.68, 0.68, -0.18), 1.0)
    set_scale(arm_obj, "hand.R", 1.44)
    bpy.context.view_layer.update()
    render_view(cam, (-1.8, -2.1, 0.98), (0.0, -0.08, 0.50), os.path.join(RENDER_DIR, "lunge_pose.png"))

    # Build all 21 combat animations
    reset_pose(arm_obj)
    arm_obj.animation_data_create()

    clips = [
        ("Idle", 16, anim_idle),
        ("Walk", 12, anim_walk),
        ("Strafe_L", 12, lambda a, e: anim_strafe(a, e, 1)),
        ("Strafe_R", 12, lambda a, e: anim_strafe(a, e, -1)),
        ("Flurry_Windup_R", 11, lambda a, e: anim_flurry_windup(a, e, "R")),
        ("Flurry_Windup_L", 11, lambda a, e: anim_flurry_windup(a, e, "L")),
        ("Flurry_Strike_R", 8, lambda a, e: anim_flurry_strike(a, e, "R")),
        ("Flurry_Strike_L", 8, lambda a, e: anim_flurry_strike(a, e, "L")),
        ("Dash_Windup", 14, anim_dash_windup),
        ("Dash_Lunge", 11, anim_dash_lunge),
        ("Feint_Fake", 10, anim_feint_fake),
        ("Feint_Strike", 9, anim_feint_strike),
        ("Hop_Back", 12, anim_hop_back),
        ("Unblockable_Windup", 16, anim_unblockable_windup),
        ("Unblockable_Dive", 12, anim_unblockable_dive),
        ("Block", 16, anim_block),
        ("Deflect_Shove", 9, anim_deflect_shove),
        ("Hit_React", 7, anim_hit_react),
        ("Parried", 22, anim_parried),
        ("Stagger", 28, anim_stagger),
        ("Death", 20, anim_death),
    ]

    for name, end, fn in clips:
        make_clip(arm_obj, name, end, fn)
        print(f"  Built Zip Goop clip: {name} ({end}f)")

    reset_pose(arm_obj)
    bpy.ops.object.mode_set(mode="OBJECT")

    blend_path = os.path.join(BASE_DIR, "enemy_trickster.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    # Remove Studio objects before GLB export!
    for obj in list(render_col.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in char_col.objects:
        obj.select_set(True)

    for out_p in (os.path.join(BASE_DIR, "enemy_trickster.glb"), OUT_GAME_GLB):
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
