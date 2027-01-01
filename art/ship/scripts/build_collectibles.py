"""
Build crisp outlined cartoon 3D collectible models for Goopy Game in Blender 4.2 LTS:
  - public/models/collectible_star_shard.glb (common Star Shard, value 1)
  - public/models/collectible_goop_core.glb (rare Goop Core, value 5)
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
SHIP_DIR = os.path.dirname(SCRIPT_DIR)
REPO_DIR = os.path.dirname(os.path.dirname(SHIP_DIR))
OUT_MODELS_DIR = os.path.join(REPO_DIR, "public", "models")
os.makedirs(OUT_MODELS_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.28, metallic=0.15, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.55
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_outline_mat():
    mat = bpy.data.materials.new(name="Mat_Ink_Outline")
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.01, 0.008, 0.02, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.98
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_outline(obj, outline_mat, thickness=0.028):
    mat_idx = len(obj.data.materials)
    obj.data.materials.append(outline_mat)
    mod = obj.modifiers.new(name="InkOutline", type="SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1.0
    mod.use_flip_normals = True
    mod.use_rim = False
    mod.material_offset = mat_idx


def export_glb(filepath):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_yup=True,
    )


def build_star_shard():
    clear_scene()
    outline = make_outline_mat()
    mat_crystal = make_mat(
        "StarShard_Crystal",
        color=(0.22, 0.92, 1.0, 1.0),
        roughness=0.18,
        metallic=0.1,
        emission=(0.18, 0.85, 1.0, 1.0),
        emission_strength=1.35,
    )
    mat_gold = make_mat(
        "StarShard_Gold",
        color=(1.0, 0.80, 0.22, 1.0),
        roughness=0.25,
        metallic=0.72,
        emission=(1.0, 0.72, 0.15, 1.0),
        emission_strength=0.45,
    )

    # Central elongated 6-sided double-pyramid crystal (crisp faceted silhouette)
    mesh = bpy.data.meshes.new("StarShard_Core")
    bm = bmesh.new()
    top = bm.verts.new((0.0, 0.0, 0.52))
    bot = bm.verts.new((0.0, 0.0, -0.44))
    ring_upper = []
    ring_lower = []
    sides = 6
    for i in range(sides):
        ang = (2.0 * math.pi * i) / sides
        r_u = 0.24 if i % 2 == 0 else 0.19
        r_l = 0.21 if i % 2 == 0 else 0.16
        ring_upper.append(bm.verts.new((math.cos(ang) * r_u, math.sin(ang) * r_u, 0.10)))
        ring_lower.append(bm.verts.new((math.cos(ang) * r_l, math.sin(ang) * r_l, -0.08)))
    for i in range(sides):
        ni = (i + 1) % sides
        bm.faces.new((top, ring_upper[i], ring_upper[ni]))
        bm.faces.new((ring_upper[i], ring_lower[i], ring_lower[ni], ring_upper[ni]))
        bm.faces.new((bot, ring_lower[ni], ring_lower[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    core = bpy.data.objects.new("StarShard_Core", mesh)
    bpy.context.collection.objects.link(core)
    core.data.materials.append(mat_crystal)
    add_outline(core, outline, thickness=0.026)

    # 4 crisp golden star fins around the waist
    for i in range(4):
        ang = math.radians(45 + i * 90)
        bpy.ops.mesh.primitive_cone_add(
            vertices=4,
            radius1=0.09,
            radius2=0.0,
            depth=0.26,
            location=(math.cos(ang) * 0.25, math.sin(ang) * 0.25, 0.02),
            rotation=(math.radians(90), 0.0, ang - math.radians(90)),
        )
        fin = bpy.context.active_object
        fin.name = f"StarShard_Fin_{i}"
        fin.data.materials.append(mat_gold)
        add_outline(fin, outline, thickness=0.018)

    # Tilted golden orbital halo ring
    bpy.ops.mesh.primitive_torus_add(
        major_segments=24,
        minor_segments=10,
        major_radius=0.39,
        minor_radius=0.036,
        location=(0.0, 0.0, 0.02),
        rotation=(math.radians(62), math.radians(18), 0.0),
    )
    ring = bpy.context.active_object
    ring.name = "StarShard_Halo"
    for p in ring.data.polygons:
        p.use_smooth = True
    ring.data.materials.append(mat_gold)
    add_outline(ring, outline, thickness=0.018)

    out_path = os.path.join(OUT_MODELS_DIR, "collectible_star_shard.glb")
    export_glb(out_path)
    print("Exported", out_path)


def build_goop_core():
    clear_scene()
    outline = make_outline_mat()
    mat_core = make_mat(
        "GoopCore_Plasma",
        color=(1.0, 0.24, 0.78, 1.0),
        roughness=0.14,
        metallic=0.08,
        emission=(0.98, 0.22, 0.75, 1.0),
        emission_strength=1.85,
    )
    mat_cage = make_mat(
        "GoopCore_Cage",
        color=(0.24, 0.20, 0.38, 1.0),
        roughness=0.32,
        metallic=0.78,
    )
    mat_gold = make_mat(
        "GoopCore_Trim",
        color=(1.0, 0.82, 0.26, 1.0),
        roughness=0.22,
        metallic=0.80,
        emission=(1.0, 0.75, 0.2, 1.0),
        emission_strength=0.65,
    )

    # Faceted glowing plasma orb (icosphere)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.29, location=(0, 0, 0))
    orb = bpy.context.active_object
    orb.name = "GoopCore_Orb"
    orb.data.materials.append(mat_core)
    add_outline(orb, outline, thickness=0.026)

    # Two intersecting gyroscopic containment rings
    ring_specs = [
        ("GoopCore_RingA", 0.44, 0.048, (math.radians(38), math.radians(22), 0.0), mat_cage),
        ("GoopCore_RingB", 0.40, 0.042, (math.radians(-52), math.radians(68), 0.0), mat_gold),
    ]
    for name, maj_r, min_r, rot, mat in ring_specs:
        bpy.ops.mesh.primitive_torus_add(
            major_segments=28,
            minor_segments=12,
            major_radius=maj_r,
            minor_radius=min_r,
            location=(0, 0, 0),
            rotation=rot,
        )
        r = bpy.context.active_object
        r.name = name
        for p in r.data.polygons:
            p.use_smooth = True
        r.data.materials.append(mat)
        add_outline(r, outline, thickness=0.020)

    # Top and bottom crown caps
    for idx, z_sign in enumerate([1.0, -1.0]):
        bpy.ops.mesh.primitive_cone_add(
            vertices=6,
            radius1=0.14,
            radius2=0.04,
            depth=0.18,
            location=(0, 0, z_sign * 0.46),
            rotation=(0.0 if z_sign > 0 else math.pi, 0.0, 0.0),
        )
        cap = bpy.context.active_object
        cap.name = f"GoopCore_Cap_{idx}"
        cap.data.materials.append(mat_gold)
        add_outline(cap, outline, thickness=0.020)

    out_path = os.path.join(OUT_MODELS_DIR, "collectible_goop_core.glb")
    export_glb(out_path)
    print("Exported", out_path)


if __name__ == "__main__":
    build_star_shard()
    build_goop_core()
