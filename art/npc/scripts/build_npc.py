import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix, Euler

REPO_ROOT = "/workspace/goopy-game"
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "npc_captive.glb")
OUT_PORTRAIT = os.path.join(REPO_ROOT, "public", "portraits", "npc_captive.png")
OUT_PREVIEW = os.path.join(REPO_ROOT, "verify-visuals", "npc_captive_preview.png")
OUT_BOUND_PREVIEW = os.path.join(REPO_ROOT, "verify-visuals", "npc_captive_bound.png")

for d in [os.path.dirname(OUT_GLB), os.path.dirname(OUT_PORTRAIT), os.path.dirname(OUT_PREVIEW)]:
    os.makedirs(d, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.38, metallic=0.0, emission=None, emission_strength=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (400, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (100, 0)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.15
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_outline_mat():
    mat = bpy.data.materials.new(name="Mat_NPC_Outline")
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (400, 0)
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    geom.location = (-200, 150)
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.location = (-50, 40)
    ink = nt.nodes.new("ShaderNodeBsdfPrincipled")
    ink.location = (-50, -140)
    ink.inputs["Base Color"].default_value = (0.004, 0.004, 0.008, 1.0)
    ink.inputs["Roughness"].default_value = 0.98
    ink.inputs["Specular IOR Level"].default_value = 0.0
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.location = (200, 0)
    nt.links.new(geom.outputs["Backfacing"], mix.inputs["Fac"])
    nt.links.new(ink.outputs["BSDF"], mix.inputs[1])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


def set_smooth(obj):
    if obj.type != "MESH":
        return
    mesh = obj.data
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()


def create_mesh(name, bm, mat, col):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


def bm_sphere(bm, center, rx, ry, rz, segs=24, rings=16, rot=None):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    verts = ret["verts"]
    mat_s = Matrix.Diagonal((rx, ry, rz, 1.0))
    mat_r = rot.to_matrix().to_4x4() if rot else Matrix.Identity(4)
    mat_t = Matrix.Translation(Vector(center))
    bmesh.ops.transform(bm, matrix=mat_t @ mat_r @ mat_s, verts=verts)
    return verts


def bm_capsule(bm, p0, p1, r0, r1=None, segs=16, rings=6):
    if r1 is None:
        r1 = r0
    v0 = Vector(p0)
    v1 = Vector(p1)
    axis = v1 - v0
    length = axis.length
    if length < 1e-5:
        return bm_sphere(bm, p0, r0, r0, r0, segs=segs, rings=8)
    z_dir = axis.normalized()
    up = Vector((0, 0, 1)) if abs(z_dir.z) < 0.99 else Vector((1, 0, 0))
    x_dir = up.cross(z_dir).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    profile = []
    for i in range(rings):
        ang = -math.pi * 0.5 + (math.pi * 0.5) * (i / rings)
        profile.append((r0 * math.cos(ang), r0 * math.sin(ang)))
    steps = 4
    for i in range(steps + 1):
        t = i / steps
        r = r0 + (r1 - r0) * t
        profile.append((r, length * t))
    for i in range(1, rings + 1):
        ang = (math.pi * 0.5) * (i / rings)
        profile.append((r1 * math.cos(ang), length + r1 * math.sin(ang)))

    ring_verts = []
    for rad, zval in profile:
        if rad < 1e-5:
            p = v0 + z_dir * zval
            ring_verts.append([bm.verts.new(p)])
        else:
            rv = []
            for s in range(segs):
                a = 2.0 * math.pi * s / segs
                p = v0 + z_dir * zval + (x_dir * math.cos(a) + y_dir * math.sin(a)) * rad
                rv.append(bm.verts.new(p))
            ring_verts.append(rv)

    for i in range(len(ring_verts) - 1):
        rA = ring_verts[i]
        rB = ring_verts[i + 1]
        if len(rA) == 1 and len(rB) > 1:
            for s in range(segs):
                bm.faces.new((rA[0], rB[(s + 1) % segs], rB[s]))
        elif len(rA) > 1 and len(rB) == 1:
            for s in range(segs):
                bm.faces.new((rA[s], rA[(s + 1) % segs], rB[0]))
        elif len(rA) > 1 and len(rB) > 1:
            for s in range(segs):
                bm.faces.new((rA[s], rA[(s + 1) % segs], rB[(s + 1) % segs], rB[s]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def bm_torus(bm, center, major_r, minor_r, maj_segs=24, min_segs=12, rot=None):
    mat_r = rot.to_matrix().to_4x4() if rot else Matrix.Identity(4)
    mat_t = Matrix.Translation(Vector(center))
    xf = mat_t @ mat_r
    rings = []
    for i in range(maj_segs):
        theta = 2.0 * math.pi * i / maj_segs
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_segs):
            phi = 2.0 * math.pi * j / min_segs
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            p = xf @ Vector((r * ct, r * st, minor_r * sp))
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for i in range(maj_segs):
        rA = rings[i]
        rB = rings[(i + 1) % maj_segs]
        for j in range(min_segs):
            jn = (j + 1) % min_segs
            bm.faces.new((rA[j], rB[j], rB[jn], rA[jn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def bm_box(bm, center, sx, sy, sz, rot=None, bevel=0.0):
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    mat_s = Matrix.Diagonal((sx, sy, sz, 1.0))
    mat_r = rot.to_matrix().to_4x4() if rot else Matrix.Identity(4)
    mat_t = Matrix.Translation(Vector(center))
    bmesh.ops.transform(bm, matrix=mat_t @ mat_r @ mat_s, verts=verts)
    if bevel > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    return verts


def assign_rigid_weight(obj, arm_obj, bone_name):
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj


def build_outline(source_pairs, outline_mat, arm_obj, col):
    parts = []
    for src, thickness in source_pairs:
        dup = src.copy()
        dup.data = src.data.copy()
        dup.name = f"{src.name}_Hull"
        col.objects.link(dup)
        for m in list(dup.modifiers):
            dup.modifiers.remove(m)
        dup.data.materials.clear()
        dup.data.materials.append(outline_mat)
        mesh = dup.data
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bm.normal_update()
        for v in bm.verts:
            v.co += v.normal * thickness
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()
        bm.to_mesh(mesh)
        bm.free()
        set_smooth(dup)
        parts.append(dup)

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    outline_obj = bpy.context.active_object
    outline_obj.name = "NPC_Outline"
    mod = outline_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    return outline_obj


def build_npc():
    clear_scene()
    char_col = bpy.data.collections.new("NPC_Captive")
    bpy.context.scene.collection.children.link(char_col)

    mat_skin = make_mat("Mat_Skin", (0.94, 0.70, 0.54, 1.0), roughness=0.45)
    mat_blush = make_mat("Mat_Blush", (0.92, 0.45, 0.42, 1.0), roughness=0.55)
    mat_hair = make_mat("Mat_Hair", (0.22, 0.11, 0.06, 1.0), roughness=0.52)
    mat_suit = make_mat("Mat_Suit", (0.93, 0.91, 0.85, 1.0), roughness=0.40)
    mat_vest = make_mat("Mat_Vest", (0.94, 0.44, 0.10, 1.0), roughness=0.35, coat=0.15)
    mat_cyan = make_mat("Mat_Cyan", (0.12, 0.76, 0.92, 1.0), roughness=0.28, coat=0.2)
    mat_cyan_glow = make_mat("Mat_CyanGlow", (0.25, 0.92, 1.0, 1.0), roughness=0.18, emission=(0.2, 0.92, 1.0, 1.0), emission_strength=2.2)
    mat_slate = make_mat("Mat_Slate", (0.15, 0.18, 0.24, 1.0), roughness=0.40, metallic=0.15)
    mat_eye_white = make_mat("Mat_EyeWhite", (0.98, 0.98, 1.0, 1.0), roughness=0.15, coat=0.3)
    mat_eye_dark = make_mat("Mat_EyeDark", (0.04, 0.06, 0.12, 1.0), roughness=0.10, coat=0.4)
    mat_mouth = make_mat("Mat_Mouth", (0.35, 0.12, 0.10, 1.0), roughness=0.4)
    mat_cuffs = make_mat("Mat_EnergyCuffs", (0.95, 0.20, 0.82, 1.0), roughness=0.15, emission=(1.0, 0.18, 0.78, 1.0), emission_strength=3.6)
    mat_outline = make_outline_mat()

    Z_HIP = 0.64
    Z_SPINE = 0.82
    Z_CHEST = 0.98
    Z_NECK = 1.08
    Z_HEAD = 1.30
    Z_SHOULDER = 0.99
    X_SHOULDER = 0.23
    X_HIP = 0.105

    # --- TORSO & HIPS ---
    bm_hips = bmesh.new()
    bm_sphere(bm_hips, (0, 0, Z_HIP), 0.19, 0.155, 0.13, segs=22, rings=14)
    hips_obj = create_mesh("NPC_Hips", bm_hips, mat_suit, char_col)

    bm_belt = bmesh.new()
    bm_torus(bm_belt, (0, 0, Z_HIP + 0.04), 0.175, 0.032, maj_segs=24, min_segs=10)
    bm_box(bm_belt, (0, -0.185, Z_HIP + 0.04), 0.085, 0.04, 0.065, bevel=0.01)
    belt_obj = create_mesh("NPC_Belt", bm_belt, mat_slate, char_col)

    bm_buckle = bmesh.new()
    bm_box(bm_buckle, (0, -0.204, Z_HIP + 0.04), 0.045, 0.015, 0.032, bevel=0.005)
    buckle_obj = create_mesh("NPC_Buckle", bm_buckle, mat_cyan_glow, char_col)

    bm_torso = bmesh.new()
    bm_capsule(bm_torso, (0, 0, Z_HIP + 0.05), (0, 0, Z_CHEST + 0.03), 0.175, 0.195, segs=24, rings=8)
    torso_obj = create_mesh("NPC_Torso", bm_torso, mat_suit, char_col)

    bm_vest = bmesh.new()
    bm_capsule(bm_vest, (0, 0, Z_SPINE - 0.03), (0, 0, Z_CHEST - 0.02), 0.195, 0.212, segs=24, rings=6)
    bm_box(bm_vest, (0, 0.17, Z_SPINE + 0.08), 0.24, 0.11, 0.24, bevel=0.035)
    vest_obj = create_mesh("NPC_Vest", bm_vest, mat_vest, char_col)

    # Prominent cyan space-suit collar ring + chest badge
    bm_collar = bmesh.new()
    bm_torus(bm_collar, (0, 0, Z_NECK - 0.01), 0.155, 0.040, maj_segs=24, min_segs=10)
    bm_box(bm_collar, (-0.08, -0.212, Z_CHEST - 0.04), 0.070, 0.022, 0.046, rot=Euler((0.08, 0, 0.2)), bevel=0.006)
    collar_obj = create_mesh("NPC_Collar", bm_collar, mat_cyan, char_col)

    bm_neck = bmesh.new()
    bm_capsule(bm_neck, (0, 0, Z_NECK - 0.01), (0, 0, Z_HEAD - 0.12), 0.065, 0.068, segs=16, rings=4)
    neck_obj = create_mesh("NPC_Neck", bm_neck, mat_skin, char_col)

    # --- HEAD & FACE ---
    bm_head = bmesh.new()
    bm_sphere(bm_head, (0, 0, Z_HEAD), 0.215, 0.205, 0.225, segs=28, rings=18)
    bm_sphere(bm_head, (-0.21, 0.01, Z_HEAD - 0.01), 0.042, 0.035, 0.055, segs=14, rings=10)
    bm_sphere(bm_head, (0.21, 0.01, Z_HEAD - 0.01), 0.042, 0.035, 0.055, segs=14, rings=10)
    bm_sphere(bm_head, (0, -0.205, Z_HEAD - 0.025), 0.028, 0.032, 0.022, segs=12, rings=8)
    head_obj = create_mesh("NPC_Head", bm_head, mat_skin, char_col)

    bm_blush = bmesh.new()
    bm_sphere(bm_blush, (-0.115, -0.172, Z_HEAD - 0.055), 0.035, 0.012, 0.022, rot=Euler((0, 0, 0.45)))
    bm_sphere(bm_blush, (0.115, -0.172, Z_HEAD - 0.055), 0.035, 0.012, 0.022, rot=Euler((0, 0, -0.45)))
    blush_obj = create_mesh("NPC_Blush", bm_blush, mat_blush, char_col)

    bm_eyew = bmesh.new()
    bm_sphere(bm_eyew, (-0.075, -0.184, Z_HEAD + 0.02), 0.046, 0.024, 0.056, rot=Euler((0, 0, 0.25)))
    bm_sphere(bm_eyew, (0.075, -0.184, Z_HEAD + 0.02), 0.046, 0.024, 0.056, rot=Euler((0, 0, -0.25)))
    bm_sphere(bm_eyew, (-0.062, -0.210, Z_HEAD + 0.038), 0.011, 0.008, 0.011, segs=10, rings=8)
    bm_sphere(bm_eyew, (0.088, -0.210, Z_HEAD + 0.038), 0.011, 0.008, 0.011, segs=10, rings=8)
    eyew_obj = create_mesh("NPC_EyesWhite", bm_eyew, mat_eye_white, char_col)

    bm_eyed = bmesh.new()
    bm_sphere(bm_eyed, (-0.073, -0.197, Z_HEAD + 0.02), 0.028, 0.016, 0.036, rot=Euler((0, 0, 0.22)))
    bm_sphere(bm_eyed, (0.073, -0.197, Z_HEAD + 0.02), 0.028, 0.016, 0.036, rot=Euler((0, 0, -0.22)))
    bm_capsule(bm_eyed, (-0.115, -0.178, Z_HEAD + 0.095), (-0.042, -0.196, Z_HEAD + 0.105), 0.012, 0.011, segs=10, rings=4)
    bm_capsule(bm_eyed, (0.115, -0.178, Z_HEAD + 0.095), (0.042, -0.196, Z_HEAD + 0.105), 0.012, 0.011, segs=10, rings=4)
    eyed_obj = create_mesh("NPC_EyesDark", bm_eyed, mat_eye_dark, char_col)

    bm_mouth = bmesh.new()
    bm_capsule(bm_mouth, (-0.048, -0.188, Z_HEAD - 0.078), (0.0, -0.196, Z_HEAD - 0.092), 0.010, 0.011, segs=10, rings=4)
    bm_capsule(bm_mouth, (0.0, -0.196, Z_HEAD - 0.092), (0.048, -0.188, Z_HEAD - 0.078), 0.011, 0.010, segs=10, rings=4)
    mouth_obj = create_mesh("NPC_Mouth", bm_mouth, mat_mouth, char_col)

    bm_hair = bmesh.new()
    bm_sphere(bm_hair, (0.0, 0.035, Z_HEAD + 0.075), 0.225, 0.215, 0.185, segs=24, rings=14)
    bm_sphere(bm_hair, (-0.15, 0.02, Z_HEAD + 0.09), 0.11, 0.11, 0.10, segs=16, rings=10)
    bm_sphere(bm_hair, (0.15, 0.02, Z_HEAD + 0.09), 0.11, 0.11, 0.10, segs=16, rings=10)
    bm_capsule(bm_hair, (-0.08, -0.11, Z_HEAD + 0.19), (-0.16, -0.17, Z_HEAD + 0.13), 0.062, 0.026, segs=14, rings=5)
    bm_capsule(bm_hair, (0.02, -0.10, Z_HEAD + 0.21), (-0.05, -0.20, Z_HEAD + 0.16), 0.068, 0.028, segs=14, rings=5)
    bm_capsule(bm_hair, (0.10, -0.09, Z_HEAD + 0.20), (0.13, -0.18, Z_HEAD + 0.14), 0.055, 0.024, segs=14, rings=5)
    bm_sphere(bm_hair, (0.0, 0.14, Z_HEAD - 0.02), 0.18, 0.11, 0.15, segs=18, rings=12)
    hair_obj = create_mesh("NPC_Hair", bm_hair, mat_hair, char_col)

    bm_headset = bmesh.new()
    bm_sphere(bm_headset, (0.228, 0.005, Z_HEAD - 0.005), 0.042, 0.062, 0.068, segs=16, rings=10)
    bm_capsule(bm_headset, (0.23, 0.005, Z_HEAD + 0.04), (0.255, 0.02, Z_HEAD + 0.24), 0.011, 0.008, segs=10, rings=4)
    bm_capsule(bm_headset, (0.22, -0.03, Z_HEAD - 0.03), (0.11, -0.205, Z_HEAD - 0.075), 0.009, 0.008, segs=10, rings=4)
    headset_obj = create_mesh("NPC_Headset", bm_headset, mat_slate, char_col)

    bm_ant_glow = bmesh.new()
    bm_sphere(bm_ant_glow, (0.255, 0.02, Z_HEAD + 0.255), 0.024, 0.024, 0.024, segs=12, rings=8)
    bm_torus(bm_ant_glow, (0.252, 0.005, Z_HEAD - 0.005), 0.036, 0.009, maj_segs=16, min_segs=8, rot=Euler((0, math.pi * 0.5, 0)))
    ant_glow_obj = create_mesh("NPC_AntennaGlow", bm_ant_glow, mat_cyan_glow, char_col)

    # --- ARMS (built nearly straight down so local rotations are intuitive!) ---
    # Local bone Y points DOWN (-Z), bone X points RIGHT (+X), bone Z points BACK (+Y).
    # Therefore:
    #   rot X > 0 swings limb FORWARD (toward -Y)!
    #   rot Z > 0 swings right arm OUTWARD/UP (+X/+Z), and left arm INWARD!
    arm_objs = {}
    for side, sgn in [("L", -1.0), ("R", 1.0)]:
        p_sh = Vector((sgn * X_SHOULDER, 0.0, Z_SHOULDER))
        p_el = Vector((sgn * (X_SHOULDER + 0.03), 0.0, Z_SHOULDER - 0.21))
        p_wr = Vector((sgn * (X_SHOULDER + 0.04), -0.01, Z_SHOULDER - 0.41))
        p_ha = Vector((sgn * (X_SHOULDER + 0.045), -0.015, Z_SHOULDER - 0.48))

        bm_ua = bmesh.new()
        bm_sphere(bm_ua, p_sh, 0.075, 0.075, 0.072, segs=16, rings=10)
        bm_capsule(bm_ua, p_sh, p_el, 0.056, 0.048, segs=14, rings=5)
        ua_obj = create_mesh(f"NPC_UpperArm_{side}", bm_ua, mat_suit, char_col)

        bm_la = bmesh.new()
        bm_capsule(bm_la, p_el, p_wr, 0.046, 0.040, segs=14, rings=5)
        la_obj = create_mesh(f"NPC_LowerArm_{side}", bm_la, mat_suit, char_col)

        bm_ha = bmesh.new()
        bm_sphere(bm_ha, p_ha, 0.050, 0.046, 0.056, segs=14, rings=10)
        ha_obj = create_mesh(f"NPC_Hand_{side}", bm_ha, mat_slate, char_col)

        arm_objs[side] = (ua_obj, la_obj, ha_obj, p_sh, p_el, p_wr, p_ha)

    # --- LEGS & BOOTS ---
    leg_objs = {}
    for side, sgn in [("L", -1.0), ("R", 1.0)]:
        p_hi = Vector((sgn * X_HIP, 0.0, Z_HIP - 0.02))
        p_kn = Vector((sgn * (X_HIP + 0.005), 0.0, 0.34))
        p_an = Vector((sgn * (X_HIP + 0.005), 0.005, 0.11))
        p_fo = Vector((sgn * (X_HIP + 0.005), -0.055, 0.055))

        bm_th = bmesh.new()
        bm_capsule(bm_th, p_hi, p_kn, 0.078, 0.064, segs=16, rings=5)
        th_obj = create_mesh(f"NPC_Thigh_{side}", bm_th, mat_suit, char_col)

        bm_sh = bmesh.new()
        bm_capsule(bm_sh, p_kn, p_an, 0.060, 0.052, segs=16, rings=5)
        sh_obj = create_mesh(f"NPC_Shin_{side}", bm_sh, mat_suit, char_col)

        bm_fo = bmesh.new()
        bm_sphere(bm_fo, p_fo, 0.068, 0.105, 0.058, segs=16, rings=10)
        bm_capsule(bm_fo, (p_an.x, p_an.y, p_an.z + 0.04), (p_an.x, p_an.y, p_an.z - 0.03), 0.062, 0.064, segs=14, rings=4)
        fo_obj = create_mesh(f"NPC_Foot_{side}", bm_fo, mat_slate, char_col)

        leg_objs[side] = (th_obj, sh_obj, fo_obj, p_hi, p_kn, p_an, p_fo)

    # --- ENERGY CUFFS (positioned right where bound wrists meet in front of chest/waist) ---
    CUFF_CENTER = Vector((0.0, -0.32, 0.78))
    bm_cuffs = bmesh.new()
    bm_torus(bm_cuffs, (CUFF_CENTER.x - 0.068, CUFF_CENTER.y, CUFF_CENTER.z), 0.056, 0.017, maj_segs=20, min_segs=10, rot=Euler((math.pi * 0.45, 0.25, 0)))
    bm_torus(bm_cuffs, (CUFF_CENTER.x + 0.068, CUFF_CENTER.y, CUFF_CENTER.z), 0.056, 0.017, maj_segs=20, min_segs=10, rot=Euler((math.pi * 0.45, -0.25, 0)))
    bm_capsule(bm_cuffs, (CUFF_CENTER.x - 0.055, CUFF_CENTER.y, CUFF_CENTER.z), (CUFF_CENTER.x + 0.055, CUFF_CENTER.y, CUFF_CENTER.z), 0.014, 0.014, segs=12, rings=4)
    cuffs_obj = create_mesh("Energy_Cuffs", bm_cuffs, mat_cuffs, char_col)

    # --- ARMATURE ---
    arm_data = bpy.data.armatures.new("NPC_Rig")
    arm_obj = bpy.data.objects.new("NPC_Rig", arm_data)
    char_col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, roll=0.0):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = roll
        if parent is not None:
            b.parent = parent
        return b

    b_root = add_bone("root", (0, 0, 0), (0, 0, 0.2))
    b_hips = add_bone("hips", (0, 0, Z_HIP), (0, 0, Z_SPINE), b_root)
    b_spine = add_bone("spine", (0, 0, Z_SPINE), (0, 0, Z_NECK), b_hips)
    b_head = add_bone("head", (0, 0, Z_NECK), (0, 0, Z_HEAD + 0.22), b_spine)
    b_cuffs = add_bone("cuffs", CUFF_CENTER, CUFF_CENTER + Vector((0, 0, 0.12)), b_spine)

    for side in ["L", "R"]:
        _, _, _, p_sh, p_el, p_wr, p_ha = arm_objs[side]
        b_ua = add_bone(f"upper_arm.{side}", p_sh, p_el, b_spine)
        b_la = add_bone(f"lower_arm.{side}", p_el, p_wr, b_ua)
        add_bone(f"hand.{side}", p_wr, p_ha, b_la)

        _, _, _, p_hi, p_kn, p_an, p_fo = leg_objs[side]
        b_th = add_bone(f"thigh.{side}", p_hi, p_kn, b_hips)
        b_sh = add_bone(f"shin.{side}", p_kn, p_an, b_th)
        add_bone(f"foot.{side}", p_an, p_fo, b_sh)

    bpy.ops.object.mode_set(mode="OBJECT")

    assign_rigid_weight(hips_obj, arm_obj, "hips")
    assign_rigid_weight(belt_obj, arm_obj, "hips")
    assign_rigid_weight(buckle_obj, arm_obj, "hips")
    assign_rigid_weight(torso_obj, arm_obj, "spine")
    assign_rigid_weight(vest_obj, arm_obj, "spine")
    assign_rigid_weight(collar_obj, arm_obj, "spine")
    assign_rigid_weight(neck_obj, arm_obj, "spine")
    for o in [head_obj, blush_obj, eyew_obj, eyed_obj, mouth_obj, hair_obj, headset_obj, ant_glow_obj]:
        assign_rigid_weight(o, arm_obj, "head")
    assign_rigid_weight(cuffs_obj, arm_obj, "cuffs")

    for side in ["L", "R"]:
        ua_obj, la_obj, ha_obj = arm_objs[side][:3]
        assign_rigid_weight(ua_obj, arm_obj, f"upper_arm.{side}")
        assign_rigid_weight(la_obj, arm_obj, f"lower_arm.{side}")
        assign_rigid_weight(ha_obj, arm_obj, f"hand.{side}")
        th_obj, sh_obj, fo_obj = leg_objs[side][:3]
        assign_rigid_weight(th_obj, arm_obj, f"thigh.{side}")
        assign_rigid_weight(sh_obj, arm_obj, f"shin.{side}")
        assign_rigid_weight(fo_obj, arm_obj, f"foot.{side}")

    outline_sources = [
        (head_obj, 0.011),
        (hair_obj, 0.010),
        (vest_obj, 0.010),
        (hips_obj, 0.009),
        (collar_obj, 0.008),
    ]
    for side in ["L", "R"]:
        ua, la, ha = arm_objs[side][:3]
        th, sh, fo = leg_objs[side][:3]
        outline_sources.extend([
            (ua, 0.0075), (la, 0.007), (ha, 0.007),
            (th, 0.008), (sh, 0.0075), (fo, 0.008),
        ])
    build_outline(outline_sources, mat_outline, arm_obj, char_col)

    # --- ANIMATIONS ---
    # Helper: set bone rotation using WORLD-space Euler angles converted to bone-local!
    # That guarantees +X = pitch forward/back, +Y = roll, +Z = yaw cleanly without axis confusion!
    bpy.context.scene.render.fps = 30
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    def reset_pose():
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    def key_all(frame):
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="location", frame=frame)
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            pb.keyframe_insert(data_path="scale", frame=frame)

    def set_world_rot(name, deg_xyz, loc=(0, 0, 0), scale=(1, 1, 1)):
        """Apply rotation expressed in armature space (X=pitch, Y=roll, Z=yaw) to bone."""
        pb = arm_obj.pose.bones[name]
        R_rest = pb.bone.matrix_local.to_3x3()
        R_world = Euler(tuple(math.radians(a) for a in deg_xyz), "XYZ").to_matrix()
        R_local = R_rest.inverted() @ R_world @ R_rest
        pb.rotation_euler = R_local.to_euler("XYZ")
        # Convert world location delta into bone local space
        pb.location = R_rest.inverted() @ Vector(loc)
        pb.scale = Vector(scale)

    def build_clip(name, frame_end, fn):
        act = bpy.data.actions.new(name=name)
        arm_obj.animation_data.action = act
        reset_pose()
        fn(frame_end)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.action_frame_start = 1
        strip.action_frame_end = frame_end
        strip.frame_start = 1
        arm_obj.animation_data.action = None

    # Armature-space rotations (character faces -Y, +X is character's right, +Z is up):
    #   +X rot: pitches top toward -Y (forward lean) OR swings downward-pointing limb BACKWARD (+Y)!
    #   -X rot: swings downward-pointing limb FORWARD (-Y)!
    #   +Y rot: swings downward-pointing limb toward +X (right); -Y rot swings toward -X (left)!
    # Let's verify: Vector(0, 0, -1) rotated by -X(90) -> Vector(0, -1, 0) (FORWARD!). YES!
    # Vector(0, 0, -1) rotated by +Y(90) -> Vector(-1, 0, 0) (LEFT!).
    # Vector(0, 0, -1) rotated by -Y(90) -> Vector(+1, 0, 0) (RIGHT!).

    # 1. Captive_Idle (60 frames = 2.0s looping)
    def anim_captive_idle(end_f):
        for f in [1, 16, 31, 46, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 2.0 * math.pi)
            s2 = math.sin(t * 4.0 * math.pi)
            reset_pose()
            # Kneeling: hips down ~0.27m
            set_world_rot("hips", (6 + 2 * s, 0, 0), loc=(0, 0.02, -0.27 + 0.008 * s2))
            set_world_rot("thigh.L", (-55, 0, 0))
            set_world_rot("shin.L", (125, 0, 0))
            set_world_rot("foot.L", (-30, 0, 0))
            set_world_rot("thigh.R", (-55, 0, 0))
            set_world_rot("shin.R", (125, 0, 0))
            set_world_rot("foot.R", (-30, 0, 0))
            # Slightly hunched forward, glancing side to side worriedly
            set_world_rot("spine", (8 + 2.5 * s2, 0, 3 * s))
            set_world_rot("head", (-10 + 3 * s2, 0, 18 * s))
            # Arms angled forward (-X) and inward toward center cuffs!
            # Left arm is at -X, so -Y swings it toward +X (inward)!
            # Right arm is at +X, so +Y swings it toward -X (inward)!
            tug = 4 * s2
            set_world_rot("upper_arm.L", (-38 - tug, -16, 0))
            set_world_rot("lower_arm.L", (-52 - tug, -28, 0))
            set_world_rot("upper_arm.R", (-38 - tug, 16, 0))
            set_world_rot("lower_arm.R", (-52 - tug, 28, 0))
            c_s = 1.0 + 0.06 * s2
            set_world_rot("cuffs", (0, 0, 0), loc=(0, 0.0, -0.01 + 0.01 * s2), scale=(c_s, c_s, c_s))
            key_all(f)

    # 2. Freed (36 frames = 1.2s one-shot)
    def anim_freed(end_f):
        # Frame 1: kneeling bound
        reset_pose()
        set_world_rot("hips", (6, 0, 0), loc=(0, 0.02, -0.27))
        set_world_rot("thigh.L", (-55, 0, 0))
        set_world_rot("shin.L", (125, 0, 0))
        set_world_rot("thigh.R", (-55, 0, 0))
        set_world_rot("shin.R", (125, 0, 0))
        set_world_rot("spine", (8, 0, 0))
        set_world_rot("head", (-10, 0, 0))
        set_world_rot("upper_arm.L", (-38, -16, 0))
        set_world_rot("lower_arm.L", (-52, -28, 0))
        set_world_rot("upper_arm.R", (-38, 16, 0))
        set_world_rot("lower_arm.R", (-52, 28, 0))
        set_world_rot("cuffs", (0, 0, 0), scale=(1, 1, 1))
        key_all(1)

        # Frame 9: cuffs burst & arms fling outward!
        reset_pose()
        set_world_rot("hips", (2, 0, 0), loc=(0, 0.0, -0.22))
        set_world_rot("thigh.L", (-42, 0, 0))
        set_world_rot("shin.L", (95, 0, 0))
        set_world_rot("thigh.R", (-42, 0, 0))
        set_world_rot("shin.R", (95, 0, 0))
        set_world_rot("spine", (-6, 0, 0))
        set_world_rot("head", (-12, 0, 0))
        set_world_rot("upper_arm.L", (-20, 48, 0))
        set_world_rot("lower_arm.L", (-25, 20, 0))
        set_world_rot("upper_arm.R", (-20, -48, 0))
        set_world_rot("lower_arm.R", (-25, -20, 0))
        set_world_rot("cuffs", (0, 0, 0), scale=(1.5, 1.5, 1.5))
        key_all(9)

        # Frame 15: cuffs gone, standing up
        reset_pose()
        set_world_rot("hips", (6, 0, 0), loc=(0, 0, -0.09))
        set_world_rot("thigh.L", (-20, 0, 0))
        set_world_rot("shin.L", (38, 0, 0))
        set_world_rot("thigh.R", (-20, 0, 0))
        set_world_rot("shin.R", (38, 0, 0))
        set_world_rot("upper_arm.L", (-18, 12, 0))
        set_world_rot("lower_arm.L", (-32, 0, 0))
        set_world_rot("upper_arm.R", (-18, -12, 0))
        set_world_rot("lower_arm.R", (-32, 0, 0))
        set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
        key_all(15)

        # Frame 25: relieved stretch & wrist shake
        reset_pose()
        set_world_rot("hips", (0, 0, 0), loc=(0, 0, 0.015))
        set_world_rot("spine", (-4, 0, 0))
        set_world_rot("head", (-5, 0, 8))
        set_world_rot("upper_arm.L", (-28, 18, 0))
        set_world_rot("lower_arm.L", (-52, -10, 0))
        set_world_rot("upper_arm.R", (-28, -18, 0))
        set_world_rot("lower_arm.R", (-52, 10, 0))
        set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
        key_all(25)

        # Frame 36: standing idle
        reset_pose()
        set_world_rot("upper_arm.L", (-6, 10, 0))
        set_world_rot("lower_arm.L", (-16, 0, 0))
        set_world_rot("upper_arm.R", (-6, -10, 0))
        set_world_rot("lower_arm.R", (-16, 0, 0))
        set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
        key_all(end_f)

    # 3. Idle (60 frames = 2.0s looping)
    def anim_idle(end_f):
        for f in [1, 16, 31, 46, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 2.0 * math.pi)
            c = math.cos(t * 2.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (0, 1.5 * s, 0), loc=(0.008 * s, 0, 0.010 * c))
            set_world_rot("spine", (1.5 * c, -1.5 * s, 2 * s))
            set_world_rot("head", (-2 * c, 0, 5 * s))
            set_world_rot("upper_arm.L", (-6 - 3 * s, 10, 0))
            set_world_rot("lower_arm.L", (-16 - 4 * c, 0, 0))
            set_world_rot("upper_arm.R", (-6 + 3 * s, -10, 0))
            set_world_rot("lower_arm.R", (-16 + 4 * c, 0, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 4. Talk (48 frames = 1.6s looping)
    def anim_talk(end_f):
        for f in [1, 13, 25, 37, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 2.0 * math.pi)
            s2 = math.sin(t * 4.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (0, 2 * s, 0), loc=(0.01 * s, 0, 0.012 * abs(s)))
            set_world_rot("spine", (4 + 3 * s2, 0, 5 * s))
            set_world_rot("head", (5 * s2, 3 * s, -6 * s))
            set_world_rot("upper_arm.L", (-32 - 16 * s, 14 + 8 * s, 0))
            set_world_rot("lower_arm.L", (-54 - 16 * s2, -8, 0))
            set_world_rot("upper_arm.R", (-30 + 16 * s, -14 + 8 * s, 0))
            set_world_rot("lower_arm.R", (-50 + 16 * s2, 8, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 5. Wave (48 frames = 1.6s looping): Right arm raised high waving!
    # Right arm is at +X: -Y rot lifts it out to +X and UP toward +Z (-138 deg raises hand high!)
    def anim_wave(end_f):
        for f in [1, 10, 19, 28, 37, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 4.0 * math.pi)
            s1 = math.sin(t * 2.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (0, 2 * s1, 0), loc=(0.012 * s1, 0, 0.015 * abs(s1)))
            set_world_rot("spine", (-3, 3 * s1, -4))
            set_world_rot("head", (-5, -5, 6 * s1))
            # Right arm raised high & waving side to side
            set_world_rot("upper_arm.R", (-18, -135 + 10 * s, 0))
            set_world_rot("lower_arm.R", (-12, -22 + 24 * s, 0))
            set_world_rot("hand.R", (0, 16 * s, 0))
            # Left arm relaxed
            set_world_rot("upper_arm.L", (-10, 16, 0))
            set_world_rot("lower_arm.L", (-26, -6, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 6. Nervous (54 frames = 1.8s looping)
    def anim_nervous(end_f):
        for f in [1, 14, 28, 41, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 2.0 * math.pi)
            s2 = math.sin(t * 4.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (3, 0, 0), loc=(0.015 * s, 0, -0.02))
            set_world_rot("spine", (8, 0, -4 * s))
            set_world_rot("head", (2, 0, 22 * s))
            set_world_rot("upper_arm.L", (-32, -10, 0))
            set_world_rot("lower_arm.L", (-56 - 6 * s2, -22, 0))
            set_world_rot("upper_arm.R", (-34, 10, 0))
            set_world_rot("lower_arm.R", (-52 + 6 * s2, 22, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    build_clip("Captive_Idle", 60, anim_captive_idle)
    build_clip("Freed", 36, anim_freed)
    build_clip("Idle", 60, anim_idle)
    build_clip("Talk", 48, anim_talk)
    build_clip("Wave", 48, anim_wave)
    build_clip("Nervous", 54, anim_nervous)

    reset_pose()

    bpy.ops.object.select_all(action="DESELECT")
    for obj in char_col.objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_force_sampling=True,
        export_frame_step=1,
        export_apply=False,
        export_skins=True,
        export_def_bones=False,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
    )
    print(f"Exported {OUT_GLB}")

    # --- STUDIO RENDERS ---
    studio_col = bpy.data.collections.new("Studio")
    bpy.context.scene.collection.children.link(studio_col)

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 24
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.045, 0.032, 0.10, 1.0)
        bg.inputs[1].default_value = 1.15

    def add_light(name, loc, energy, size, color=(1, 1, 1), target=(0, 0, 0.9)):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        studio_col.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(target) - lo.location).to_track_quat("-Z", "Y").to_euler()
        return lo

    add_light("Key", (-2.2, -2.6, 2.8), 180, 2.2, (1.0, 0.97, 0.92), (0, 0, 0.9))
    add_light("Fill", (2.4, -1.8, 1.6), 75, 2.8, (0.72, 0.85, 1.0), (0, 0, 0.9))
    add_light("Rim", (0.4, 2.4, 2.2), 140, 1.8, (0.55, 0.88, 1.0), (0, 0, 1.1))

    cam_data = bpy.data.cameras.new("Cam")
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    studio_col.objects.link(cam_obj)
    scene.camera = cam_obj

    def render_shot(loc, target, out_path, res_x, res_y, lens=55.0):
        cam_data.lens = lens
        cam_obj.location = Vector(loc)
        cam_obj.rotation_euler = (Vector(target) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.resolution_x = res_x
        scene.render.resolution_y = res_y
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"Rendered {out_path}")

    # 1) Standing full-body 3/4 preview (Wave pose!)
    arm_obj.animation_data.action = bpy.data.actions["Wave"]
    scene.frame_set(12)
    render_shot((-1.45, -2.85, 1.12), (0.0, 0.0, 0.84), OUT_PREVIEW, 768, 768, lens=56.0)

    # 2) Portrait bust shot (clean framing including hair tuft, antenna, cyan collar!)
    arm_obj.animation_data.action = bpy.data.actions["Idle"]
    scene.frame_set(1)
    render_shot((-0.36, -1.62, 1.36), (0.0, 0.0, 1.26), OUT_PORTRAIT, 256, 256, lens=72.0)

    # 3) Captive kneeling preview (Captive_Idle with wrists inside glowing cuffs)
    arm_obj.animation_data.action = bpy.data.actions["Captive_Idle"]
    scene.frame_set(16)
    render_shot((-1.35, -2.55, 0.98), (0.0, 0.0, 0.62), OUT_BOUND_PREVIEW, 640, 640, lens=56.0)

    print("NPC BUILD COMPLETE")


if __name__ == "__main__":
    build_npc()
