"""
Build all 3D space arena & environment assets for Goopy Game in Blender 4.2 LTS.
Purple-leaning cosmic theme with crisp beveled geometry, stylized materials,
and Goopy-matching bold black cartoon ink outlines (solidify + flipped normals + backface culling).

Outputs:
  - art/space/*.blend
  - public/models/space_platform.glb
  - public/models/space_crystal.glb
  - public/models/space_planet_ringed.glb
  - public/models/space_planet_moon.glb
  - public/models/space_asteroid.glb
  - public/models/space_ufo.glb
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
SPACE_DIR = os.path.dirname(SCRIPT_DIR)
REPO_DIR = os.path.dirname(os.path.dirname(SPACE_DIR))
OUT_MODELS_DIR = os.path.join(REPO_DIR, "public", "models")

os.makedirs(SPACE_DIR, exist_ok=True)
os.makedirs(OUT_MODELS_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(
    name,
    color=(0.5, 0.5, 0.5, 1.0),
    roughness=0.45,
    metallic=0.1,
    emission=None,
    emission_strength=0.0,
    backface_cull=False,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = backface_cull
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.38
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_outline_mat(name="Mat_Ink_Outline"):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.008, 0.006, 0.016, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.98
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def set_smooth(obj, smooth=True):
    if obj.type != "MESH":
        return
    for p in obj.data.polygons:
        p.use_smooth = smooth


def add_outline(obj, outline_mat, thickness=0.045):
    """Add crisp cartoon black outline via Solidify modifier with flipped normals."""
    if len(obj.data.materials) == 0:
        obj.data.materials.append(outline_mat)
    mat_idx = len(obj.data.materials)
    obj.data.materials.append(outline_mat)

    mod = obj.modifiers.new(name="InkOutline", type="SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1.0
    mod.use_flip_normals = True
    mod.use_rim = False
    mod.material_offset = mat_idx
    mod.use_even_offset = True


def add_bevel(obj, width=0.06, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)


def link_mesh(name, bm, mat, smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    set_smooth(obj, smooth)
    return obj


def export_asset(name):
    blend_path = os.path.join(SPACE_DIR, f"{name}.blend")
    glb_path = os.path.join(OUT_MODELS_DIR, f"{name}.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_yup=True,
    )
    size_kb = os.path.getsize(glb_path) / 1024.0
    tri_count = sum(
        len(o.data.polygons)
        for o in bpy.context.scene.objects
        if o.type == "MESH"
    )
    print(f"Exported {name}.glb ({size_kb:.1f} KB, ~{tri_count} base polys)")


# ============================================================================
# 1. FLOATING SPACE PLATFORM (Radius = 15.0m, Top Deck at Z = 0.0)
# ============================================================================
def build_platform():
    clear_scene()
    R = 15.0
    mat_outline = make_outline_mat()
    mat_deck = make_mat("Mat_DeckTop", (0.28, 0.30, 0.44, 1.0), roughness=0.62, metallic=0.12)
    mat_hull = make_mat("Mat_Hull", (0.14, 0.11, 0.24, 1.0), roughness=0.45, metallic=0.35)
    mat_armor = make_mat("Mat_ArmorPlate", (0.25, 0.19, 0.42, 1.0), roughness=0.38, metallic=0.32)
    mat_rib = make_mat("Mat_Rib", (0.19, 0.14, 0.32, 1.0), roughness=0.42, metallic=0.40)
    mat_reactor = make_mat("Mat_Reactor", (0.08, 0.06, 0.16, 1.0), roughness=0.38, metallic=0.48)
    mat_glow_cyan = make_mat(
        "Mat_GlowCyan",
        (0.18, 0.78, 0.98, 1.0),
        roughness=0.2,
        metallic=0.0,
        emission=(0.22, 0.82, 1.0, 1.0),
        emission_strength=1.9,
    )
    mat_glow_violet = make_mat(
        "Mat_GlowViolet",
        (0.72, 0.42, 0.98, 1.0),
        roughness=0.2,
        metallic=0.0,
        emission=(0.75, 0.45, 1.0, 1.0),
        emission_strength=1.6,
    )

    # Top combat deck disc (clean UVs for painted sci-fi court texture in Three.js!)
    bm = bmesh.new()
    segs = 64
    center_v = bm.verts.new((0, 0, 0.0))
    ring_vs = []
    for i in range(segs):
        a = (i / segs) * math.tau
        ring_vs.append(bm.verts.new((math.cos(a) * R, math.sin(a) * R, 0.0)))
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for i in range(segs):
        v1 = ring_vs[i]
        v2 = ring_vs[(i + 1) % segs]
        f = bm.faces.new((center_v, v1, v2))
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (0.5 + co.x / (2 * R), 0.5 + co.y / (2 * R))
    deck_obj = link_mesh("DeckTop", bm, mat_deck, smooth=False)

    # Main beveled saucer hull underneath (Z = -0.02 down to -1.75)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=48,
        radius1=R - 2.4,
        radius2=R + 0.12,
        depth=1.72,
        matrix=Matrix.Translation((0, 0, -0.88)),
    )
    hull_obj = link_mesh("PlatformHull", bm, mat_hull, smooth=True)
    add_bevel(hull_obj, width=0.18, segments=2)
    add_outline(hull_obj, mat_outline, thickness=0.16)

    # 16 Segmented Beveled Sci-Fi Rim Armor Plates around the outer lip (flush/below deck so edge is open!)
    plates_bm = bmesh.new()
    plate_count = 16
    for i in range(plate_count):
        a0 = (i / plate_count) * math.tau + 0.03
        a1 = ((i + 1) / plate_count) * math.tau - 0.03
        a_mid = 0.5 * (a0 + a1)
        arc_len = (a1 - a0) * (R + 0.22)
        rot = Matrix.Rotation(a_mid, 4, "Z")
        pos = Matrix.Translation((math.cos(a_mid) * (R + 0.12), math.sin(a_mid) * (R + 0.12), -0.34))
        bmesh.ops.create_cube(
            plates_bm,
            size=1.0,
            matrix=pos @ rot @ Matrix.Diagonal((0.55, arc_len * 0.88, 0.52, 1.0)),
        )
    plates_obj = link_mesh("RimArmorPlates", plates_bm, mat_armor, smooth=False)
    add_bevel(plates_obj, width=0.07, segments=2)
    add_outline(plates_obj, mat_outline, thickness=0.09)

    # 8 Radial Beveled Structural Ribs underneath connecting hull to reactor core
    ribs_bm = bmesh.new()
    for i in range(8):
        a = (i / 8) * math.tau
        rot = Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(math.radians(16), 4, "Y")
        pos = Matrix.Translation((math.cos(a) * (R * 0.58), math.sin(a) * (R * 0.58), -1.82))
        bmesh.ops.create_cube(
            ribs_bm,
            size=1.0,
            matrix=pos @ rot @ Matrix.Diagonal((R * 0.62, 0.85, 0.72, 1.0)),
        )
    ribs_obj = link_mesh("UnderRibs", ribs_bm, mat_rib, smooth=False)
    add_bevel(ribs_obj, width=0.09, segments=2)
    add_outline(ribs_obj, mat_outline, thickness=0.11)

    # Anti-gravity reactor core cone underneath
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=24,
        radius1=R * 0.20,
        radius2=R * 0.50,
        depth=1.85,
        matrix=Matrix.Translation((0, 0, -2.62)),
    )
    reactor_obj = link_mesh("ReactorCore", bm, mat_reactor, smooth=True)
    add_bevel(reactor_obj, width=0.14, segments=2)
    add_outline(reactor_obj, mat_outline, thickness=0.14)

    # Glowing Energy Rings underneath (violet upper ring + cyan lower thruster ring)
    def add_torus(name, major_r, minor_r, z, mat, segs_maj=48, segs_min=10):
        bpy.ops.mesh.primitive_torus_add(
            major_segments=segs_maj,
            minor_segments=segs_min,
            major_radius=major_r,
            minor_radius=minor_r,
            location=(0, 0, z),
        )
        o = bpy.context.active_object
        o.name = name
        o.data.materials.append(mat)
        set_smooth(o, True)
        return o

    add_torus("UnderRingViolet", R * 0.53, 0.20, -1.78, mat_glow_violet)
    add_torus("UnderRingCyan", R * 0.23, 0.22, -3.52, mat_glow_cyan)

    # Crisp glowing outer lip energy trim (named EdgeGlowTrim so Three.js can pulse it!)
    add_torus("EdgeGlowTrim", R - 0.02, 0.11, 0.04, mat_glow_cyan, segs_maj=64, segs_min=10)

    export_asset("space_platform")


# ============================================================================
# 2. SPACE CRYSTAL / ALIEN PYLON OBSTACLE
# ============================================================================
def build_crystal():
    clear_scene()
    mat_outline = make_outline_mat()
    mat_plinth = make_mat("Mat_Plinth", (0.20, 0.17, 0.34, 1.0), roughness=0.42, metallic=0.35)
    mat_collar = make_mat(
        "Mat_Collar",
        (0.24, 0.80, 0.98, 1.0),
        roughness=0.22,
        metallic=0.1,
        emission=(0.24, 0.82, 1.0, 1.0),
        emission_strength=1.5,
    )
    mat_crystal = make_mat(
        "Mat_Crystal",
        (0.32, 0.82, 1.0, 1.0),
        roughness=0.18,
        metallic=0.08,
        emission=(0.20, 0.68, 0.98, 1.0),
        emission_strength=1.1,
    )

    # Beveled hexagonal sci-fi plinth
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=6,
        radius1=1.02,
        radius2=0.84,
        depth=0.46,
        matrix=Matrix.Translation((0, 0, 0.23)),
    )
    plinth = link_mesh("CrystalPlinth", bm, mat_plinth, smooth=False)
    add_bevel(plinth, width=0.055, segments=2)
    add_outline(plinth, mat_outline, thickness=0.055)

    # Glowing hexagonal collar ring
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=6,
        radius1=0.76,
        radius2=0.70,
        depth=0.14,
        matrix=Matrix.Translation((0, 0, 0.49)),
    )
    link_mesh("CrystalCollar", bm, mat_collar, smooth=False)

    # 3-shard faceted beveled crystal cluster
    def make_shard(name, base_r, mid_r, height, loc, rot_deg):
        bm = bmesh.new()
        sides = 6
        z0 = 0.0
        z1 = height * 0.68
        z2 = height
        v_bot = [bm.verts.new((math.cos(i * math.tau / sides) * base_r, math.sin(i * math.tau / sides) * base_r, z0)) for i in range(sides)]
        v_mid = [bm.verts.new((math.cos(i * math.tau / sides) * mid_r, math.sin(i * math.tau / sides) * mid_r, z1)) for i in range(sides)]
        v_tip = bm.verts.new((0, 0, z2))
        bm.faces.new(list(reversed(v_bot)))
        for i in range(sides):
            j = (i + 1) % sides
            bm.faces.new((v_bot[i], v_bot[j], v_mid[j], v_mid[i]))
            bm.faces.new((v_mid[i], v_mid[j], v_tip))
        obj = link_mesh(name, bm, mat_crystal, smooth=False)
        obj.location = loc
        obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        add_bevel(obj, width=0.035, segments=1)
        add_outline(obj, mat_outline, thickness=0.05)
        return obj

    make_shard("CrystalSpireMain", 0.56, 0.46, 2.15, (0.0, 0.0, 0.42), (4, -3, 12))
    make_shard("CrystalShardA", 0.34, 0.27, 1.32, (0.38, 0.22, 0.36), (14, 18, 40))
    make_shard("CrystalShardB", 0.29, 0.23, 1.08, (-0.36, -0.18, 0.35), (-16, -14, -25))

    export_asset("space_crystal")


# ============================================================================
# 3. STYLIZED RINGED PURPLE GAS GIANT
# ============================================================================
def build_ringed_planet():
    clear_scene()
    mat_outline = make_outline_mat()
    mat_body = make_mat(
        "Mat_PlanetBody",
        (0.46, 0.22, 0.86, 1.0),
        roughness=0.58,
        metallic=0.05,
        emission=(0.24, 0.09, 0.48, 1.0),
        emission_strength=0.45,
    )
    mat_band = make_mat(
        "Mat_PlanetBand",
        (0.68, 0.42, 0.98, 1.0),
        roughness=0.52,
        metallic=0.04,
        emission=(0.38, 0.18, 0.65, 1.0),
        emission_strength=0.4,
    )
    mat_ring_outer = make_mat(
        "Mat_RingOuter",
        (0.98, 0.82, 0.28, 1.0),
        roughness=0.35,
        metallic=0.1,
        emission=(0.95, 0.76, 0.22, 1.0),
        emission_strength=0.75,
    )
    mat_ring_inner = make_mat(
        "Mat_RingInner",
        (0.28, 0.82, 0.98, 1.0),
        roughness=0.3,
        metallic=0.1,
        emission=(0.25, 0.80, 0.98, 1.0),
        emission_strength=0.95,
    )

    # Sphere body with equator band
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=1.0)
    body = bpy.context.active_object
    body.name = "RingedPlanetBody"
    body.data.materials.append(mat_body)
    body.data.materials.append(mat_band)
    for p in body.data.polygons:
        p.use_smooth = True
        if abs(p.center.z) < 0.28 or (0.48 < abs(p.center.z) < 0.66):
            p.material_index = 1
    add_outline(body, mat_outline, thickness=0.055)

    # 3D beveled outer golden ring
    def make_flat_ring(name, r_in, r_out, thick, mat):
        bm = bmesh.new()
        segs = 48
        top_in, top_out, bot_in, bot_out = [], [], [], []
        for i in range(segs):
            a = (i / segs) * math.tau
            c, s = math.cos(a), math.sin(a)
            top_in.append(bm.verts.new((c * r_in, s * r_in, thick * 0.5)))
            top_out.append(bm.verts.new((c * r_out, s * r_out, thick * 0.5)))
            bot_in.append(bm.verts.new((c * r_in, s * r_in, -thick * 0.5)))
            bot_out.append(bm.verts.new((c * r_out, s * r_out, -thick * 0.5)))
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((top_in[i], top_out[i], top_out[j], top_in[j]))
            bm.faces.new((bot_in[j], bot_out[j], bot_out[i], bot_in[i]))
            bm.faces.new((top_out[i], bot_out[i], bot_out[j], top_out[j]))
            bm.faces.new((bot_in[i], top_in[i], top_in[j], bot_in[j]))
        obj = link_mesh(name, bm, mat, smooth=True)
        obj.rotation_euler = (math.radians(22), math.radians(-14), 0)
        add_outline(obj, mat_outline, thickness=0.032)
        return obj

    make_flat_ring("PlanetRingOuter", 1.38, 1.98, 0.055, mat_ring_outer)
    make_flat_ring("PlanetRingInner", 1.22, 1.34, 0.045, mat_ring_inner)

    export_asset("space_planet_ringed")


# ============================================================================
# 4. CRATERED MOON / HOMEWORLD PLANET (with 3D beveled crater rims!)
# ============================================================================
def build_crater_moon():
    clear_scene()
    mat_outline = make_outline_mat()
    mat_body = make_mat(
        "Mat_MoonBody",
        (0.90, 0.25, 0.32, 1.0),
        roughness=0.62,
        metallic=0.04,
        emission=(0.35, 0.06, 0.12, 1.0),
        emission_strength=0.30,
    )
    mat_crater = make_mat(
        "Mat_MoonCrater",
        (0.62, 0.14, 0.22, 1.0),
        roughness=0.78,
        metallic=0.02,
    )

    bpy.ops.mesh.primitive_uv_sphere_add(segments=26, ring_count=16, radius=1.0)
    body = bpy.context.active_object
    body.name = "CraterMoonBody"
    body.data.materials.append(mat_body)
    set_smooth(body, True)
    add_outline(body, mat_outline, thickness=0.055)

    # 8 sculpted 3D crater rims positioned across the sphere
    crater_specs = [
        (0.35, 0.72, 0.22),
        (1.65, 1.15, 0.18),
        (2.85, 0.85, 0.24),
        (4.10, 1.35, 0.16),
        (5.25, 0.95, 0.20),
        (0.95, 2.05, 0.17),
        (3.45, 2.15, 0.19),
        (4.80, 1.90, 0.15),
    ]
    for idx, (theta, phi, cr) in enumerate(crater_specs):
        nx = math.sin(phi) * math.cos(theta)
        ny = math.sin(phi) * math.sin(theta)
        nz = math.cos(phi)
        n = Vector((nx, ny, nz))
        bpy.ops.mesh.primitive_torus_add(
            major_segments=16,
            minor_segments=8,
            major_radius=cr,
            minor_radius=cr * 0.24,
            location=n * 0.975,
        )
        rim = bpy.context.active_object
        rim.name = f"CraterRim_{idx}"
        rim.rotation_mode = "QUATERNION"
        rim.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(n)
        rim.data.materials.append(mat_crater)
        set_smooth(rim, True)

    export_asset("space_planet_moon")


# ============================================================================
# 5. SCULPTED BEVELED CARTOON ASTEROID
# ============================================================================
def build_asteroid():
    clear_scene()
    random.seed(42)
    mat_outline = make_outline_mat()
    mat_rock = make_mat(
        "Mat_AsteroidRock",
        (0.32, 0.27, 0.48, 1.0),
        roughness=0.78,
        metallic=0.08,
        emission=(0.08, 0.05, 0.16, 1.0),
        emission_strength=0.25,
    )

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    # Organic stylized rock displacement
    for v in bm.verts:
        p = v.co
        n = 1.0 + 0.18 * math.sin(p.x * 3.1 + p.y * 2.3) + 0.12 * math.cos(p.z * 3.7 - p.x * 1.9)
        v.co = Vector((p.x * 1.15 * n, p.y * 0.95 * n, p.z * 0.82 * n))
    ast = link_mesh("SpaceAsteroid", bm, mat_rock, smooth=False)
    add_bevel(ast, width=0.06, segments=1)
    add_outline(ast, mat_outline, thickness=0.075)

    export_asset("space_asteroid")


# ============================================================================
# 6. GOOPY-THEMED ALIEN SAUCER / UFO
# ============================================================================
def build_ufo():
    clear_scene()
    mat_outline = make_outline_mat()
    mat_hull = make_mat("Mat_UfoHull", (0.34, 0.41, 0.56, 1.0), roughness=0.32, metallic=0.38)
    mat_trim = make_mat("Mat_UfoTrim", (0.20, 0.16, 0.34, 1.0), roughness=0.38, metallic=0.42)
    mat_dome = make_mat(
        "Mat_UfoDome",
        (0.90, 0.22, 0.28, 1.0),
        roughness=0.20,
        metallic=0.08,
        emission=(0.45, 0.06, 0.10, 1.0),
        emission_strength=0.45,
    )
    mat_beacon = make_mat(
        "Mat_UfoBeacon",
        (0.22, 0.84, 1.0, 1.0),
        roughness=0.15,
        metallic=0.0,
        emission=(0.25, 0.88, 1.0, 1.0),
        emission_strength=2.2,
    )

    # Beveled main saucer hull
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=24,
        radius1=2.65,
        radius2=1.45,
        depth=0.72,
        matrix=Matrix.Translation((0, 0, 0.0)),
    )
    hull = link_mesh("UfoHull", bm, mat_hull, smooth=True)
    add_bevel(hull, width=0.12, segments=2)
    add_outline(hull, mat_outline, thickness=0.10)

    # Lower saucer belly
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=24,
        radius1=1.45,
        radius2=2.55,
        depth=0.52,
        matrix=Matrix.Translation((0, 0, -0.52)),
    )
    belly = link_mesh("UfoBelly", bm, mat_trim, smooth=True)
    add_bevel(belly, width=0.09, segments=2)
    add_outline(belly, mat_outline, thickness=0.09)

    # Goopy-red top cockpit dome
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1.28, location=(0, 0, 0.28))
    dome = bpy.context.active_object
    dome.name = "UfoDome"
    dome.scale = (1.0, 1.0, 0.82)
    dome.data.materials.append(mat_dome)
    set_smooth(dome, True)
    add_outline(dome, mat_outline, thickness=0.08)

    # Little Goopy-hat antenna button on top of the dome!
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.22, location=(0, 0, 1.38))
    knob = bpy.context.active_object
    knob.name = "UfoKnob"
    knob.data.materials.append(mat_trim)
    set_smooth(knob, True)
    add_outline(knob, mat_outline, thickness=0.05)

    # 8 glowing cyan porthole lights around the saucer rim
    for i in range(8):
        a = (i / 8) * math.tau
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=10,
            ring_count=6,
            radius=0.20,
            location=(math.cos(a) * 2.28, math.sin(a) * 2.28, -0.14),
        )
        bulb = bpy.context.active_object
        bulb.name = f"UfoLight_{i}"
        bulb.data.materials.append(mat_beacon)
        set_smooth(bulb, True)

    # Glowing cyan under-ring thruster
    bpy.ops.mesh.primitive_torus_add(
        major_segments=28,
        minor_segments=10,
        major_radius=1.52,
        minor_radius=0.16,
        location=(0, 0, -0.78),
    )
    ring = bpy.context.active_object
    ring.name = "UfoThrusterRing"
    ring.data.materials.append(mat_beacon)
    set_smooth(ring, True)

    export_asset("space_ufo")


if __name__ == "__main__":
    build_platform()
    build_crystal()
    build_ringed_planet()
    build_crater_moon()
    build_asteroid()
    build_ufo()
    print("ALL SPACE ASSETS BUILT SUCCESSFULLY!")
