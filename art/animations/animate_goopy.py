"""
Create Goopy's crisp, Ghost-of-Tsushima-style 23-clip combat animation set
on the flush-eyed Goopy_Rig.
Impact frames are aligned directly to src/config.ts timings at 30 FPS.
Exports animated game asset to /workspace/goopy-game/public/models/goopy.glb.
"""

import math
import os
import bpy
from mathutils import Euler, Matrix, Vector

REPO_DIR = "/workspace/goopy-game"
SRC_BLEND = os.path.join(REPO_DIR, "art", "goopy", "goopy.blend")
OUT_GLB = os.path.join(REPO_DIR, "public", "models", "goopy.glb")
FPS = 30

os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)


def reset_pose(arm_obj):
    pb = arm_obj.pose.bones
    for b in pb:
        b.location = Vector((0.0, 0.0, 0.0))
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        b.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
        b.scale = Vector((1.0, 1.0, 1.0))
    bpy.context.view_layer.update()


def set_rot_deg(arm_obj, bone_name, deg_xyz):
    b = arm_obj.pose.bones[bone_name]
    b.rotation_mode = "QUATERNION"
    e = Euler([math.radians(a) for a in deg_xyz], "XYZ")
    b.rotation_quaternion = e.to_quaternion()


def set_loc(arm_obj, bone_name, loc_xyz):
    arm_obj.pose.bones[bone_name].location = Vector(loc_xyz)


def set_scale(arm_obj, bone_name, scale_xyz):
    s = (scale_xyz, scale_xyz, scale_xyz) if isinstance(scale_xyz, (int, float)) else scale_xyz
    arm_obj.pose.bones[bone_name].scale = Vector(s)


def set_lids(arm_obj, deg):
    # Flush conformed eyelids pivot at body center: 6-8 deg = fierce squint, 16-20 deg = closed blink!
    set_rot_deg(arm_obj, "eyelid.L", (deg, 0, 0))
    set_rot_deg(arm_obj, "eyelid.R", (deg, 0, 0))


def aim_bone_world(arm_obj, bone_name, target_dir_world, stretch=1.0):
    bpy.context.view_layer.update()
    b = arm_obj.pose.bones[bone_name]
    b.rotation_mode = "QUATERNION"
    cur_dir = (b.tail - b.head).normalized()
    tgt = Vector(target_dir_world).normalized()
    q_world = cur_dir.rotation_difference(tgt)
    rot_m = q_world.to_matrix().to_4x4()
    head_pos = b.matrix.translation.copy()
    b.matrix = Matrix.Translation(head_pos) @ rot_m @ Matrix.Translation(-head_pos) @ b.matrix
    if stretch != 1.0:
        b.scale = Vector((1.0, stretch, 1.0))
    bpy.context.view_layer.update()


def key_all(arm_obj, frame, bone_names=None):
    pb = arm_obj.pose.bones
    names = bone_names if bone_names is not None else [b.name for b in pb]
    for name in names:
        b = pb[name]
        b.rotation_mode = "QUATERNION"
        b.keyframe_insert(data_path="location", frame=frame)
        b.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        b.keyframe_insert(data_path="scale", frame=frame)


def apply_boxing_guard(arm_obj, tight=False):
    if tight:
        aim_bone_world(arm_obj, "upper_arm.L", (0.50, -0.80, 0.32), 1.10)
        aim_bone_world(arm_obj, "lower_arm.L", (-0.20, -0.70, 0.68), 1.10)
        aim_bone_world(arm_obj, "upper_arm.R", (-0.50, -0.80, 0.32), 1.10)
        aim_bone_world(arm_obj, "lower_arm.R", (0.20, -0.70, 0.68), 1.10)
        set_scale(arm_obj, "hand.L", 1.38)
        set_scale(arm_obj, "hand.R", 1.38)
    else:
        aim_bone_world(arm_obj, "upper_arm.L", (0.68, -0.58, 0.10), 1.05)
        aim_bone_world(arm_obj, "lower_arm.L", (0.26, -0.82, 0.50), 1.06)
        aim_bone_world(arm_obj, "upper_arm.R", (-0.68, -0.58, 0.10), 1.05)
        aim_bone_world(arm_obj, "lower_arm.R", (-0.26, -0.82, 0.50), 1.06)
        set_scale(arm_obj, "hand.L", 1.22)
        set_scale(arm_obj, "hand.R", 1.22)


def make_action(arm_obj, name, frame_end, build_fn, snappy=False):
    act = bpy.data.actions.new(name=name)
    act.use_fake_user = True
    arm_obj.animation_data.action = act
    reset_pose(arm_obj)
    build_fn(arm_obj, frame_end)

    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR" if snappy else "BEZIER"
            if not snappy:
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, act)
    strip.action_frame_start = 1
    strip.action_frame_end = frame_end
    strip.frame_start = 1
    strip.frame_end = frame_end
    track.mute = False
    arm_obj.animation_data.action = None
    return act


# ============================================================================
# MOVEMENT & IDLE CLIPS
# ============================================================================

def anim_idle(arm, end):
    for f, phase in [(1, 0.0), (12, 0.25), (24, 0.5), (36, 0.75), (48, 1.0)]:
        reset_pose(arm)
        s = math.sin(phase * math.tau)
        c = math.cos(phase * math.tau)
        set_loc(arm, "hips", (0, 0, -0.015 + 0.014 * s))
        set_scale(arm, "body", (1.0 + 0.025 * (-s), 1.0 + 0.025 * (-s), 1.0 + 0.032 * s))
        set_rot_deg(arm, "body", (3 + 2.0 * s, 0, 4 * c))
        set_rot_deg(arm, "hat", (-3 - 3.5 * c, 2.5 * s, 0))
        apply_boxing_guard(arm, tight=False)
        set_rot_deg(arm, "thigh.L", (-6, 0, -4))
        set_rot_deg(arm, "thigh.R", (6, 0, 4))
        key_all(arm, f)
    # Crisp flush blink at frames 33-38
    for f, lid in [(33, 0), (35, 17), (38, 0)]:
        set_lids(arm, lid)
        key_all(arm, f, ["eyelid.L", "eyelid.R"])


def anim_walk(arm, end):
    for f, p in [(1, 0.0), (5, 0.25), (10, 0.5), (14, 0.75), (18, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.tau)
        b = abs(s)
        set_loc(arm, "hips", (0.015 * s, 0, -0.02 + 0.032 * b))
        set_rot_deg(arm, "hips", (4, 5 * s, 8 * s))
        set_rot_deg(arm, "body", (7, -4 * s, -10 * s))
        set_scale(arm, "body", (1.03 - 0.04 * b, 1.03 - 0.04 * b, 0.96 + 0.06 * b))
        set_rot_deg(arm, "hat", (-6 - 5 * b, 6 * s, 0))
        set_rot_deg(arm, "thigh.L", (28 * s, 0, 0))
        set_rot_deg(arm, "shin.L", (max(0.0, -24 * s), 0, 0))
        set_rot_deg(arm, "thigh.R", (-28 * s, 0, 0))
        set_rot_deg(arm, "shin.R", (max(0.0, 24 * s), 0, 0))
        aim_bone_world(arm, "upper_arm.L", (0.68, -0.45 - 0.35 * s, 0.08 + 0.15 * b), 1.05)
        aim_bone_world(arm, "lower_arm.L", (0.25, -0.82, 0.48 + 0.12 * s), 1.05)
        aim_bone_world(arm, "upper_arm.R", (-0.68, -0.45 + 0.35 * s, 0.08 + 0.15 * b), 1.05)
        aim_bone_world(arm, "lower_arm.R", (-0.25, -0.82, 0.48 - 0.12 * s), 1.05)
        set_scale(arm, "hand.L", 1.22)
        set_scale(arm, "hand.R", 1.22)
        key_all(arm, f)


def anim_run(arm, end):
    for f, p in [(1, 0.0), (4, 0.25), (7, 0.5), (10, 0.75), (12, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.tau)
        b = abs(s)
        set_loc(arm, "hips", (0.02 * s, 0, -0.03 + 0.055 * b))
        set_rot_deg(arm, "hips", (10, 6 * s, 12 * s))
        set_rot_deg(arm, "body", (14, -5 * s, -14 * s))
        set_scale(arm, "body", (1.05 - 0.07 * b, 1.05 - 0.07 * b, 0.93 + 0.09 * b))
        set_rot_deg(arm, "hat", (-14 - 8 * b, 8 * s, 0))
        set_lids(arm, 5)
        set_rot_deg(arm, "thigh.L", (46 * s, 0, 0))
        set_rot_deg(arm, "shin.L", (max(0.0, -40 * s), 0, 0))
        set_rot_deg(arm, "thigh.R", (-46 * s, 0, 0))
        set_rot_deg(arm, "shin.R", (max(0.0, 40 * s), 0, 0))
        aim_bone_world(arm, "upper_arm.L", (0.62, -0.35 - 0.55 * s, 0.12), 1.08)
        aim_bone_world(arm, "lower_arm.L", (0.20, -0.80, 0.55), 1.08)
        aim_bone_world(arm, "upper_arm.R", (-0.62, -0.35 + 0.55 * s, 0.12), 1.08)
        aim_bone_world(arm, "lower_arm.R", (-0.20, -0.80, 0.55), 1.08)
        set_scale(arm, "hand.L", 1.28)
        set_scale(arm, "hand.R", 1.28)
        key_all(arm, f)


def anim_strafe(arm, end, side_sign):
    for f, p in [(1, 0.0), (4, 0.25), (8, 0.5), (11, 0.75), (14, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.tau)
        b = abs(s)
        set_loc(arm, "hips", (0.03 * side_sign * s, 0, -0.025 + 0.035 * b))
        set_rot_deg(arm, "body", (8, -10 * side_sign, -8 * side_sign))
        set_scale(arm, "body", (1.03 - 0.04 * b, 1.03 - 0.04 * b, 0.96 + 0.06 * b))
        set_rot_deg(arm, "hat", (-6, 10 * side_sign, 0))
        set_rot_deg(arm, "thigh.L", (14 * s, 0, -18 * side_sign * b))
        set_rot_deg(arm, "thigh.R", (-14 * s, 0, -18 * side_sign * b))
        apply_boxing_guard(arm, tight=False)
        key_all(arm, f)


def anim_strafe_back(arm, end):
    for f, p in [(1, 0.0), (5, 0.25), (8, 0.5), (12, 0.75), (15, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.tau)
        b = abs(s)
        set_loc(arm, "hips", (0, 0, -0.02 + 0.028 * b))
        set_rot_deg(arm, "body", (-6, 0, 6 * s))
        set_rot_deg(arm, "hat", (6 + 4 * b, 0, 0))
        set_rot_deg(arm, "thigh.L", (-24 * s, 0, 0))
        set_rot_deg(arm, "thigh.R", (24 * s, 0, 0))
        apply_boxing_guard(arm, tight=True)
        key_all(arm, f)


# ============================================================================
# CRISP, GHOST-OF-TSUSHIMA-STYLE ATTACKS (ALIGNED EXACTLY TO CONFIG TIMINGS)
# ============================================================================

def anim_jab(arm, end):
    # Config: windup 65ms (2f), active 85ms (2.5f), recovery 130ms (4f) -> 9 frames total
    # f1-f2: snappy anticipation coil
    reset_pose(arm)
    set_loc(arm, "hips", (0.015, 0.045, -0.03))
    set_scale(arm, "body", (1.06, 0.94, 0.96))
    set_rot_deg(arm, "body", (4, -6, 20))
    set_rot_deg(arm, "hat", (-4, 4, -8))
    set_lids(arm, 6)
    aim_bone_world(arm, "upper_arm.L", (0.86, 0.30, 0.14), 0.92)
    aim_bone_world(arm, "lower_arm.L", (0.50, -0.45, 0.65), 0.92)
    aim_bone_world(arm, "upper_arm.R", (-0.65, -0.68, 0.25), 1.05)
    aim_bone_world(arm, "lower_arm.R", (-0.12, -0.78, 0.62), 1.05)
    set_scale(arm, "hand.L", 1.35)
    key_all(arm, 1)
    key_all(arm, 2)

    # f3-f5: RAZOR-CRISP HELD IMPACT POSE!
    reset_pose(arm)
    set_loc(arm, "hips", (-0.015, -0.10, -0.015))
    set_scale(arm, "body", (0.92, 1.15, 0.94))
    set_rot_deg(arm, "body", (14, 6, -30))
    set_rot_deg(arm, "hat", (-16, -8, 14))
    set_lids(arm, 8)
    aim_bone_world(arm, "upper_arm.L", (0.18, -0.97, 0.14), 1.48)
    aim_bone_world(arm, "lower_arm.L", (0.05, -0.99, 0.10), 1.54)
    set_scale(arm, "hand.L", 1.90)
    aim_bone_world(arm, "upper_arm.R", (-0.82, -0.20, 0.28), 1.05)
    aim_bone_world(arm, "lower_arm.R", (-0.28, -0.68, 0.68), 1.05)
    set_scale(arm, "hand.R", 1.25)
    set_rot_deg(arm, "thigh.L", (-24, 0, 0))
    set_rot_deg(arm, "thigh.R", (28, 0, 0))
    key_all(arm, 3)
    key_all(arm, 5)

    # f9: clean return to guard
    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, end)


def anim_cross(arm, end):
    # Config: windup 70ms (2f), active 90ms (3f), recovery 140ms (4f) -> 10 frames total
    reset_pose(arm)
    set_loc(arm, "hips", (-0.02, 0.06, -0.04))
    set_scale(arm, "body", (1.08, 0.94, 0.94))
    set_rot_deg(arm, "body", (4, 8, -28))
    set_rot_deg(arm, "hat", (-4, -6, 12))
    set_lids(arm, 7)
    aim_bone_world(arm, "upper_arm.R", (-0.88, 0.36, 0.12), 0.94)
    aim_bone_world(arm, "lower_arm.R", (-0.52, -0.40, 0.62), 0.94)
    aim_bone_world(arm, "upper_arm.L", (0.58, -0.78, 0.22), 1.10)
    aim_bone_world(arm, "lower_arm.L", (0.18, -0.88, 0.44), 1.10)
    set_scale(arm, "hand.R", 1.45)
    key_all(arm, 1)
    key_all(arm, 2)

    # f3-f6: DRIVING RIGHT POWER CROSS HELD IMPACT!
    reset_pose(arm)
    set_loc(arm, "hips", (0.02, -0.13, -0.015))
    set_scale(arm, "body", (0.90, 1.18, 0.93))
    set_rot_deg(arm, "body", (16, -8, 38))
    set_rot_deg(arm, "hat", (-18, 10, -18))
    set_lids(arm, 8)
    aim_bone_world(arm, "upper_arm.R", (-0.14, -0.98, 0.14), 1.54)
    aim_bone_world(arm, "lower_arm.R", (-0.04, -0.99, 0.10), 1.60)
    set_scale(arm, "hand.R", 2.05)
    aim_bone_world(arm, "upper_arm.L", (0.85, 0.22, 0.26), 1.05)
    aim_bone_world(arm, "lower_arm.L", (0.45, -0.45, 0.68), 1.05)
    set_scale(arm, "hand.L", 1.25)
    set_rot_deg(arm, "thigh.R", (-28, 0, 0))
    set_rot_deg(arm, "thigh.L", (32, 0, 0))
    key_all(arm, 3)
    key_all(arm, 6)

    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, end)


def anim_hook(arm, end):
    # Config: windup 105ms (3f), active 105ms (3f), recovery 210ms (6f) -> 13 frames total
    # f1-f3: wide left chamber
    reset_pose(arm)
    set_loc(arm, "hips", (0.04, 0.055, -0.045))
    set_scale(arm, "body", (1.09, 0.95, 0.91))
    set_rot_deg(arm, "body", (6, -10, 42))
    set_rot_deg(arm, "hat", (-8, 12, -20))
    set_lids(arm, 7)
    aim_bone_world(arm, "upper_arm.L", (0.95, 0.28, 0.16), 1.18)
    aim_bone_world(arm, "lower_arm.L", (0.88, -0.35, 0.24), 1.20)
    set_scale(arm, "hand.L", 1.55)
    aim_bone_world(arm, "upper_arm.R", (-0.65, -0.58, 0.30), 1.05)
    aim_bone_world(arm, "lower_arm.R", (-0.12, -0.72, 0.66), 1.05)
    key_all(arm, 1)
    key_all(arm, 3)

    # f4-f7: HUGE HORIZONTAL SWEEP & HELD FOLLOW-THROUGH IMPACT!
    reset_pose(arm)
    set_loc(arm, "hips", (-0.04, -0.12, -0.02))
    set_scale(arm, "body", (0.90, 1.16, 0.94))
    set_rot_deg(arm, "body", (16, 12, -52))
    set_rot_deg(arm, "hat", (-20, -16, 28))
    set_lids(arm, 9)
    aim_bone_world(arm, "upper_arm.L", (-0.05, -0.98, 0.18), 1.48)
    aim_bone_world(arm, "lower_arm.L", (-0.80, -0.58, 0.14), 1.55)
    set_scale(arm, "hand.L", 2.20)
    aim_bone_world(arm, "upper_arm.R", (-0.86, 0.26, 0.22), 1.05)
    aim_bone_world(arm, "lower_arm.R", (-0.58, -0.38, 0.60), 1.05)
    set_rot_deg(arm, "thigh.L", (-30, 0, 14))
    set_rot_deg(arm, "thigh.R", (30, 0, -12))
    key_all(arm, 5)
    key_all(arm, 7)

    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, end)


def anim_heavy_charge(arm, end):
    # 12 frames loop — Unmistakable coiled-spring Haymaker charge!
    for f, jitter in [(1, 0.0), (4, 1.0), (7, -1.0), (10, 1.0), (12, 0.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (-0.035 + 0.009 * jitter, 0.075, -0.065))
        set_scale(arm, "body", (1.12, 1.06, 0.84))
        set_rot_deg(arm, "body", (-6, 10 + 2 * jitter, -48 + 2 * jitter))
        set_rot_deg(arm, "hat", (12, -14, 22))
        set_lids(arm, 8)
        aim_bone_world(arm, "upper_arm.R", (-0.90, 0.42, 0.16), 1.18)
        aim_bone_world(arm, "lower_arm.R", (-0.72, 0.62, 0.30), 1.22)
        set_scale(arm, "hand.R", 1.98)
        aim_bone_world(arm, "upper_arm.L", (0.45, -0.86, 0.22), 1.16)
        aim_bone_world(arm, "lower_arm.L", (0.16, -0.95, 0.26), 1.16)
        set_scale(arm, "hand.L", 1.30)
        set_rot_deg(arm, "thigh.L", (-26, 0, -10))
        set_rot_deg(arm, "thigh.R", (32, 0, 14))
        key_all(arm, f)


def anim_heavy_release(arm, end):
    # Config: active 120ms (3.6f), recovery 260ms (7.8f) -> 12 frames total
    reset_pose(arm)
    set_loc(arm, "hips", (-0.035, 0.06, -0.055))
    set_scale(arm, "body", (1.11, 1.05, 0.85))
    set_rot_deg(arm, "body", (-4, 10, -44))
    aim_bone_world(arm, "upper_arm.R", (-0.90, 0.40, 0.16), 1.18)
    aim_bone_world(arm, "lower_arm.R", (-0.72, 0.60, 0.30), 1.20)
    set_scale(arm, "hand.R", 1.98)
    key_all(arm, 1)

    # f2-f5: MASSIVE HELD HAYMAKER IMPACT!
    reset_pose(arm)
    set_loc(arm, "hips", (0.045, -0.17, -0.015))
    set_scale(arm, "body", (0.88, 1.22, 0.92))
    set_rot_deg(arm, "body", (20, -14, 58))
    set_rot_deg(arm, "hat", (-26, 18, -28))
    set_lids(arm, 9)
    aim_bone_world(arm, "upper_arm.R", (0.02, -0.99, 0.16), 1.60)
    aim_bone_world(arm, "lower_arm.R", (0.44, -0.89, 0.14), 1.65)
    set_scale(arm, "hand.R", 2.45)
    aim_bone_world(arm, "upper_arm.L", (0.88, 0.38, 0.12), 1.12)
    aim_bone_world(arm, "lower_arm.L", (0.76, 0.56, 0.26), 1.12)
    set_rot_deg(arm, "thigh.R", (-36, 0, -12))
    set_rot_deg(arm, "thigh.L", (38, 0, 14))
    key_all(arm, 2)
    key_all(arm, 5)

    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, end)


def anim_counter_finisher(arm, end):
    # Config: windup 60ms (2f), active 110ms (3.3f), recovery 200ms (6f) -> 12 frames total
    # f1-f2: deep low uppercut load
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.06, -0.075))
    set_scale(arm, "body", (1.14, 1.06, 0.82))
    set_rot_deg(arm, "body", (16, 12, -44))
    set_lids(arm, 8)
    aim_bone_world(arm, "upper_arm.R", (-0.82, 0.20, -0.54), 1.18)
    aim_bone_world(arm, "lower_arm.R", (-0.60, -0.45, -0.60), 1.18)
    set_scale(arm, "hand.R", 2.0)
    key_all(arm, 1)
    key_all(arm, 2)

    # f3-f6: SOARING HELD UPPERCUT FINISHER!
    reset_pose(arm)
    set_loc(arm, "hips", (0, -0.18, 0.11))
    set_scale(arm, "body", (0.86, 1.14, 1.18))
    set_rot_deg(arm, "body", (-18, -14, 58))
    set_rot_deg(arm, "hat", (-30, 18, -26))
    set_lids(arm, 9)
    aim_bone_world(arm, "upper_arm.R", (-0.10, -0.76, 0.64), 1.62)
    aim_bone_world(arm, "lower_arm.R", (0.14, -0.56, 0.82), 1.68)
    set_scale(arm, "hand.R", 2.55)
    aim_bone_world(arm, "upper_arm.L", (0.90, 0.36, -0.14), 1.12)
    aim_bone_world(arm, "lower_arm.L", (0.78, 0.54, 0.16), 1.12)
    set_rot_deg(arm, "thigh.R", (-38, 0, 0))
    set_rot_deg(arm, "thigh.L", (42, 0, 0))
    key_all(arm, 3)
    key_all(arm, 6)

    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, end)


# ============================================================================
# DEFENSE, PARRY, DODGE, DAMAGE, VICTORY
# ============================================================================

def anim_block_start(arm, end):
    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.02, -0.048))
    set_scale(arm, "body", (1.07, 1.04, 0.90))
    set_rot_deg(arm, "body", (10, 0, 0))
    set_rot_deg(arm, "hat", (14, 0, 0))
    set_lids(arm, 8)
    apply_boxing_guard(arm, tight=True)
    set_rot_deg(arm, "thigh.L", (-14, 0, -8))
    set_rot_deg(arm, "thigh.R", (14, 0, 8))
    key_all(arm, end)


def anim_block_hold(arm, end):
    for f, s in [(1, 0.0), (12, 1.0), (24, 0.0)]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0.02, -0.048 + 0.008 * s))
        set_scale(arm, "body", (1.07 - 0.015 * s, 1.04 - 0.015 * s, 0.90 + 0.02 * s))
        set_rot_deg(arm, "body", (10, 0, 0))
        set_rot_deg(arm, "hat", (14 - 2 * s, 0, 0))
        set_lids(arm, 8)
        apply_boxing_guard(arm, tight=True)
        set_rot_deg(arm, "thigh.L", (-14, 0, -8))
        set_rot_deg(arm, "thigh.R", (14, 0, 8))
        key_all(arm, f)


def anim_block_hit(arm, end):
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.02, -0.048))
    set_scale(arm, "body", (1.07, 1.04, 0.90))
    set_rot_deg(arm, "body", (10, 0, 0))
    set_rot_deg(arm, "hat", (14, 0, 0))
    apply_boxing_guard(arm, tight=True)
    key_all(arm, 1)
    key_all(arm, end)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.10, -0.068))
    set_scale(arm, "body", (1.13, 0.90, 0.87))
    set_rot_deg(arm, "body", (-10, 0, 0))
    set_rot_deg(arm, "hat", (-18, 6, 0))
    set_lids(arm, 15)
    apply_boxing_guard(arm, tight=True)
    key_all(arm, 2)


def anim_parry(arm, end):
    # Crisp, unmistakable diagonal ward-off slap across front!
    reset_pose(arm)
    set_rot_deg(arm, "body", (6, 0, -22))
    aim_bone_world(arm, "upper_arm.R", (-0.38, -0.86, 0.34), 1.15)
    aim_bone_world(arm, "lower_arm.R", (0.45, -0.78, 0.44), 1.18)
    set_scale(arm, "hand.R", 1.60)
    aim_bone_world(arm, "upper_arm.L", (0.68, -0.52, 0.32), 1.08)
    aim_bone_world(arm, "lower_arm.L", (0.22, -0.74, 0.62), 1.08)
    key_all(arm, 1)

    # f3-f6: crisp held ward-off deflect pose!
    reset_pose(arm)
    set_loc(arm, "hips", (0, -0.05, -0.01))
    set_scale(arm, "body", (0.96, 1.07, 0.98))
    set_rot_deg(arm, "body", (6, -10, 34))
    set_rot_deg(arm, "hat", (-12, 14, -16))
    set_lids(arm, 7)
    aim_bone_world(arm, "upper_arm.R", (-0.86, -0.40, 0.34), 1.38)
    aim_bone_world(arm, "lower_arm.R", (-0.90, -0.18, 0.42), 1.44)
    set_scale(arm, "hand.R", 1.85)
    aim_bone_world(arm, "upper_arm.L", (0.76, -0.42, 0.32), 1.12)
    aim_bone_world(arm, "lower_arm.L", (0.58, -0.64, 0.48), 1.12)
    set_scale(arm, "hand.L", 1.32)
    key_all(arm, 3)
    key_all(arm, 6)

    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, end)


def anim_perfect_parry(arm, end):
    # Instant heroic open-chest deflect stance, ready to counter!
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.02, -0.045))
    set_scale(arm, "body", (1.09, 1.04, 0.89))
    apply_boxing_guard(arm, tight=True)
    key_all(arm, 1)

    # f3-f8: heroic held deflect pose
    reset_pose(arm)
    set_loc(arm, "hips", (0, -0.06, 0.035))
    set_scale(arm, "body", (0.93, 0.96, 1.11))
    set_rot_deg(arm, "body", (-10, 0, 22))
    set_rot_deg(arm, "hat", (-20, 14, -18))
    set_lids(arm, 7)
    aim_bone_world(arm, "upper_arm.R", (-0.96, -0.15, 0.30), 1.40)
    aim_bone_world(arm, "lower_arm.R", (-0.94, -0.06, 0.40), 1.46)
    set_scale(arm, "hand.R", 1.98)
    aim_bone_world(arm, "upper_arm.L", (0.94, -0.22, 0.25), 1.30)
    aim_bone_world(arm, "lower_arm.L", (0.90, -0.12, 0.40), 1.34)
    set_scale(arm, "hand.L", 1.72)
    set_rot_deg(arm, "thigh.L", (-20, 0, -14))
    set_rot_deg(arm, "thigh.R", (20, 0, 14))
    key_all(arm, 3)
    key_all(arm, 8)

    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, end)


def anim_dodge_roll(arm, end):
    for f, pitch, z_off, sq in [
        (1, 0, -0.04, (1.08, 1.04, 0.88)),
        (3, 120, 0.14, (0.94, 1.06, 1.04)),
        (5, 240, 0.12, (0.94, 1.06, 1.04)),
        (7, 355, -0.05, (1.12, 1.08, 0.84)),
        (9, 360, 0.0, (1.0, 1.0, 1.0)),
    ]:
        reset_pose(arm)
        set_loc(arm, "hips", (0, 0, z_off))
        b = arm.pose.bones["hips"]
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = Euler((math.radians(pitch), 0, 0), "XYZ").to_quaternion()
        set_scale(arm, "body", sq)
        if f in (3, 5):
            set_rot_deg(arm, "thigh.L", (-48, 0, 0))
            set_rot_deg(arm, "thigh.R", (-48, 0, 0))
            apply_boxing_guard(arm, tight=True)
        else:
            apply_boxing_guard(arm, tight=False)
        key_all(arm, f)


def anim_hit_react(arm, end):
    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.09, -0.02))
    set_scale(arm, "body", (1.10, 0.88, 1.06))
    set_rot_deg(arm, "body", (-24, 8, -12))
    set_loc(arm, "hat", (0, 0, 0.045))
    set_rot_deg(arm, "hat", (-26, -12, 10))
    set_lids(arm, 18)
    aim_bone_world(arm, "upper_arm.L", (0.90, -0.15, 0.42), 1.10)
    aim_bone_world(arm, "lower_arm.L", (0.85, 0.10, 0.52), 1.10)
    aim_bone_world(arm, "upper_arm.R", (-0.90, -0.15, 0.42), 1.10)
    aim_bone_world(arm, "lower_arm.R", (-0.85, 0.10, 0.52), 1.10)
    key_all(arm, 3)

    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, end)


def anim_stagger(arm, end):
    for f, p in [(1, 0.0), (7, 0.25), (13, 0.5), (19, 0.75), (24, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.tau)
        c = math.cos(p * math.tau)
        set_loc(arm, "hips", (0.04 * s, 0.03, -0.04))
        set_rot_deg(arm, "body", (-12 + 8 * c, 18 * s, 14 * s))
        set_rot_deg(arm, "hat", (-14, -22 * s, 16 * c))
        set_lids(arm, 13)
        aim_bone_world(arm, "upper_arm.L", (0.92, -0.10, 0.28 + 0.25 * s), 1.08)
        aim_bone_world(arm, "lower_arm.L", (0.85, 0.20, 0.40 - 0.20 * c), 1.08)
        aim_bone_world(arm, "upper_arm.R", (-0.92, -0.10, 0.28 - 0.25 * s), 1.08)
        aim_bone_world(arm, "lower_arm.R", (-0.85, 0.20, 0.40 + 0.20 * c), 1.08)
        key_all(arm, f)


def anim_exhausted(arm, end):
    for f, p in [(1, 0.0), (15, 0.5), (30, 1.0)]:
        reset_pose(arm)
        s = math.sin(p * math.pi)
        set_loc(arm, "hips", (0, 0, -0.065 + 0.015 * s))
        set_scale(arm, "body", (1.07 - 0.04 * s, 1.07 - 0.04 * s, 0.88 + 0.07 * s))
        set_rot_deg(arm, "body", (18 - 4 * s, 0, 0))
        set_rot_deg(arm, "hat", (18 - 5 * s, 0, 0))
        set_lids(arm, 11)
        aim_bone_world(arm, "upper_arm.L", (0.45, -0.25, -0.85), 1.02)
        aim_bone_world(arm, "lower_arm.L", (0.25, -0.20, -0.94), 1.02)
        aim_bone_world(arm, "upper_arm.R", (-0.45, -0.25, -0.85), 1.02)
        aim_bone_world(arm, "lower_arm.R", (-0.25, -0.20, -0.94), 1.02)
        key_all(arm, f)


def anim_death(arm, end):
    reset_pose(arm)
    key_all(arm, 1)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.08, 0.04))
    set_rot_deg(arm, "hips", (-38, 0, 0))
    set_rot_deg(arm, "body", (-20, 0, 0))
    set_loc(arm, "hat", (0, 0, 0.07))
    set_rot_deg(arm, "hat", (-32, 16, 0))
    set_lids(arm, 19)
    aim_bone_world(arm, "upper_arm.L", (0.85, 0.15, 0.50), 1.1)
    aim_bone_world(arm, "upper_arm.R", (-0.85, 0.15, 0.50), 1.1)
    key_all(arm, 7)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0.22, -0.14))
    set_rot_deg(arm, "hips", (-88, 0, 8))
    set_scale(arm, "body", (1.08, 0.88, 1.06))
    set_loc(arm, "hat", (0.04, 0.05, 0.03))
    set_rot_deg(arm, "hat", (-24, 24, -18))
    set_lids(arm, 20)
    set_rot_deg(arm, "thigh.L", (-24, 0, -18))
    set_rot_deg(arm, "thigh.R", (-18, 0, 20))
    aim_bone_world(arm, "upper_arm.L", (0.95, 0.20, 0.10), 1.05)
    aim_bone_world(arm, "upper_arm.R", (-0.95, 0.20, 0.10), 1.05)
    key_all(arm, 16)
    key_all(arm, end)


def anim_victory(arm, end):
    reset_pose(arm)
    set_loc(arm, "hips", (0, 0, -0.055))
    set_scale(arm, "body", (1.10, 1.08, 0.85))
    apply_boxing_guard(arm, tight=False)
    key_all(arm, 1)
    key_all(arm, 4)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0, 0.16))
    set_scale(arm, "body", (0.92, 0.92, 1.14))
    set_rot_deg(arm, "body", (-8, 0, 0))
    set_rot_deg(arm, "hat", (-18, 14, -12))
    aim_bone_world(arm, "upper_arm.L", (0.55, -0.25, 0.80), 1.25)
    aim_bone_world(arm, "lower_arm.L", (0.35, -0.20, 0.92), 1.28)
    set_scale(arm, "hand.L", 1.55)
    aim_bone_world(arm, "upper_arm.R", (-0.55, -0.25, 0.80), 1.25)
    aim_bone_world(arm, "lower_arm.R", (-0.35, -0.20, 0.92), 1.28)
    set_scale(arm, "hand.R", 1.55)
    set_rot_deg(arm, "thigh.L", (-24, 0, -14))
    set_rot_deg(arm, "thigh.R", (-24, 0, 14))
    key_all(arm, 11)
    key_all(arm, 16)

    reset_pose(arm)
    set_loc(arm, "hips", (0, 0, -0.045))
    set_scale(arm, "body", (1.08, 1.06, 0.88))
    apply_boxing_guard(arm, tight=False)
    key_all(arm, 22)

    reset_pose(arm)
    apply_boxing_guard(arm, tight=False)
    key_all(arm, end)


def main():
    bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)
    bpy.context.scene.render.fps = FPS

    arm_obj = bpy.data.objects.get("Goopy_Rig")
    if arm_obj is None:
        raise RuntimeError("Goopy_Rig not found in goopy.blend")

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()

    for t in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(t)

    clips = [
        ("Idle", 48, anim_idle, False),
        ("Walk", 18, anim_walk, False),
        ("Run", 12, anim_run, False),
        ("Strafe_L", 14, lambda a, e: anim_strafe(a, e, +1), False),
        ("Strafe_R", 14, lambda a, e: anim_strafe(a, e, -1), False),
        ("Strafe_Back", 15, anim_strafe_back, False),
        ("Jab", 9, anim_jab, True),
        ("Cross", 10, anim_cross, True),
        ("Hook", 13, anim_hook, True),
        ("Heavy_Charge", 12, anim_heavy_charge, False),
        ("Heavy_Release", 12, anim_heavy_release, True),
        ("Block_Start", 5, anim_block_start, True),
        ("Block_Hold", 24, anim_block_hold, False),
        ("Block_Hit", 7, anim_block_hit, True),
        ("Parry", 9, anim_parry, True),
        ("Perfect_Parry", 11, anim_perfect_parry, True),
        ("Counter_Finisher", 12, anim_counter_finisher, True),
        ("Dodge_Roll", 9, anim_dodge_roll, False),
        ("Hit_React", 8, anim_hit_react, True),
        ("Stagger", 24, anim_stagger, False),
        ("Exhausted", 30, anim_exhausted, False),
        ("Death", 22, anim_death, False),
        ("Victory", 27, anim_victory, False),
    ]

    for name, end, fn, snappy in clips:
        make_action(arm_obj, name, end, fn, snappy=snappy)
        print(f"  Built clip: {name} ({end}f @ {FPS}fps)")

    reset_pose(arm_obj)
    bpy.ops.object.mode_set(mode="OBJECT")

    char_col = bpy.data.collections.get("Goopy_Character")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in char_col.objects:
        obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_def_bones=False,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_bake_animation=True,
        export_force_sampling=True,
    )
    print(f"EXPORTED {OUT_GLB} with {len(clips)} clips!")


if __name__ == "__main__":
    main()
