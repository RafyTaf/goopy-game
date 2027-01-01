import bpy
import math
import bmesh
from mathutils import Vector

ENEMIES = [
    {
        "name": "brute",
        "path": "/workspace/goopy-game/public/models/enemy.glb",
        "uv_meshes": ["Enemy_Body", "Enemy_Helmet", "Enemy_Helmet_Band", "Enemy_Mitts"],
        "stump_z": 0.72,
        "stump_r": 0.26,
    },
    {
        "name": "titan",
        "path": "/workspace/goopy-game/public/models/enemy_heavy.glb",
        "uv_meshes": ["Heavy_Body", "Heavy_Helmet", "Heavy_Pauldrons", "Heavy_Gauntlets", "Heavy_Belt"],
        "stump_z": 1.00,
        "stump_r": 0.30,
    },
    {
        "name": "zip",
        "path": "/workspace/goopy-game/public/models/enemy_trickster.glb",
        "uv_meshes": ["Trickster_Body", "Trickster_Cap", "Trickster_Mitts", "Trickster_Scarf"],
        "stump_z": 0.59,
        "stump_r": 0.20,
    },
]

def add_spherical_uv(obj):
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_layer = me.uv_layers.active.data

    vs = [v.co for v in me.vertices]
    if not vs:
        return
    cx = (min(v.x for v in vs) + max(v.x for v in vs)) * 0.5
    cy = (min(v.y for v in vs) + max(v.y for v in vs)) * 0.5
    cz = (min(v.z for v in vs) + max(v.z for v in vs)) * 0.5

    for poly in me.polygons:
        us = []
        vs_uv = []
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            dx = v.x - cx
            dy = v.y - cy
            dz = v.z - cz
            # Front is -Y -> u = 0.5
            theta = math.atan2(dx, -dy)
            u = 0.5 + theta / (2.0 * math.pi)
            horiz = math.hypot(dx, dy)
            phi = math.atan2(dz, max(1e-5, horiz))
            vv = 0.5 + phi / math.pi
            us.append(u)
            vs_uv.append(vv)
        # Fix seam wrap on polygons crossing u=0/1 at the back
        if max(us) - min(us) > 0.5:
            us = [u + 1.0 if u < 0.5 else u for u in us]
        for idx, li in enumerate(poly.loop_indices):
            uv_layer[li].uv = (us[idx], vs_uv[idx])

def make_mat(name, rgba, roughness=0.45):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
    return mat

def add_bloody_stump(armature, stump_z, stump_r):
    # Remove any previous stump if re-running
    for old_name in ("Decap_Blood_Stump", "Decap_Bone_Stub"):
        old = bpy.data.objects.get(old_name)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)

    mat_flesh = make_mat("Mat_Decap_Blood", (0.58, 0.03, 0.04, 1.0), 0.25)
    mat_bone = make_mat("Mat_Decap_Bone", (0.94, 0.91, 0.84, 1.0), 0.55)

    # 1. Crimson torn neck stump disc
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=stump_r, depth=0.09, location=(0, 0, stump_z))
    stump = bpy.context.active_object
    stump.name = "Decap_Blood_Stump"
    stump.data.materials.append(mat_flesh)

    # 2. Cartoon bone sticking up from center of stump
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=stump_r * 0.24, radius2=stump_r * 0.20, depth=0.22)
    # Two little cartoon bone knobs at the top
    for sx in (-stump_r * 0.14, stump_r * 0.14):
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=stump_r * 0.15)
        for v in ret["verts"]:
            v.co += Vector((sx, 0.0, 0.11))
    bone_me = bpy.data.meshes.new("Decap_Bone_Stub_Mesh")
    bm.to_mesh(bone_me)
    bm.free()
    bone_obj = bpy.data.objects.new("Decap_Bone_Stub", bone_me)
    bpy.context.collection.objects.link(bone_obj)
    bone_obj.location = (0, 0, stump_z + 0.07)
    bone_obj.data.materials.append(mat_bone)

    # Skin both to the 'body' bone on the armature so they follow Death/fall animations!
    for obj in (stump, bone_obj):
        vg = obj.vertex_groups.new(name="body")
        vg.add([v.index for v in obj.data.vertices], 1.0, 'REPLACE')
        obj.parent = armature
        mod = obj.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = armature

for spec in ENEMIES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=spec["path"])

    armature = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    uv_done = []
    for mname in spec["uv_meshes"]:
        obj = bpy.data.objects.get(mname)
        if obj and obj.type == 'MESH':
            add_spherical_uv(obj)
            uv_done.append(mname)

    if armature:
        add_bloody_stump(armature, spec["stump_z"], spec["stump_r"])

    bpy.ops.export_scene.gltf(
        filepath=spec["path"],
        export_format='GLB',
        export_animations=True,
        export_nla_strips=False,
        export_force_sampling=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
    )
    print(f"UPDATED {spec['name']}: UVs={uv_done}, actions={len(bpy.data.actions)}")
