import bpy
import os
from mathutils import Vector

REPO_ROOT = "/workspace/goopy-game"
IN_GLB = os.path.join(REPO_ROOT, "public", "models", "goopy.glb")
OUT_PORTRAIT = os.path.join(REPO_ROOT, "public", "portraits", "goopy.png")
os.makedirs(os.path.dirname(OUT_PORTRAIT), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN_GLB)

# Strip any imported studio helpers (floor/lights/cameras)
for obj in list(bpy.data.objects):
    if "studio" in obj.name.lower() or "floor" in obj.name.lower() or obj.type in ("LIGHT", "CAMERA"):
        bpy.data.objects.remove(obj, do_unlink=True)

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE_NEXT"
if hasattr(scene.eevee, "taa_render_samples"):
    scene.eevee.taa_render_samples = 24
scene.view_settings.view_transform = "Standard"

world = bpy.data.worlds.new("PortraitWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = (0.045, 0.032, 0.10, 1.0)
    bg.inputs[1].default_value = 1.15

def add_light(name, loc, energy, size, color=(1, 1, 1), target=(0, 0, 0.56)):
    ld = bpy.data.lights.new(name, type="AREA")
    ld.energy = energy
    ld.size = size
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = Vector(loc)
    lo.rotation_euler = (Vector(target) - lo.location).to_track_quat("-Z", "Y").to_euler()

add_light("Key", (-1.8, -2.2, 2.0), 160, 2.0, (1.0, 0.96, 0.92), (0, 0, 0.56))
add_light("Fill", (2.0, -1.6, 1.2), 70, 2.5, (0.75, 0.86, 1.0), (0, 0, 0.56))
add_light("Rim", (0.3, 2.0, 1.8), 130, 1.6, (0.65, 0.85, 1.0), (0, 0, 0.65))

for obj in bpy.data.objects:
    if obj.type == "ARMATURE" and obj.animation_data:
        if "Idle" in bpy.data.actions:
            obj.animation_data.action = bpy.data.actions["Idle"]
            scene.frame_set(1)

cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 72.0
cam_obj = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

cam_obj.location = Vector((0.40, -1.92, 0.72))
target = Vector((0.0, 0.0, 0.56))
cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat("-Z", "Y").to_euler()

scene.render.resolution_x = 256
scene.render.resolution_y = 256
scene.render.filepath = OUT_PORTRAIT
bpy.ops.render.render(write_still=True)
print(f"Rendered {OUT_PORTRAIT}")
