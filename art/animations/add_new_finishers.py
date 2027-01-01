import bpy
import math
from mathutils import Euler, Vector

# NOTE (frozen-arms fix): the shipped rigs are imported from glTF with QUATERNION rotation mode,
# and every existing clip animates rotation_quaternion. The first version of this script switched
# every bone to XYZ Euler to author the new finishers, which made Blender ignore the imported
# quaternion curves, so re-exporting baked every older clip with frozen rotations (arms, legs,
# body). We now keep quaternion mode and convert the authored Euler poses to quaternions.

def get_armature():
    return next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)

def ensure_quaternion_mode(arm):
    for pb in arm.pose.bones:
        if pb.rotation_mode != 'QUATERNION':
            pb.rotation_mode = 'QUATERNION'

def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)

def key_all(arm, frame):
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="location", frame=frame)
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)

def set_b(arm, name, rot=None, loc=None):
    pb = arm.pose.bones.get(name)
    if not pb:
        return
    if rot is not None:
        # Same XYZ Euler convention the finishers were authored with.
        pb.rotation_quaternion = Euler((math.radians(rot[0]), math.radians(rot[1]), math.radians(rot[2])), 'XYZ').to_quaternion()
    if loc is not None:
        pb.location = loc

def make_action(arm, action_name, frame_end, keyframe_fn):
    # Imported glTF clips come back as actions named "<clip>_<ArmatureObject>" plus an NLA track
    # named "<clip>"; drop both so re-running this script does not export duplicate clips.
    arm_obj_name = arm.name
    for cand in (action_name, f"{action_name}_{arm_obj_name}"):
        old = bpy.data.actions.get(cand)
        if old:
            bpy.data.actions.remove(old, do_unlink=True)
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            if tr.name == action_name:
                arm.animation_data.nla_tracks.remove(tr)
    act = bpy.data.actions.new(name=action_name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    ensure_quaternion_mode(arm)
    reset_pose(arm)

    keyframe_fn(arm)

    # Set crisp bezier interpolation
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.handle_left_type = 'AUTO_CLAMPED'
            kp.handle_right_type = 'AUTO_CLAMPED'
    act.frame_range = (0, frame_end)
    return act

# ============================================================
# GOOPY NEW FINISHER CLIPS (normal + Titan higher-reach variant)
# ============================================================
def build_goopy_spin_toss(arm, high_reach=False):
    up = -16 if high_reach else 0
    # Frame 0: ready stance
    reset_pose(arm)
    key_all(arm, 0)

    # Frame 8: lunge forward + left grab
    reset_pose(arm)
    set_b(arm, "hips", rot=(12, 0, -18), loc=(0, -0.22, -0.04))
    set_b(arm, "body", rot=(10, 0, -15))
    set_b(arm, "upper_arm.L", rot=(-78 + up, 10, 12))
    set_b(arm, "lower_arm.L", rot=(-22, 0, 0))
    set_b(arm, "upper_arm.R", rot=(35, -18, -25))
    set_b(arm, "lower_arm.R", rot=(-65, 0, 0))
    key_all(arm, 8)

    # Frame 12: crisp right gut/jaw punch while holding with left!
    reset_pose(arm)
    set_b(arm, "hips", rot=(16, 0, 32), loc=(0, -0.30, -0.05))
    set_b(arm, "body", rot=(14, 0, 28))
    set_b(arm, "upper_arm.L", rot=(-72 + up, 18, 10))
    set_b(arm, "upper_arm.R", rot=(-95 + up, -8, -10))
    set_b(arm, "lower_arm.R", rot=(-8, 0, 0))
    key_all(arm, 12)

    # Frame 18: two-handed grab!
    reset_pose(arm)
    set_b(arm, "hips", rot=(-10, 0, 0), loc=(0, -0.18, -0.08))
    set_b(arm, "body", rot=(-8, 0, 0))
    set_b(arm, "upper_arm.L", rot=(-86 + up, 22, 16))
    set_b(arm, "upper_arm.R", rot=(-86 + up, -22, -16))
    set_b(arm, "lower_arm.L", rot=(-25, 0, 0))
    set_b(arm, "lower_arm.R", rot=(-25, 0, 0))
    key_all(arm, 18)

    # Frames 24, 30, 36, 40: rapid 2x 360-degree spin!
    for f, yaw in [(24, 180), (30, 360), (36, 540), (40, 690)]:
        reset_pose(arm)
        set_b(arm, "root", rot=(0, 0, yaw))
        set_b(arm, "hips", rot=(-14, 0, 0), loc=(0, 0.05, -0.05))
        set_b(arm, "body", rot=(-12, 0, 0))
        set_b(arm, "upper_arm.L", rot=(-88 + up, 26, 20))
        set_b(arm, "upper_arm.R", rot=(-88 + up, -26, -20))
        key_all(arm, f)

    # Frame 43: explosive two-handed toss release!
    reset_pose(arm)
    set_b(arm, "root", rot=(0, 0, 720))
    set_b(arm, "hips", rot=(22, 0, 14), loc=(0, -0.32, 0.04))
    set_b(arm, "body", rot=(18, 0, 12))
    set_b(arm, "upper_arm.L", rot=(-115 + up, -25, -35))
    set_b(arm, "upper_arm.R", rot=(-115 + up, 25, 35))
    key_all(arm, 43)

    # Frame 52: crisp return to stance
    reset_pose(arm)
    set_b(arm, "root", rot=(0, 0, 720))
    key_all(arm, 52)


def build_goopy_flurry_upper(arm, high_reach=False):
    up = -18 if high_reach else 0
    reset_pose(arm)
    key_all(arm, 0)

    # 4-hit blistering flurry at frames 6, 11, 16, 21
    hits = [
        (6, "L", -26),
        (11, "R", 28),
        (16, "L", -32),
        (21, "R", 34),
    ]
    for f, side, twist in hits:
        reset_pose(arm)
        set_b(arm, "hips", rot=(14, 0, twist), loc=(0, -0.26, -0.04))
        set_b(arm, "body", rot=(12, 0, twist * 0.9))
        if side == "L":
            set_b(arm, "upper_arm.L", rot=(-95 + up, 8, 8))
            set_b(arm, "upper_arm.R", rot=(28, -14, -18))
            set_b(arm, "lower_arm.R", rot=(-60, 0, 0))
        else:
            set_b(arm, "upper_arm.R", rot=(-95 + up, -8, -8))
            set_b(arm, "upper_arm.L", rot=(28, 14, 18))
            set_b(arm, "lower_arm.L", rot=(-60, 0, 0))
        key_all(arm, f)

    # Frame 28: deep coiled crouch for uppercut
    reset_pose(arm)
    set_b(arm, "hips", rot=(26, 0, -38), loc=(0, -0.14, -0.24))
    set_b(arm, "body", rot=(22, 0, -24))
    set_b(arm, "upper_arm.R", rot=(48, -15, -30))
    set_b(arm, "lower_arm.R", rot=(-80, 0, 0))
    set_b(arm, "upper_arm.L", rot=(-30, 20, 25))
    key_all(arm, 28)

    # Frame 33: SKY-SPLITTING RISING UPPERCUT!
    reset_pose(arm)
    set_b(arm, "hips", rot=(-18, 0, 42), loc=(0, -0.34, 0.28))
    set_b(arm, "body", rot=(-16, 0, 34))
    set_b(arm, "upper_arm.R", rot=(-158 + up * 0.5, -10, -14))
    set_b(arm, "lower_arm.R", rot=(-15, 0, 0))
    set_b(arm, "upper_arm.L", rot=(45, 22, 26))
    set_b(arm, "thigh.L", rot=(-22, 0, 0))
    set_b(arm, "thigh.R", rot=(18, 0, 0))
    key_all(arm, 33)

    # Frame 40: landing follow-through
    reset_pose(arm)
    set_b(arm, "hips", rot=(8, 0, 12), loc=(0, -0.20, -0.06))
    set_b(arm, "upper_arm.R", rot=(-120, -12, -16))
    key_all(arm, 40)

    # Frame 46: neutral finish
    reset_pose(arm)
    key_all(arm, 46)


def build_goopy_duck_slam(arm, high_reach=False):
    up = -14 if high_reach else 0
    reset_pose(arm)
    key_all(arm, 0)

    # Frame 8: low duck under enemy swing!
    reset_pose(arm)
    set_b(arm, "hips", rot=(34, 0, -25), loc=(0, -0.10, -0.28))
    set_b(arm, "body", rot=(24, 0, -18))
    set_b(arm, "hat", rot=(-10, 0, 0))
    set_b(arm, "upper_arm.L", rot=(-45, 30, 35))
    set_b(arm, "upper_arm.R", rot=(30, -25, -35))
    key_all(arm, 8)

    # Frame 14: mid-spin whip!
    reset_pose(arm)
    set_b(arm, "root", rot=(0, 0, 180))
    set_b(arm, "hips", rot=(10, 0, 0), loc=(0, -0.24, 0.02))
    set_b(arm, "upper_arm.R", rot=(-85 + up, -40, -55))
    key_all(arm, 14)

    # Frame 17: CRISP 360 BACK-HAND SPIN FIST TO THE HEAD!
    reset_pose(arm)
    set_b(arm, "root", rot=(0, 0, 360))
    set_b(arm, "hips", rot=(-8, 0, 38), loc=(0, -0.32, 0.08))
    set_b(arm, "body", rot=(-6, 0, 32))
    set_b(arm, "upper_arm.R", rot=(-108 + up, 18, 22))
    set_b(arm, "lower_arm.R", rot=(-5, 0, 0))
    set_b(arm, "upper_arm.L", rot=(40, 20, 28))
    key_all(arm, 17)

    # Frame 27: leap high overhead with both fists cocked!
    reset_pose(arm)
    set_b(arm, "root", rot=(0, 0, 360))
    set_b(arm, "hips", rot=(-18, 0, 0), loc=(0, -0.20, 0.44))
    set_b(arm, "body", rot=(-16, 0, 0))
    set_b(arm, "upper_arm.L", rot=(-165, 14, 18))
    set_b(arm, "upper_arm.R", rot=(-165, -14, -18))
    set_b(arm, "thigh.L", rot=(-32, 0, 0))
    set_b(arm, "thigh.R", rot=(-32, 0, 0))
    key_all(arm, 27)

    # Frame 35: DEVASTATING TWO-HANDED GROUND SLAM!
    reset_pose(arm)
    set_b(arm, "root", rot=(0, 0, 360))
    set_b(arm, "hips", rot=(38, 0, 0), loc=(0, -0.38, -0.18))
    set_b(arm, "body", rot=(30, 0, 0))
    set_b(arm, "upper_arm.L", rot=(-58, 12, 16))
    set_b(arm, "upper_arm.R", rot=(-58, -12, -16))
    set_b(arm, "lower_arm.L", rot=(-12, 0, 0))
    set_b(arm, "lower_arm.R", rot=(-12, 0, 0))
    key_all(arm, 35)

    # Frame 48: return to crisp stance
    reset_pose(arm)
    set_b(arm, "root", rot=(0, 0, 360))
    key_all(arm, 48)


# ============================================================
# ENEMY PAIRED REACTION CLIPS (shared rig across Brute/Titan/Zip!)
# ============================================================
def build_enemy_spin_toss(arm):
    reset_pose(arm)
    key_all(arm, 0)

    # Frame 8: grabbed & pulled slightly forward
    reset_pose(arm)
    set_b(arm, "hips", rot=(-12, 0, 0), loc=(0, -0.14, 0.0))
    set_b(arm, "upper_arm.L", rot=(-40, 20, 30))
    set_b(arm, "upper_arm.R", rot=(-40, -20, -30))
    key_all(arm, 8)

    # Frame 12: punched in the gut/jaw — violent snap back!
    reset_pose(arm)
    set_b(arm, "hips", rot=(26, 0, -28), loc=(0, 0.16, 0.05))
    set_b(arm, "body", rot=(22, 0, -24))
    set_b(arm, "hat", rot=(-20, 0, -18))
    set_b(arm, "upper_arm.L", rot=(-110, 35, 50))
    set_b(arm, "upper_arm.R", rot=(-95, -35, -45))
    key_all(arm, 12)

    # Frame 18: lifted off feet by two-handed grab
    reset_pose(arm)
    set_b(arm, "hips", rot=(14, 0, 0), loc=(0, -0.22, 0.24))
    set_b(arm, "upper_arm.L", rot=(-125, 30, 55))
    set_b(arm, "upper_arm.R", rot=(-125, -30, -55))
    set_b(arm, "thigh.L", rot=(28, 0, 14))
    set_b(arm, "thigh.R", rot=(-22, 0, -14))
    key_all(arm, 18)

    # Frames 24, 30, 36, 40: spun wildly through the air!
    for f, yaw, roll in [(24, 180, 28), (30, 360, -28), (36, 540, 34), (40, 690, -30)]:
        reset_pose(arm)
        set_b(arm, "root", rot=(0, 0, yaw))
        set_b(arm, "hips", rot=(18, roll, 0), loc=(0, 0.18, 0.36))
        set_b(arm, "upper_arm.L", rot=(-135, 45, 70))
        set_b(arm, "upper_arm.R", rot=(-135, -45, -70))
        set_b(arm, "thigh.L", rot=(35, 0, 25))
        set_b(arm, "thigh.R", rot=(-35, 0, -25))
        key_all(arm, f)

    # Frame 43-52: hurled backward into flight!
    reset_pose(arm)
    set_b(arm, "root", rot=(0, 0, 720))
    set_b(arm, "hips", rot=(-42, 18, 0), loc=(0, 0.65, 0.45))
    set_b(arm, "body", rot=(-26, 0, 0))
    set_b(arm, "upper_arm.L", rot=(-145, 30, 60))
    set_b(arm, "upper_arm.R", rot=(-145, -30, -60))
    key_all(arm, 45)
    key_all(arm, 52)


def build_enemy_flurry_upper(arm):
    reset_pose(arm)
    key_all(arm, 0)

    # Snapping head/body on each flurry hit (frames 6, 11, 16, 21)
    for f, side in [(6, 1), (11, -1), (16, 1), (21, -1)]:
        reset_pose(arm)
        set_b(arm, "hips", rot=(-14, 10 * side, 26 * side), loc=(0, 0.10, 0.0))
        set_b(arm, "body", rot=(-14, 12 * side, 30 * side))
        set_b(arm, "hat", rot=(-15, 0, 22 * side))
        set_b(arm, "upper_arm.L", rot=(-65, 25 * side, 40))
        set_b(arm, "upper_arm.R", rot=(-65, -25 * side, -40))
        key_all(arm, f)

    # Frame 28: dazed & hunched forward right before uppercut
    reset_pose(arm)
    set_b(arm, "hips", rot=(24, 0, 0), loc=(0, -0.05, -0.08))
    set_b(arm, "body", rot=(18, 0, 0))
    key_all(arm, 28)

    # Frame 33: VIOLENT BONE-CRACK UPPERCUT LAUNCH! Jaw/body snaps far back, limbs bend askew!
    reset_pose(arm)
    set_b(arm, "hips", rot=(-55, 22, -25), loc=(0, 0.35, 0.65))
    set_b(arm, "body", rot=(-38, 18, -20))
    set_b(arm, "hat", rot=(-45, 0, -25))
    set_b(arm, "upper_arm.L", rot=(-150, 55, 75))
    set_b(arm, "lower_arm.L", rot=(48, 0, 35))  # visible awkward limb snap!
    set_b(arm, "upper_arm.R", rot=(-140, -50, -70))
    set_b(arm, "thigh.L", rot=(35, 0, 18))
    set_b(arm, "thigh.R", rot=(-30, 0, -18))
    key_all(arm, 33)

    # Frame 46: airborne tumble apex
    reset_pose(arm)
    set_b(arm, "hips", rot=(-78, 32, -18), loc=(0, 0.72, 0.52))
    set_b(arm, "upper_arm.L", rot=(-155, 50, 70))
    set_b(arm, "lower_arm.L", rot=(52, 0, 38))
    set_b(arm, "upper_arm.R", rot=(-145, -45, -65))
    key_all(arm, 46)


def build_enemy_duck_slam(arm):
    reset_pose(arm)
    key_all(arm, 0)

    # Frame 8: enemy whiffs a desperate high swing over Goopy's duck!
    reset_pose(arm)
    set_b(arm, "hips", rot=(12, 0, -34), loc=(0, -0.18, 0.0))
    set_b(arm, "body", rot=(10, 0, -28))
    set_b(arm, "upper_arm.R", rot=(-95, -25, -45))
    key_all(arm, 8)

    # Frame 17: BONE-CRACK BACK-HAND SPIN FIST TO THE HEAD! Violent neck twist & limb snap!
    reset_pose(arm)
    set_b(arm, "hips", rot=(-22, -26, 52), loc=(0, 0.22, 0.06))
    set_b(arm, "body", rot=(-20, -24, 48))
    set_b(arm, "hat", rot=(-25, -20, 45))
    set_b(arm, "upper_arm.R", rot=(-115, -55, -80))
    set_b(arm, "lower_arm.R", rot=(55, 0, -40))  # visible bone-snap bend!
    key_all(arm, 17)

    # Frame 27: staggering backward as Goopy leaps overhead
    reset_pose(arm)
    set_b(arm, "hips", rot=(-18, -12, 18), loc=(0, 0.28, -0.06))
    set_b(arm, "upper_arm.L", rot=(-85, 35, 50))
    set_b(arm, "upper_arm.R", rot=(-85, -35, -50))
    key_all(arm, 27)

    # Frame 35: CRUSHED FLAT BY GROUND SLAM!
    reset_pose(arm)
    set_b(arm, "hips", rot=(-88, 0, 12), loc=(0, 0.35, -0.44))
    set_b(arm, "body", rot=(-16, 0, 0))
    set_b(arm, "upper_arm.L", rot=(-25, 65, 80))
    set_b(arm, "upper_arm.R", rot=(-25, -65, -80))
    set_b(arm, "thigh.L", rot=(15, 0, 22))
    set_b(arm, "thigh.R", rot=(15, 0, -22))
    key_all(arm, 35)

    # Frame 48: flattened on the floor
    key_all(arm, 48)


# ---- 1. UPDATE GOOPY ----
goopy_path = "/workspace/goopy-game/public/models/goopy.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=goopy_path)
g_arm = get_armature()
make_action(g_arm, "Counter_Seq_SpinToss_Goopy_Rig", 52, lambda a: build_goopy_spin_toss(a, False))
make_action(g_arm, "Counter_Seq_Titan_SpinToss_Goopy_Rig", 52, lambda a: build_goopy_spin_toss(a, True))
make_action(g_arm, "Counter_Seq_FlurryUpper_Goopy_Rig", 46, lambda a: build_goopy_flurry_upper(a, False))
make_action(g_arm, "Counter_Seq_Titan_FlurryUpper_Goopy_Rig", 46, lambda a: build_goopy_flurry_upper(a, True))
make_action(g_arm, "Counter_Seq_DuckSlam_Goopy_Rig", 48, lambda a: build_goopy_duck_slam(a, False))
make_action(g_arm, "Counter_Seq_Titan_DuckSlam_Goopy_Rig", 48, lambda a: build_goopy_duck_slam(a, True))
bpy.ops.export_scene.gltf(
    filepath=goopy_path,
    export_format='GLB',
    export_animations=True,
    export_nla_strips=False,
    export_force_sampling=True,
    export_texcoords=True,
    export_normals=True,
    export_materials='EXPORT',
)
print(f"GOOPY EXPORTED: {len(bpy.data.actions)} actions")

# ---- 2. UPDATE BRUTE, TITAN, ZIP ----
for ename, epath, suffix in [
    ("brute", "/workspace/goopy-game/public/models/enemy.glb", "Enemy_Rig"),
    ("titan", "/workspace/goopy-game/public/models/enemy_heavy.glb", "Heavy_Rig"),
    ("zip", "/workspace/goopy-game/public/models/enemy_trickster.glb", "Trickster_Rig"),
]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=epath)
    arm = get_armature()
    make_action(arm, f"Countered_SpinToss_{suffix}", 52, build_enemy_spin_toss)
    make_action(arm, f"Countered_FlurryUpper_{suffix}", 46, build_enemy_flurry_upper)
    make_action(arm, f"Countered_DuckSlam_{suffix}", 48, build_enemy_duck_slam)
    bpy.ops.export_scene.gltf(
        filepath=epath,
        export_format='GLB',
        export_animations=True,
        export_nla_strips=False,
        export_force_sampling=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
    )
    print(f"{ename.upper()} EXPORTED: {len(bpy.data.actions)} actions")
