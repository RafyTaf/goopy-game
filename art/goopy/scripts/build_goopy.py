#!/usr/bin/env python3
"""
Build, rig, export (.blend + .glb), and render Goopy in headless Blender 4.2+.
Matched 1:1 to /workspace/goopy-game/art/goopy/reference.jpg in silhouette, proportions,
colors, and bold ink line art while keeping crisp stylized 3D form.

Coordinate convention:
- Blender scene: Z-up, character faces -Y, +X is character's left, -X is character's right.
- Standing height: ~1.00 m (feet rest cleanly at Z = 0.0).
- glTF 2.0 export (+Y Up enabled): character faces +Z, +Y is up, +X is character's left.
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

BASE_DIR = "/workspace/goopy-game/art/goopy"
TEX_DIR = os.path.join(BASE_DIR, "textures")
RENDER_DIR = os.path.join(BASE_DIR, "renders")
os.makedirs(RENDER_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_principled_mat(
    name,
    color=(0.8, 0.1, 0.1, 1.0),
    roughness=0.35,
    metallic=0.0,
    coat_weight=0.0,
    coat_roughness=0.15,
    subsurface_weight=0.0,
    subsurface_scale=0.015,
    specular_ior=0.5,
    image_path=None,
):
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
    bsdf.inputs["Specular IOR Level"].default_value = specular_ior
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Subsurface Weight" in bsdf.inputs and subsurface_weight > 0:
        bsdf.inputs["Subsurface Weight"].default_value = subsurface_weight
        bsdf.inputs["Subsurface Scale"].default_value = subsurface_scale

    if image_path and os.path.exists(image_path):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-250, 0)
        img = bpy.data.images.load(image_path)
        img.pack()
        tex.image = img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_outline_mat():
    """Backface-culled matte ink outline material (works in Cycles, Eevee, and glTF/Three.js)."""
    mat = bpy.data.materials.new(name="Mat_Goopy_Outline")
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
    ink.inputs["Base Color"].default_value = (0.002, 0.002, 0.003, 1.0)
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


def create_mesh_obj(name, bm, mat=None, collection=None):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    if collection is not None:
        collection.objects.link(obj)
    else:
        bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    set_smooth(obj)
    return obj


# -----------------------------------------------------------------------------
# 1:1 Reference-Matched Geometry Builders
# -----------------------------------------------------------------------------

def build_body(mat, col):
    """Near-perfect red sphere matching reference: center Z=0.514, r=0.357 (z=0.158..0.870)."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=1.0)
    for v in bm.verts:
        v.co.x *= 0.358
        v.co.y *= 0.346
        v.co.z = v.co.z * 0.356 + 0.514
    return create_mesh_obj("Goopy_Body", bm, mat, col)


def build_hat_dome(mat, col):
    """
    Seamless hemispherical bowler dome matched to reference:
    z = 0.716..1.000 (h = 0.284), half_w = 0.366.
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    segs = 40
    rings = 16
    rx, ry = 0.366, 0.352
    z_base = 0.716
    h = 0.284

    grid = []
    for r in range(rings):
        t = r / rings
        phi = t * (math.pi * 0.5)
        rad_scale = math.cos(phi) ** 0.90
        z = z_base + h * math.sin(phi)
        row = []
        for i in range(segs):
            u = i / segs
            theta = (u - 0.5) * 2.0 * math.pi
            x = rx * rad_scale * math.sin(theta)
            y = -ry * rad_scale * math.cos(theta)
            row.append(bm.verts.new((x, y, z)))
        grid.append((row, t))

    apex = bm.verts.new((0.0, 0.0, z_base + h))

    for r in range(rings - 1):
        row0, t0 = grid[r]
        row1, t1 = grid[r + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            u0 = i / segs
            u1 = (i + 1) / segs
            f = bm.faces.new((row0[i], row0[ni], row1[ni], row1[i]))
            for loop, uv in zip(f.loops, [(u0, t0), (u1, t0), (u1, t1), (u0, t1)]):
                loop[uv_layer].uv = uv

    top_row, t_last = grid[-1]
    for i in range(segs):
        ni = (i + 1) % segs
        u0 = i / segs
        u1 = (i + 1) / segs
        f = bm.faces.new((top_row[i], top_row[ni], apex))
        for loop, uv in zip(f.loops, [(u0, t_last), (u1, t_last), ((u0 + u1) * 0.5, 1.0)]):
            loop[uv_layer].uv = uv

    bot_row, _ = grid[0]
    bottom_center = bm.verts.new((0.0, 0.0, z_base))
    for i in range(segs):
        ni = (i + 1) % segs
        f = bm.faces.new((bot_row[ni], bot_row[i], bottom_center))
        for loop in f.loops:
            loop[uv_layer].uv = (0.05, 0.05)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return create_mesh_obj("Goopy_Hat_Dome", bm, mat, col)


def build_hat_brim(mat, col):
    """Very thin, wide, flat dark brim extending well past the dome (half_w = 0.458 at z = 0.716)."""
    bm = bmesh.new()
    segs = 44
    rx, ry = 0.458, 0.435
    z_mid = 0.716
    half_t = 0.0052

    profile = [
        (0.0, -half_t),
        (0.96, -half_t),
        (1.00, 0.0),
        (0.96, half_t),
        (0.0, half_t),
    ]
    rings = []
    for scale, dz in profile:
        if scale == 0.0:
            rings.append([bm.verts.new((0.0, 0.0, z_mid + dz))])
        else:
            ring = []
            for i in range(segs):
                a = (i / segs) * 2.0 * math.pi
                ring.append(bm.verts.new((rx * scale * math.cos(a), ry * scale * math.sin(a), z_mid + dz)))
            rings.append(ring)

    c_bot = rings[0][0]
    for i in range(segs):
        bm.faces.new((rings[1][(i + 1) % segs], rings[1][i], c_bot))
    for r_idx in (1, 2):
        r0, r1 = rings[r_idx], rings[r_idx + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    c_top = rings[4][0]
    for i in range(segs):
        bm.faces.new((rings[3][i], rings[3][(i + 1) % segs], c_top))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return create_mesh_obj("Goopy_Hat_Brim", bm, mat, col)


def build_hat_button(mat, col):
    """Glossy dark navy knob sitting at front center of brim overlapping top of red body."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=1.0)
    for v in bm.verts:
        v.co.x *= 0.080
        v.co.y = v.co.y * 0.048 - 0.436
        v.co.z = v.co.z * 0.070 + 0.712
    return create_mesh_obj("Goopy_Hat_Button", bm, mat, col)


BODY_RX = 0.358
BODY_RY = 0.346
BODY_RZ = 0.356
BODY_CZ = 0.514


def project_to_body_front(x, z, offset=0.0):
    """Project (x, z) onto the front (-Y) surface of Goopy's body ellipsoid + outward normal offset."""
    nx_term = (x / BODY_RX) ** 2
    nz_term = ((z - BODY_CZ) / BODY_RZ) ** 2
    rem = max(0.015, 1.0 - nx_term - nz_term)
    y = -BODY_RY * math.sqrt(rem)
    n = Vector((x / (BODY_RX * BODY_RX), y / (BODY_RY * BODY_RY), (z - BODY_CZ) / (BODY_RZ * BODY_RZ))).normalized()
    return Vector((x, y, z)) + n * offset, n


def build_eyes_and_lids(eye_mat, lid_mat, line_mat, col):
    """
    Flush, decal-like cartoon eyes conformed directly onto Goopy's red ball surface
    (zero bulgy protruding spheres!). Matches reference.jpg 1:1 from front, 3/4, and side:
    - Big flat off-white eyes with solid red half-circle pupils at the bottom
    - Darker-red flat conformed eyelids covering top ~52% with crisp curved black lid line
    - Crisp flat black circular eye borders
    - Eyelid bone pivots at body sphere center (0, 0, BODY_CZ) so blinks glide flush along the sphere!
    """
    eye_specs = [
        ("L", +0.126, 0.480),
        ("R", -0.126, 0.480),
    ]
    eye_r = 0.117

    bm_eyes = bmesh.new()
    uv_layer = bm_eyes.loops.layers.uv.new("UVMap")
    bm_rims = bmesh.new()

    lid_objs = {}
    eye_centers = {}

    for side, cx, cz in eye_specs:
        # Pivot at body sphere center so rotating eyelid.L/R glides flush over the ball!
        eye_centers[side] = Vector((0.0, 0.0, BODY_CZ))

        # 1. Conformed circular sclera disc (polar grid projected onto body ellipsoid + 0.0020m)
        rings = 8
        segs = 36
        center_p, _ = project_to_body_front(cx, cz, offset=0.0020)
        c_vert = bm_eyes.verts.new(center_p)
        ring_grid = []
        for ri in range(1, rings + 1):
            frac = ri / rings
            r_cur = eye_r * frac
            row = []
            for si in range(segs):
                a = (si / segs) * 2.0 * math.pi
                px = cx + r_cur * math.cos(a)
                pz = cz + r_cur * math.sin(a)
                pt, _ = project_to_body_front(px, pz, offset=0.0020)
                row.append((bm_eyes.verts.new(pt), px, pz))
            ring_grid.append(row)

        def set_eye_uv(face, coords):
            for loop, (px, pz) in zip(face.loops, coords):
                u = 0.5 + (px - cx) / (2.0 * eye_r * 0.96)
                v = 0.5 + (pz - cz) / (2.0 * eye_r * 0.96)
                loop[uv_layer].uv = (max(0.01, min(0.99, u)), max(0.01, min(0.99, v)))

        # Center fan
        r0 = ring_grid[0]
        for si in range(segs):
            nsi = (si + 1) % segs
            f = bm_eyes.faces.new((c_vert, r0[si][0], r0[nsi][0]))
            set_eye_uv(f, [(cx, cz), (r0[si][1], r0[si][2]), (r0[nsi][1], r0[nsi][2])])

        # Concentric quads
        for ri in range(rings - 1):
            row_a = ring_grid[ri]
            row_b = ring_grid[ri + 1]
            for si in range(segs):
                nsi = (si + 1) % segs
                f = bm_eyes.faces.new((row_a[si][0], row_b[si][0], row_b[nsi][0], row_a[nsi][0]))
                set_eye_uv(f, [
                    (row_a[si][1], row_a[si][2]),
                    (row_b[si][1], row_b[si][2]),
                    (row_b[nsi][1], row_b[nsi][2]),
                    (row_a[nsi][1], row_a[nsi][2]),
                ])

        # 2. Crisp flat black circular eye border ribbon conformed to surface (+0.0068m)
        rim_in = eye_r - 0.0040
        rim_out = eye_r + 0.0060
        rim_segs = 44
        in_ring = []
        out_ring = []
        for si in range(rim_segs):
            a = (si / rim_segs) * 2.0 * math.pi
            pi, _ = project_to_body_front(cx + rim_in * math.cos(a), cz + rim_in * math.sin(a), offset=0.0068)
            po, _ = project_to_body_front(cx + rim_out * math.cos(a), cz + rim_out * math.sin(a), offset=0.0068)
            in_ring.append(bm_rims.verts.new(pi))
            out_ring.append(bm_rims.verts.new(po))
        for si in range(rim_segs):
            nsi = (si + 1) % rim_segs
            bm_rims.faces.new((in_ring[si], out_ring[si], out_ring[nsi], in_ring[nsi]))

        # 3. Flush conformed sleepy eyelid patch covering top ~50% with gentle upward curve + black lid line
        bm_lid = bmesh.new()
        nx_steps = 28
        nz_steps = 10
        lid_grid = []
        lid_r = eye_r + 0.0012

        def lid_bottom_z(dx_norm):
            # Gentle upward arch in the middle of the eye, matching reference.jpg sleepy lid curve!
            return cz + 0.010 + 0.020 * (1.0 - dx_norm * dx_norm)

        for ix in range(nx_steps + 1):
            t_x = -1.0 + 2.0 * (ix / nx_steps)
            dx = t_x * lid_r * 0.995
            z_top = cz + math.sqrt(max(1e-6, lid_r * lid_r - dx * dx))
            z_bot = min(z_top - 0.002, lid_bottom_z(t_x))
            col_verts = []
            for iz in range(nz_steps + 1):
                f_z = iz / nz_steps
                pz = z_bot + (z_top - z_bot) * f_z
                pt, _ = project_to_body_front(cx + dx, pz, offset=0.0046)
                col_verts.append(bm_lid.verts.new(pt))
            lid_grid.append(col_verts)

        for ix in range(nx_steps):
            for iz in range(nz_steps):
                f = bm_lid.faces.new((
                    lid_grid[ix][iz],
                    lid_grid[ix + 1][iz],
                    lid_grid[ix + 1][iz + 1],
                    lid_grid[ix][iz + 1],
                ))
                f.material_index = 0

        # Bold black curved lid edge ribbon along bottom edge of eyelid (+0.0074m)
        crease_top = []
        crease_bot = []
        for ix in range(nx_steps + 1):
            t_x = -1.0 + 2.0 * (ix / nx_steps)
            dx = t_x * lid_r * 0.995
            z_top = cz + math.sqrt(max(1e-6, lid_r * lid_r - dx * dx))
            z_bot = min(z_top - 0.002, lid_bottom_z(t_x))
            pt_t, _ = project_to_body_front(cx + dx, z_bot + 0.0055, offset=0.0074)
            pt_b, _ = project_to_body_front(cx + dx, z_bot - 0.0055, offset=0.0074)
            crease_top.append(bm_lid.verts.new(pt_t))
            crease_bot.append(bm_lid.verts.new(pt_b))

        for ix in range(nx_steps):
            f = bm_lid.faces.new((
                crease_bot[ix],
                crease_bot[ix + 1],
                crease_top[ix + 1],
                crease_top[ix],
            ))
            f.material_index = 1

        bmesh.ops.recalc_face_normals(bm_lid, faces=bm_lid.faces)
        lid_obj = create_mesh_obj(f"Goopy_Eyelid_{side}", bm_lid, lid_mat, col)
        lid_obj.data.materials.append(line_mat)
        lid_objs[side] = lid_obj

    bmesh.ops.recalc_face_normals(bm_eyes, faces=bm_eyes.faces)
    eyes_obj = create_mesh_obj("Goopy_Eyes", bm_eyes, eye_mat, col)

    bmesh.ops.recalc_face_normals(bm_rims, faces=bm_rims.faces)
    rims_obj = create_mesh_obj("Goopy_Eye_Rims", bm_rims, line_mat, col)

    return eyes_obj, rims_obj, lid_objs, eye_centers


def add_tube_along_points(bm, points, radii, segs=12, cap_ends=True):
    rings = []
    n = len(points)
    prev_t = None
    prev_n = None
    for i, (pt, rad) in enumerate(zip(points, radii)):
        if i == 0:
            tangent = (points[1] - points[0]).normalized()
        elif i == n - 1:
            tangent = (points[-1] - points[-2]).normalized()
        else:
            t_in = (points[i] - points[i - 1]).normalized()
            t_out = (points[i + 1] - points[i]).normalized()
            tangent = t_in + t_out
            tangent = tangent.normalized() if tangent.length > 1e-5 else t_in

        if prev_n is None:
            ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.9 else Vector((1, 0, 0))
            norm = tangent.cross(ref).normalized()
        else:
            q = prev_t.rotation_difference(tangent)
            norm = (q @ prev_n).normalized()
        binorm = tangent.cross(norm).normalized()
        prev_t, prev_n = tangent, norm

        ring = []
        for j in range(segs):
            a = (j / segs) * 2.0 * math.pi
            pos = pt + (norm * math.cos(a) + binorm * math.sin(a)) * rad
            ring.append(bm.verts.new(pos))
        rings.append((ring, tangent, pt, rad))

    for i in range(n - 1):
        r0, r1 = rings[i][0], rings[i + 1][0]
        for j in range(segs):
            nj = (j + 1) % segs
            bm.faces.new((r0[j], r0[nj], r1[nj], r1[j]))

    if cap_ends:
        r_start, t_start, p_start, rad_start = rings[0]
        tip_s = bm.verts.new(p_start - t_start * (rad_start * 0.85))
        for j in range(segs):
            nj = (j + 1) % segs
            bm.faces.new((r_start[nj], r_start[j], tip_s))

        r_end, t_end, p_end, rad_end = rings[-1]
        tip_e = bm.verts.new(p_end + t_end * (rad_end * 0.85))
        for j in range(segs):
            nj = (j + 1) % segs
            bm.faces.new((r_end[j], r_end[nj], tip_e))


def build_face_details(line_mat, col):
    """Flush, crisp cartoon nose tick & chill smirk conformed directly onto the red ball surface."""
    bm = bmesh.new()

    def add_conformed_stroke(xz_pts, half_widths, offset=0.0036):
        left_v = []
        right_v = []
        pts3 = []
        norms = []
        for x, z in xz_pts:
            p, n = project_to_body_front(x, z, offset=offset)
            pts3.append(p)
            norms.append(n)
        for i, (p, n, hw) in enumerate(zip(pts3, norms, half_widths)):
            if i == 0:
                t = (pts3[1] - p).normalized()
            elif i == len(pts3) - 1:
                t = (p - pts3[i - 1]).normalized()
            else:
                t = (pts3[i + 1] - pts3[i - 1]).normalized()
            side = t.cross(n).normalized()
            left_v.append(bm.verts.new(p + side * hw))
            right_v.append(bm.verts.new(p - side * hw))
        for i in range(len(pts3) - 1):
            bm.faces.new((left_v[i], right_v[i], right_v[i + 1], left_v[i + 1]))

    # Tiny vertical curved nose tick right between/below the eyes
    add_conformed_stroke(
        [(-0.002, 0.378), (-0.003, 0.364), (0.002, 0.352)],
        [0.0032, 0.0042, 0.0030],
        offset=0.0038,
    )

    # Small chill smirk
    add_conformed_stroke(
        [(-0.020, 0.323), (-0.006, 0.318), (0.008, 0.319), (0.022, 0.326)],
        [0.0032, 0.0048, 0.0048, 0.0032],
        offset=0.0038,
    )

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return create_mesh_obj("Goopy_Face_Details", bm, line_mat, col)


def build_arms_and_fists(black_mat, col):
    """
    Very thin solid-black stick arms angled out and down like the drawing,
    ending in small compact black fists (punch-ready rig with stretch).
    """
    bm = bmesh.new()
    arm_joints = {}

    for side, s in (("L", +1.0), ("R", -1.0)):
        p_shoulder = Vector((s * 0.308, -0.010, 0.318))
        p_elbow = Vector((s * 0.368, -0.008, 0.172))
        p_wrist = Vector((s * 0.328, -0.026, 0.132))
        p_fist = Vector((s * 0.318, -0.034, 0.124))
        arm_joints[side] = {
            "shoulder": p_shoulder,
            "elbow": p_elbow,
            "wrist": p_wrist,
            "fist": p_fist,
        }

        b0 = p_elbow.lerp(p_shoulder, 0.18)
        b1 = p_elbow.lerp(p_wrist, 0.24)
        elbow_arc = []
        for k in range(5):
            t = k / 4.0
            pt = ((1 - t) ** 2) * b0 + 2 * (1 - t) * t * p_elbow + (t ** 2) * b1
            elbow_arc.append(pt)

        pts = [
            p_shoulder,
            p_shoulder.lerp(b0, 0.40),
            p_shoulder.lerp(b0, 0.75),
            *elbow_arc,
            b1.lerp(p_wrist, 0.40),
            b1.lerp(p_wrist, 0.75),
            p_wrist,
        ]
        radii = [0.0085] * len(pts)
        add_tube_along_points(bm, pts, radii, segs=12, cap_ends=True)

        # Small compact rounded fist (faithful to the drawing's small black nubs, readable as fists)
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=14, v_segments=10, radius=1.0)
        fist_dir = (p_fist - p_wrist).normalized()
        rot_q = Vector((0, 0, -1)).rotation_difference(fist_dir)
        rot_m = rot_q.to_matrix().to_4x4()
        for v in tmp.verts:
            v.co.x *= 0.019
            v.co.y *= 0.021
            v.co.z *= 0.022
            v.co = p_fist + (rot_m @ v.co)
        vmap = {v.index: bm.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            bm.faces.new([vmap[v.index] for v in f.verts])
        tmp.free()

        # Subtle thumb nub
        tmp_t = bmesh.new()
        bmesh.ops.create_uvsphere(tmp_t, u_segments=10, v_segments=8, radius=0.010)
        thumb_pos = p_fist + Vector((-s * 0.010, -0.011, 0.007))
        for v in tmp_t.verts:
            v.co = thumb_pos + Vector((v.co.x, v.co.y * 1.1, v.co.z * 0.9))
        vmap_t = {v.index: bm.verts.new(v.co) for v in tmp_t.verts}
        for f in tmp_t.faces:
            bm.faces.new([vmap_t[v.index] for v in f.verts])
        tmp_t.free()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return create_mesh_obj("Goopy_Arms", bm, black_mat, col), arm_joints


def build_legs_and_feet(black_mat, shoe_mat, col):
    """
    1:1 matched chunky solid-BLACK tapered trapezoid legs widening downward, set close together
    under the body, plus angular dark-red wedge shoes with crisp triangular front silhouette!
    """
    bm_legs = bmesh.new()
    bm_feet = bmesh.new()
    leg_joints = {}

    for side, s in (("L", +1.0), ("R", -1.0)):
        # Reference: top (z=0.175) x=[0.106..0.215] (cx=0.160, rx=0.055),
        #            bot (z=0.070) x=[0.056..0.270] (cx=0.163, rx=0.107) — bold outward & inward flare!
        ring_specs = [
            (0.210, s * 0.155, 0.004, 0.052, 0.058),
            (0.172, s * 0.160, 0.003, 0.060, 0.064),
            (0.136, s * 0.162, 0.001, 0.074, 0.071),
            (0.102, s * 0.163, 0.000, 0.090, 0.078),
            (0.070, s * 0.164, -0.002, 0.106, 0.085),
            (0.054, s * 0.160, -0.002, 0.096, 0.078),
        ]
        leg_joints[side] = {
            "thigh": Vector((s * 0.158, 0.003, 0.195)),
            "knee": Vector((s * 0.162, 0.001, 0.125)),
            "ankle": Vector((s * 0.162, -0.002, 0.068)),
            "toe": Vector((s * 0.120, -0.100, 0.014)),
        }

        segs = 20
        rings = []
        for z, cx, cy, rx, ry in ring_specs:
            ring = []
            for i in range(segs):
                a = (i / segs) * 2.0 * math.pi
                ca, sa = math.cos(a), math.sin(a)
                # Slightly squarish superellipse cross-section for crisp angular cartoon trapezoid edges
                sx = math.copysign(abs(ca) ** 0.72, ca)
                sy = math.copysign(abs(sa) ** 0.72, sa)
                ring.append(bm_legs.verts.new((cx + rx * sx, cy + ry * sy, z)))
            rings.append(ring)

        for r_idx in range(len(rings) - 1):
            r0, r1 = rings[r_idx], rings[r_idx + 1]
            for i in range(segs):
                ni = (i + 1) % segs
                bm_legs.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

        c_top = bm_legs.verts.new((ring_specs[0][1], ring_specs[0][2], ring_specs[0][0]))
        c_bot = bm_legs.verts.new((ring_specs[-1][1], ring_specs[-1][2], ring_specs[-1][0]))
        for i in range(segs):
            ni = (i + 1) % segs
            bm_legs.faces.new((rings[0][i], rings[0][ni], c_top))
            bm_legs.faces.new((rings[-1][ni], rings[-1][i], c_bot))

        # Angular red wedge shoe matched to reference:
        # From front view, it forms a bold right-angled/sloped dark-red triangle under the black cuff:
        # outer corner high at (s*0.258, z=0.068) sloping straight down to inner tip (s*0.035, z=0.000)
        # while resting flat on Z=0.000!
        # Let's build a clean 3D angular wedge boot with flat sole on Z=0.000:
        # Footprint: wide back-outer heel, sharp forward-inner wedge tip!
        def make_wedge_ring(z_vals, xy_pts):
            return [bm_feet.verts.new((s * px, py, pz)) for (px, py), pz in zip(xy_pts, z_vals)]

        # 8-point crisp angular wedge shoe footprint (mirror-symmetric via s = +/-1)
        # Index 0: inner-front sharp point (x=0.036, y=-0.095)
        # Index 1: outer-front slope corner (x=0.140, y=-0.105)
        # Index 2: outer mid (x=0.255, y=-0.030)
        # Index 3: outer heel (x=0.245, y=0.065)
        # Index 4: back heel (x=0.155, y=0.088)
        # Index 5: inner heel (x=0.075, y=0.065)
        # Index 6: inner mid (x=0.055, y=-0.015)
        base_xy = [
            (0.036, -0.095),
            (0.145, -0.108),
            (0.258, -0.032),
            (0.246, 0.062),
            (0.155, 0.086),
            (0.076, 0.062),
            (0.052, -0.018),
        ]
        mid_xy = [
            (0.046, -0.084),
            (0.148, -0.095),
            (0.252, -0.028),
            (0.240, 0.056),
            (0.155, 0.078),
            (0.080, 0.056),
            (0.060, -0.014),
        ]
        top_xy = [
            (0.075, -0.052),
            (0.150, -0.062),
            (0.236, -0.016),
            (0.224, 0.045),
            (0.155, 0.064),
            (0.092, 0.045),
            (0.080, -0.008),
        ]

        r_bot = make_wedge_ring([0.000] * 7, base_xy)
        # Sole rim (thin crisp black sole Z=0.009)
        r_sole = make_wedge_ring([0.009] * 7, base_xy)
        # Mid wedge: inner-front tip stays low (0.018) while outer side rises steeply (0.046) -> iconic triangle!
        r_mid = make_wedge_ring([0.016, 0.026, 0.044, 0.046, 0.044, 0.038, 0.024], mid_xy)
        # Collar meets bottom of black leg cleanly at Z=0.068
        r_top = make_wedge_ring([0.068] * 7, top_xy)

        n_pts = 7
        # Maintain consistent CCW winding regardless of s = +1 or -1
        def add_quad(v0, v1, v2, v3, mat_idx):
            f = bm_feet.faces.new((v0, v1, v2, v3) if s > 0 else (v1, v0, v3, v2))
            f.material_index = mat_idx

        for i in range(n_pts):
            ni = (i + 1) % n_pts
            add_quad(r_bot[i], r_bot[ni], r_sole[ni], r_sole[i], 1)
            add_quad(r_sole[i], r_sole[ni], r_mid[ni], r_mid[i], 0)
            add_quad(r_mid[i], r_mid[ni], r_top[ni], r_top[i], 0)

        c_bot_f = bm_feet.verts.new((s * 0.145, -0.005, 0.000))
        c_top_f = bm_feet.verts.new((s * 0.155, 0.000, 0.068))
        for i in range(n_pts):
            ni = (i + 1) % n_pts
            fb = bm_feet.faces.new((r_bot[ni], r_bot[i], c_bot_f) if s > 0 else (r_bot[i], r_bot[ni], c_bot_f))
            fb.material_index = 1
            ft = bm_feet.faces.new((r_top[i], r_top[ni], c_top_f) if s > 0 else (r_top[ni], r_top[i], c_top_f))
            ft.material_index = 0

    bmesh.ops.recalc_face_normals(bm_legs, faces=bm_legs.faces)
    bmesh.ops.recalc_face_normals(bm_feet, faces=bm_feet.faces)
    legs_obj = create_mesh_obj("Goopy_Legs", bm_legs, black_mat, col)
    feet_obj = create_mesh_obj("Goopy_Feet", bm_feet, shoe_mat, col)
    feet_obj.data.materials.append(black_mat)
    return legs_obj, feet_obj, leg_joints


# -----------------------------------------------------------------------------
# Rigging & Weight Painting (compatible bone names & sockets!)
# -----------------------------------------------------------------------------

def build_rig(arm_joints, leg_joints, eye_centers, col):
    arm_data = bpy.data.armatures.new("Goopy_Rig")
    arm_obj = bpy.data.objects.new("Goopy_Rig", arm_data)
    col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, use_connect=False, deform=True, inherit_scale="FULL"):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.use_deform = deform
        b.inherit_scale = inherit_scale
        if parent is not None:
            b.parent = eb[parent]
            b.use_connect = use_connect
        return b

    add_bone("root", (0, 0, 0.0), (0, 0, 0.14), deform=False)
    add_bone("hips", (0, 0, 0.20), (0, 0, 0.30), parent="root")
    add_bone("body", (0, 0, 0.514), (0, 0, 0.72), parent="hips")
    add_bone("hat", (0, 0, 0.716), (0, 0, 0.96), parent="body")

    for side in ("L", "R"):
        c = eye_centers[side]
        add_bone(f"eyelid.{side}", c, c + Vector((0, -0.09, 0.0)), parent="body")

    for side, s in (("L", +1.0), ("R", -1.0)):
        aj = arm_joints[side]
        p_sh_root = Vector((s * 0.25, -0.010, 0.318))
        add_bone(f"shoulder.{side}", p_sh_root, aj["shoulder"], parent="body")
        add_bone(f"upper_arm.{side}", aj["shoulder"], aj["elbow"], parent=f"shoulder.{side}", use_connect=True)
        add_bone(f"lower_arm.{side}", aj["elbow"], aj["wrist"], parent=f"upper_arm.{side}", use_connect=True)
        add_bone(f"hand.{side}", aj["wrist"], aj["fist"] + (aj["fist"] - aj["wrist"]).normalized() * 0.025, parent=f"lower_arm.{side}", use_connect=True)
        add_bone(f"hand_socket.{side}", aj["fist"], aj["fist"] + Vector((0, -0.05, 0)), parent=f"hand.{side}", deform=False)

    for side in ("L", "R"):
        lj = leg_joints[side]
        add_bone(f"thigh.{side}", lj["thigh"], lj["knee"], parent="hips")
        add_bone(f"shin.{side}", lj["knee"], lj["ankle"], parent=f"thigh.{side}", use_connect=True)
        add_bone(f"foot.{side}", lj["ankle"], lj["toe"], parent=f"shin.{side}", use_connect=True)

    bpy.ops.object.mode_set(mode="OBJECT")
    arm_obj.show_in_front = True
    return arm_obj


def assign_rigid_weight(obj, arm_obj, bone_name):
    obj.parent = arm_obj
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def weight_arms(arms_obj, arm_obj, arm_joints):
    arms_obj.parent = arm_obj
    mod = arms_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj

    vgs = {}
    for side in ("L", "R"):
        for bn in (f"shoulder.{side}", f"upper_arm.{side}", f"lower_arm.{side}", f"hand.{side}"):
            vgs[bn] = arms_obj.vertex_groups.new(name=bn)

    for v in arms_obj.data.vertices:
        p = v.co
        side = "L" if p.x >= 0 else "R"
        aj = arm_joints[side]
        sh, el, wr, fi = aj["shoulder"], aj["elbow"], aj["wrist"], aj["fist"]

        u_vec = el - sh
        u_len = u_vec.length
        u_t = (p - sh).dot(u_vec) / (u_len * u_len)
        u_closest = sh + u_vec * max(0.0, min(1.0, u_t))
        d_upper = (p - u_closest).length

        l_vec = wr - el
        l_len = l_vec.length
        l_t = (p - el).dot(l_vec) / (l_len * l_len)
        l_closest = el + l_vec * max(0.0, min(1.0, l_t))
        d_lower = (p - l_closest).length

        d_fist = (p - fi).length

        if d_fist < 0.032 and l_t > 0.70:
            w_hand = smoothstep(0.72, 0.95, l_t)
            w_lower = 1.0 - w_hand
            if w_hand > 1e-4:
                vgs[f"hand.{side}"].add([v.index], w_hand, "REPLACE")
            if w_lower > 1e-4:
                vgs[f"lower_arm.{side}"].add([v.index], w_lower, "REPLACE")
        else:
            if d_upper <= d_lower:
                w_low = 0.5 * smoothstep(0.76, 1.02, u_t)
                w_up = 1.0 - w_low
            else:
                w_up = 0.5 * (1.0 - smoothstep(-0.02, 0.26, l_t))
                w_low = 1.0 - w_up
            if l_t > 0.80:
                w_h = smoothstep(0.80, 1.02, l_t)
                w_low *= (1.0 - w_h)
                w_up *= (1.0 - w_h)
                vgs[f"hand.{side}"].add([v.index], w_h, "REPLACE")
            if w_up > 1e-4:
                vgs[f"upper_arm.{side}"].add([v.index], w_up, "REPLACE")
            if w_low > 1e-4:
                vgs[f"lower_arm.{side}"].add([v.index], w_low, "REPLACE")


def weight_legs_and_feet(legs_obj, feet_obj, arm_obj, leg_joints):
    legs_obj.parent = arm_obj
    mod_l = legs_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod_l.object = arm_obj
    vgs_l = {}
    for side in ("L", "R"):
        for bn in (f"thigh.{side}", f"shin.{side}", f"foot.{side}"):
            vgs_l[bn] = legs_obj.vertex_groups.new(name=bn)

    for v in legs_obj.data.vertices:
        side = "L" if v.co.x >= 0 else "R"
        z = v.co.z
        w_thigh = smoothstep(0.105, 0.148, z)
        w_foot = 1.0 - smoothstep(0.056, 0.080, z)
        w_shin = max(0.0, 1.0 - w_thigh - w_foot)
        total = w_thigh + w_shin + w_foot
        if total > 0:
            w_thigh /= total
            w_shin /= total
            w_foot /= total
        if w_thigh > 1e-4:
            vgs_l[f"thigh.{side}"].add([v.index], w_thigh, "REPLACE")
        if w_shin > 1e-4:
            vgs_l[f"shin.{side}"].add([v.index], w_shin, "REPLACE")
        if w_foot > 1e-4:
            vgs_l[f"foot.{side}"].add([v.index], w_foot, "REPLACE")

    feet_obj.parent = arm_obj
    mod_f = feet_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod_f.object = arm_obj
    vgs_f = {side: feet_obj.vertex_groups.new(name=f"foot.{side}") for side in ("L", "R")}
    for v in feet_obj.data.vertices:
        side = "L" if v.co.x >= 0 else "R"
        vgs_f[side].add([v.index], 1.0, "REPLACE")


def build_toggleable_outline(source_objs, outline_mat, arm_obj, col):
    """Bold cartoon inverted-hull ink outline (Goopy_Outline, ON by default, toggleable in Three.js)."""
    joined_parts = []
    for src, thickness in source_objs:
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
        joined_parts.append(dup)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in joined_parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = joined_parts[0]
    bpy.ops.object.join()
    outline_obj = bpy.context.view_layer.objects.active
    outline_obj.name = "Goopy_Outline"
    outline_obj.parent = arm_obj
    mod = outline_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    outline_obj.visible_shadow = False
    return outline_obj


def setup_studio(render_col):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 3

    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False

    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Base Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = 0.05

    world = bpy.data.worlds.new("Studio_World")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.86, 0.88, 0.92, 1.0)
        bg.inputs["Strength"].default_value = 1.15

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=10.0)
    floor_mat = make_principled_mat(
        "Mat_Studio_Floor",
        color=(0.89, 0.91, 0.94, 1.0),
        roughness=0.84,
        specular_ior=0.14,
    )
    floor = create_mesh_obj("Studio_Floor", bm, floor_mat, render_col)
    floor.location = (0, 0, -0.001)

    def add_area_light(name, loc, target, energy, size, color=(1, 1, 1)):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        render_col.objects.link(lobj)
        lobj.location = Vector(loc)
        direction = Vector(target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lobj

    add_area_light("Key_Light", (-1.8, -2.5, 2.3), (0, 0, 0.50), energy=175, size=1.9, color=(1.0, 0.98, 0.96))
    add_area_light("Fill_Light", (2.3, -2.0, 1.1), (0, 0, 0.48), energy=115, size=2.8, color=(0.94, 0.97, 1.0))
    add_area_light("Bounce_Light", (0.0, -2.2, 0.25), (0, 0, 0.35), energy=80, size=3.0, color=(1.0, 0.98, 0.96))
    add_area_light("Rim_Light", (1.2, 2.3, 2.0), (0, 0, 0.55), energy=190, size=1.4, color=(0.96, 0.98, 1.0))

    cam_data = bpy.data.cameras.new("Studio_Camera")
    cam_obj = bpy.data.objects.new("Studio_Camera", cam_data)
    render_col.objects.link(cam_obj)
    scene.camera = cam_obj
    return cam_obj


def render_view(cam_obj, loc, target, out_path, lens=65.0):
    cam_obj.data.lens = lens
    cam_obj.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print(f"Rendered {out_path}")


def apply_punch_test_pose(arm_obj):
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    pb = arm_obj.pose.bones

    def set_rot(name, deg_xyz):
        b = pb[name]
        b.rotation_mode = "XYZ"
        b.rotation_euler = Euler([math.radians(a) for a in deg_xyz], "XYZ")

    def aim_bone_world(bone_name, target_dir_world, stretch=1.0):
        bpy.context.view_layer.update()
        b = pb[bone_name]
        cur_dir = (b.tail - b.head).normalized()
        tgt = Vector(target_dir_world).normalized()
        q_world = cur_dir.rotation_difference(tgt)
        rot_m = q_world.to_matrix().to_4x4()
        head_pos = b.matrix.translation.copy()
        b.matrix = Matrix.Translation(head_pos) @ rot_m @ Matrix.Translation(-head_pos) @ b.matrix
        if stretch != 1.0:
            b.scale = Vector((1.0, stretch, 1.0))
        bpy.context.view_layer.update()

    pb["hips"].location = Vector((0.0, 0.0, -0.020))
    set_rot("hips", (4, 0, -14))

    pb["body"].scale = Vector((1.04, 1.04, 0.94))
    set_rot("body", (6, 0, 18))
    set_rot("hat", (-10, 6, -8))

    set_rot("eyelid.L", (6, 0, 0))
    set_rot("eyelid.R", (6, 0, 0))

    # Right arm (-X): extended punch forward-outward with cartoon stretch!
    aim_bone_world("upper_arm.R", (-0.55, -0.80, 0.25), stretch=1.25)
    aim_bone_world("lower_arm.R", (-0.30, -0.92, 0.22), stretch=1.30)
    pb["hand.R"].scale = Vector((1.40, 1.40, 1.40))

    # Left arm (+X): raised guard pose!
    aim_bone_world("upper_arm.L", (0.85, -0.25, 0.45), stretch=1.10)
    aim_bone_world("lower_arm.L", (0.45, -0.55, 0.70), stretch=1.10)
    pb["hand.L"].scale = Vector((1.25, 1.25, 1.25))

    set_rot("thigh.R", (-18, 0, 8))
    set_rot("shin.R", (16, 0, 0))
    set_rot("foot.R", (4, 0, 0))

    set_rot("thigh.L", (16, 0, -10))
    set_rot("shin.L", (14, 0, 0))
    set_rot("foot.L", (-22, 0, 0))

    bpy.ops.object.mode_set(mode="OBJECT")


def reset_pose(arm_obj):
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for b in arm_obj.pose.bones:
        b.location = Vector((0, 0, 0))
        b.rotation_mode = "XYZ"
        b.rotation_euler = Euler((0, 0, 0), "XYZ")
        b.rotation_quaternion = (1, 0, 0, 0)
        b.scale = Vector((1, 1, 1))
    bpy.ops.object.mode_set(mode="OBJECT")


def count_tris(objs):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total = 0
    breakdown = {}
    for obj in objs:
        if obj.type != "MESH":
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        n = len(mesh.loop_triangles)
        eval_obj.to_mesh_clear()
        breakdown[obj.name] = n
        total += n
    return total, breakdown


def main():
    clear_scene()

    char_col = bpy.data.collections.new("Goopy_Character")
    bpy.context.scene.collection.children.link(char_col)

    render_col = bpy.data.collections.new("Studio_Setup")
    bpy.context.scene.collection.children.link(render_col)

    # 1:1 calibrated stylized PBR materials
    mat_body = make_principled_mat(
        "Mat_Goopy_Body",
        color=(0.86, 0.001, 0.0005, 1.0),  # vibrant #E60700 pure red
        roughness=0.40,
        coat_weight=0.10,
        coat_roughness=0.28,
        specular_ior=0.35,
        subsurface_weight=0.04,
        subsurface_scale=0.010,
    )
    mat_eyelid = make_principled_mat(
        "Mat_Goopy_Eyelid",
        color=(0.22, 0.0005, 0.0005, 1.0),  # heavy darker crimson #C00D09
        roughness=0.56,
        coat_weight=0.0,
        specular_ior=0.16,
    )
    mat_hat = make_principled_mat(
        "Mat_Goopy_Hat",
        color=(1, 1, 1, 1),
        roughness=0.32,
        coat_weight=0.40,
        coat_roughness=0.14,
        specular_ior=0.45,
        image_path=os.path.join(TEX_DIR, "hat_albedo.png"),
    )
    mat_brim = make_principled_mat(
        "Mat_Goopy_Hat_Brim",
        color=(0.003, 0.003, 0.005, 1.0),  # crisp thin black brim line matching drawing
        roughness=0.72,
        coat_weight=0.0,
        specular_ior=0.10,
    )
    mat_button = make_principled_mat(
        "Mat_Goopy_Button",
        color=(0.016, 0.026, 0.068, 1.0),  # glossy dark navy #222D49
        roughness=0.12,
        coat_weight=0.90,
        coat_roughness=0.06,
        specular_ior=0.60,
    )
    mat_eye = make_principled_mat(
        "Mat_Goopy_Eye",
        color=(1, 1, 1, 1),
        roughness=0.78,  # opaque matte off-white sclera (zero glassy washout!)
        coat_weight=0.0,
        specular_ior=0.10,
        image_path=os.path.join(TEX_DIR, "eye_albedo.png"),
    )
    mat_black = make_principled_mat(
        "Mat_Goopy_Black",
        color=(0.002, 0.002, 0.003, 1.0),  # true solid cartoon black (legs, arms, fists — NOT grey!)
        roughness=0.86,
        coat_weight=0.0,
        specular_ior=0.06,
    )
    mat_line = make_principled_mat(
        "Mat_Goopy_Black_Line",
        color=(0.002, 0.002, 0.003, 1.0),
        roughness=0.88,
        specular_ior=0.05,
    )
    mat_shoe = make_principled_mat(
        "Mat_Goopy_Shoe",
        color=(0.32, 0.001, 0.0005, 1.0),  # darker angular wedge red #C00D09
        roughness=0.44,
        coat_weight=0.10,
        coat_roughness=0.25,
        specular_ior=0.28,
    )
    mat_outline = make_outline_mat()

    body_obj = build_body(mat_body, char_col)
    hat_dome_obj = build_hat_dome(mat_hat, char_col)
    hat_brim_obj = build_hat_brim(mat_brim, char_col)
    hat_btn_obj = build_hat_button(mat_button, char_col)
    eyes_obj, eye_rims_obj, lid_objs, eye_centers = build_eyes_and_lids(mat_eye, mat_eyelid, mat_line, char_col)
    face_obj = build_face_details(mat_line, char_col)
    arms_obj, arm_joints = build_arms_and_fists(mat_black, char_col)
    legs_obj, feet_obj, leg_joints = build_legs_and_feet(mat_black, mat_shoe, char_col)

    arm_obj = build_rig(arm_joints, leg_joints, eye_centers, char_col)

    assign_rigid_weight(body_obj, arm_obj, "body")
    assign_rigid_weight(eyes_obj, arm_obj, "body")
    assign_rigid_weight(eye_rims_obj, arm_obj, "body")
    assign_rigid_weight(face_obj, arm_obj, "body")
    assign_rigid_weight(hat_dome_obj, arm_obj, "hat")
    assign_rigid_weight(hat_brim_obj, arm_obj, "hat")
    assign_rigid_weight(hat_btn_obj, arm_obj, "hat")
    assign_rigid_weight(lid_objs["L"], arm_obj, "eyelid.L")
    assign_rigid_weight(lid_objs["R"], arm_obj, "eyelid.R")
    weight_arms(arms_obj, arm_obj, arm_joints)
    weight_legs_and_feet(legs_obj, feet_obj, arm_obj, leg_joints)

    # Bold cartoon ink outlines ON by default (toggleable separate mesh Goopy_Outline)
    outline_obj = build_toggleable_outline(
        [
            (body_obj, 0.0115),
            (hat_dome_obj, 0.0095),
            (hat_btn_obj, 0.0075),
            (feet_obj, 0.0068),
        ],
        mat_outline,
        arm_obj,
        char_col,
    )

    core_meshes = [
        body_obj, hat_dome_obj, hat_brim_obj, hat_btn_obj,
        eyes_obj, eye_rims_obj, lid_objs["L"], lid_objs["R"],
        face_obj, arms_obj, legs_obj, feet_obj,
    ]
    core_tris, breakdown = count_tris(core_meshes)
    outline_tris, _ = count_tris([outline_obj])
    print("=== TRIANGLE COUNT ===")
    for k, v in breakdown.items():
        print(f"  {k}: {v}")
    print(f"  CORE TOTAL: {core_tris}")
    print(f"  Goopy_Outline (ON by default, toggleable): {outline_tris}")
    print(f"  GRAND TOTAL: {core_tris + outline_tris}")

    cam_obj = setup_studio(render_col)
    blend_path = os.path.join(BASE_DIR, "goopy.blend")
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"Saved {blend_path}")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in char_col.objects:
        obj.select_set(True)
    glb_path = os.path.join(BASE_DIR, "goopy.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_def_bones=False,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
    )
    print(f"Exported {glb_path}")

    target_mid = (0.0, 0.0, 0.50)
    render_view(cam_obj, (0.0, -2.75, 0.50), target_mid, os.path.join(RENDER_DIR, "front.png"), lens=95.0)
    render_view(cam_obj, (-1.65, -2.05, 0.72), target_mid, os.path.join(RENDER_DIR, "three_quarter.png"), lens=72.0)
    render_view(cam_obj, (-2.65, 0.0, 0.50), target_mid, os.path.join(RENDER_DIR, "side.png"), lens=90.0)
    render_view(cam_obj, (0.0, 2.65, 0.50), target_mid, os.path.join(RENDER_DIR, "back.png"), lens=90.0)

    # New planned game camera: closer & lower (~38 deg pitch)
    dist = 2.05
    elev = math.radians(38.0)
    render_view(
        cam_obj,
        (0.0, -dist * math.cos(elev), 0.46 + dist * math.sin(elev)),
        (0.0, 0.0, 0.46),
        os.path.join(RENDER_DIR, "top_down.png"),
        lens=58.0,
    )

    apply_punch_test_pose(arm_obj)
    render_view(cam_obj, (-1.65, -2.05, 0.70), target_mid, os.path.join(RENDER_DIR, "rig_pose.png"), lens=68.0)

    reset_pose(arm_obj)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print("ALL DONE")


if __name__ == "__main__":
    main()
