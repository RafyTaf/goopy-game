#!/usr/bin/env python3
"""
Build, rig, export (.blend + .glb), and render Goopy in headless Blender 4.2+.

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
    ink.inputs["Base Color"].default_value = (0.010, 0.010, 0.014, 1.0)
    ink.inputs["Roughness"].default_value = 0.95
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


def build_body(mat, col):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=20, radius=1.0)
    for v in bm.verts:
        v.co.x *= 0.335
        v.co.y *= 0.312
        v.co.z = v.co.z * 0.312 + 0.465
    return create_mesh_obj("Goopy_Body", bm, mat, col)


def build_hat_dome(mat, col):
    """
    Smooth watertight bowler dome with closed-ring vertices (zero back shading seam!)
    and per-loop cylindrical UV mapping so "Goopy" sits cleanly on front (-Y).
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    segs = 40
    rings = 16
    rx, ry = 0.342, 0.324
    z_base = 0.728
    h = 0.272

    # Closed ring vertices (no duplicate seam vertices -> perfectly smooth normals across back!)
    grid = []
    for r in range(rings):
        t = r / rings
        phi = t * (math.pi * 0.5)
        rad_scale = math.cos(phi) ** 0.90
        z = z_base + h * math.sin(phi)
        row = []
        for i in range(segs):
            u = i / segs
            theta = (u - 0.5) * 2.0 * math.pi  # -pi at i=0 (+Y back), 0 at i=segs/2 (-Y front)
            x = rx * rad_scale * math.sin(theta)
            y = -ry * rad_scale * math.cos(theta)
            row.append(bm.verts.new((x, y, z)))
        grid.append((row, t))

    apex = bm.verts.new((0.0, 0.0, z_base + h))

    # Quad rings
    for r in range(rings - 1):
        row0, t0 = grid[r]
        row1, t1 = grid[r + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            u0 = i / segs
            u1 = (i + 1) / segs  # loop UV reaches 1.0 cleanly at seam without duplicating verts!
            f = bm.faces.new((row0[i], row0[ni], row1[ni], row1[i]))
            for loop, uv in zip(f.loops, [(u0, t0), (u1, t0), (u1, t1), (u0, t1)]):
                loop[uv_layer].uv = uv

    # Top fan to apex
    top_row, t_last = grid[-1]
    for i in range(segs):
        ni = (i + 1) % segs
        u0 = i / segs
        u1 = (i + 1) / segs
        f = bm.faces.new((top_row[i], top_row[ni], apex))
        for loop, uv in zip(f.loops, [(u0, t_last), (u1, t_last), ((u0 + u1) * 0.5, 1.0)]):
            loop[uv_layer].uv = uv

    # Bottom cap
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
    bm = bmesh.new()
    segs = 44
    rx, ry = 0.435, 0.405
    z_mid = 0.728
    half_t = 0.0085

    profile = [
        (0.0, -half_t),
        (0.95, -half_t),
        (1.00, 0.0),
        (0.95, half_t),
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
    """Glossy dark navy round/oval knob sitting cleanly ON THE FRONT of the brim/body."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=1.0)
    for v in bm.verts:
        v.co.x *= 0.068
        v.co.y = v.co.y * 0.044 - 0.398
        v.co.z = v.co.z * 0.062 + 0.714
    return create_mesh_obj("Goopy_Hat_Button", bm, mat, col)


def build_eyes_and_lids(eye_mat, lid_mat, line_mat, col):
    """
    True spherical concentric eyeballs & 3D half-closed eyelids (eye_sy = 1.0) recessed nicely
    into the front of the body so:
      1) Side profile stays sleek and Pixar-like (no frog-eye bulge),
      2) Rotating eyelid.L / eyelid.R on local X NEVER pokes the eyeball through!
    """
    eye_specs = [
        ("L", +0.132, -0.210, 0.445, +math.radians(14.0)),
        ("R", -0.132, -0.210, 0.445, -math.radians(14.0)),
    ]
    eye_r = 0.116

    bm_eyes = bmesh.new()
    uv_layer = bm_eyes.loops.layers.uv.new("UVMap")
    bm_rims = bmesh.new()

    lid_objs = {}
    eye_centers = {}

    for side, cx, cy, cz, yaw in eye_specs:
        eye_centers[side] = Vector((cx, cy, cz))
        rot_m = Matrix.Rotation(yaw, 4, "Z")
        trans_m = Matrix.Translation((cx, cy, cz))
        xform = trans_m @ rot_m

        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=26, v_segments=18, radius=eye_r)
        local_coords = {v.index: v.co.copy() for v in tmp.verts}
        tmp.verts.ensure_lookup_table()

        vert_map = {}
        for v in tmp.verts:
            nv = bm_eyes.verts.new(xform @ v.co)
            vert_map[v.index] = nv
        for f in tmp.faces:
            nf = bm_eyes.faces.new([vert_map[v.index] for v in f.verts])
            for loop, orig_v in zip(nf.loops, f.verts):
                lc = local_coords[orig_v.index]
                # Planar front projection
                u = 0.5 + (lc.x / (2.0 * eye_r * 0.94))
                v_coord = 0.5 + (lc.z / (2.0 * eye_r * 0.94))
                loop[uv_layer].uv = (max(0.01, min(0.99, u)), max(0.01, min(0.99, v_coord)))
        tmp.free()

        # Subtle dark cartoon socket rim around the visible front perimeter of each eye
        ring_segs = 32
        tube_segs = 8
        tube_r = 0.0048
        # Circle at front-ish plane where eyeball exits body sphere (y_local ≈ -0.050)
        y_plane = -0.048
        rim_r = math.sqrt(max(0.001, eye_r * eye_r - y_plane * y_plane)) + 0.002
        ring_verts = []
        for i in range(ring_segs):
            a = (i / ring_segs) * 2.0 * math.pi
            px = rim_r * math.cos(a)
            pz = rim_r * math.sin(a)
            center_pt = Vector((px, y_plane, pz))
            radial = Vector((math.cos(a), 0.0, math.sin(a)))
            fwd = Vector((0.0, -1.0, 0.0))
            sub_ring = []
            for j in range(tube_segs):
                b = (j / tube_segs) * 2.0 * math.pi
                pt = center_pt + radial * (tube_r * math.cos(b)) + fwd * (tube_r * math.sin(b))
                sub_ring.append(bm_rims.verts.new(xform @ pt))
            ring_verts.append(sub_ring)
        for i in range(ring_segs):
            ni = (i + 1) % ring_segs
            for j in range(tube_segs):
                nj = (j + 1) % tube_segs
                bm_rims.faces.new((
                    ring_verts[i][j],
                    ring_verts[ni][j],
                    ring_verts[ni][nj],
                    ring_verts[i][nj],
                ))

        # Concentric 3D spherical eyelid shell (strictly outside eye_r for zero poke-through on rotation!)
        bm_lid = bmesh.new()
        lid_r_in = eye_r * 1.030
        lid_r_out = eye_r * 1.095
        u_segs = 28
        v_segs = 10
        max_theta = math.radians(92.0)

        outer_grid = []
        inner_grid = []
        for vi in range(v_segs + 1):
            frac = vi / v_segs
            row_o, row_i = [], []
            for ui in range(u_segs):
                phi = (ui / u_segs) * 2.0 * math.pi
                arch = -math.radians(7.0) * math.cos(phi + math.pi * 0.5) * (frac ** 2)
                theta = max(0.02, frac * max_theta + arch)
                sx = math.sin(theta) * math.cos(phi)
                sy = math.sin(theta) * math.sin(phi)
                sz = math.cos(theta)
                row_o.append(bm_lid.verts.new(xform @ Vector((sx * lid_r_out, sy * lid_r_out, sz * lid_r_out))))
                row_i.append(bm_lid.verts.new(xform @ Vector((sx * lid_r_in, sy * lid_r_in, sz * lid_r_in))))
            outer_grid.append(row_o)
            inner_grid.append(row_i)

        for vi in range(v_segs):
            for ui in range(u_segs):
                nui = (ui + 1) % u_segs
                bm_lid.faces.new((outer_grid[vi][ui], outer_grid[vi + 1][ui], outer_grid[vi + 1][nui], outer_grid[vi][nui]))
                bm_lid.faces.new((inner_grid[vi][ui], inner_grid[vi][nui], inner_grid[vi + 1][nui], inner_grid[vi + 1][ui]))

        rim_faces = []
        for ui in range(u_segs):
            nui = (ui + 1) % u_segs
            f = bm_lid.faces.new((outer_grid[v_segs][ui], inner_grid[v_segs][ui], inner_grid[v_segs][nui], outer_grid[v_segs][nui]))
            rim_faces.append(f)

        top_o = bm_lid.verts.new(xform @ Vector((0, 0, lid_r_out)))
        top_i = bm_lid.verts.new(xform @ Vector((0, 0, lid_r_in)))
        for ui in range(u_segs):
            nui = (ui + 1) % u_segs
            bm_lid.faces.new((top_o, outer_grid[0][ui], outer_grid[0][nui]))
            bm_lid.faces.new((top_i, inner_grid[0][nui], inner_grid[0][ui]))

        # Crisp dark eyelid crease tube along front lower lid edge
        crease_segs = 18
        crease_tube = 6
        crease_r = 0.0052
        crease_rings = []
        for ci in range(crease_segs + 1):
            phi = math.pi + (ci / crease_segs) * math.pi
            arch = -math.radians(7.0) * math.cos(phi + math.pi * 0.5)
            theta = max_theta + arch
            sx = math.sin(theta) * math.cos(phi)
            sy = math.sin(theta) * math.sin(phi)
            sz = math.cos(theta)
            c_pt = Vector((sx * lid_r_out, sy * lid_r_out, sz * lid_r_out))
            n_dir = Vector((sx, sy, sz)).normalized()
            t_dir = n_dir.cross(Vector((0, 0, 1)))
            if t_dir.length < 1e-4:
                t_dir = Vector((1, 0, 0))
            b_dir = t_dir.cross(n_dir).normalized()
            c_ring = []
            for j in range(crease_tube):
                ang = (j / crease_tube) * 2.0 * math.pi
                pt = c_pt + n_dir * (crease_r * math.cos(ang)) + b_dir * (crease_r * math.sin(ang))
                c_ring.append(bm_lid.verts.new(xform @ pt))
            crease_rings.append(c_ring)

        for ci in range(crease_segs):
            for j in range(crease_tube):
                nj = (j + 1) % crease_tube
                f = bm_lid.faces.new((
                    crease_rings[ci][j],
                    crease_rings[ci + 1][j],
                    crease_rings[ci + 1][nj],
                    crease_rings[ci][nj],
                ))
                f.material_index = 1

        for f in rim_faces:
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
    """Smooth parallel-transport tube along 3D polyline (zero twist/pinch at corners!)."""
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
            tangent = (t_in + t_out)
            tangent = tangent.normalized() if tangent.length > 1e-5 else t_in

        if prev_n is None:
            ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.9 else Vector((1, 0, 0))
            norm = tangent.cross(ref).normalized()
        else:
            # Parallel transport previous normal to avoid twist/pinching!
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
    bm = bmesh.new()

    nose_pts = [
        Vector((0.0, -0.296, 0.362)),
        Vector((-0.002, -0.301, 0.350)),
        Vector((0.003, -0.299, 0.337)),
    ]
    add_tube_along_points(bm, nose_pts, [0.0038, 0.0044, 0.0036], segs=8)

    mouth_pts = [
        Vector((-0.020, -0.285, 0.304)),
        Vector((-0.006, -0.288, 0.300)),
        Vector((0.009, -0.288, 0.301)),
        Vector((0.024, -0.284, 0.308)),
    ]
    add_tube_along_points(bm, mouth_pts, [0.0036, 0.0046, 0.0046, 0.0038], segs=8)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return create_mesh_obj("Goopy_Face_Details", bm, line_mat, col)


def build_arms_and_fists(dark_mat, col):
    """
    Smooth-elbowed stick arms using quadratic Bezier fillet at the elbow (zero pinching!)
    and compact rounded cartoon fists with subtle thumb bump.
    """
    bm = bmesh.new()
    arm_joints = {}

    for side, s in (("L", +1.0), ("R", -1.0)):
        p_shoulder = Vector((s * 0.298, -0.010, 0.320))
        p_elbow = Vector((s * 0.392, -0.005, 0.222))
        p_wrist = Vector((s * 0.348, -0.042, 0.165))
        p_fist = Vector((s * 0.332, -0.056, 0.150))
        arm_joints[side] = {
            "shoulder": p_shoulder,
            "elbow": p_elbow,
            "wrist": p_wrist,
            "fist": p_fist,
        }

        # Smooth rounded elbow fillet (quadratic Bezier from b0 -> p_elbow -> b1)
        b0 = p_elbow.lerp(p_shoulder, 0.22)
        b1 = p_elbow.lerp(p_wrist, 0.28)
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
        radii = [0.0135] * len(pts)
        add_tube_along_points(bm, pts, radii, segs=12, cap_ends=True)

        # Compact rounded cartoon fist
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=16, v_segments=12, radius=1.0)
        fist_dir = (p_fist - p_wrist).normalized()
        rot_q = Vector((0, 0, -1)).rotation_difference(fist_dir)
        rot_m = rot_q.to_matrix().to_4x4()
        for v in tmp.verts:
            v.co.x *= 0.028
            v.co.y *= 0.030
            v.co.z *= 0.032
            v.co = p_fist + (rot_m @ v.co)
        vmap = {v.index: bm.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            bm.faces.new([vmap[v.index] for v in f.verts])
        tmp.free()

        # Subtle thumb nub
        tmp_t = bmesh.new()
        bmesh.ops.create_uvsphere(tmp_t, u_segments=10, v_segments=8, radius=0.014)
        thumb_pos = p_fist + Vector((-s * 0.014, -0.016, 0.010))
        for v in tmp_t.verts:
            v.co = thumb_pos + Vector((v.co.x * 1.0, v.co.y * 1.15, v.co.z * 0.9))
        vmap_t = {v.index: bm.verts.new(v.co) for v in tmp_t.verts}
        for f in tmp_t.faces:
            bm.faces.new([vmap_t[v.index] for v in f.verts])
        tmp_t.free()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return create_mesh_obj("Goopy_Arms", bm, dark_mat, col), arm_joints


def build_legs_and_feet(dark_mat, shoe_mat, col):
    bm_legs = bmesh.new()
    bm_feet = bmesh.new()
    leg_joints = {}

    for side, s in (("L", +1.0), ("R", -1.0)):
        ring_specs = [
            (0.205, s * 0.132, 0.005, 0.070, 0.062),
            (0.165, s * 0.139, 0.004, 0.075, 0.066),
            (0.125, s * 0.148, 0.002, 0.082, 0.070),
            (0.088, s * 0.158, 0.000, 0.090, 0.075),
            (0.056, s * 0.168, -0.002, 0.098, 0.080),
            (0.044, s * 0.166, -0.002, 0.090, 0.074),
        ]
        leg_joints[side] = {
            "thigh": Vector((s * 0.138, 0.004, 0.195)),
            "knee": Vector((s * 0.148, 0.002, 0.115)),
            "ankle": Vector((s * 0.162, -0.002, 0.052)),
            "toe": Vector((s * 0.190, -0.112, 0.015)),
        }

        segs = 20
        rings = []
        for z, cx, cy, rx, ry in ring_specs:
            ring = []
            for i in range(segs):
                a = (i / segs) * 2.0 * math.pi
                ca, sa = math.cos(a), math.sin(a)
                sx = math.copysign(abs(ca) ** 0.85, ca)
                sy = math.copysign(abs(sa) ** 0.85, sa)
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

        shoe_yaw = s * math.radians(-16.0)
        shoe_center = Vector((s * 0.166, -0.022, 0.0))
        rot_m = Matrix.Rotation(shoe_yaw, 4, "Z")

        def shoe_ring(z, scale_x, scale_y, y_shift=0.0):
            pts_2d = [
                (0.0, -0.118),
                (0.062, -0.092),
                (0.084, -0.032),
                (0.072, 0.048),
                (0.038, 0.080),
                (0.0, 0.086),
                (-0.038, 0.080),
                (-0.072, 0.048),
                (-0.084, -0.032),
                (-0.062, -0.092),
            ]
            verts = []
            for px, py in pts_2d:
                p = Vector((px * scale_x, py * scale_y + y_shift, z))
                verts.append(bm_feet.verts.new(shoe_center + (rot_m @ p)))
            return verts

        r_sole_bot = shoe_ring(0.000, 1.00, 1.00, 0.0)
        r_sole_top = shoe_ring(0.010, 1.02, 1.02, 0.0)
        r_upper_mid = shoe_ring(0.034, 0.96, 0.92, 0.008)
        r_collar = shoe_ring(0.056, 0.78, 0.72, 0.022)

        for idx in (0, 1, 9):
            r_upper_mid[idx].co.z = 0.018 if idx == 0 else 0.024
            r_collar[idx].co.z = 0.034 if idx == 0 else 0.042

        n_pts = len(r_sole_bot)
        for i in range(n_pts):
            ni = (i + 1) % n_pts
            f = bm_feet.faces.new((r_sole_bot[i], r_sole_bot[ni], r_sole_top[ni], r_sole_top[i]))
            f.material_index = 1
        for r0, r1 in ((r_sole_top, r_upper_mid), (r_upper_mid, r_collar)):
            for i in range(n_pts):
                ni = (i + 1) % n_pts
                f = bm_feet.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
                f.material_index = 0

        c_sb = bm_feet.verts.new(shoe_center + (rot_m @ Vector((0.0, -0.01, 0.0))))
        c_ct = bm_feet.verts.new(shoe_center + (rot_m @ Vector((0.0, 0.02, 0.057))))
        for i in range(n_pts):
            ni = (i + 1) % n_pts
            f1 = bm_feet.faces.new((r_sole_bot[ni], r_sole_bot[i], c_sb))
            f1.material_index = 1
            f2 = bm_feet.faces.new((r_collar[i], r_collar[ni], c_ct))
            f2.material_index = 0

    bmesh.ops.recalc_face_normals(bm_legs, faces=bm_legs.faces)
    bmesh.ops.recalc_face_normals(bm_feet, faces=bm_feet.faces)
    legs_obj = create_mesh_obj("Goopy_Legs", bm_legs, dark_mat, col)
    feet_obj = create_mesh_obj("Goopy_Feet", bm_feet, shoe_mat, col)
    feet_obj.data.materials.append(dark_mat)
    return legs_obj, feet_obj, leg_joints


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
    add_bone("body", (0, 0, 0.465), (0, 0, 0.72), parent="hips")
    add_bone("hat", (0, 0, 0.728), (0, 0, 0.96), parent="body")

    for side in ("L", "R"):
        c = eye_centers[side]
        add_bone(f"eyelid.{side}", c, c + Vector((0, -0.09, 0.0)), parent="body")

    for side, s in (("L", +1.0), ("R", -1.0)):
        aj = arm_joints[side]
        p_sh_root = Vector((s * 0.24, -0.010, 0.320))
        add_bone(f"shoulder.{side}", p_sh_root, aj["shoulder"], parent="body")
        add_bone(f"upper_arm.{side}", aj["shoulder"], aj["elbow"], parent=f"shoulder.{side}", use_connect=True)
        add_bone(f"lower_arm.{side}", aj["elbow"], aj["wrist"], parent=f"upper_arm.{side}", use_connect=True)
        add_bone(f"hand.{side}", aj["wrist"], aj["fist"] + (aj["fist"] - aj["wrist"]).normalized() * 0.03, parent=f"lower_arm.{side}", use_connect=True)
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

        if d_fist < 0.044 and l_t > 0.72:
            w_hand = smoothstep(0.75, 0.96, l_t)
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
            if l_t > 0.82:
                w_h = smoothstep(0.82, 1.02, l_t)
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
        w_thigh = smoothstep(0.095, 0.140, z)
        w_foot = 1.0 - smoothstep(0.044, 0.068, z)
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
    """Separate toggleable inverted-hull ink outline object (Goopy_Outline) sharing rig weights."""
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
        bg.inputs["Color"].default_value = (0.82, 0.85, 0.90, 1.0)
        bg.inputs["Strength"].default_value = 1.15

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=10.0)
    floor_mat = make_principled_mat(
        "Mat_Studio_Floor",
        color=(0.86, 0.88, 0.92, 1.0),
        roughness=0.80,
        specular_ior=0.18,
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

    # Soft Pixar studio 4-point lighting (key, fill, low bounce to lift red ball shadows, crisp rim)
    add_area_light("Key_Light", (-1.8, -2.5, 2.3), (0, 0, 0.50), energy=185, size=1.8, color=(1.0, 0.98, 0.95))
    add_area_light("Fill_Light", (2.3, -2.0, 1.1), (0, 0, 0.45), energy=115, size=2.6, color=(0.92, 0.96, 1.0))
    add_area_light("Bounce_Light", (0.0, -2.2, 0.25), (0, 0, 0.35), energy=75, size=3.0, color=(1.0, 0.98, 0.96))
    add_area_light("Rim_Light", (1.2, 2.3, 2.0), (0, 0, 0.55), energy=200, size=1.3, color=(0.96, 0.98, 1.0))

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
    """
    Dynamic bare-handed punch pose using world-space vector aiming:
    - Right arm (-X, viewer's left) raised high & punching boldly forward-outward with cartoon stretch!
    - Left arm (+X, viewer's right) raised up in a clear boxing guard!
    - Eyelids squinted slightly, hat tilted playfully back, legs in combat stance.
    """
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
        # Apply delta rotation in bone's pose matrix
        rot_m = q_world.to_matrix().to_4x4()
        head_pos = b.matrix.translation.copy()
        new_m = Matrix.Translation(head_pos) @ rot_m @ Matrix.Translation(-head_pos) @ b.matrix
        b.matrix = new_m
        if stretch != 1.0:
            b.scale = Vector((1.0, stretch, 1.0))
        bpy.context.view_layer.update()

    pb["hips"].location = Vector((0.0, 0.0, -0.020))
    set_rot("hips", (4, 0, -14))

    pb["body"].scale = Vector((1.05, 1.04, 0.94))
    set_rot("body", (6, 0, 18))
    set_rot("hat", (-11, 6, -8))

    # Sleepy-determined combat squint
    set_rot("eyelid.L", (14, 0, 0))
    set_rot("eyelid.R", (14, 0, 0))

    # Right arm (-X, viewer's left): BIG PUNCH forward (-Y) & slightly up (+Z) with stretch!
    aim_bone_world("upper_arm.R", (-0.55, -0.80, 0.25), stretch=1.22)
    aim_bone_world("lower_arm.R", (-0.30, -0.92, 0.22), stretch=1.26)
    pb["hand.R"].scale = Vector((1.30, 1.30, 1.30))

    # Left arm (+X, viewer's right): raised UP & outward in a clear guard/wind-up pose!
    aim_bone_world("upper_arm.L", (0.85, -0.25, 0.45), stretch=1.08)
    aim_bone_world("lower_arm.L", (0.45, -0.55, 0.70), stretch=1.08)
    pb["hand.L"].scale = Vector((1.15, 1.15, 1.15))

    # Combat stance legs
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

    # Tuned stylized Pixar/Fortnite PBR materials (calibrated for AgX + Three.js PBR)
    mat_body = make_principled_mat(
        "Mat_Goopy_Body",
        color=(0.76, 0.008, 0.003, 1.0),  # vibrant #E00A00 red
        roughness=0.34,
        coat_weight=0.16,
        coat_roughness=0.26,
        subsurface_weight=0.06,
        subsurface_scale=0.012,
    )
    mat_eyelid = make_principled_mat(
        "Mat_Goopy_Eyelid",
        color=(0.26, 0.002, 0.001, 1.0),  # rich darker crimson #B50A0A (clearly darker than body!)
        roughness=0.46,
        coat_weight=0.0,
        specular_ior=0.22,
        subsurface_weight=0.0,
    )
    mat_hat = make_principled_mat(
        "Mat_Goopy_Hat",
        color=(1, 1, 1, 1),
        roughness=0.25,
        coat_weight=0.55,
        coat_roughness=0.10,
        specular_ior=0.55,
        image_path=os.path.join(TEX_DIR, "hat_albedo.png"),
    )
    mat_brim = make_principled_mat(
        "Mat_Goopy_Hat_Brim",
        color=(0.032, 0.044, 0.075, 1.0),  # crisp dark slate brim
        roughness=0.28,
        coat_weight=0.40,
        coat_roughness=0.14,
    )
    mat_button = make_principled_mat(
        "Mat_Goopy_Button",
        color=(0.015, 0.025, 0.065, 1.0),  # glossy dark navy #232C47
        roughness=0.10,
        coat_weight=0.95,
        coat_roughness=0.05,
        specular_ior=0.65,
    )
    mat_eye = make_principled_mat(
        "Mat_Goopy_Eye",
        color=(1, 1, 1, 1),
        roughness=0.18,
        coat_weight=0.28,
        coat_roughness=0.08,
        specular_ior=0.40,
        image_path=os.path.join(TEX_DIR, "eye_albedo.png"),
    )
    mat_dark = make_principled_mat(
        "Mat_Goopy_Dark",
        color=(0.007, 0.008, 0.011, 1.0),  # deep matte-satin cartoon black
        roughness=0.60,
        coat_weight=0.04,
        specular_ior=0.25,
    )
    mat_line = make_principled_mat(
        "Mat_Goopy_Black_Line",
        color=(0.007, 0.007, 0.010, 1.0),
        roughness=0.50,
        specular_ior=0.20,
    )
    mat_shoe = make_principled_mat(
        "Mat_Goopy_Shoe",
        color=(0.48, 0.006, 0.004, 1.0),  # rich darker wedge red
        roughness=0.30,
        coat_weight=0.24,
        coat_roughness=0.20,
    )
    mat_outline = make_outline_mat()

    body_obj = build_body(mat_body, char_col)
    hat_dome_obj = build_hat_dome(mat_hat, char_col)
    hat_brim_obj = build_hat_brim(mat_brim, char_col)
    hat_btn_obj = build_hat_button(mat_button, char_col)
    eyes_obj, eye_rims_obj, lid_objs, eye_centers = build_eyes_and_lids(mat_eye, mat_eyelid, mat_line, char_col)
    face_obj = build_face_details(mat_line, char_col)
    arms_obj, arm_joints = build_arms_and_fists(mat_dark, char_col)
    legs_obj, feet_obj, leg_joints = build_legs_and_feet(mat_dark, mat_shoe, char_col)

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

    outline_obj = build_toggleable_outline(
        [
            (body_obj, 0.0065),
            (hat_dome_obj, 0.0055),
            (hat_btn_obj, 0.0040),
            (feet_obj, 0.0040),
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
    print(f"  Goopy_Outline (toggleable): {outline_tris}")
    print(f"  GRAND TOTAL (with outline): {core_tris + outline_tris}")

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
    render_view(cam_obj, (0.0, -2.55, 0.50), target_mid, os.path.join(RENDER_DIR, "front.png"), lens=85.0)
    render_view(cam_obj, (-1.65, -1.95, 0.72), target_mid, os.path.join(RENDER_DIR, "three_quarter.png"), lens=70.0)
    render_view(cam_obj, (-2.55, 0.0, 0.50), target_mid, os.path.join(RENDER_DIR, "side.png"), lens=85.0)
    render_view(cam_obj, (0.0, 2.55, 0.50), target_mid, os.path.join(RENDER_DIR, "back.png"), lens=85.0)

    dist = 2.45
    elev = math.radians(50.0)
    render_view(
        cam_obj,
        (0.0, -dist * math.cos(elev), 0.45 + dist * math.sin(elev)),
        (0.0, 0.0, 0.45),
        os.path.join(RENDER_DIR, "top_down.png"),
        lens=55.0,
    )

    apply_punch_test_pose(arm_obj)
    render_view(cam_obj, (-1.65, -2.05, 0.70), target_mid, os.path.join(RENDER_DIR, "rig_pose.png"), lens=65.0)

    reset_pose(arm_obj)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print("ALL DONE")


if __name__ == "__main__":
    main()
