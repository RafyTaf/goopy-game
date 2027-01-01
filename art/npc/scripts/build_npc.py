import bpy
import bmesh
import math
import os
import numpy as np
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


def np_to_blender_image(name, arr_rgba, is_data=False):
    h, w, _ = arr_rgba.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    if is_data:
        img.colorspace_settings.name = "Non-Color"
    else:
        img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(np.clip(arr_rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.pack()
    return img


def make_textured_mat(name, color_img, rough_img=None, metallic=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (450, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (120, 0)
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.14

    tex_col = nt.nodes.new("ShaderNodeTexImage")
    tex_col.location = (-220, 120)
    tex_col.image = color_img
    nt.links.new(tex_col.outputs["Color"], bsdf.inputs["Base Color"])

    if rough_img is not None:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.location = (-220, -160)
        tex_r.image = rough_img
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = 0.45

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


# --- PROCEDURAL CRISP CARTOON DAMAGE TEXTURE PAINTERS ---
def _paint_ellipse(buf, rough_buf, cx, cy, rx, ry, color, alpha=1.0, softness=0.35, rough_val=None, angle=0.0):
    h, w, _ = buf.shape
    ys, xs = np.mgrid[0:h, 0:w]
    u = xs / float(w)
    v = ys / float(h)
    dx = u - cx
    dy = v - cy
    if angle != 0.0:
        ca, sa = math.cos(angle), math.sin(angle)
        dx, dy = dx * ca - dy * sa, dx * sa + dy * ca
    dist = np.sqrt((dx / max(rx, 1e-5)) ** 2 + (dy / max(ry, 1e-5)) ** 2)
    inner = max(0.0, 1.0 - softness)
    mask = np.clip((1.0 - dist) / max(1.0 - inner, 1e-4), 0.0, 1.0)
    mask = mask * mask * (3.0 - 2.0 * mask) * alpha
    m3 = mask[:, :, None]
    buf[:, :, :3] = buf[:, :, :3] * (1.0 - m3) + np.array(color, dtype=np.float32) * m3
    if rough_buf is not None and rough_val is not None:
        rough_buf[:, :, :3] = rough_buf[:, :, :3] * (1.0 - m3) + rough_val * m3


def _paint_segment(buf, rough_buf, x0, y0, x1, y1, width, color, alpha=1.0, softness=0.3, rough_val=None):
    h, w, _ = buf.shape
    ys, xs = np.mgrid[0:h, 0:w]
    u = xs / float(w)
    v = ys / float(h)
    vx, vy = x1 - x0, y1 - y0
    l2 = vx * vx + vy * vy + 1e-9
    t = np.clip(((u - x0) * vx + (v - y0) * vy) / l2, 0.0, 1.0)
    px = x0 + t * vx
    py = y0 + t * vy
    d = np.sqrt((u - px) ** 2 + (v - py) ** 2) / max(width, 1e-5)
    inner = max(0.0, 1.0 - softness)
    mask = np.clip((1.0 - d) / max(1.0 - inner, 1e-4), 0.0, 1.0)
    mask = mask * mask * (3.0 - 2.0 * mask) * alpha
    m3 = mask[:, :, None]
    buf[:, :, :3] = buf[:, :, :3] * (1.0 - m3) + np.array(color, dtype=np.float32) * m3
    if rough_buf is not None and rough_val is not None:
        rough_buf[:, :, :3] = rough_buf[:, :, :3] * (1.0 - m3) + rough_val * m3


def build_face_textures():
    W, H = 512, 512
    # Warm skin base (sRGB values)
    col = np.zeros((H, W, 4), dtype=np.float32)
    col[:, :, 0] = 0.94
    col[:, :, 1] = 0.72
    col[:, :, 2] = 0.56
    col[:, :, 3] = 1.0
    rough = np.full((H, W, 4), 0.50, dtype=np.float32)
    rough[:, :, 3] = 1.0

    # Subtle soot/grime on cheeks & forehead
    _paint_ellipse(col, rough, 0.50, 0.68, 0.14, 0.06, (0.58, 0.44, 0.36), alpha=0.22, softness=0.85, rough_val=0.68)
    _paint_ellipse(col, rough, 0.58, 0.42, 0.08, 0.06, (0.52, 0.38, 0.30), alpha=0.28, softness=0.8, rough_val=0.70)
    _paint_ellipse(col, rough, 0.42, 0.36, 0.07, 0.05, (0.48, 0.34, 0.28), alpha=0.24, softness=0.8, rough_val=0.68)

    # 1) SWOLLEN BLACK EYE around Pip's left eye (x=-0.075 -> u=0.438, v=0.54)
    _paint_ellipse(col, rough, 0.434, 0.538, 0.062, 0.078, (0.72, 0.56, 0.28), alpha=0.55, softness=0.85, rough_val=0.45)  # yellow-green outer bruise
    _paint_ellipse(col, rough, 0.436, 0.540, 0.050, 0.064, (0.36, 0.11, 0.30), alpha=0.88, softness=0.65, rough_val=0.38)  # deep plum bruise
    _paint_ellipse(col, rough, 0.438, 0.544, 0.036, 0.046, (0.16, 0.04, 0.20), alpha=0.92, softness=0.55, rough_val=0.34)  # dark indigo inner ring
    # Small blood vessel pop / abrasion under the black eye
    _paint_segment(col, rough, 0.415, 0.495, 0.448, 0.485, 0.005, (0.56, 0.04, 0.05), alpha=0.85, softness=0.3, rough_val=0.14)

    # 2) SPLIT BLEEDING RIGHT EYEBROW (x=+0.075 -> u=0.562, v=0.70)
    _paint_ellipse(col, rough, 0.568, 0.705, 0.032, 0.022, (0.48, 0.14, 0.16), alpha=0.70, softness=0.7)  # swollen red brow bruise
    _paint_segment(col, rough, 0.552, 0.718, 0.584, 0.692, 0.0075, (0.36, 0.01, 0.02), alpha=0.98, softness=0.22, rough_val=0.10)  # deep gash
    _paint_segment(col, rough, 0.556, 0.714, 0.580, 0.694, 0.004, (0.76, 0.03, 0.04), alpha=0.95, softness=0.2, rough_val=0.08)   # fresh arterial edge
    # Two crisp glossy blood drips running down temple & right cheek!
    _paint_segment(col, rough, 0.578, 0.695, 0.586, 0.585, 0.0055, (0.58, 0.02, 0.03), alpha=0.95, softness=0.22, rough_val=0.09)
    _paint_segment(col, rough, 0.586, 0.585, 0.582, 0.470, 0.0042, (0.52, 0.015, 0.025), alpha=0.92, softness=0.22, rough_val=0.09)
    _paint_ellipse(col, rough, 0.582, 0.464, 0.007, 0.010, (0.62, 0.02, 0.03), alpha=0.96, softness=0.2, rough_val=0.08)  # teardrop bead
    # Secondary thinner drip closer to eye
    _paint_segment(col, rough, 0.562, 0.704, 0.566, 0.620, 0.0038, (0.64, 0.025, 0.03), alpha=0.90, softness=0.25, rough_val=0.10)
    _paint_ellipse(col, rough, 0.566, 0.616, 0.0055, 0.008, (0.66, 0.02, 0.03), alpha=0.94, softness=0.2, rough_val=0.09)

    # 3) NOSEBRIDGE SCRAPE + NOSEBLEED TRICKLE (u=0.50, v=0.44..0.35)
    _paint_segment(col, rough, 0.486, 0.495, 0.514, 0.475, 0.006, (0.54, 0.06, 0.06), alpha=0.80, softness=0.35, rough_val=0.18)
    _paint_segment(col, rough, 0.505, 0.435, 0.508, 0.365, 0.0045, (0.62, 0.02, 0.03), alpha=0.95, softness=0.2, rough_val=0.09)
    _paint_ellipse(col, rough, 0.508, 0.362, 0.006, 0.008, (0.56, 0.015, 0.025), alpha=0.95, softness=0.2, rough_val=0.09)

    # 4) BUSTED BLEEDING LIP & CHIN DRIP (u=0.48, v=0.32..0.19)
    _paint_ellipse(col, rough, 0.480, 0.322, 0.018, 0.014, (0.48, 0.05, 0.08), alpha=0.85, softness=0.5, rough_val=0.15)
    _paint_segment(col, rough, 0.472, 0.328, 0.486, 0.312, 0.005, (0.38, 0.01, 0.02), alpha=0.96, softness=0.2, rough_val=0.09)
    _paint_segment(col, rough, 0.482, 0.314, 0.478, 0.215, 0.0052, (0.60, 0.02, 0.03), alpha=0.95, softness=0.2, rough_val=0.09)
    _paint_ellipse(col, rough, 0.478, 0.210, 0.007, 0.011, (0.66, 0.02, 0.03), alpha=0.96, softness=0.2, rough_val=0.08)

    # 5) CHEEK ROAD-RASH SCRAPE + BLOOD SMEAR (right cheek)
    _paint_ellipse(col, rough, 0.548, 0.395, 0.034, 0.024, (0.58, 0.10, 0.10), alpha=0.58, softness=0.75, rough_val=0.22, angle=-0.3)
    _paint_segment(col, rough, 0.530, 0.410, 0.562, 0.382, 0.004, (0.54, 0.02, 0.03), alpha=0.85, softness=0.25, rough_val=0.12)
    _paint_segment(col, rough, 0.535, 0.396, 0.566, 0.372, 0.0035, (0.48, 0.02, 0.03), alpha=0.82, softness=0.25, rough_val=0.12)

    return np_to_blender_image("Tex_Pip_Face", col, False), np_to_blender_image("Tex_Pip_Face_Rough", rough, True)


def build_vest_textures():
    W, H = 512, 512
    # Tangerine vest base
    col = np.zeros((H, W, 4), dtype=np.float32)
    col[:, :, 0] = 0.92
    col[:, :, 1] = 0.42
    col[:, :, 2] = 0.10
    col[:, :, 3] = 1.0
    rough = np.full((H, W, 4), 0.38, dtype=np.float32)
    rough[:, :, 3] = 1.0

    # Grime & scorch stains
    _paint_ellipse(col, rough, 0.50, 0.25, 0.28, 0.16, (0.20, 0.13, 0.09), alpha=0.45, softness=0.85, rough_val=0.72)
    _paint_ellipse(col, rough, 0.38, 0.65, 0.15, 0.14, (0.18, 0.12, 0.09), alpha=0.38, softness=0.85, rough_val=0.70)
    _paint_ellipse(col, rough, 0.64, 0.52, 0.14, 0.16, (0.16, 0.10, 0.08), alpha=0.40, softness=0.85, rough_val=0.70)

    # Diagonal jagged claw/impact rip across front chest (u around 0.44..0.58)
    _paint_segment(col, rough, 0.44, 0.68, 0.56, 0.46, 0.022, (0.10, 0.08, 0.10), alpha=0.96, softness=0.18, rough_val=0.78)
    _paint_segment(col, rough, 0.45, 0.66, 0.55, 0.48, 0.011, (0.48, 0.02, 0.03), alpha=0.95, softness=0.2, rough_val=0.12)
    # Parallel scratch tear
    _paint_segment(col, rough, 0.47, 0.72, 0.58, 0.52, 0.012, (0.12, 0.09, 0.10), alpha=0.92, softness=0.2, rough_val=0.76)
    _paint_segment(col, rough, 0.475, 0.71, 0.575, 0.53, 0.006, (0.58, 0.02, 0.03), alpha=0.92, softness=0.2, rough_val=0.10)

    # Heavy soaked bloodstain spreading around the slash & right ribs
    _paint_ellipse(col, rough, 0.51, 0.54, 0.075, 0.095, (0.40, 0.02, 0.03), alpha=0.82, softness=0.72, rough_val=0.16)
    _paint_ellipse(col, rough, 0.44, 0.38, 0.068, 0.078, (0.44, 0.02, 0.03), alpha=0.76, softness=0.72, rough_val=0.16)

    # Blood drips from collar/chin onto upper chest
    _paint_segment(col, rough, 0.49, 0.92, 0.485, 0.74, 0.008, (0.54, 0.02, 0.03), alpha=0.94, softness=0.25, rough_val=0.10)
    _paint_segment(col, rough, 0.52, 0.94, 0.525, 0.80, 0.006, (0.58, 0.02, 0.03), alpha=0.92, softness=0.25, rough_val=0.10)
    _paint_ellipse(col, rough, 0.485, 0.73, 0.011, 0.015, (0.58, 0.02, 0.03), alpha=0.95, softness=0.2, rough_val=0.09)

    # Splatter drops
    for sx, sy, sr in [(0.42, 0.60, 0.010), (0.57, 0.42, 0.012), (0.59, 0.62, 0.008), (0.46, 0.46, 0.014), (0.54, 0.32, 0.011)]:
        _paint_ellipse(col, rough, sx, sy, sr, sr * 1.2, (0.52, 0.02, 0.03), alpha=0.90, softness=0.25, rough_val=0.11)

    return np_to_blender_image("Tex_Pip_Vest", col, False), np_to_blender_image("Tex_Pip_Vest_Rough", rough, True)


def build_suit_textures():
    W, H = 512, 512
    # Dirty, scuffed cream jumpsuit with organic grime, fabric tears & streaks (no polka-dots!)
    col = np.zeros((H, W, 4), dtype=np.float32)
    col[:, :, 0] = 0.85
    col[:, :, 1] = 0.81
    col[:, :, 2] = 0.74
    col[:, :, 3] = 1.0
    rough = np.full((H, W, 4), 0.50, dtype=np.float32)
    rough[:, :, 3] = 1.0

    # Broad soot/grease washes so limbs look genuinely scuffed & dusty
    for gx, gy, rx, ry, a in [
        (0.50, 0.28, 0.34, 0.16, 0.38),
        (0.24, 0.62, 0.26, 0.20, 0.32),
        (0.76, 0.48, 0.28, 0.18, 0.35),
        (0.50, 0.82, 0.32, 0.14, 0.26),
    ]:
        _paint_ellipse(col, rough, gx, gy, rx, ry, (0.34, 0.29, 0.24), alpha=a, softness=0.92, rough_val=0.74)

    # Diagonal jagged scrape / cloth rip with dark lining & smeared blood (organic, not circular!)
    _paint_segment(col, rough, 0.36, 0.56, 0.58, 0.42, 0.016, (0.14, 0.11, 0.12), alpha=0.82, softness=0.35, rough_val=0.76)
    _paint_segment(col, rough, 0.38, 0.55, 0.56, 0.43, 0.008, (0.48, 0.03, 0.04), alpha=0.86, softness=0.35, rough_val=0.16)
    _paint_ellipse(col, rough, 0.48, 0.48, 0.11, 0.045, (0.44, 0.04, 0.05), alpha=0.45, softness=0.85, rough_val=0.22, angle=-0.55)

    # Subtle dried-blood hand smear on the opposite side
    _paint_segment(col, rough, 0.66, 0.70, 0.74, 0.56, 0.012, (0.42, 0.04, 0.04), alpha=0.50, softness=0.65, rough_val=0.24)
    _paint_segment(col, rough, 0.70, 0.68, 0.78, 0.54, 0.010, (0.38, 0.04, 0.04), alpha=0.45, softness=0.65, rough_val=0.26)

    # Subtle worn knee/cuff grime near bottom edge (no loud red ring!)
    _paint_ellipse(col, rough, 0.50, 0.08, 0.55, 0.09, (0.32, 0.18, 0.16), alpha=0.48, softness=0.85, rough_val=0.62)

    return np_to_blender_image("Tex_Pip_Suit", col, False), np_to_blender_image("Tex_Pip_Suit_Rough", rough, True)


def assign_cylindrical_uv(mesh, center_xy, z_min, z_max):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    cx, cy = center_xy
    span = max(z_max - z_min, 1e-4)
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            ang = math.atan2(co.x - cx, -(co.y - cy))  # 0 at front (-Y)
            u = 0.5 + ang / (2.0 * math.pi)
            v = max(0.01, min(0.99, (co.z - z_min) / span))
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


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

    # Baked crisp damage textures
    img_face, img_face_r = build_face_textures()
    img_vest, img_vest_r = build_vest_textures()
    img_suit, img_suit_r = build_suit_textures()

    mat_face = make_textured_mat("Mat_Skin_Beaten", img_face, img_face_r, coat=0.10)
    mat_vest = make_textured_mat("Mat_Vest_Beaten", img_vest, img_vest_r, coat=0.12)
    mat_suit = make_textured_mat("Mat_Suit_Beaten", img_suit, img_suit_r)

    mat_skin_neck = make_mat("Mat_Skin_Neck", (0.90, 0.66, 0.50, 1.0), roughness=0.48)
    mat_bruise_lid = make_mat("Mat_Bruise_Lid", (0.34, 0.11, 0.28, 1.0), roughness=0.42)
    mat_hair = make_mat("Mat_Hair", (0.22, 0.11, 0.06, 1.0), roughness=0.52)
    mat_cyan = make_mat("Mat_Cyan", (0.12, 0.72, 0.88, 1.0), roughness=0.32, coat=0.18)
    mat_cyan_cracked = make_mat("Mat_Cyan_Cracked", (0.95, 0.36, 0.15, 1.0), roughness=0.25, emission=(1.0, 0.32, 0.10, 1.0), emission_strength=1.8)
    mat_slate = make_mat("Mat_Slate", (0.15, 0.18, 0.24, 1.0), roughness=0.44, metallic=0.15)
    mat_eye_white = make_mat("Mat_EyeWhite", (0.97, 0.94, 0.94, 1.0), roughness=0.15, coat=0.3)
    mat_eye_dark = make_mat("Mat_EyeDark", (0.04, 0.06, 0.12, 1.0), roughness=0.10, coat=0.4)
    mat_mouth = make_mat("Mat_Mouth", (0.42, 0.05, 0.06, 1.0), roughness=0.20, coat=0.25)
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
    assign_cylindrical_uv(hips_obj.data, (0.0, 0.0), Z_HIP - 0.15, Z_HIP + 0.15)

    bm_belt = bmesh.new()
    bm_torus(bm_belt, (0, 0, Z_HIP + 0.04), 0.175, 0.032, maj_segs=24, min_segs=10)
    bm_box(bm_belt, (0, -0.185, Z_HIP + 0.04), 0.085, 0.04, 0.065, bevel=0.01)
    belt_obj = create_mesh("NPC_Belt", bm_belt, mat_slate, char_col)

    bm_buckle = bmesh.new()
    bm_box(bm_buckle, (0, -0.204, Z_HIP + 0.04), 0.045, 0.015, 0.032, bevel=0.005)
    buckle_obj = create_mesh("NPC_Buckle", bm_buckle, mat_cyan, char_col)

    bm_torso = bmesh.new()
    bm_capsule(bm_torso, (0, 0, Z_HIP + 0.05), (0, 0, Z_CHEST), 0.17, 0.185, segs=22, rings=6)
    torso_obj = create_mesh("NPC_Torso", bm_torso, mat_suit, char_col)
    assign_cylindrical_uv(torso_obj.data, (0.0, 0.0), Z_HIP, Z_CHEST + 0.06)

    bm_vest = bmesh.new()
    bm_capsule(bm_vest, (0, 0, Z_SPINE - 0.03), (0, 0, Z_CHEST - 0.02), 0.195, 0.212, segs=24, rings=6)
    bm_box(bm_vest, (0, 0.17, Z_SPINE + 0.08), 0.24, 0.11, 0.24, bevel=0.035)
    vest_obj = create_mesh("NPC_Vest", bm_vest, mat_vest, char_col)
    assign_cylindrical_uv(vest_obj.data, (0.0, 0.0), Z_SPINE - 0.12, Z_CHEST + 0.12)

    bm_collar = bmesh.new()
    bm_torus(bm_collar, (0, 0, Z_NECK - 0.01), 0.155, 0.040, maj_segs=24, min_segs=10)
    bm_box(bm_collar, (-0.08, -0.212, Z_CHEST - 0.04), 0.070, 0.022, 0.046, rot=Euler((0.08, 0, 0.2)), bevel=0.006)
    collar_obj = create_mesh("NPC_Collar", bm_collar, mat_cyan, char_col)

    bm_neck = bmesh.new()
    bm_capsule(bm_neck, (0, 0, Z_NECK - 0.01), (0, 0, Z_HEAD - 0.12), 0.065, 0.068, segs=16, rings=4)
    neck_obj = create_mesh("NPC_Neck", bm_neck, mat_skin_neck, char_col)

    # --- HEAD & FACE (with baked beaten-up face texture!) ---
    bm_head = bmesh.new()
    bm_sphere(bm_head, (0, 0, Z_HEAD), 0.215, 0.205, 0.225, segs=32, rings=22)
    bm_sphere(bm_head, (-0.21, 0.01, Z_HEAD - 0.01), 0.042, 0.035, 0.055, segs=14, rings=10)
    bm_sphere(bm_head, (0.21, 0.01, Z_HEAD - 0.01), 0.042, 0.035, 0.055, segs=14, rings=10)
    bm_sphere(bm_head, (0, -0.205, Z_HEAD - 0.025), 0.028, 0.032, 0.022, segs=12, rings=8)
    head_obj = create_mesh("NPC_Head", bm_head, mat_face, char_col)
    assign_cylindrical_uv(head_obj.data, (0.0, 0.0), Z_HEAD - 0.24, Z_HEAD + 0.24)

    # Swollen bruised half-shut eyelid over his left black eye (flush with socket!)
    bm_lid = bmesh.new()
    bm_sphere(bm_lid, (-0.075, -0.184, Z_HEAD + 0.044), 0.050, 0.022, 0.024, segs=18, rings=12, rot=Euler((0.18, 0.14, 0.24)))
    bm_sphere(bm_lid, (-0.075, -0.182, Z_HEAD - 0.017), 0.046, 0.019, 0.014, segs=16, rings=10, rot=Euler((-0.15, 0.08, 0.24)))
    lid_obj = create_mesh("NPC_BruisedLid", bm_lid, mat_bruise_lid, char_col)

    bm_eyew = bmesh.new()
    # Left eye slightly squinted under swollen lid; right eye wide & frazzled
    bm_sphere(bm_eyew, (-0.075, -0.184, Z_HEAD + 0.016), 0.042, 0.022, 0.038, rot=Euler((0, 0, 0.25)))
    bm_sphere(bm_eyew, (0.075, -0.184, Z_HEAD + 0.02), 0.046, 0.024, 0.056, rot=Euler((0, 0, -0.25)))
    bm_sphere(bm_eyew, (-0.064, -0.207, Z_HEAD + 0.026), 0.009, 0.007, 0.009, segs=10, rings=8)
    bm_sphere(bm_eyew, (0.086, -0.210, Z_HEAD + 0.038), 0.011, 0.008, 0.011, segs=10, rings=8)
    eyew_obj = create_mesh("NPC_EyesWhite", bm_eyew, mat_eye_white, char_col)

    bm_eyed = bmesh.new()
    bm_sphere(bm_eyed, (-0.073, -0.195, Z_HEAD + 0.016), 0.025, 0.015, 0.028, rot=Euler((0, 0, 0.22)))
    bm_sphere(bm_eyed, (0.073, -0.197, Z_HEAD + 0.02), 0.028, 0.016, 0.036, rot=Euler((0, 0, -0.22)))
    # Worried, slightly furrowed brows
    bm_capsule(bm_eyed, (-0.115, -0.178, Z_HEAD + 0.088), (-0.042, -0.196, Z_HEAD + 0.105), 0.012, 0.011, segs=10, rings=4)
    bm_capsule(bm_eyed, (0.115, -0.178, Z_HEAD + 0.090), (0.042, -0.196, Z_HEAD + 0.107), 0.012, 0.011, segs=10, rings=4)
    eyed_obj = create_mesh("NPC_EyesDark", bm_eyed, mat_eye_dark, char_col)

    # Wincing/busted mouth
    bm_mouth = bmesh.new()
    bm_capsule(bm_mouth, (-0.046, -0.188, Z_HEAD - 0.086), (0.0, -0.198, Z_HEAD - 0.078), 0.011, 0.012, segs=10, rings=4)
    bm_capsule(bm_mouth, (0.0, -0.198, Z_HEAD - 0.078), (0.046, -0.188, Z_HEAD - 0.090), 0.012, 0.010, segs=10, rings=4)
    mouth_obj = create_mesh("NPC_Mouth", bm_mouth, mat_mouth, char_col)

    # Slightly mussed hair from getting roughed up
    bm_hair = bmesh.new()
    bm_sphere(bm_hair, (0.0, 0.035, Z_HEAD + 0.075), 0.225, 0.215, 0.185, segs=24, rings=14)
    bm_sphere(bm_hair, (-0.15, 0.02, Z_HEAD + 0.09), 0.11, 0.11, 0.10, segs=16, rings=10)
    bm_sphere(bm_hair, (0.15, 0.02, Z_HEAD + 0.09), 0.11, 0.11, 0.10, segs=16, rings=10)
    bm_capsule(bm_hair, (-0.08, -0.11, Z_HEAD + 0.19), (-0.18, -0.16, Z_HEAD + 0.12), 0.062, 0.026, segs=14, rings=5)
    bm_capsule(bm_hair, (0.02, -0.10, Z_HEAD + 0.21), (-0.06, -0.20, Z_HEAD + 0.15), 0.068, 0.028, segs=14, rings=5)
    bm_capsule(bm_hair, (0.10, -0.09, Z_HEAD + 0.20), (0.15, -0.18, Z_HEAD + 0.15), 0.055, 0.024, segs=14, rings=5)
    bm_sphere(bm_hair, (0.0, 0.14, Z_HEAD - 0.02), 0.18, 0.11, 0.15, segs=18, rings=12)
    hair_obj = create_mesh("NPC_Hair", bm_hair, mat_hair, char_col)

    # CRACKED HEADSET (bent broken antenna + cracked ear-cup!)
    bm_headset = bmesh.new()
    bm_sphere(bm_headset, (0.228, 0.005, Z_HEAD - 0.005), 0.042, 0.062, 0.068, segs=16, rings=10)
    # Lower intact antenna stalk
    bm_capsule(bm_headset, (0.23, 0.005, Z_HEAD + 0.04), (0.248, 0.015, Z_HEAD + 0.14), 0.011, 0.009, segs=10, rings=4)
    # Bent/snapped upper antenna segment!
    bm_capsule(bm_headset, (0.248, 0.015, Z_HEAD + 0.14), (0.315, 0.045, Z_HEAD + 0.215), 0.009, 0.007, segs=10, rings=4)
    # Slightly askew boom mic
    bm_capsule(bm_headset, (0.22, -0.03, Z_HEAD - 0.03), (0.11, -0.202, Z_HEAD - 0.095), 0.009, 0.008, segs=10, rings=4)
    headset_obj = create_mesh("NPC_Headset", bm_headset, mat_slate, char_col)

    # Faulty orange-red warning glow on cracked antenna tip + half-lit cyan ear ring
    bm_ant_glow = bmesh.new()
    bm_sphere(bm_ant_glow, (0.320, 0.048, Z_HEAD + 0.220), 0.024, 0.024, 0.024, segs=12, rings=8)
    bm_torus(bm_ant_glow, (0.252, 0.005, Z_HEAD - 0.005), 0.036, 0.009, maj_segs=16, min_segs=8, rot=Euler((0, math.pi * 0.5, 0)))
    ant_glow_obj = create_mesh("NPC_AntennaGlow", bm_ant_glow, mat_cyan_cracked, char_col)

    # --- ARMS ---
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
        assign_cylindrical_uv(ua_obj.data, (p_sh.x, p_sh.y), p_el.z - 0.04, p_sh.z + 0.06)

        bm_la = bmesh.new()
        bm_capsule(bm_la, p_el, p_wr, 0.046, 0.040, segs=14, rings=5)
        la_obj = create_mesh(f"NPC_LowerArm_{side}", bm_la, mat_suit, char_col)
        # Map wrist near v=0.05..0.18 so bloodied/chafed cuff redness wraps right around the wrist!
        assign_cylindrical_uv(la_obj.data, (p_wr.x, p_wr.y), p_wr.z - 0.02, p_el.z + 0.03)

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
        assign_cylindrical_uv(th_obj.data, (p_hi.x, p_hi.y), p_kn.z - 0.03, p_hi.z + 0.04)

        bm_sh = bmesh.new()
        bm_capsule(bm_sh, p_kn, p_an, 0.060, 0.052, segs=16, rings=5)
        sh_obj = create_mesh(f"NPC_Shin_{side}", bm_sh, mat_suit, char_col)
        assign_cylindrical_uv(sh_obj.data, (p_kn.x, p_kn.y), p_an.z - 0.02, p_kn.z + 0.04)

        bm_fo = bmesh.new()
        bm_sphere(bm_fo, p_fo, 0.068, 0.105, 0.058, segs=16, rings=10)
        bm_capsule(bm_fo, (p_an.x, p_an.y, p_an.z + 0.04), (p_an.x, p_an.y, p_an.z - 0.03), 0.062, 0.064, segs=14, rings=4)
        fo_obj = create_mesh(f"NPC_Foot_{side}", bm_fo, mat_slate, char_col)

        leg_objs[side] = (th_obj, sh_obj, fo_obj, p_hi, p_kn, p_an, p_fo)

    # --- ENERGY CUFFS ---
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
    for o in [head_obj, lid_obj, eyew_obj, eyed_obj, mouth_obj, hair_obj, headset_obj, ant_glow_obj]:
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

    # --- ANIMATIONS (13 clips total!) ---
    bpy.context.scene.render.fps = 30
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    def reset_pose():
        for pb in arm_obj.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
            pb.scale = (1, 1, 1)

    def key_all(frame):
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert("location", frame=frame)
            pb.keyframe_insert("rotation_euler", frame=frame)
            pb.keyframe_insert("scale", frame=frame)

    def set_world_rot(name, deg_xyz, loc=(0, 0, 0), scale=(1, 1, 1)):
        pb = arm_obj.pose.bones[name]
        b = pb.bone
        e = Euler([math.radians(a) for a in deg_xyz], "XYZ")
        R_world = e.to_matrix()
        R_rest = b.matrix_local.to_3x3()
        R_local = R_rest.transposed() @ R_world @ R_rest
        pb.rotation_euler = R_local.to_euler("XYZ")
        pb.location = Vector(loc)
        pb.scale = Vector(scale)

    def build_clip(name, frame_end, fn):
        act = bpy.data.actions.new(name=name)
        arm_obj.animation_data.action = act
        fn(frame_end)
        for fc in act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.frame_end = frame_end
        track.mute = True
        arm_obj.animation_data.action = None
        return act

    # 1. Captive_Idle (60f) — kneeling ON the floor (knees + shins down), wrists bound in glowing
    #    cuffs BEHIND his back, head hanging, ragged breathing, struggling against the cuffs, flinching.
    def captive_pose(breath=0.0, struggle=0.0, flinch=0.0, sway=0.0):
        reset_pose()
        # hips local +Y is world -Z: negative lowers the body until knees/shins rest on the floor
        set_world_rot("hips", (6 + 1.5 * breath, 0, 2.0 * sway), loc=(0, -0.236 + 0.004 * breath, 0.012 * struggle))
        set_world_rot("spine", (24 + 3.2 * breath + 9 * flinch - 4 * struggle, 0, 3.0 * sway))
        set_world_rot("head", (27 + 3 * breath + 12 * flinch - 6 * struggle, 5 * sway, 6 * sway - 4 * struggle))
        set_world_rot("thigh.L", (-4, 0, -6))
        set_world_rot("shin.L", (92, 0, 0))
        set_world_rot("foot.L", (-80, 0, 0))
        set_world_rot("thigh.R", (-4, 0, 6))
        set_world_rot("shin.R", (92, 0, 0))
        set_world_rot("foot.R", (-80, 0, 0))
        # arms pulled back, forearms crossed behind the lower back
        set_world_rot("upper_arm.L", (60 + 7 * struggle - 5 * flinch, 0, -25 - 3 * struggle))
        set_world_rot("lower_arm.L", (60 + 4 * struggle, 0, -40))
        set_world_rot("upper_arm.R", (60 + 7 * struggle - 5 * flinch, 0, 25 + 3 * struggle))
        set_world_rot("lower_arm.R", (60 + 4 * struggle, 0, 40))
        # cuffs follow the bound wrists behind the back
        set_world_rot("cuffs", (0, 0, 0), loc=(0.004 * struggle, 0.15, -0.63 + 0.006 * breath))

    def anim_captive_idle(end_f):
        # (frame, breath, struggle, flinch, sway)
        keys = [
            (1, 0.0, 0.0, 0.0, 0.0),
            (7, 1.0, 0.0, 0.0, 0.3),
            (11, 0.2, 0.0, 0.0, 0.1),
            (15, 0.9, 0.0, 0.0, -0.3),
            (20, -0.3, 0.0, 0.0, -0.5),
            (24, 0.3, 0.8, 0.0, 0.4),
            (27, 0.5, 0.2, 0.0, -0.6),
            (30, 0.2, 1.0, 0.0, 0.7),
            (34, 0.0, 0.1, 0.0, 0.0),
            (40, 1.0, 0.0, 0.0, 0.2),
            (44, -0.2, 0.0, 1.0, -0.2),
            (48, 0.4, 0.0, 0.35, 0.1),
            (53, 0.8, 0.0, 0.0, 0.0),
            (end_f, 0.0, 0.0, 0.0, 0.0),
        ]
        for f, b, st, fl, sw in keys:
            captive_pose(b, st, fl, sw)
            key_all(f)

    # 2. Freed (36f) — starts from the grounded bound kneel; cuffs drop off, Pip scrambles to his feet
    def anim_freed(end_f):
        captive_pose()
        key_all(1)

        # rising: one knee comes up, the other stays down; feet stay above the floor
        reset_pose()
        set_world_rot("hips", (14, 0, 0), loc=(0, -0.17, 0.0))
        set_world_rot("spine", (14, 0, 0))
        set_world_rot("head", (10, 0, 0))
        set_world_rot("thigh.L", (-30, 0, -5))
        set_world_rot("shin.L", (120, 0, 0))
        set_world_rot("foot.L", (-85, 0, 0))
        set_world_rot("thigh.R", (-8, 0, 6))
        set_world_rot("shin.R", (96, 0, 0))
        set_world_rot("foot.R", (-80, 0, 0))
        set_world_rot("upper_arm.L", (35, 10, -15))
        set_world_rot("lower_arm.L", (40, 0, -25))
        set_world_rot("upper_arm.R", (35, -10, 15))
        set_world_rot("lower_arm.R", (40, 0, 25))
        # cuffs snap open and drop behind him
        set_world_rot("cuffs", (0, 0, 0), loc=(0, 0.17, -0.95))
        key_all(7)

        reset_pose()
        set_world_rot("hips", (10, 0, 0), loc=(0, -0.12, 0.0))
        set_world_rot("spine", (6, 0, 0))
        set_world_rot("head", (-4, 0, 0))
        set_world_rot("thigh.L", (-50, 0, -5))
        set_world_rot("shin.L", (75, 0, 0))
        set_world_rot("foot.L", (-15, 0, 0))
        set_world_rot("thigh.R", (-6, 0, 5))
        set_world_rot("shin.R", (80, 0, 0))
        set_world_rot("foot.R", (-60, 0, 0))
        set_world_rot("upper_arm.L", (10, 50, 0))
        set_world_rot("lower_arm.L", (5, 12, 0))
        set_world_rot("upper_arm.R", (10, -50, 0))
        set_world_rot("lower_arm.R", (5, -12, 0))
        set_world_rot("cuffs", (40, 0, 0), loc=(0, 0.2, -1.2))
        key_all(13)

        reset_pose()
        set_world_rot("hips", (0, 0, 0), loc=(0, 0, 0.03))
        set_world_rot("spine", (-8, 0, 0))
        set_world_rot("head", (-12, 0, 0))
        set_world_rot("upper_arm.L", (-20, 132, 0))
        set_world_rot("lower_arm.L", (-15, 10, 0))
        set_world_rot("upper_arm.R", (-20, -132, 0))
        set_world_rot("lower_arm.R", (-15, -10, 0))
        set_world_rot("cuffs", (70, 0, 0), loc=(0, 0.22, -1.25))
        key_all(20)

        reset_pose()
        set_world_rot("hips", (0, 0, 0), loc=(0, 0, 0))
        set_world_rot("spine", (2, 0, 0))
        set_world_rot("head", (0, 0, 0))
        set_world_rot("upper_arm.L", (-10, 18, 0))
        set_world_rot("lower_arm.L", (-24, -6, 0))
        set_world_rot("upper_arm.R", (-10, -18, 0))
        set_world_rot("lower_arm.R", (-24, 6, 0))
        set_world_rot("cuffs", (70, 0, 0), loc=(0, 0.22, -1.25), scale=(0.001, 0.001, 0.001))
        key_all(26)

        reset_pose()
        set_world_rot("hips", (0, 0, 0), loc=(0, 0, 0))
        set_world_rot("spine", (2, 0, 0))
        set_world_rot("head", (0, 0, 0))
        set_world_rot("upper_arm.L", (-10, 18, 0))
        set_world_rot("lower_arm.L", (-24, -6, 0))
        set_world_rot("upper_arm.R", (-10, -18, 0))
        set_world_rot("lower_arm.R", (-24, 6, 0))
        set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
        key_all(end_f)

    # 3. Idle (60f) — standing gentle breathing
    def anim_idle(end_f):
        for f in [1, 16, 31, 46, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 2.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (0, 1.5 * s, 0), loc=(0, 0, 0.012 * s))
            set_world_rot("spine", (2 + 2 * s, 0, 0))
            set_world_rot("head", (-2 * s, 2.5 * s, 3 * s))
            set_world_rot("upper_arm.L", (-10 - 2 * s, 18 + 2 * s, 0))
            set_world_rot("lower_arm.L", (-24, -6, 0))
            set_world_rot("upper_arm.R", (-10 + 2 * s, -18 - 2 * s, 0))
            set_world_rot("lower_arm.R", (-24, 6, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 4. Talk (48f) — animated talking
    def anim_talk(end_f):
        for f in [1, 10, 20, 30, 39, end_f]:
            t = (f - 1) / (end_f - 1)
            s1 = math.sin(t * 2.0 * math.pi)
            s2 = math.sin(t * 4.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (0, 2 * s1, 0), loc=(0, 0, 0.015 * abs(s1)))
            set_world_rot("spine", (4 + 3 * s1, 0, 5 * s1))
            set_world_rot("head", (5 * s2, 4 * s1, 6 * s1))
            set_world_rot("upper_arm.L", (-42 - 14 * s1, 18, 0))
            set_world_rot("lower_arm.L", (-44 - 16 * s2, 12, 0))
            set_world_rot("upper_arm.R", (-38 + 14 * s1, -18, 0))
            set_world_rot("lower_arm.R", (-46 + 16 * s2, -12, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 5. Wave (48f) — friendly wave
    def anim_wave(end_f):
        for f in [1, 9, 17, 25, 33, 41, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 6.0 * math.pi)
            s1 = math.sin(t * 2.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (0, 2 * s1, 0), loc=(0.012 * s1, 0, 0.015 * abs(s1)))
            set_world_rot("spine", (-3, 3 * s1, -4))
            set_world_rot("head", (-5, -5, 6 * s1))
            set_world_rot("upper_arm.R", (-18, -135 + 10 * s, 0))
            set_world_rot("lower_arm.R", (-12, -22 + 24 * s, 0))
            set_world_rot("hand.R", (0, 16 * s, 0))
            set_world_rot("upper_arm.L", (-10, 16, 0))
            set_world_rot("lower_arm.L", (-26, -6, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 6. Nervous (54f)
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

    # 7. Idle_LookAround (66f) — nervously scanning left and right for threats
    def anim_idle_look_around(end_f):
        for f in [1, 14, 26, 38, 52, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 2.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (2, 0, 6 * s), loc=(0, 0, -0.01 + 0.008 * abs(s)))
            set_world_rot("spine", (5, 2 * s, 10 * s))
            set_world_rot("head", (2, -3 * s, 32 * s))
            set_world_rot("upper_arm.L", (-16, 14, 0))
            set_world_rot("lower_arm.L", (-34, -4, 0))
            set_world_rot("upper_arm.R", (-16, -14, 0))
            set_world_rot("lower_arm.R", (-34, 4, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 8. Idle_RubWrists (60f) — rubbing chafed sore wrists in front of chest
    def anim_idle_rub_wrists(end_f):
        for f in [1, 12, 24, 36, 48, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 2.0 * math.pi)
            s2 = math.sin(t * 4.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (2, 0, 0), loc=(0, 0, -0.012))
            set_world_rot("spine", (8 + 2 * s, 0, 3 * s))
            set_world_rot("head", (14 + 3 * s2, 4 * s, -4))
            set_world_rot("upper_arm.L", (-46, 22, 0))
            set_world_rot("lower_arm.L", (-52 + 8 * s2, 30, 0))
            set_world_rot("upper_arm.R", (-48 + 4 * s2, -20, 0))
            set_world_rot("lower_arm.R", (-56 - 10 * s2, -32, 0))
            set_world_rot("hand.R", (12 * s2, 0, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 9. Idle_ShiftWeight (64f) — shifting weight foot-to-foot, rolling bruised shoulder
    def anim_idle_shift_weight(end_f):
        for f in [1, 16, 32, 48, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 2.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (0, 5 * s, -4 * s), loc=(0.032 * s, 0, -0.008 * abs(s)))
            set_world_rot("spine", (3, -4 * s, 5 * s))
            set_world_rot("head", (2 * abs(s), 5 * s, -6 * s))
            set_world_rot("thigh.L", (-6 * max(0, s), 0, -3))
            set_world_rot("shin.L", (12 * max(0, s), 0, 0))
            set_world_rot("thigh.R", (-6 * max(0, -s), 0, 3))
            set_world_rot("shin.R", (12 * max(0, -s), 0, 0))
            set_world_rot("upper_arm.L", (-12 - 6 * s, 18 + 6 * abs(s), 0))
            set_world_rot("lower_arm.L", (-26, -6, 0))
            set_world_rot("upper_arm.R", (-10 + 6 * s, -18, 0))
            set_world_rot("lower_arm.R", (-24, 6, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 10. Idle_HoldSide (60f) — clutching bruised ribs/side, wincing slightly
    def anim_idle_hold_side(end_f):
        for f in [1, 15, 30, 45, end_f]:
            t = (f - 1) / (end_f - 1)
            s = math.sin(t * 2.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (3, -4, 0), loc=(-0.015, 0, -0.018 + 0.008 * s))
            set_world_rot("spine", (9 + 2 * s, -8, -4))
            set_world_rot("head", (6 + 2 * s, 8, 5))
            # Left arm reaches across to clutch bruised ribs
            set_world_rot("upper_arm.L", (-38, 12, 0))
            set_world_rot("lower_arm.L", (-68, 42, 0))
            # Right arm hangs slightly out for balance
            set_world_rot("upper_arm.R", (-8, -22, 0))
            set_world_rot("lower_arm.R", (-22, 8, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 11. Idle_Sigh (54f) — small relieved inhale and exhale
    def anim_idle_sigh(end_f):
        for f in [1, 14, 24, 38, end_f]:
            t = (f - 1) / (end_f - 1)
            # Quick inhale up to t=0.35, slow relieved drop to t=0.85
            if t < 0.38:
                u = math.sin((t / 0.38) * math.pi * 0.5)
            else:
                u = math.cos(((t - 0.38) / 0.62) * math.pi * 0.5)
            reset_pose()
            set_world_rot("hips", (0, 0, 0), loc=(0, 0, 0.022 * u - 0.010))
            set_world_rot("spine", (6 - 10 * u, 0, 0))
            set_world_rot("head", (6 - 14 * u, 3 * u, 0))
            set_world_rot("upper_arm.L", (-8, 16 + 10 * u, 0))
            set_world_rot("lower_arm.L", (-24, -6, 0))
            set_world_rot("upper_arm.R", (-8, -16 - 10 * u, 0))
            set_world_rot("lower_arm.R", (-24, 6, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 12. Talk_Gesture (48f) — expressive sweeping two-hand emphasis for dialogue variety
    def anim_talk_gesture(end_f):
        for f in [1, 10, 20, 30, 40, end_f]:
            t = (f - 1) / (end_f - 1)
            s1 = math.sin(t * 2.0 * math.pi)
            s2 = math.sin(t * 4.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (0, -2.5 * s1, 0), loc=(0, 0, 0.014 * abs(s1)))
            set_world_rot("spine", (2 - 4 * s1, 3 * s1, -6 * s1))
            set_world_rot("head", (-4 * s1, -5 * s1, 8 * s2))
            set_world_rot("upper_arm.L", (-52 + 12 * s1, 38 + 16 * s1, 0))
            set_world_rot("lower_arm.L", (-36 - 12 * s2, -10, 0))
            set_world_rot("upper_arm.R", (-52 + 12 * s1, -38 - 16 * s1, 0))
            set_world_rot("lower_arm.R", (-36 + 12 * s2, 10, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    # 13. Listen_React (42f) — attentive nod/flinch/tilt when Goopy reacts or player picks a choice
    def anim_listen_react(end_f):
        for f in [1, 10, 20, 31, end_f]:
            t = (f - 1) / (end_f - 1)
            s1 = math.sin(t * 2.0 * math.pi)
            nod = math.sin(t * 4.0 * math.pi)
            reset_pose()
            set_world_rot("hips", (2 * s1, 0, 0), loc=(0, 0.015 * s1, -0.008 * abs(s1)))
            set_world_rot("spine", (4 + 3 * s1, 0, -4 * s1))
            set_world_rot("head", (10 * nod, 8 * s1, 5 * s1))
            set_world_rot("upper_arm.L", (-24 - 8 * s1, 20, 0))
            set_world_rot("lower_arm.L", (-42, 8, 0))
            set_world_rot("upper_arm.R", (-24 - 8 * s1, -20, 0))
            set_world_rot("lower_arm.R", (-42, -8, 0))
            set_world_rot("cuffs", (0, 0, 0), scale=(0.001, 0.001, 0.001))
            key_all(f)

    build_clip("Captive_Idle", 60, anim_captive_idle)
    build_clip("Freed", 36, anim_freed)
    build_clip("Idle", 60, anim_idle)
    build_clip("Talk", 48, anim_talk)
    build_clip("Wave", 48, anim_wave)
    build_clip("Nervous", 54, anim_nervous)
    build_clip("Idle_LookAround", 66, anim_idle_look_around)
    build_clip("Idle_RubWrists", 60, anim_idle_rub_wrists)
    build_clip("Idle_ShiftWeight", 64, anim_idle_shift_weight)
    build_clip("Idle_HoldSide", 60, anim_idle_hold_side)
    build_clip("Idle_Sigh", 54, anim_idle_sigh)
    build_clip("Talk_Gesture", 48, anim_talk_gesture)
    build_clip("Listen_React", 42, anim_listen_react)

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
    print(f"Exported {OUT_GLB} (13 clips)")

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

    add_light("Key", (-2.2, -2.6, 2.8), 185, 2.2, (1.0, 0.97, 0.92), (0, 0, 0.9))
    add_light("Fill", (2.4, -1.8, 1.6), 80, 2.8, (0.72, 0.85, 1.0), (0, 0, 0.9))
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

    # 1) Standing full-body 3/4 preview (Idle_HoldSide pose showing bruised/bloodied vest & face!)
    arm_obj.animation_data.action = bpy.data.actions["Idle_HoldSide"]
    scene.frame_set(15)
    render_shot((-1.35, -2.70, 1.12), (0.0, 0.0, 0.86), OUT_PREVIEW, 768, 768, lens=58.0)

    # 2) Portrait bust shot (beaten-up face, black eye, split bleeding brow, busted lip, cracked headset!)
    arm_obj.animation_data.action = bpy.data.actions["Idle"]
    scene.frame_set(1)
    render_shot((-0.28, -1.56, 1.35), (0.0, 0.0, 1.26), OUT_PORTRAIT, 256, 256, lens=74.0)

    # 3) Captive kneeling preview
    arm_obj.animation_data.action = bpy.data.actions["Captive_Idle"]
    scene.frame_set(16)
    render_shot((-1.30, -2.50, 0.98), (0.0, 0.0, 0.62), OUT_BOUND_PREVIEW, 640, 640, lens=56.0)

    print("NPC BUILD COMPLETE")


if __name__ == "__main__":
    build_npc()
