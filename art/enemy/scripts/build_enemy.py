"""
Build, rig, render, and animate the Brute Goop base enemy in Blender 4.2 LTS.
Same species/construction language as Goopy (bold black outlines, round ball body,
chunky helmet/beanie with knob, big matte eyes, tapered black legs, wedge boots,
oversized brawler mitts for unmistakable combat readability).

Outputs:
  - /workspace/goopy-game/art/enemy/enemy.blend
  - /workspace/goopy-game/art/enemy/enemy.glb (base)
  - /workspace/goopy-game/art/enemy/renders/{front,three_quarter,top_down,punch_pose}.png
  - /workspace/goopy-game/public/models/enemy.glb (animated, 18 clips)
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

REPO_DIR = "/workspace/goopy-game"
BASE_DIR = os.path.join(REPO_DIR, "art", "enemy")
RENDER_DIR = os.path.join(BASE_DIR, "renders")
OUT_GAME_GLB = os.path.join(REPO_DIR, "public", "models", "enemy.glb")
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
    subsurface_weight=0.0,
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
    if "Subsurface Weight" in bsdf.inputs and subsurface_weight > 0:
        bsdf.inputs["Subsurface Weight"].default_value = subsurface_weight
        bsdf.inputs["Subsurface Scale"].default_value = 0.012
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_outline_mat():
    mat = bpy.data.materials.new(name="Mat_Enemy_Outline")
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
        up = Vector((0, 1, 0)) if abs(t.y) < 0.85 else Vector((0, 0, 1))
        n1 = t.cross(up).normalized()
        n2 = t.cross(n1).normalized()
        ring = []
        for k in range(segs):
            a = k * math.tau / segs
            v = p + (n1 * math.cos(a) + n2 * math.sin(a)) * r
            ring.append(bm.verts.new(v))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])


# ============================================================================
# GEOMETRY — BRUTE GOOP (~1.16m tall, heavier brawler proportions)
# ============================================================================

def build_body(mat, col):
    bm = bmesh.new()
    # Slightly broader, heavier brawler ball-body centered at z=0.58
    add_uv_sphere(bm, (0.0, 0.0, 0.58), 0.415, 0.395, 0.385, u_segs=32, v_segs=22)
    return create_mesh_obj("Enemy_Body", bm, mat, col)


def build_helmet(mat_helmet, mat_stripe, mat_knob, mat_horn, col):
    # Dome brawler helmet/beanie sitting on top (z=0.76..1.14)
    bm = bmesh.new()
    rx, ry, rz = 0.425, 0.405, 0.34
    z0 = 0.77
    u_segs, v_segs = 32, 14
    rings = []
    for iv in range(v_segs):
        phi = (iv / (v_segs - 1)) * (math.pi * 0.49)
        rs = math.cos(phi) ** 0.88
        z = z0 + rz * math.sin(phi)
        ring = []
        for iu in range(u_segs):
            th = iu * math.tau / u_segs
            x = rx * rs * math.sin(th)
            y = -ry * rs * math.cos(th)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for iv in range(v_segs - 1):
        r0, r1 = rings[iv], rings[iv + 1]
        for iu in range(u_segs):
            iun = (iu + 1) % u_segs
            bm.faces.new((r0[iu], r0[iun], r1[iun], r1[iu]))
    top_v = bm.verts.new((0, 0, z0 + rz + 0.004))
    for iu in range(u_segs):
        iun = (iu + 1) % u_segs
        bm.faces.new((rings[-1][iu], rings[-1][iun], top_v))
    # Cap bottom
    bot_v = bm.verts.new((0, 0, z0))
    for iu in range(u_segs):
        iun = (iu + 1) % u_segs
        bm.faces.new((rings[0][iun], rings[0][iu], bot_v))
    helmet_obj = create_mesh_obj("Enemy_Helmet", bm, mat_helmet, col)

    # Thick amber-gold brawler rim band around helmet base
    bm_s = bmesh.new()
    band_segs = 32
    b_rings = []
    for z_off, rad_mul in [(-0.025, 1.035), (0.048, 1.035), (0.048, 0.96), (-0.025, 0.96)]:
        ring = []
        for iu in range(band_segs):
            th = iu * math.tau / band_segs
            ring.append(bm_s.verts.new((rx * rad_mul * math.sin(th), -ry * rad_mul * math.cos(th), z0 + z_off)))
        b_rings.append(ring)
    for k in range(4):
        r0, r1 = b_rings[k], b_rings[(k + 1) % 4]
        for iu in range(band_segs):
            iun = (iu + 1) % band_segs
            bm_s.faces.new((r0[iu], r0[iun], r1[iun], r1[iu]))
    stripe_obj = create_mesh_obj("Enemy_Helmet_Band", bm_s, mat_stripe, col)

    # Crimson front helmet knob/crest (echoes Goopy's front hat button!)
    bm_k = bmesh.new()
    add_uv_sphere(bm_k, (0.0, -0.40, 0.805), 0.095, 0.068, 0.095, 20, 14)
    knob_obj = create_mesh_obj("Enemy_Helmet_Knob", bm_k, mat_knob, col)

    # Two chunky stubby cartoon horns/studs on helmet sides
    bm_h = bmesh.new()
    for side in (-1, 1):
        pts = [
            (side * 0.32, -0.06, 0.93),
            (side * 0.44, -0.08, 1.02),
            (side * 0.47, -0.10, 1.13),
        ]
        rads = [0.062, 0.046, 0.026]
        add_tube(bm_h, pts, rads, segs=12)
    horns_obj = create_mesh_obj("Enemy_Helmet_Horns", bm_h, mat_horn, col)

    return helmet_obj, stripe_obj, knob_obj, horns_obj


def build_eyes_and_brows(mat_sclera, mat_iris, mat_pupil, mat_brow, mat_line, col):
    bm_s = bmesh.new()
    bm_i = bmesh.new()
    bm_p = bmesh.new()
    bm_l = bmesh.new()
    brow_objs = {}
    eye_centers = {}

    for side_name, sx in [("L", 1.0), ("R", -1.0)]:
        cx, cy, cz = sx * 0.145, -0.355, 0.565
        eye_centers[side_name] = Vector((cx, cy, cz))
        # Matte cream sclera
        add_uv_sphere(bm_s, (cx, cy, cz), 0.115, 0.062, 0.110, 20, 14)
        # Glowing amber iris
        add_uv_sphere(bm_i, (cx * 0.96, cy - 0.045, cz - 0.012), 0.058, 0.032, 0.058, 16, 12)
        # Dark pupil
        add_uv_sphere(bm_p, (cx * 0.95, cy - 0.068, cz - 0.012), 0.028, 0.018, 0.028, 14, 10)
        # Black eye outline ring
        ring_pts = []
        for k in range(20):
            a = k * math.tau / 20
            ring_pts.append((cx + 0.118 * math.cos(a), cy - 0.015, cz + 0.113 * math.sin(a)))
        ring_pts.append(ring_pts[0])
        add_tube(bm_l, ring_pts, [0.012] * len(ring_pts), segs=6)

        # Angry V-angled heavy brow / upper eyelid
        bm_b = bmesh.new()
        b_pts = [
            (cx - sx * 0.125, cy - 0.055, cz + 0.035),
            (cx, cy - 0.065, cz + 0.082),
            (cx + sx * 0.130, cy - 0.042, cz + 0.125),
        ]
        add_tube(bm_b, b_pts, [0.042, 0.048, 0.040], segs=10)
        brow_objs[side_name] = create_mesh_obj(f"Enemy_Brow_{side_name}", bm_b, mat_brow, col)

    # Grumpy scowl mouth
    m_pts = [
        (-0.085, -0.388, 0.395),
        (-0.035, -0.402, 0.415),
        (0.035, -0.402, 0.415),
        (0.085, -0.388, 0.395),
    ]
    add_tube(bm_l, m_pts, [0.013, 0.015, 0.015, 0.013], segs=8)

    sclera_obj = create_mesh_obj("Enemy_Eyes_Sclera", bm_s, mat_sclera, col)
    iris_obj = create_mesh_obj("Enemy_Eyes_Iris", bm_i, mat_iris, col)
    pupil_obj = create_mesh_obj("Enemy_Eyes_Pupil", bm_p, mat_pupil, col)
    face_lines_obj = create_mesh_obj("Enemy_Face_Lines", bm_l, mat_line, col)
    return sclera_obj, iris_obj, pupil_obj, face_lines_obj, brow_objs, eye_centers


def build_arms_and_mitts(mat_black, mat_mitt, mat_band, col):
    bm_arms = bmesh.new()
    bm_mitts = bmesh.new()
    bm_bands = bmesh.new()
    arm_joints = {}

    for side_name, sx in [("L", 1.0), ("R", -1.0)]:
        sh = Vector((sx * 0.395, -0.02, 0.56))
        el = Vector((sx * 0.57, -0.05, 0.36))
        wr = Vector((sx * 0.48, -0.18, 0.25))
        fi = Vector((sx * 0.44, -0.26, 0.22))
        arm_joints[side_name] = {"shoulder": sh, "elbow": el, "wrist": wr, "fist": fi}

        # Chunkier black brawler arm tube
        add_tube(bm_arms, [sh, el, wr], [0.038, 0.034, 0.036], segs=12)
        # Gold wrist wrap
        add_tube(bm_bands, [wr + (el - wr).normalized() * 0.025, wr], [0.052, 0.058], segs=12)
        # Oversized chunky crimson brawler mitt (super readable in 2.5D combat!)
        add_uv_sphere(bm_mitts, fi, 0.118, 0.128, 0.112, 18, 14)

    arms_obj = create_mesh_obj("Enemy_Arms", bm_arms, mat_black, col)
    mitts_obj = create_mesh_obj("Enemy_Mitts", bm_mitts, mat_mitt, col)
    bands_obj = create_mesh_obj("Enemy_WristBands", bm_bands, mat_band, col)
    return arms_obj, mitts_obj, bands_obj, arm_joints


def build_legs_and_boots(mat_black, mat_boot, col):
    bm_legs = bmesh.new()
    bm_boots = bmesh.new()
    leg_joints = {}

    for side_name, sx in [("L", 1.0), ("R", -1.0)]:
        th = Vector((sx * 0.185, 0.0, 0.26))
        kn = Vector((sx * 0.205, -0.01, 0.16))
        an = Vector((sx * 0.225, -0.01, 0.07))
        toe = Vector((sx * 0.235, -0.12, 0.03))
        leg_joints[side_name] = {"thigh": th, "knee": kn, "ankle": an, "toe": toe}

        # Chunky tapered black trouser legs matching Goopy's flared leg silhouette
        add_tube(bm_legs, [th, kn, an], [0.095, 0.112, 0.132], segs=14)
        # Heavy crimson wedge boots
        add_uv_sphere(bm_boots, (sx * 0.225, -0.055, 0.042), 0.125, 0.155, 0.052, 16, 10)

    legs_obj = create_mesh_obj("Enemy_Legs", bm_legs, mat_black, col)
    boots_obj = create_mesh_obj("Enemy_Boots", bm_boots, mat_boot, col)
    return legs_obj, boots_obj, leg_joints


def build_rig(arm_joints, leg_joints, eye_centers, col):
    arm_data = bpy.data.armatures.new("Enemy_Rig")
    arm_obj = bpy.data.objects.new("Enemy_Rig", arm_data)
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

    add_bone("root", (0, 0, 0.0), (0, 0, 0.16), deform=False)
    add_bone("hips", (0, 0, 0.23), (0, 0, 0.35), parent="root")
    add_bone("body", (0, 0, 0.58), (0, 0, 0.78), parent="hips")
    add_bone("hat", (0, 0, 0.78), (0, 0, 1.12), parent="body")

    for side in ("L", "R"):
        c = eye_centers[side]
        add_bone(f"eyelid.{side}", c, c + Vector((0, -0.10, 0.0)), parent="body")
        aj = arm_joints[side]
        sx = 1.0 if side == "L" else -1.0
        add_bone(f"shoulder.{side}", (sx * 0.26, 0.0, 0.56), aj["shoulder"], parent="body")
        add_bone(f"upper_arm.{side}", aj["shoulder"], aj["elbow"], parent=f"shoulder.{side}", use_connect=True)
        add_bone(f"lower_arm.{side}", aj["elbow"], aj["wrist"], parent=f"upper_arm.{side}", use_connect=True)
        fdir = (aj["fist"] - aj["wrist"]).normalized()
        add_bone(f"hand.{side}", aj["wrist"], aj["fist"] + fdir * 0.05, parent=f"lower_arm.{side}", use_connect=True)
        add_bone(f"hand_socket.{side}", aj["fist"], aj["fist"] + Vector((0, -0.06, 0)), parent=f"hand.{side}", deform=False)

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
        # Push vertices along normals and flip faces for inverted hull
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
    out_obj.name = "Enemy_Outline"
    out_obj.parent = arm_obj
    mod = out_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    out_obj.visible_shadow = False
    return out_obj


# ============================================================================
# STUDIO RENDERS
# ============================================================================

def setup_studio(render_col):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.render.resolution_x = 800
    scene.render.resolution_y = 800
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.88, 0.90, 0.94, 1.0)
        bg.inputs["Strength"].default_value = 0.7

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=2, y_segments=2, size=8.0)
    floor_mat = make_principled_mat("Mat_Studio_Floor", (0.88, 0.90, 0.94, 1.0), roughness=0.85, specular_ior=0.12)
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

    add_light("Key", (-2.0, -2.6, 2.5), (0, 0, 0.58), 210, 2.0, (1.0, 0.98, 0.96))
    add_light("Fill", (2.4, -2.0, 1.3), (0, 0, 0.55), 130, 2.8, (0.94, 0.97, 1.0))
    add_light("Rim", (1.2, 2.4, 2.2), (0, 0, 0.62), 200, 1.5, (0.96, 0.98, 1.0))

    cam_d = bpy.data.cameras.new("Studio_Cam")
    cam_o = bpy.data.objects.new("Studio_Cam", cam_d)
    render_col.objects.link(cam_o)
    scene.camera = cam_o
    return cam_o


def render_view(cam_obj, loc, target, out_path, lens=75.0):
    cam_obj.data.lens = lens
    cam_obj.location = Vector(loc)
    cam_obj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print(f"Rendered {out_path}")


# ============================================================================
# ENEMY ANIMATION HELPERS & 18 CLIPS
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


def brawler_guard(arm, heavy=False):
    if heavy:
        aim_world(arm, "upper_arm.L", (0.48, -0.82, 0.28), 1.06)
        aim_world(arm, "lower_arm.L", (-0.25, -0.70, 0.65), 1.06)
        aim_world(arm, "upper_arm.R", (-0.48, -0.82, 0.28), 1.06)
        aim_world(arm, "lower_arm.R", (0.25, -0.70, 0.65), 1.06)
        set_scale(arm, "hand.L", 1.28)
        set_scale(arm, "hand.R", 1.28)
    else:
        aim_world(arm, "upper_arm.L", (0.72, -0.52, -0.05), 1.04)
        aim_world(arm, "lower_arm.L", (0.22, -0.85, 0.45), 1.04)
        aim_world(arm, "upper_arm.R", (-0.72, -0.52, -0.05), 1.04)
        aim_world(arm, "lower_arm.R", (-0.22, -0.85, 0.45), 1.04)
        set_scale(arm, "hand.L", 1.12)
        set_scale(arm, "hand.R", 1.12)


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
    tr = arm_obj.animation_data.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, 1, act)
    st.action_frame_start = 1
    st.action_frame_end = end
    st.frame_start = 1
    st.frame_end = end
    tr.mute = False
    arm_obj.animation_data.action = None


def e_idle(arm, end):
    for f, p in [(1, 0.0), (11, 0.25), (21, 0.5), (32, 0.75), (42, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.tau)
        c = math.cos(p * math.tau)
        set_loc(arm, "hips", (0, 0, -0.02 + 0.018 * s))
        set_scale(arm, "body", (1.0 + 0.03 * (-s), 1.0 + 0.03 * (-s), 1.0 + 0.035 * s))
        set_rot(arm, "body", (5 + 2 * s, 0, 5 * c))
        set_rot(arm, "hat", (-3 - 3 * c, 0, 0))
        brawler_guard(arm, heavy=False)
        key_all(arm, f)


def e_walk(arm, end):
    for f, p in [(1, 0.0), (6, 0.25), (11, 0.5), (16, 0.75), (20, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.tau)
        b = abs(s)
        set_loc(arm, "hips", (0.025 * s, 0, -0.025 + 0.035 * b))
        set_rot(arm, "body", (8, -6 * s, -12 * s))
        set_scale(arm, "body", (1.04 - 0.05 * b, 1.04 - 0.05 * b, 0.95 + 0.07 * b))
        set_rot(arm, "thigh.L", (30 * s, 0, 0))
        set_rot(arm, "thigh.R", (-30 * s, 0, 0))
        aim_world(arm, "upper_arm.L", (0.72, -0.40 - 0.35 * s, 0.0), 1.05)
        aim_world(arm, "lower_arm.L", (0.20, -0.85, 0.42), 1.05)
        aim_world(arm, "upper_arm.R", (-0.72, -0.40 + 0.35 * s, 0.0), 1.05)
        aim_world(arm, "lower_arm.R", (-0.20, -0.85, 0.42), 1.05)
        key_all(arm, f)


def e_strafe(arm, end, sign):
    for f, p in [(1, 0.0), (5, 0.25), (9, 0.5), (13, 0.75), (16, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.tau)
        b = abs(s)
        set_loc(arm, "hips", (0.035 * sign * s, 0, -0.025 + 0.03 * b))
        set_rot(arm, "body", (8, -9 * sign, -10 * sign))
        set_rot(arm, "thigh.L", (16 * s, 0, -16 * sign * b))
        set_rot(arm, "thigh.R", (-16 * s, 0, -16 * sign * b))
        brawler_guard(arm, heavy=False)
        key_all(arm, f)


def e_windup(arm, end, hand="R"):
    # Big readable telegraphed coil-back!
    sx = -1.0 if hand == "R" else 1.0
    other = "L" if hand == "R" else "R"
    reset_pose(arm)
    brawler_guard(arm)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (sx * 0.04, 0.08, -0.06))
    set_scale(arm, "body", (1.10, 1.06, 0.87))
    set_rot(arm, "body", (-6, -sx * 10, sx * 42))
    set_rot(arm, "hat", (12, sx * 10, -sx * 16))
    aim_world(arm, f"upper_arm.{hand}", (sx * 0.90, 0.38, 0.22), 1.15)
    aim_world(arm, f"lower_arm.{hand}", (sx * 0.75, 0.55, 0.36), 1.18)
    set_scale(arm, f"hand.{hand}", 1.65)
    aim_world(arm, f"upper_arm.{other}", (-sx * 0.55, -0.80, 0.22), 1.08)
    aim_world(arm, f"lower_arm.{other}", (-sx * 0.20, -0.92, 0.32), 1.08)
    set_rot(arm, f"thigh.{hand}", (28, 0, 0))
    set_rot(arm, f"thigh.{other}", (-24, 0, 0))
    key_all(arm, end - 3)
    key_all(arm, end)


def e_swing(arm, end, hand="R", fast=False):
    sx = -1.0 if hand == "R" else 1.0
    other = "L" if hand == "R" else "R"
    # Start coiled
    reset_pose(arm)
    set_rot(arm, "body", (-4, -sx * 8, sx * 36))
    aim_world(arm, f"upper_arm.{hand}", (sx * 0.88, 0.35, 0.20), 1.12)
    aim_world(arm, f"lower_arm.{hand}", (sx * 0.70, 0.45, 0.35), 1.15)
    set_scale(arm, f"hand.{hand}", 1.55)
    key_all(arm, 1)

    # Impact lunge
    reset_pose(arm)
    set_loc(arm, "hips", (-sx * 0.04, -0.14, -0.02))
    set_scale(arm, "body", (0.91, 1.16, 0.95))
    set_rot(arm, "body", (16, sx * 12, -sx * 48))
    set_rot(arm, "hat", (-20, -sx * 14, sx * 20))
    aim_world(arm, f"upper_arm.{hand}", (sx * 0.10, -0.97, 0.18), 1.42)
    aim_world(arm, f"lower_arm.{hand}", (-sx * 0.30, -0.93, 0.16), 1.48)
    set_scale(arm, f"hand.{hand}", 1.95 if not fast else 1.75)
    aim_world(arm, f"upper_arm.{other}", (-sx * 0.82, 0.25, 0.20), 1.06)
    aim_world(arm, f"lower_arm.{other}", (-sx * 0.65, 0.35, 0.35), 1.06)
    set_rot(arm, f"thigh.{hand}", (-30, 0, 0))
    set_rot(arm, f"thigh.{other}", (30, 0, 0))
    key_all(arm, 3 if fast else 4)
    key_all(arm, 5 if fast else 7)

    reset_pose(arm)
    brawler_guard(arm)
    key_all(arm, end)


def e_unblockable_windup(arm, end):
    # 18 frames — Massive overhead raised-fist smash telegraph!
    reset_pose(arm)
    brawler_guard(arm)
    key_all(arm, 1)

    for f, jit in [(10, 0.0), (14, 1.0), (18, -1.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0.01 * jit, 0.06, 0.07))
        set_scale(arm, "body", (0.94, 0.94, 1.14))
        set_rot(arm, "body", (-20 + 2 * jit, 0, 0))
        set_rot(arm, "hat", (-18, 0, 0))
        aim_world(arm, "upper_arm.R", (-0.35, 0.25, 0.90), 1.25)
        aim_world(arm, "lower_arm.R", (-0.15, 0.10, 0.98), 1.28)
        set_scale(arm, "hand.R", 1.95)
        aim_world(arm, "upper_arm.L", (0.35, 0.25, 0.90), 1.25)
        aim_world(arm, "lower_arm.L", (0.15, 0.10, 0.98), 1.28)
        set_scale(arm, "hand.L", 1.95)
        key_all(arm, f)


def e_unblockable_smash(arm, end):
    # 14 frames — Crushing downward overhead slam!
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.04, 0.06))
    set_rot(arm, "body", (-18, 0, 0))
    aim_world(arm, "upper_arm.R", (-0.30, 0.20, 0.92), 1.25)
    aim_world(arm, "lower_arm.R", (-0.10, 0.05, 0.98), 1.25)
    aim_world(arm, "upper_arm.L", (0.30, 0.20, 0.92), 1.25)
    aim_world(arm, "lower_arm.L", (0.10, 0.05, 0.98), 1.25)
    set_scale(arm, "hand.R", 1.95)
    set_scale(arm, "hand.L", 1.95)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, -0.15, -0.09))
    set_scale(arm, "body", (1.18, 1.14, 0.78))
    set_rot(arm, "body", (28, 0, 0))
    set_rot(arm, "hat", (24, 0, 0))
    aim_world(arm, "upper_arm.R", (-0.28, -0.78, -0.55), 1.40)
    aim_world(arm, "lower_arm.R", (-0.15, -0.65, -0.74), 1.45)
    set_scale(arm, "hand.R", 2.20)
    aim_world(arm, "upper_arm.L", (0.28, -0.78, -0.55), 1.40)
    aim_world(arm, "lower_arm.L", (0.15, -0.65, -0.74), 1.45)
    set_scale(arm, "hand.L", 2.20)
    key_all(arm, 4)
    key_all(arm, 8)

    reset_pose(arm)
    brawler_guard(arm)
    key_all(arm, end)


def e_block(arm, end):
    for f, s in [(1, 0.0), (10, 1.0), (20, 0.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0.03, -0.05 + 0.01 * s))
        set_scale(arm, "body", (1.07, 1.05, 0.90))
        set_rot(arm, "body", (10, 0, 0))
        set_rot(arm, "hat", (14, 0, 0))
        brawler_guard(arm, heavy=True)
        key_all(arm, f)


def e_deflect_shove(arm, end):
    reset_pose(arm)
    brawler_guard(arm, heavy=True)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, -0.10, -0.02))
    set_scale(arm, "body", (0.94, 1.14, 0.96))
    set_rot(arm, "body", (14, 0, 0))
    aim_world(arm, "upper_arm.L", (0.42, -0.90, 0.12), 1.38)
    aim_world(arm, "lower_arm.L", (0.22, -0.96, 0.15), 1.40)
    set_scale(arm, "hand.L", 1.75)
    aim_world(arm, "upper_arm.R", (-0.42, -0.90, 0.12), 1.38)
    aim_world(arm, "lower_arm.R", (-0.22, -0.96, 0.15), 1.40)
    set_scale(arm, "hand.R", 1.75)
    key_all(arm, 4)
    key_all(arm, 6)

    reset_pose(arm)
    brawler_guard(arm)
    key_all(arm, end)


def e_hit_react(arm, end):
    reset_pose(arm)
    brawler_guard(arm)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.08, -0.02))
    set_scale(arm, "body", (1.09, 0.90, 1.05))
    set_rot(arm, "body", (-20, 8, -10))
    set_rot(arm, "hat", (-20, -10, 8))
    aim_world(arm, "upper_arm.L", (0.88, -0.15, 0.42), 1.05)
    aim_world(arm, "upper_arm.R", (-0.88, -0.15, 0.42), 1.05)
    key_all(arm, 3)

    reset_pose(arm)
    brawler_guard(arm)
    key_all(arm, end)


def e_parried(arm, end):
    # 24 frames — Spun wide open off-balance!
    reset_pose(arm)
    set_loc(arm, "hips", (0.04, 0.10, -0.03))
    set_rot(arm, "body", (-18, 16, 48))
    set_rot(arm, "hat", (-22, -18, -24))
    aim_world(arm, "upper_arm.R", (-0.95, 0.25, 0.30), 1.18)
    aim_world(arm, "lower_arm.R", (-0.90, 0.35, 0.35), 1.18)
    aim_world(arm, "upper_arm.L", (0.92, -0.10, 0.35), 1.15)
    aim_world(arm, "lower_arm.L", (0.88, 0.15, 0.42), 1.15)
    key_all(arm, 4)
    key_all(arm, 16)

    reset_pose(arm)
    brawler_guard(arm)
    key_all(arm, 1)
    key_all(arm, end)


def e_stagger(arm, end):
    # 36 frames loop — Dazed guard-broken sway!
    for f, p in [(1, 0.0), (10, 0.25), (19, 0.5), (28, 0.75), (36, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.tau)
        c = math.cos(p * math.tau)
        set_loc(arm, "hips", (0.05 * s, 0.04, -0.05))
        set_rot(arm, "body", (-14 + 8 * c, 20 * s, 16 * s))
        set_rot(arm, "hat", (-16, -24 * s, 18 * c))
        aim_world(arm, "upper_arm.L", (0.90, 0.05, 0.22 + 0.22 * s), 1.05)
        aim_world(arm, "lower_arm.L", (0.82, 0.25, 0.35), 1.05)
        aim_world(arm, "upper_arm.R", (-0.90, 0.05, 0.22 - 0.22 * s), 1.05)
        aim_world(arm, "lower_arm.R", (-0.82, 0.25, 0.35), 1.05)
        key_all(arm, f)


def e_death(arm, end):
    # 24 frames — Heavy timber/collapse KO!
    reset_pose(arm)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.10, 0.04))
    set_rot(arm, "hips", (-36, 0, 0))
    set_rot(arm, "hat", (-28, 12, 0))
    aim_world(arm, "upper_arm.L", (0.88, 0.15, 0.45), 1.08)
    aim_world(arm, "upper_arm.R", (-0.88, 0.15, 0.45), 1.08)
    key_all(arm, 8)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.26, -0.18))
    set_rot(arm, "hips", (-90, 0, -10))
    set_scale(arm, "body", (1.10, 0.86, 1.06))
    set_loc(arm, "hat", (-0.04, 0.06, 0.02))
    set_rot(arm, "hat", (-22, -20, 14))
    set_rot(arm, "thigh.L", (-22, 0, -16))
    set_rot(arm, "thigh.R", (-18, 0, 18))
    aim_world(arm, "upper_arm.L", (0.95, 0.22, 0.10), 1.05)
    aim_world(arm, "upper_arm.R", (-0.95, 0.22, 0.10), 1.05)
    key_all(arm, 18)
    key_all(arm, end)


def main():
    clear_scene()
    bpy.context.scene.render.fps = FPS

    char_col = bpy.data.collections.new("Enemy_Character")
    bpy.context.scene.collection.children.link(char_col)
    render_col = bpy.data.collections.new("Studio_Setup")
    bpy.context.scene.collection.children.link(render_col)

    # Bold high-contrast foe materials matching Goopy's realistic-cartoon style
    mat_body = make_principled_mat("Mat_Enemy_Body", (0.15, 0.020, 0.46, 1.0), roughness=0.38, coat_weight=0.14, coat_roughness=0.25, specular_ior=0.38, subsurface_weight=0.04)
    mat_helmet = make_principled_mat("Mat_Enemy_Helmet", (0.025, 0.032, 0.052, 1.0), roughness=0.30, metallic=0.18, coat_weight=0.45, coat_roughness=0.16, specular_ior=0.48)
    mat_stripe = make_principled_mat("Mat_Enemy_Band", (0.85, 0.42, 0.015, 1.0), roughness=0.32, metallic=0.25, coat_weight=0.35, specular_ior=0.45)
    mat_knob = make_principled_mat("Mat_Enemy_Knob", (0.55, 0.015, 0.025, 1.0), roughness=0.16, coat_weight=0.85, coat_roughness=0.08, specular_ior=0.55)
    mat_horn = make_principled_mat("Mat_Enemy_Horn", (0.88, 0.76, 0.50, 1.0), roughness=0.35, coat_weight=0.25, specular_ior=0.40)
    mat_sclera = make_principled_mat("Mat_Enemy_Sclera", (0.94, 0.91, 0.80, 1.0), roughness=0.78, specular_ior=0.10)
    mat_iris = make_principled_mat("Mat_Enemy_Iris", (0.95, 0.52, 0.01, 1.0), roughness=0.30, specular_ior=0.30)
    mat_pupil = make_principled_mat("Mat_Enemy_Pupil", (0.005, 0.005, 0.008, 1.0), roughness=0.85, specular_ior=0.05)
    mat_brow = make_principled_mat("Mat_Enemy_Brow", (0.06, 0.008, 0.18, 1.0), roughness=0.52, specular_ior=0.18)
    mat_black = make_principled_mat("Mat_Enemy_Black", (0.002, 0.002, 0.003, 1.0), roughness=0.86, specular_ior=0.06)
    mat_mitt = make_principled_mat("Mat_Enemy_Mitt", (0.64, 0.025, 0.035, 1.0), roughness=0.36, coat_weight=0.22, specular_ior=0.35)
    mat_boot = make_principled_mat("Mat_Enemy_Boot", (0.48, 0.02, 0.03, 1.0), roughness=0.42, coat_weight=0.12, specular_ior=0.28)
    mat_outline = make_outline_mat()

    body_obj = build_body(mat_body, char_col)
    helmet_obj, stripe_obj, knob_obj, horns_obj = build_helmet(mat_helmet, mat_stripe, mat_knob, mat_horn, char_col)
    sclera_obj, iris_obj, pupil_obj, face_lines_obj, brow_objs, eye_centers = build_eyes_and_brows(
        mat_sclera, mat_iris, mat_pupil, mat_brow, mat_black, char_col
    )
    arms_obj, mitts_obj, bands_obj, arm_joints = build_arms_and_mitts(mat_black, mat_mitt, mat_stripe, char_col)
    legs_obj, boots_obj, leg_joints = build_legs_and_boots(mat_black, mat_boot, char_col)

    arm_obj = build_rig(arm_joints, leg_joints, eye_centers, char_col)

    for obj in (body_obj, sclera_obj, iris_obj, pupil_obj, face_lines_obj):
        assign_rigid(obj, arm_obj, "body")
    for obj in (helmet_obj, stripe_obj, knob_obj, horns_obj):
        assign_rigid(obj, arm_obj, "hat")
    assign_rigid(brow_objs["L"], arm_obj, "eyelid.L")
    assign_rigid(brow_objs["R"], arm_obj, "eyelid.R")

    weight_by_side_and_bones(arms_obj, arm_obj, arm_joints, "arm")
    weight_by_side_and_bones(mitts_obj, arm_obj, arm_joints, "mitt")
    weight_by_side_and_bones(bands_obj, arm_obj, arm_joints, "mitt")
    weight_by_side_and_bones(legs_obj, arm_obj, leg_joints, "leg")
    weight_by_side_and_bones(boots_obj, arm_obj, leg_joints, "boot")

    outline_obj = build_outline(
        [
            (body_obj, 0.013),
            (helmet_obj, 0.010),
            (knob_obj, 0.008),
            (horns_obj, 0.007),
            (mitts_obj, 0.009),
            (boots_obj, 0.008),
        ],
        mat_outline,
        arm_obj,
        char_col,
    )

    # Studio renders
    cam_obj = setup_studio(render_col)
    tgt = (0.0, 0.0, 0.58)
    render_view(cam_obj, (0.0, -3.0, 0.58), tgt, os.path.join(RENDER_DIR, "front.png"), lens=85.0)
    render_view(cam_obj, (-1.9, -2.3, 0.85), tgt, os.path.join(RENDER_DIR, "three_quarter.png"), lens=68.0)

    # Save base blend & glb before adding NLA animations
    blend_path = os.path.join(BASE_DIR, "enemy.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"Saved {blend_path}")

    # Build all 18 combat clips
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    arm_obj.animation_data_create()

    clips = [
        ("Idle", 42, e_idle),
        ("Walk", 20, e_walk),
        ("Strafe_L", 16, lambda a, e: e_strafe(a, e, +1)),
        ("Strafe_R", 16, lambda a, e: e_strafe(a, e, -1)),
        ("Windup_Slow_R", 16, lambda a, e: e_windup(a, e, "R")),
        ("Windup_Slow_L", 16, lambda a, e: e_windup(a, e, "L")),
        ("Swing_R", 11, lambda a, e: e_swing(a, e, "R", False)),
        ("Swing_L", 11, lambda a, e: e_swing(a, e, "L", False)),
        ("Swing_Fast_R", 9, lambda a, e: e_swing(a, e, "R", True)),
        ("Swing_Fast_L", 9, lambda a, e: e_swing(a, e, "L", True)),
        ("Unblockable_Windup", 18, e_unblockable_windup),
        ("Unblockable_Smash", 14, e_unblockable_smash),
        ("Block", 20, e_block),
        ("Deflect_Shove", 10, e_deflect_shove),
        ("Hit_React", 7, e_hit_react),
        ("Parried", 24, e_parried),
        ("Stagger", 36, e_stagger),
        ("Death", 24, e_death),
    ]

    for name, end, fn in clips:
        make_clip(arm_obj, name, end, fn)
        print(f"  Built enemy clip: {name} ({end}f)")

    reset_pose(arm_obj)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    # Export animated GLB to both art/enemy/enemy.glb and public/models/enemy.glb
    bpy.ops.object.select_all(action="DESELECT")
    for obj in char_col.objects:
        obj.select_set(True)

    for out_p in (os.path.join(BASE_DIR, "enemy.glb"), OUT_GAME_GLB):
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
