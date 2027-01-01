"""
Build animated lootable sci-fi containers for Goopy Game in Blender 4.2 LTS:
  - public/models/ship_crate_loot.glb (hinged cargo crate with Closed & Open clips)
  - public/models/ship_trash_bin.glb  (cute sci-fi space trash bin with Closed & Open clips)

Matches the purple-space realistic-cartoon aesthetic with crisp black ink outlines.
"""

import math
import os
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
SHIP_DIR = os.path.dirname(SCRIPT_DIR)
REPO_DIR = os.path.dirname(os.path.dirname(SHIP_DIR))
OUT_MODELS_DIR = os.path.join(REPO_DIR, "public", "models")
os.makedirs(OUT_MODELS_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30


def make_mat(name, color, roughness=0.42, metallic=0.18, emission=None, emission_strength=0.0):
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
        bsdf.inputs["Specular IOR Level"].default_value = 0.45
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
    bsdf.inputs["Base Color"].default_value = (0.008, 0.006, 0.016, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.98
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_outline(obj, outline_mat, thickness=0.032):
    mat_idx = len(obj.data.materials)
    obj.data.materials.append(outline_mat)
    mod = obj.modifiers.new(name="InkOutline", type="SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1.0
    mod.use_flip_normals = True
    mod.use_rim = False
    mod.material_offset = mat_idx


def add_bevel(obj, width=0.035, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)


def add_box(name, size, loc, mat, outline=None, outline_thick=0.03, bevel=0.03, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    if outline is not None:
        add_outline(obj, outline, thickness=outline_thick)
    if parent is not None:
        obj.parent = parent
        obj.matrix_parent_inverse = parent.matrix_world.inverted()
    return obj


def bake_lid_actions(lid_pivot, open_keyframes):
    """Create Closed and Open actions as NLA tracks on lid_pivot (rotates around local X)."""
    lid_pivot.rotation_mode = "XYZ"

    # Closed clip
    act_closed = bpy.data.actions.new(name="Closed")
    lid_pivot.animation_data_create()
    lid_pivot.animation_data.action = act_closed
    lid_pivot.rotation_euler = (0.0, 0.0, 0.0)
    lid_pivot.keyframe_insert(data_path="rotation_euler", frame=1)
    lid_pivot.keyframe_insert(data_path="rotation_euler", frame=2)

    # Open clip
    act_open = bpy.data.actions.new(name="Open")
    lid_pivot.animation_data.action = act_open
    for frame, deg in open_keyframes:
        lid_pivot.rotation_euler = (math.radians(deg), 0.0, 0.0)
        lid_pivot.keyframe_insert(data_path="rotation_euler", frame=frame)
    for fc in act_open.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"

    # Push both actions onto NLA tracks so GLTF exports both clips cleanly
    lid_pivot.animation_data.action = None
    for act in (act_closed, act_open):
        track = lid_pivot.animation_data.nla_tracks.new()
        track.name = act.name
        strip = track.strips.new(act.name, 1, act)
        strip.action_frame_start = act.frame_range[0]
        strip.action_frame_end = act.frame_range[1]


def export_glb(filepath):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_materials="EXPORT",
        export_normals=True,
        export_yup=True,
        export_animations=True,
        export_nla_strips=True,
    )


def build_loot_crate():
    clear_scene()
    outline = make_outline_mat()
    mat_body = make_mat("Crate_Body", (0.28, 0.24, 0.44, 1.0), roughness=0.45, metallic=0.22)
    mat_trim = make_mat("Crate_Trim", (0.46, 0.42, 0.66, 1.0), roughness=0.34, metallic=0.42)
    mat_dark = make_mat("Crate_Interior", (0.09, 0.07, 0.16, 1.0), roughness=0.7, metallic=0.1)
    mat_gold = make_mat("Crate_Latch", (1.0, 0.80, 0.24, 1.0), roughness=0.25, metallic=0.75, emission=(1.0, 0.72, 0.18, 1.0), emission_strength=0.35)
    mat_glow = make_mat("Crate_Glow", (0.20, 0.88, 1.0, 1.0), roughness=0.2, metallic=0.1, emission=(0.20, 0.88, 1.0, 1.0), emission_strength=1.2)

    # Note: Blender Z is up, Y is forward/back (-Y is front facing +Z in Three.js after Y-up export, +Y is back hinge)
    # Base body (hollow-look with dark recessed interior top)
    add_box("Crate_Base", (1.26, 1.06, 0.84), (0, 0, 0.42), mat_body, outline, 0.032, 0.04)
    add_box("Crate_Interior", (1.06, 0.86, 0.08), (0, 0, 0.82), mat_dark, None, 0, 0.0)
    # Corner bumper ribs
    for sx in (-0.58, 0.58):
        for sy in (-0.48, 0.48):
            add_box(f"Crate_Corner_{sx}_{sy}", (0.16, 0.16, 0.86), (sx, sy, 0.43), mat_trim, outline, 0.022, 0.02)
    # Front cyan status strip & latch base
    add_box("Crate_Stripe", (0.66, 0.06, 0.10), (0, -0.53, 0.52), mat_glow, None, 0, 0.01)
    add_box("Crate_LatchBase", (0.24, 0.09, 0.18), (0, -0.54, 0.74), mat_gold, outline, 0.018, 0.02)

    # Hinged lid pivot at back top edge (y = +0.52, z = 0.84)
    lid_pivot = bpy.data.objects.new("Crate_LidPivot", None)
    bpy.context.collection.objects.link(lid_pivot)
    lid_pivot.location = (0.0, 0.52, 0.84)

    # Lid geometry parented to pivot (swings backward around +X: negative X rotation lifts front -Y up!)
    add_box("Crate_LidMain", (1.30, 1.10, 0.18), (0, 0.0, 0.93), mat_trim, outline, 0.030, 0.04, parent=lid_pivot)
    add_box("Crate_LidCap", (0.98, 0.78, 0.09), (0, 0.0, 1.04), mat_body, outline, 0.022, 0.025, parent=lid_pivot)
    add_box("Crate_LidLatch", (0.26, 0.10, 0.12), (0, -0.55, 0.88), mat_gold, outline, 0.016, 0.015, parent=lid_pivot)
    # Two hinge knuckles at back
    for hx in (-0.36, 0.36):
        add_box(f"Crate_Hinge_{hx}", (0.14, 0.10, 0.10), (hx, 0.53, 0.85), mat_trim, outline, 0.016, 0.015, parent=lid_pivot)

    # Apply modifiers on mesh objects before exporting animated hierarchy
    for obj in list(bpy.data.objects):
        if obj.type == "MESH":
            bpy.context.view_layer.objects.active = obj
            for mod in list(obj.modifiers):
                bpy.ops.object.modifier_apply(modifier=mod.name)

    # Animate lid swinging open cleanly (-X lifts the front -Y up and flips back over +Y!)
    bake_lid_actions(lid_pivot, [
        (1, 0.0),
        (3, 4.0),
        (10, -108.0),
        (13, -118.0),
        (17, -106.0),
    ])

    out_path = os.path.join(OUT_MODELS_DIR, "ship_crate_loot.glb")
    export_glb(out_path)
    print("Exported", out_path)


def build_trash_bin():
    clear_scene()
    outline = make_outline_mat()
    mat_can = make_mat("Bin_Body", (0.30, 0.44, 0.58, 1.0), roughness=0.36, metallic=0.38)
    mat_band = make_mat("Bin_Band", (0.44, 0.34, 0.64, 1.0), roughness=0.32, metallic=0.45)
    mat_dark = make_mat("Bin_Inside", (0.07, 0.06, 0.13, 1.0), roughness=0.75, metallic=0.1)
    mat_lid = make_mat("Bin_Lid", (0.42, 0.56, 0.72, 1.0), roughness=0.30, metallic=0.48)
    mat_knob = make_mat("Bin_Handle", (1.0, 0.78, 0.24, 1.0), roughness=0.25, metallic=0.72)
    mat_badge = make_mat("Bin_Badge", (0.24, 0.95, 0.78, 1.0), roughness=0.22, metallic=0.1, emission=(0.24, 0.95, 0.78, 1.0), emission_strength=1.15)

    # Cute tapered cylindrical space trash bin body
    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.36, radius2=0.44, depth=0.86, location=(0, 0, 0.47))
    body = bpy.context.active_object
    body.name = "Bin_Body"
    for p in body.data.polygons:
        p.use_smooth = True
    body.data.materials.append(mat_can)
    add_outline(body, outline, thickness=0.030)

    # Top & bottom chunky rim rings
    for rname, rad, zpos in [("Bin_RimTop", 0.45, 0.89), ("Bin_RimBot", 0.37, 0.08)]:
        bpy.ops.mesh.primitive_torus_add(major_segments=16, minor_segments=8, major_radius=rad, minor_radius=0.048, location=(0, 0, zpos))
        ring = bpy.context.active_object
        ring.name = rname
        for p in ring.data.polygons:
            p.use_smooth = True
        ring.data.materials.append(mat_band)
        add_outline(ring, outline, thickness=0.022)

    # Dark interior recess at top
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.38, depth=0.06, location=(0, 0, 0.88))
    inside = bpy.context.active_object
    inside.name = "Bin_Inside"
    inside.data.materials.append(mat_dark)

    # Cute glowing mint badge on front (-Y)
    add_box("Bin_FrontBadge", (0.26, 0.06, 0.22), (0, -0.41, 0.50), mat_badge, outline, 0.015, 0.02)

    # Hinged domed flip-lid pivot at back rim (y = +0.43, z = 0.91)
    lid_pivot = bpy.data.objects.new("Bin_LidPivot", None)
    bpy.context.collection.objects.link(lid_pivot)
    lid_pivot.location = (0.0, 0.43, 0.91)

    # Lid base disc
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.47, depth=0.10, location=(0, 0, 0.96))
    lid_disc = bpy.context.active_object
    lid_disc.name = "Bin_LidDisc"
    for p in lid_disc.data.polygons:
        p.use_smooth = True
    lid_disc.data.materials.append(mat_lid)
    add_outline(lid_disc, outline, thickness=0.026)
    lid_disc.parent = lid_pivot
    lid_disc.matrix_parent_inverse = lid_pivot.matrix_world.inverted()

    # Cute dome cap on lid
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.42, location=(0, 0, 0.98))
    dome = bpy.context.active_object
    dome.name = "Bin_LidDome"
    dome.scale = (1.0, 1.0, 0.44)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for p in dome.data.polygons:
        p.use_smooth = True
    dome.data.materials.append(mat_lid)
    add_outline(dome, outline, thickness=0.024)
    dome.parent = lid_pivot
    dome.matrix_parent_inverse = lid_pivot.matrix_world.inverted()

    # Chunky gold top handle
    add_box("Bin_Handle", (0.26, 0.09, 0.10), (0, 0, 1.19), mat_knob, outline, 0.018, 0.02, parent=lid_pivot)

    for obj in list(bpy.data.objects):
        if obj.type == "MESH":
            bpy.context.view_layer.objects.active = obj
            for mod in list(obj.modifiers):
                bpy.ops.object.modifier_apply(modifier=mod.name)

    # Bouncy cartoon pop & swing open
    bake_lid_actions(lid_pivot, [
        (1, 0.0),
        (3, 5.0),
        (9, -118.0),
        (12, -130.0),
        (17, -114.0),
    ])

    out_path = os.path.join(OUT_MODELS_DIR, "ship_trash_bin.glb")
    export_glb(out_path)
    print("Exported", out_path)


if __name__ == "__main__":
    build_loot_crate()
    build_trash_bin()
