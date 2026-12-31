"""
Render clean animation contact sheets from art/animations/goopy_animated.blend
using Blender EEVEE/Workbench for rapid visual inspection of silhouette,
run cycle, punch combo, heavy, perfect parry + counter, and dodge roll.
Outputs to /workspace/goopy-game/art/animations/previews/
"""

import math
import os
import bpy
from mathutils import Vector

REPO_DIR = "/workspace/goopy-game"
ANIM_BLEND = os.path.join(REPO_DIR, "art", "animations", "goopy_animated.blend")
OUT_DIR = os.path.join(REPO_DIR, "art", "animations", "previews")
TMP_DIR = os.path.join(OUT_DIR, "_frames")
os.makedirs(TMP_DIR, exist_ok=True)


def setup_scene():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 8
    scene.render.resolution_x = 360
    scene.render.resolution_y = 360
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "Standard"

    # Bright neutral studio background + ground grid disc
    world = scene.world or bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.78, 0.85, 0.92, 1.0)
        bg.inputs[1].default_value = 0.9

    # Remove old lights/cams
    for obj in list(bpy.data.objects):
        if obj.type in ("CAMERA", "LIGHT") or obj.name.startswith("PreviewGround"):
            bpy.data.objects.remove(obj, do_unlink=True)

    # Ground plane with subtle shadow
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1.8, depth=0.04, location=(0, 0, -0.02))
    gnd = bpy.context.active_object
    gnd.name = "PreviewGround"
    mat = bpy.data.materials.new("GroundMat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.62, 0.72, 0.56, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.9
    gnd.data.materials.append(mat)

    # Key & Fill lights
    bpy.ops.object.light_add(type="SUN", location=(3, -3, 5))
    sun = bpy.context.active_object
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(42), math.radians(15), math.radians(30))

    bpy.ops.object.light_add(type="AREA", location=(-2.5, -2.0, 2.2))
    fill = bpy.context.active_object
    fill.data.energy = 45
    fill.data.size = 2.5

    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    cam.data.lens = 48
    scene.camera = cam
    return cam


def point_camera(cam, loc, target):
    cam.location = Vector(loc)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def set_action(arm, action_name):
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
    act = bpy.data.actions[action_name]
    arm.animation_data.action = act


def render_shots(cam, arm, shots):
    paths = []
    for idx, (clip, frame, cam_mode, label) in enumerate(shots):
        set_action(arm, clip)
        bpy.context.scene.frame_set(frame)
        bpy.context.view_layer.update()
        if cam_mode == "side":
            # Goopy faces -Y, so +X is pure side profile (Goopy facing right!)
            point_camera(cam, (2.25, -0.05, 0.55), (0.0, -0.05, 0.45))
        elif cam_mode == "game":
            # 2.5D game angle (~27 deg pitch, 3/4 front-right)
            point_camera(cam, (1.45, -1.75, 1.18), (0.0, -0.05, 0.44))
        elif cam_mode == "front34":
            point_camera(cam, (1.35, -1.85, 0.85), (0.0, -0.05, 0.45))
        out = os.path.join(TMP_DIR, f"{idx:02d}_{clip}_f{frame}_{cam_mode}.png")
        bpy.context.scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        paths.append((out, label))
    return paths


def main():
    bpy.ops.wm.open_mainfile(filepath=ANIM_BLEND)
    cam = setup_scene()
    arm = bpy.data.objects["Goopy_Rig"]

    sheets = {
        "run_sheet": [
            ("Run", 1,  "side", "Run F1 Contact L (Side)"),
            ("Run", 2,  "side", "Run F2 Down L (Side)"),
            ("Run", 4,  "side", "Run F4 Passing L (Side)"),
            ("Run", 5,  "side", "Run F5 Flight L (Side)"),
            ("Run", 7,  "game", "Run F7 Contact R (Game)"),
            ("Run", 8,  "game", "Run F8 Down R (Game)"),
            ("Run", 10, "game", "Run F10 Passing R (Game)"),
            ("Run", 11, "game", "Run F11 Flight R (Game)"),
        ],
        "combo_sheet": [
            ("Jab",   2, "game", "Jab F2 Coil"),
            ("Jab",   3, "game", "Jab F3 IMPACT"),
            ("Jab",   3, "side", "Jab F3 Side"),
            ("Cross", 2, "game", "Cross F2 Load"),
            ("Cross", 3, "game", "Cross F3 IMPACT"),
            ("Cross", 3, "side", "Cross F3 Side"),
            ("Hook",  3, "game", "Hook F3 Windup"),
            ("Hook",  4, "game", "Hook F4 IMPACT"),
        ],
        "special_sheet": [
            ("Heavy_Charge",     3, "game", "Heavy Charge"),
            ("Heavy_Release",    2, "game", "Heavy F2 IMPACT"),
            ("Heavy_Release",    2, "side", "Heavy F2 Side"),
            ("Perfect_Parry",    2, "game", "Perfect Parry F2"),
            ("Counter_Finisher", 3, "game", "Counter F3 IMPACT"),
            ("Counter_Finisher", 3, "side", "Counter F3 Side"),
            ("Dodge_Roll",       5, "side", "Dodge F5 Tuck"),
            ("Dodge_Roll",       8, "game", "Dodge F8 Land"),
        ],
    }

    manifest = {}
    for sheet_name, shots in sheets.items():
        manifest[sheet_name] = render_shots(cam, arm, shots)

    import json
    with open(os.path.join(TMP_DIR, "manifest.json"), "w") as f:
        json.dump(manifest, f)
    print("RENDERED ALL PREVIEW FRAMES SUCCESSFULLY")


if __name__ == "__main__":
    main()
