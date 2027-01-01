"""
Build modular 3D spaceship interior kit for Goopy Game in Blender 4.2 LTS.
Matches the purple-space "realistic cartoon" style: bold beveled silhouettes,
deep purple/lavender-slate hull materials, electric cyan/magenta/gold sci-fi accents,
and thick black cartoon ink outlines (Solidify + flipped normals + backface culling).

Outputs:
  - art/ship/ship_kit.blend (collection of all modular pieces for reference)
  - public/models/ship_floor_tile.glb
  - public/models/ship_wall_panel.glb
  - public/models/ship_wall_window.glb
  - public/models/ship_corner.glb
  - public/models/ship_door_frame.glb
  - public/models/ship_door_leaf.glb
  - public/models/ship_airlock.glb
  - public/models/ship_crate.glb
  - public/models/ship_console.glb
  - public/models/ship_tube.glb
  - public/models/ship_spawn_pad.glb
"""

import math
import os
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
SHIP_DIR = os.path.dirname(SCRIPT_DIR)
REPO_DIR = os.path.dirname(os.path.dirname(SHIP_DIR))
OUT_MODELS_DIR = os.path.join(REPO_DIR, "public", "models")

os.makedirs(SHIP_DIR, exist_ok=True)
os.makedirs(OUT_MODELS_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(
    name,
    color=(0.5, 0.5, 0.5, 1.0),
    roughness=0.45,
    metallic=0.15,
    emission=None,
    emission_strength=0.0,
    alpha=1.0,
    backface_cull=False,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = backface_cull
    if alpha < 1.0:
        mat.blend_method = "BLEND"
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Alpha"].default_value = alpha
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.4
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


def add_outline(obj, outline_mat, thickness=0.042):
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


def add_bevel(obj, width=0.04, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)


def make_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.04, outline=None, outline_thick=0.038):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    set_smooth(obj, False)
    if outline:
        add_outline(obj, outline, thickness=outline_thick)
    return obj


def make_cyl(name, radius, depth, verts=16, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.025, outline=None, outline_thick=0.038):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    set_smooth(obj, True)
    if outline:
        add_outline(obj, outline, thickness=outline_thick)
    return obj


def create_palette():
    return {
        "outline": make_outline_mat(),
        # Hull & wall colors (deep space purple-slate, high contrast with red Goopy & purple/cyan/gold enemies)
        "hull_dark": make_mat("Mat_Hull_Dark", (0.09, 0.07, 0.17, 1.0), roughness=0.52, metallic=0.22),
        "hull_mid": make_mat("Mat_Hull_Mid", (0.17, 0.14, 0.30, 1.0), roughness=0.45, metallic=0.24),
        "hull_light": make_mat("Mat_Hull_Light", (0.28, 0.25, 0.44, 1.0), roughness=0.40, metallic=0.20),
        "deck_center": make_mat("Mat_Deck_Center", (0.24, 0.25, 0.40, 1.0), roughness=0.48, metallic=0.14),
        "deck_trim": make_mat("Mat_Deck_Trim", (0.13, 0.11, 0.24, 1.0), roughness=0.42, metallic=0.30),
        "metal_trim": make_mat("Mat_Metal_Trim", (0.46, 0.49, 0.64, 1.0), roughness=0.30, metallic=0.55),
        "pipe_dark": make_mat("Mat_Pipe_Dark", (0.21, 0.19, 0.34, 1.0), roughness=0.34, metallic=0.50),
        "hazard_gold": make_mat("Mat_Hazard_Gold", (0.95, 0.72, 0.14, 1.0), roughness=0.36, metallic=0.18),
        "crate_body": make_mat("Mat_Crate_Body", (0.22, 0.18, 0.38, 1.0), roughness=0.42, metallic=0.22),
        "goopy_red": make_mat("Mat_Goopy_Red", (0.86, 0.18, 0.22, 1.0), roughness=0.35, metallic=0.05),
        # Glowing sci-fi accents
        "glow_cyan": make_mat("Mat_Glow_Cyan", (0.20, 0.92, 1.0, 1.0), roughness=0.2, metallic=0.0, emission=(0.18, 0.92, 1.0, 1.0), emission_strength=2.6),
        "glow_magenta": make_mat("Mat_Glow_Magenta", (0.88, 0.30, 1.0, 1.0), roughness=0.2, metallic=0.0, emission=(0.88, 0.26, 1.0, 1.0), emission_strength=2.4),
        "glow_status": make_mat("Mat_Status_Light", (1.0, 0.24, 0.34, 1.0), roughness=0.2, metallic=0.0, emission=(1.0, 0.20, 0.30, 1.0), emission_strength=3.0),
        "glass": make_mat("Mat_Viewport_Glass", (0.35, 0.75, 0.98, 1.0), roughness=0.08, metallic=0.1, alpha=0.22),
    }


def export_selected(filename, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    out_path = os.path.join(OUT_MODELS_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path)} bytes)")


def build_floor_tile():
    clear_scene()
    p = create_palette()
    objs = []
    # Main 4x4 deck slab (top at Z=0)
    objs.append(make_box("Deck_Base", (3.96, 3.96, 0.24), (0, 0, -0.12), mat=p["deck_trim"], bevel=0.03))
    # Slightly raised lighter center plate so characters pop
    objs.append(make_box("Deck_Center", (3.44, 3.44, 0.04), (0, 0, -0.015), mat=p["deck_center"], bevel=0.015))
    # Recessed cross seam strips
    objs.append(make_box("Deck_Seam_X", (3.32, 0.08, 0.02), (0, 0, 0.002), mat=p["hull_dark"], bevel=0.005))
    objs.append(make_box("Deck_Seam_Y", (0.08, 3.32, 0.02), (0, 0, 0.002), mat=p["hull_dark"], bevel=0.005))
    # Corner metal bolt pips + tiny cyan accent dots
    for sx in (-1.68, 1.68):
        for sy in (-1.68, 1.68):
            objs.append(make_box(f"Bolt_{sx}_{sy}", (0.22, 0.22, 0.03), (sx, sy, -0.005), mat=p["metal_trim"], bevel=0.01))
    objs.append(make_box("Deck_Glow_L", (0.06, 1.4, 0.015), (-1.78, 0, 0.002), mat=p["glow_cyan"], bevel=0.0))
    objs.append(make_box("Deck_Glow_R", (0.06, 1.4, 0.015), (1.78, 0, 0.002), mat=p["glow_cyan"], bevel=0.0))
    export_selected("ship_floor_tile.glb", objs)


def build_wall_panel():
    clear_scene()
    p = create_palette()
    objs = []
    # Main bulkhead body 4.0m wide x 4.2m tall x 0.52m deep
    objs.append(make_box("Wall_Core", (4.0, 0.46, 4.2), (0, 0, 2.1), mat=p["hull_mid"], bevel=0.04, outline=p["outline"], outline_thick=0.04))
    # Heavy baseboard kickplate & top cornice
    objs.append(make_box("Wall_Base", (4.02, 0.62, 0.55), (0, 0, 0.275), mat=p["hull_dark"], bevel=0.035, outline=p["outline"], outline_thick=0.035))
    objs.append(make_box("Wall_Top", (4.02, 0.64, 0.48), (0, 0, 3.96), mat=p["hull_dark"], bevel=0.035, outline=p["outline"], outline_thick=0.035))
    # Two raised sci-fi armor panels on both faces
    for side in (-1, 1):
        for px in (-1.0, 1.0):
            objs.append(make_box(f"Armor_{side}_{px}", (1.58, 0.14, 2.45), (px, side * 0.24, 2.15), mat=p["hull_light"], bevel=0.035, outline=p["outline"], outline_thick=0.025))
            objs.append(make_box(f"Trim_{side}_{px}", (1.18, 0.06, 0.16), (px, side * 0.30, 1.15), mat=p["metal_trim"], bevel=0.015))
        # Center vertical light strip
        objs.append(make_box(f"Wall_Light_{side}", (0.14, 0.08, 2.3), (0, side * 0.26, 2.15), mat=p["glow_cyan"], bevel=0.01))
        # Horizontal conduit pipe near top
        objs.append(make_cyl(f"Pipe_{side}", 0.09, 3.98, verts=10, loc=(0, side * 0.30, 3.48), rot=(0, math.pi / 2, 0), mat=p["pipe_dark"], bevel=0.01))
    export_selected("ship_wall_panel.glb", objs)


def build_wall_window():
    clear_scene()
    p = create_palette()
    objs = []
    # Lower knee wall (0..1.15)
    objs.append(make_box("Win_Knee", (4.0, 0.56, 1.15), (0, 0, 0.575), mat=p["hull_dark"], bevel=0.04, outline=p["outline"], outline_thick=0.038))
    # Upper header (3.45..4.2)
    objs.append(make_box("Win_Header", (4.0, 0.58, 0.75), (0, 0, 3.825), mat=p["hull_dark"], bevel=0.04, outline=p["outline"], outline_thick=0.038))
    # Left and right armored pillars
    for sx in (-1.70, 1.70):
        objs.append(make_box(f"Win_Pillar_{sx}", (0.62, 0.56, 2.35), (sx, 0, 2.30), mat=p["hull_mid"], bevel=0.04, outline=p["outline"], outline_thick=0.035))
    # Metallic viewport inner bezel (top, bottom, left, right)
    objs.append(make_box("Bezel_Bot", (2.82, 0.44, 0.14), (0, 0, 1.22), mat=p["metal_trim"], bevel=0.02))
    objs.append(make_box("Bezel_Top", (2.82, 0.44, 0.14), (0, 0, 3.38), mat=p["metal_trim"], bevel=0.02))
    # Glowing cyan viewport accent strips
    objs.append(make_box("Bezel_Glow_Bot", (2.60, 0.48, 0.05), (0, 0, 1.15), mat=p["glow_cyan"], bevel=0.0))
    objs.append(make_box("Bezel_Glow_Top", (2.60, 0.48, 0.05), (0, 0, 3.45), mat=p["glow_cyan"], bevel=0.0))
    # Semi-transparent viewport glass
    objs.append(make_box("Viewport_Glass", (2.76, 0.06, 2.08), (0, 0, 2.30), mat=p["glass"], bevel=0.0))
    export_selected("ship_wall_window.glb", objs)


def build_corner():
    clear_scene()
    p = create_palette()
    objs = []
    # Octagonal heavy corner pillar
    objs.append(make_cyl("Corner_Shaft", 0.58, 4.32, verts=8, loc=(0, 0, 2.16), rot=(0, 0, math.pi / 8), mat=p["hull_dark"], bevel=0.04, outline=p["outline"], outline_thick=0.042))
    objs.append(make_cyl("Corner_Base", 0.72, 0.56, verts=8, loc=(0, 0, 0.28), rot=(0, 0, math.pi / 8), mat=p["hull_mid"], bevel=0.035, outline=p["outline"], outline_thick=0.035))
    objs.append(make_cyl("Corner_Cap", 0.72, 0.48, verts=8, loc=(0, 0, 4.10), rot=(0, 0, math.pi / 8), mat=p["hull_mid"], bevel=0.035, outline=p["outline"], outline_thick=0.035))
    # Vertical magenta glow ribs
    for a in (0, math.pi / 2, math.pi, 1.5 * math.pi):
        objs.append(make_box(f"Corner_Glow_{int(math.degrees(a))}", (0.10, 0.12, 2.7), (math.cos(a) * 0.54, math.sin(a) * 0.54, 2.16), rot=(0, 0, a), mat=p["glow_magenta"], bevel=0.01))
    export_selected("ship_corner.glb", objs)


def build_door_frame():
    clear_scene()
    p = create_palette()
    objs = []
    # Opening is 3.4m wide (-1.7..1.7), 3.45m tall
    for sx in (-2.05, 2.05):
        objs.append(make_box(f"Frame_Jamb_{sx}", (0.72, 0.86, 4.35), (sx, 0, 2.175), mat=p["hull_dark"], bevel=0.045, outline=p["outline"], outline_thick=0.042))
        objs.append(make_box(f"Frame_Trim_{sx}", (0.18, 0.94, 3.3), (sx * 0.84, 0, 1.75), mat=p["metal_trim"], bevel=0.02))
    # Heavy top lintel
    objs.append(make_box("Frame_Lintel", (4.86, 0.96, 0.92), (0, 0, 3.92), mat=p["hull_dark"], bevel=0.05, outline=p["outline"], outline_thick=0.042))
    objs.append(make_box("Frame_Housing", (2.4, 1.06, 0.38), (0, 0, 3.92), mat=p["hull_mid"], bevel=0.03))
    # Named StatusLight bar so Three.js can tint it red (locked) -> green (open)!
    objs.append(make_box("StatusLight", (1.96, 1.12, 0.20), (0, 0, 3.92), mat=p["glow_status"], bevel=0.02))
    # Side status chevrons
    for sx in (-1.92, 1.92):
        objs.append(make_box(f"StatusLight_Side_{sx}", (0.18, 0.96, 0.55), (sx, 0, 2.85), mat=p["glow_status"], bevel=0.015))
    # Floor threshold strip
    objs.append(make_box("Frame_Threshold", (3.6, 0.88, 0.06), (0, 0, 0.02), mat=p["metal_trim"], bevel=0.015))
    export_selected("ship_door_frame.glb", objs)


def build_door_leaf():
    clear_scene()
    p = create_palette()
    objs = []
    # Single blast door leaf: 1.72m wide x 3.45m tall x 0.32m deep
    objs.append(make_box("Door_Slab", (1.72, 0.30, 3.45), (0, 0, 1.725), mat=p["hull_mid"], bevel=0.035, outline=p["outline"], outline_thick=0.035))
    objs.append(make_box("Door_Inset_Top", (1.26, 0.38, 1.25), (0, 0, 2.52), mat=p["hull_light"], bevel=0.025))
    objs.append(make_box("Door_Inset_Bot", (1.26, 0.38, 1.15), (0, 0, 0.88), mat=p["hull_light"], bevel=0.025))
    # Horizontal gold/metal lock bar
    objs.append(make_box("Door_LockBar", (1.56, 0.42, 0.26), (0, 0, 1.72), mat=p["hazard_gold"], bevel=0.02, outline=p["outline"], outline_thick=0.025))
    # Glowing vertical seam strip
    objs.append(make_box("Door_Glow", (0.10, 0.36, 2.90), (0, 0, 1.72), mat=p["glow_cyan"], bevel=0.01))
    export_selected("ship_door_leaf.glb", objs)


def build_airlock():
    clear_scene()
    p = create_palette()
    objs = []
    # Heavy octagonal airlock surround: 5.6m wide, 4.9m tall, 1.15m deep, 3.8m clear opening
    for sx in (-2.42, 2.42):
        objs.append(make_box(f"Airlock_Pillar_{sx}", (0.98, 1.15, 4.85), (sx, 0, 2.425), mat=p["hull_dark"], bevel=0.05, outline=p["outline"], outline_thick=0.045))
        objs.append(make_box(f"Airlock_Hazard_{sx}", (0.28, 1.22, 2.8), (sx * 0.84, 0, 1.75), mat=p["hazard_gold"], bevel=0.025))
    objs.append(make_box("Airlock_Top", (5.84, 1.24, 1.05), (0, 0, 4.38), mat=p["hull_dark"], bevel=0.06, outline=p["outline"], outline_thick=0.045))
    # Diagonal chamfer gussets inside top corners
    for sx in (-1.65, 1.65):
        objs.append(make_box(f"Airlock_Gusset_{sx}", (0.95, 1.08, 0.42), (sx, 0, 3.68), rot=(0, sx * 0.45, 0), mat=p["metal_trim"], bevel=0.03))
    # StatusLight beacon bar + side pods
    objs.append(make_box("StatusLight", (2.6, 1.32, 0.28), (0, 0, 4.38), mat=p["glow_status"], bevel=0.025))
    for sx in (-2.25, 2.25):
        objs.append(make_cyl(f"StatusLight_Beacon_{sx}", 0.20, 0.34, verts=12, loc=(sx, 0, 4.95), mat=p["glow_status"], bevel=0.02))
    # Threshold ramp plate
    objs.append(make_box("Airlock_Ramp", (4.1, 1.4, 0.08), (0, 0, 0.03), mat=p["metal_trim"], bevel=0.02))
    export_selected("ship_airlock.glb", objs)


def build_crate():
    clear_scene()
    p = create_palette()
    objs = []
    objs.append(make_box("Crate_Core", (1.32, 1.32, 1.12), (0, 0, 0.56), mat=p["crate_body"], bevel=0.06, outline=p["outline"], outline_thick=0.038))
    objs.append(make_box("Crate_Lid", (1.38, 1.38, 0.20), (0, 0, 1.08), mat=p["hull_dark"], bevel=0.04, outline=p["outline"], outline_thick=0.03))
    # Corner bumpers
    for sx in (-0.60, 0.60):
        for sy in (-0.60, 0.60):
            objs.append(make_box(f"Crate_Bump_{sx}_{sy}", (0.20, 0.20, 1.06), (sx, sy, 0.56), mat=p["metal_trim"], bevel=0.02))
    # Glowing cyan clasp band
    objs.append(make_box("Crate_Glow", (1.38, 0.26, 0.16), (0, 0, 0.62), mat=p["glow_cyan"], bevel=0.015))
    export_selected("ship_crate.glb", objs)


def build_console():
    clear_scene()
    p = create_palette()
    objs = []
    # Pedestal & angled desk
    objs.append(make_box("Console_Base", (1.85, 0.92, 0.96), (0, 0, 0.48), mat=p["hull_dark"], bevel=0.045, outline=p["outline"], outline_thick=0.038))
    objs.append(make_box("Console_Top", (1.96, 1.06, 0.24), (0, 0.04, 1.02), rot=(0.24, 0, 0), mat=p["hull_mid"], bevel=0.035, outline=p["outline"], outline_thick=0.03))
    # Tilted glowing holo screen
    objs.append(make_box("Console_ScreenFrame", (1.58, 0.14, 0.78), (0, -0.34, 1.44), rot=(-0.22, 0, 0), mat=p["hull_dark"], bevel=0.03, outline=p["outline"], outline_thick=0.03))
    objs.append(make_box("Console_Screen", (1.40, 0.06, 0.60), (0, -0.28, 1.44), rot=(-0.22, 0, 0), mat=p["glow_cyan"], bevel=0.01))
    # Chunky tactile buttons on desk
    objs.append(make_box("Btn_Red", (0.28, 0.22, 0.08), (-0.52, 0.22, 1.13), rot=(0.24, 0, 0), mat=p["goopy_red"], bevel=0.015))
    objs.append(make_box("Btn_Gold", (0.28, 0.22, 0.08), (0.0, 0.22, 1.13), rot=(0.24, 0, 0), mat=p["hazard_gold"], bevel=0.015))
    objs.append(make_box("Btn_Mag", (0.28, 0.22, 0.08), (0.52, 0.22, 1.13), rot=(0.24, 0, 0), mat=p["glow_magenta"], bevel=0.015))
    export_selected("ship_console.glb", objs)


def build_tube():
    clear_scene()
    p = create_palette()
    objs = []
    # Heavy base & top cap
    objs.append(make_cyl("Tube_Base", 0.76, 0.54, verts=14, loc=(0, 0, 0.27), mat=p["hull_dark"], bevel=0.04, outline=p["outline"], outline_thick=0.04))
    objs.append(make_cyl("Tube_Cap", 0.76, 0.48, verts=14, loc=(0, 0, 3.52), mat=p["hull_dark"], bevel=0.04, outline=p["outline"], outline_thick=0.04))
    # Luminous plasma/goo core
    objs.append(make_cyl("Tube_Core", 0.46, 2.86, verts=14, loc=(0, 0, 1.90), mat=p["glow_cyan"], bevel=0.0))
    # Outer protective glass shell
    objs.append(make_cyl("Tube_Glass", 0.58, 2.84, verts=14, loc=(0, 0, 1.90), mat=p["glass"], bevel=0.0))
    # 3 armored vertical ribs
    for i in range(3):
        a = i * (2 * math.pi / 3)
        objs.append(make_box(f"Tube_Rib_{i}", (0.14, 0.16, 3.15), (math.cos(a) * 0.64, math.sin(a) * 0.64, 1.90), rot=(0, 0, a), mat=p["metal_trim"], bevel=0.02, outline=p["outline"], outline_thick=0.025))
    export_selected("ship_tube.glb", objs)


def build_spawn_pad():
    clear_scene()
    p = create_palette()
    objs = []
    # Low beveled octagonal teleport pad (walkable, 0.11m tall)
    objs.append(make_cyl("Pad_Outer", 0.96, 0.10, verts=8, loc=(0, 0, 0.05), mat=p["hull_dark"], bevel=0.025, outline=p["outline"], outline_thick=0.028))
    objs.append(make_cyl("Pad_Trim", 0.80, 0.12, verts=8, loc=(0, 0, 0.055), mat=p["metal_trim"], bevel=0.015))
    objs.append(make_cyl("PadCore", 0.62, 0.13, verts=16, loc=(0, 0, 0.06), mat=p["glow_magenta"], bevel=0.0))
    export_selected("ship_spawn_pad.glb", objs)


def main():
    build_floor_tile()
    build_wall_panel()
    build_wall_window()
    build_corner()
    build_door_frame()
    build_door_leaf()
    build_airlock()
    build_crate()
    build_console()
    build_tube()
    build_spawn_pad()

    # Save a combined reference .blend showing all pieces laid out in a row
    clear_scene()
    glb_names = [
        "ship_floor_tile.glb",
        "ship_wall_panel.glb",
        "ship_wall_window.glb",
        "ship_corner.glb",
        "ship_door_frame.glb",
        "ship_door_leaf.glb",
        "ship_airlock.glb",
        "ship_crate.glb",
        "ship_console.glb",
        "ship_tube.glb",
        "ship_spawn_pad.glb",
    ]
    for i, name in enumerate(glb_names):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_MODELS_DIR, name))
        added = [o for o in bpy.data.objects if o not in before]
        for o in added:
            if o.parent is None:
                o.location.x += i * 6.5
    blend_path = os.path.join(SHIP_DIR, "ship_kit.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"Saved reference blend: {blend_path}")


if __name__ == "__main__":
    main()
