"""
Rebuild the 3 paired cinematic finishers (SpinToss, FlurryUpper, DuckSlam) for
Goopy (normal + Titan high-reach) and Brute / Titan / Zip enemies.

Coordinate system (identical to animate_goopy.py & add_enemy_counters.py):
  - All pose bones stay in QUATERNION rotation_mode (preserves every existing clip!).
  - hips.location = Vector((left, up, fwd)) where +X=left, +Y=up, +Z=forward.
  - World-space arm aiming uses aim_bone_world with (left=+X, fwd=-Y, up=+Z).
  - Continuous quaternion keyframes prevent any 360-degree flip.
"""

import math
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

FPS = 30


def get_armature():
    return next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)


def ensure_quaternion_mode(arm):
    for pb in arm.pose.bones:
        if pb.rotation_mode != "QUATERNION":
            pb.rotation_mode = "QUATERNION"


def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
        pb.scale = Vector((1.0, 1.0, 1.0))
    bpy.context.view_layer.update()


def set_hips_world(arm, left=0.0, fwd=0.0, up=0.0):
    arm.pose.bones["hips"].location = Vector((left, up, fwd))


def set_rot_deg(arm, name, deg_xyz):
    pb = arm.pose.bones.get(name)
    if not pb:
        return
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Euler([math.radians(a) for a in deg_xyz], "XYZ").to_quaternion()


def set_scale(arm, name, s):
    pb = arm.pose.bones.get(name)
    if not pb:
        return
    if isinstance(s, (int, float)):
        pb.scale = Vector((s, s, s))
    else:
        pb.scale = Vector(s)


def set_squash(arm, name, stretch_y):
    pb = arm.pose.bones.get(name)
    if not pb:
        return
    inv = 1.0 / math.sqrt(max(0.45, stretch_y))
    pb.scale = Vector((inv, stretch_y, inv))


def set_lids(arm, deg_l, deg_r=None):
    if deg_r is None:
        deg_r = deg_l
    set_rot_deg(arm, "eyelid.L", (deg_l, 0.0, 0.0))
    set_rot_deg(arm, "eyelid.R", (deg_r, 0.0, 0.0))


def set_leg(arm, side, hip_fwd_deg, knee_bend_deg, toe_down_deg=0.0, splay_deg=0.0):
    sign_z = -1.0 if side == "L" else 1.0
    set_rot_deg(arm, f"thigh.{side}", (-hip_fwd_deg, 0.0, sign_z * splay_deg))
    set_rot_deg(arm, f"shin.{side}", (max(0.0, knee_bend_deg), 0.0, 0.0))
    if toe_down_deg != 0.0:
        set_rot_deg(arm, f"foot.{side}", (toe_down_deg, 0.0, 0.0))
    bpy.context.view_layer.update()


def aim_bone_world(arm, bone_name, target_dir_world, stretch=1.0):
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    bpy.context.view_layer.update()
    pb.rotation_mode = "QUATERNION"
    cur_dir = (pb.tail - pb.head).normalized()
    tgt = Vector(target_dir_world).normalized()
    if cur_dir.length < 1e-5 or tgt.length < 1e-5:
        return
    q_world = cur_dir.rotation_difference(tgt)
    rot_m = q_world.to_matrix().to_4x4()
    head_pos = pb.matrix.translation.copy()
    pb.matrix = Matrix.Translation(head_pos) @ rot_m @ Matrix.Translation(-head_pos) @ pb.matrix
    if stretch != 1.0:
        pb.scale = Vector((1.0, stretch, 1.0))
    bpy.context.view_layer.update()


def pose_arm(arm, side, upper_dir, lower_dir, u_stretch=1.0, l_stretch=1.0, fist_scale=1.22):
    aim_bone_world(arm, f"upper_arm.{side}", upper_dir, u_stretch)
    aim_bone_world(arm, f"lower_arm.{side}", lower_dir, l_stretch)
    set_scale(arm, f"hand.{side}", fist_scale)


def key_all(arm, frame):
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        for dp in ("location", "rotation_quaternion", "scale"):
            pb.keyframe_insert(data_path=dp, frame=frame)


def fix_quaternion_continuity(act):
    bone_q = {}
    for fc in act.fcurves:
        if fc.data_path.endswith("rotation_quaternion"):
            bone_q.setdefault(fc.data_path, {})[fc.array_index] = fc
    for dp, comps in bone_q.items():
        if len(comps) != 4:
            continue
        n = len(comps[0].keyframe_points)
        prev = None
        for i in range(n):
            q = Quaternion([comps[c].keyframe_points[i].co[1] for c in range(4)])
            if prev is not None and prev.dot(q) < 0.0:
                q = -q
                for c in range(4):
                    comps[c].keyframe_points[i].co[1] = q[c]
            prev = q
        for c in range(4):
            comps[c].update()


def make_action(arm, base_name, frame_end, keyframe_fn):
    for old in list(bpy.data.actions):
        if old.name == base_name or old.name.startswith(base_name + "_"):
            bpy.data.actions.remove(old, do_unlink=True)
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            if tr.name == base_name or tr.name.startswith(base_name + "_"):
                arm.animation_data.nla_tracks.remove(tr)

    act = bpy.data.actions.new(name=base_name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    ensure_quaternion_mode(arm)
    reset_pose(arm)

    keyframe_fn(arm)
    fix_quaternion_continuity(act)

    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
    act.frame_range = (0, frame_end)
    return act


# ============================================================
# GOOPY POSE PRIMITIVES (matching goopy_cinematic_clips.py)
# ============================================================
def goopy_guard(arm, tight=False, fwd=0.0, up=-0.01):
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd, up=up)
    set_rot_deg(arm, "body", (5, -5, 0))
    set_rot_deg(arm, "hat", (-3, 2, 0))
    set_leg(arm, "L", 14, 16, splay_deg=8)
    set_leg(arm, "R", -14, 16, splay_deg=8)
    if tight:
        pose_arm(arm, "L", (0.46, -0.80, 0.34), (-0.24, -0.60, 0.74), 1.08, 1.12, 1.38)
        pose_arm(arm, "R", (-0.46, -0.80, 0.34), (0.24, -0.60, 0.74), 1.08, 1.12, 1.38)
    else:
        pose_arm(arm, "L", (0.62, -0.64, 0.14), (0.16, -0.78, 0.60), 1.06, 1.08, 1.24)
        pose_arm(arm, "R", (-0.62, -0.56, 0.10), (-0.16, -0.76, 0.62), 1.06, 1.08, 1.24)
    set_lids(arm, 8.0)


def goopy_strike(arm, hand, fwd=0.18, up=0.0, pitch=12, yaw=30, z_aim=0.34, stretch=1.52, fist=1.92, hook=False):
    reset_pose(arm)
    s = 1.0 if hand == "L" else -1.0
    other = "R" if hand == "L" else "L"
    signed_yaw = -yaw * s
    set_hips_world(arm, left=-0.02 * s, fwd=fwd, up=up)
    set_rot_deg(arm, "hips", (pitch * 0.45, signed_yaw * 0.45, -4 * s))
    set_rot_deg(arm, "body", (pitch * 0.65, signed_yaw * 0.55, -5 * s))
    set_squash(arm, "body", 1.08)
    set_rot_deg(arm, "hat", (-8, -signed_yaw * 0.35, 5 * s))
    set_leg(arm, "L", 34 if s > 0 else -32, 22 if s > 0 else 14, toe_down_deg=0 if s > 0 else 24, splay_deg=9)
    set_leg(arm, "R", -34 if s > 0 else 34, 14 if s > 0 else 22, toe_down_deg=24 if s > 0 else 0, splay_deg=9)
    if hook:
        pose_arm(arm, hand, (0.24 * s, -0.90, z_aim), (-0.66 * s, -0.66, z_aim), stretch, stretch * 0.96, fist)
    else:
        pose_arm(arm, hand, (0.12 * s, -0.94, z_aim), (0.04 * s, -0.96, z_aim), stretch, stretch * 0.96, fist)
    pose_arm(arm, other, (-0.74 * s, 0.24, 0.28), (0.18 * s, -0.64, 0.72), 1.06, 1.08, 1.30)
    set_lids(arm, 10.0)


def goopy_coil(arm, hand, fwd=0.04, up=-0.035, yaw=26):
    reset_pose(arm)
    s = 1.0 if hand == "L" else -1.0
    other = "R" if hand == "L" else "L"
    signed_yaw = yaw * s
    set_hips_world(arm, left=0.02 * s, fwd=fwd, up=up)
    set_rot_deg(arm, "hips", (6, signed_yaw * 0.45, 4 * s))
    set_rot_deg(arm, "body", (8, signed_yaw * 0.55, 5 * s))
    set_squash(arm, "body", 0.90)
    set_rot_deg(arm, "hat", (-4, -signed_yaw * 0.4, -4 * s))
    set_leg(arm, "L", 20, 28, splay_deg=9)
    set_leg(arm, "R", -20, 24, splay_deg=9)
    pose_arm(arm, hand, (0.80 * s, 0.42, 0.26), (0.38 * s, -0.58, 0.56), 1.02, 1.06, 1.46)
    pose_arm(arm, other, (-0.56 * s, -0.78, 0.34), (0.14 * s, -0.68, 0.72), 1.08, 1.10, 1.30)
    set_lids(arm, 10.0)


# ============================================================
# 1. GOOPY SPIN-TOSS (52f): Grab (f7) -> Right Jaw Punch (f12) ->
#    Two-Hand Lift & 360 Spin (f18..f38) -> Wall Toss Release (f42)!
# ============================================================
def build_goopy_spin_toss(arm, high_reach=False):
    z_up = 0.52 if high_reach else 0.30
    fwd_reach = 0.26 if high_reach else 0.22

    # f0: tight guard
    goopy_guard(arm, tight=True, fwd=0.02, up=-0.01)
    key_all(arm, 0)

    # f7: step in & left-hand grab on enemy's collar while right fist cocks back!
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_reach, up=-0.02)
    set_rot_deg(arm, "hips", (8, -16, 0))
    set_rot_deg(arm, "body", (10, -18, 0))
    set_rot_deg(arm, "hat", (-6, 10, 0))
    set_leg(arm, "L", 32, 24, splay_deg=10)
    set_leg(arm, "R", -28, 18, toe_down_deg=20, splay_deg=10)
    pose_arm(arm, "L", (0.16, -0.94, z_up), (0.04, -0.96, z_up), 1.48, 1.42, 1.72)
    pose_arm(arm, "R", (-0.82, 0.44, 0.24), (-0.36, -0.58, 0.52), 1.04, 1.06, 1.56)
    set_lids(arm, 10.0)
    key_all(arm, 7)

    # f9: peak right-fist anticipation
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_reach - 0.02, up=-0.03)
    set_rot_deg(arm, "hips", (8, -28, 0))
    set_rot_deg(arm, "body", (10, -32, 0))
    set_leg(arm, "L", 30, 26, splay_deg=10)
    set_leg(arm, "R", -28, 20, toe_down_deg=22, splay_deg=10)
    pose_arm(arm, "L", (0.16, -0.94, z_up), (0.04, -0.96, z_up), 1.46, 1.40, 1.70)
    pose_arm(arm, "R", (-0.88, 0.54, 0.22), (-0.42, -0.46, 0.48), 1.04, 1.06, 1.66)
    set_lids(arm, 11.0)
    key_all(arm, 9)

    # f12: CRISP RIGHT JAW PUNCH while holding with left! (Contact 1)
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_reach + 0.08, up=0.0)
    set_rot_deg(arm, "hips", (10, 24, -4))
    set_rot_deg(arm, "body", (12, 28, -5))
    set_squash(arm, "body", 1.10)
    set_rot_deg(arm, "hat", (-8, -16, 4))
    set_leg(arm, "L", -26, 16, toe_down_deg=22, splay_deg=10)
    set_leg(arm, "R", 36, 22, splay_deg=10)
    pose_arm(arm, "L", (0.28, -0.88, z_up - 0.06), (0.10, -0.92, z_up - 0.06), 1.32, 1.28, 1.56)
    pose_arm(arm, "R", (-0.10, -0.94, z_up + 0.10), (-0.02, -0.96, z_up + 0.12), 1.62, 1.56, 2.08)
    set_lids(arm, 11.0)
    key_all(arm, 12)

    # f14: 2-frame impact hold
    key_all(arm, 14)

    # f18: TWO-HAND GRAB & WINDUP (feet planted!)
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_reach + 0.04, up=-0.03)
    set_rot_deg(arm, "hips", (-6, -55, 0))
    set_rot_deg(arm, "body", (-8, -20, 0))
    set_leg(arm, "L", 22, 28, splay_deg=14)
    set_leg(arm, "R", -22, 28, splay_deg=14)
    pose_arm(arm, "L", (0.26, -0.92, z_up + 0.04), (0.10, -0.96, z_up + 0.04), 1.46, 1.44, 1.72)
    pose_arm(arm, "R", (-0.26, -0.92, z_up + 0.04), (-0.10, -0.96, z_up + 0.04), 1.46, 1.44, 1.72)
    set_lids(arm, 10.0)
    key_all(arm, 18)

    # f22, f26, f30, f34, f38: CLEAN 360-DEGREE TWO-HAND SPIN!
    # Step yaw in 90-degree increments so quaternion interpolation is silky smooth & stays on floor!
    spin_steps = [
        (22,  35),
        (26, 125),
        (30, 215),
        (34, 305),
        (38, 375),
    ]
    for f, yaw_deg in spin_steps:
        reset_pose(arm)
        set_hips_world(arm, fwd=0.12, up=0.01)
        set_rot_deg(arm, "hips", (-10, yaw_deg, 0))
        set_rot_deg(arm, "body", (-10, 12, 0))
        set_squash(arm, "body", 1.06)
        set_leg(arm, "L", 26, 20, splay_deg=16)
        set_leg(arm, "R", -26, 20, splay_deg=16)
        # Arms reach straight out in hips-forward direction to swing enemy
        rad = math.radians(yaw_deg)
        # World dir of hips-forward (-Y rotated by yaw around +Z):
        fx = math.sin(rad)
        fy = -math.cos(rad)
        lx = math.cos(rad)
        ly = math.sin(rad)
        pose_arm(arm, "L", (fx * 0.90 + lx * 0.24, fy * 0.90 + ly * 0.24, z_up + 0.14),
                 (fx * 0.96 + lx * 0.08, fy * 0.96 + ly * 0.08, z_up + 0.14), 1.48, 1.46, 1.76)
        pose_arm(arm, "R", (fx * 0.90 - lx * 0.24, fy * 0.90 - ly * 0.24, z_up + 0.14),
                 (fx * 0.96 - lx * 0.08, fy * 0.96 - ly * 0.08, z_up + 0.14), 1.48, 1.46, 1.76)
        set_lids(arm, 11.0)
        key_all(arm, f)

    # f42: EXPLOSIVE RELEASE & TOSS FORWARD! (Contact 2)
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_reach + 0.10, up=0.04)
    set_rot_deg(arm, "hips", (16, 360 + 22, 0))
    set_rot_deg(arm, "body", (18, 20, 0))
    set_squash(arm, "body", 1.14)
    set_rot_deg(arm, "hat", (-12, -14, 0))
    set_leg(arm, "L", 38, 24, splay_deg=12)
    set_leg(arm, "R", -38, 16, toe_down_deg=26, splay_deg=12)
    pose_arm(arm, "L", (0.20, -0.92, z_up + 0.24), (0.08, -0.94, z_up + 0.28), 1.60, 1.56, 2.04)
    pose_arm(arm, "R", (-0.20, -0.92, z_up + 0.24), (-0.08, -0.94, z_up + 0.28), 1.60, 1.56, 2.04)
    set_lids(arm, 12.0)
    key_all(arm, 42)

    # f45: follow-through hold
    key_all(arm, 45)

    # f52: clean guard finish
    goopy_guard(arm, tight=False, fwd=0.0, up=-0.01)
    key_all(arm, 52)


# ============================================================
# 2. GOOPY FLURRY-UPPER (46f): 4 Rapid Punches (f6,11,16,21) ->
#    Deep Coil (f28) -> Sky-Splitting Rising Uppercut (f33)!
# ============================================================
def build_goopy_flurry_upper(arm, high_reach=False):
    z_mid = 0.56 if high_reach else 0.34
    z_hi = 0.78 if high_reach else 0.62
    fwd_base = 0.24 if high_reach else 0.20

    goopy_guard(arm, tight=True, fwd=0.04)
    key_all(arm, 0)

    # f4 -> f6: Left Jab
    goopy_coil(arm, "L", fwd=0.08, up=-0.025, yaw=22); key_all(arm, 4)
    goopy_strike(arm, "L", fwd=fwd_base, z_aim=z_mid, yaw=26, stretch=1.54, fist=1.88); key_all(arm, 6)

    # f9 -> f11: Right Cross
    goopy_coil(arm, "R", fwd=0.10, up=-0.025, yaw=26); key_all(arm, 9)
    goopy_strike(arm, "R", fwd=fwd_base + 0.02, z_aim=z_mid + 0.04, yaw=30, stretch=1.56, fist=1.92); key_all(arm, 11)

    # f14 -> f16: Left Hook
    goopy_coil(arm, "L", fwd=0.10, up=-0.03, yaw=30); key_all(arm, 14)
    goopy_strike(arm, "L", fwd=fwd_base + 0.03, z_aim=z_mid + 0.06, yaw=34, stretch=1.58, fist=1.98, hook=True); key_all(arm, 16)

    # f19 -> f21: Right Power Hook
    goopy_coil(arm, "R", fwd=0.12, up=-0.03, yaw=32); key_all(arm, 19)
    goopy_strike(arm, "R", fwd=fwd_base + 0.04, z_aim=z_mid + 0.04, yaw=36, stretch=1.60, fist=2.02, hook=True); key_all(arm, 21)

    # f27-29: DEEP BOXING COIL FOR UPPERCUT (feet on floor, up=-0.05!)
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_base - 0.04, up=-0.05)
    set_rot_deg(arm, "hips", (18, -32, 6))
    set_rot_deg(arm, "body", (16, -24, 6))
    set_squash(arm, "body", 0.84)
    set_rot_deg(arm, "hat", (-6, 16, -4))
    set_leg(arm, "L", 30, 44, splay_deg=12)
    set_leg(arm, "R", -26, 40, splay_deg=12)
    pose_arm(arm, "R", (-0.64, 0.24, -0.58), (-0.18, -0.62, -0.34), 1.06, 1.08, 1.62)
    pose_arm(arm, "L", (0.54, -0.78, 0.28), (-0.16, -0.64, 0.72), 1.08, 1.10, 1.34)
    set_lids(arm, 11.0)
    key_all(arm, 28)

    # f33: SKY-SPLITTING RISING UPPERCUT! (Contact 5)
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_base + 0.12, up=0.26)
    set_rot_deg(arm, "hips", (-12, 34, -8))
    set_rot_deg(arm, "body", (-14, 28, -8))
    set_squash(arm, "body", 1.18)
    set_rot_deg(arm, "hat", (-14, -18, 6))
    set_leg(arm, "L", 28, 48, toe_down_deg=26, splay_deg=10)
    set_leg(arm, "R", -18, 36, toe_down_deg=28, splay_deg=10)
    pose_arm(arm, "R", (-0.10, -0.68, z_hi), (-0.02, -0.46, 0.94), 1.64, 1.62, 2.22)
    pose_arm(arm, "L", (0.76, 0.42, -0.24), (0.48, 0.20, -0.56), 1.08, 1.08, 1.30)
    set_lids(arm, 12.0)
    key_all(arm, 33)

    # f35: 2-frame impact hold
    key_all(arm, 35)

    # f40: crisp landing
    goopy_guard(arm, tight=True, fwd=0.06, up=-0.03)
    key_all(arm, 40)

    # f46: neutral guard
    goopy_guard(arm, tight=False, fwd=0.0, up=-0.01)
    key_all(arm, 46)


# ============================================================
# 3. GOOPY DUCK-SLAM (48f): Low Duck (f8) -> Spinning Back-Fist (f17) ->
#    High Leap (f28) -> Two-Hand Meteor Ground Slam (f35)!
# ============================================================
def build_goopy_duck_slam(arm, high_reach=False):
    z_mid = 0.56 if high_reach else 0.36
    fwd_base = 0.24 if high_reach else 0.20
    leap_up = 0.52 if high_reach else 0.42

    goopy_guard(arm, tight=True, fwd=0.02)
    key_all(arm, 0)

    # f8: LOW DUCK right under enemy's haymaker (feet on floor, up=-0.065!)
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_base - 0.02, up=-0.065)
    set_rot_deg(arm, "hips", (24, -22, 0))
    set_rot_deg(arm, "body", (22, -16, 0))
    set_squash(arm, "body", 0.80)
    set_rot_deg(arm, "hat", (-12, 10, 0))
    set_leg(arm, "L", 34, 54, splay_deg=14)
    set_leg(arm, "R", -28, 50, splay_deg=14)
    pose_arm(arm, "L", (0.56, -0.74, 0.14), (-0.18, -0.68, 0.66), 1.06, 1.08, 1.36)
    pose_arm(arm, "R", (-0.64, -0.66, 0.12), (0.18, -0.68, 0.66), 1.06, 1.08, 1.44)
    set_lids(arm, 11.0)
    key_all(arm, 8)

    # f12: mid-spin whip (180 deg)
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_base + 0.04, up=0.01)
    set_rot_deg(arm, "hips", (6, 165, 0))
    set_rot_deg(arm, "body", (6, 20, 0))
    set_leg(arm, "L", 22, 22, splay_deg=12)
    set_leg(arm, "R", -22, 22, splay_deg=12)
    pose_arm(arm, "R", (0.82, 0.42, 0.24), (0.58, 0.62, 0.26), 1.24, 1.24, 1.72)
    pose_arm(arm, "L", (-0.64, -0.52, 0.22), (-0.28, -0.72, 0.56), 1.08, 1.08, 1.30)
    set_lids(arm, 11.0)
    key_all(arm, 12)

    # f17: EXPLOSIVE SPINNING BACK-FIST IMPACT! (Contact 1)
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_base + 0.08, up=0.02)
    set_rot_deg(arm, "hips", (10, 360 + 28, -5))
    set_rot_deg(arm, "body", (12, 30, -6))
    set_squash(arm, "body", 1.12)
    set_rot_deg(arm, "hat", (-10, -18, 5))
    set_leg(arm, "L", -30, 18, toe_down_deg=22, splay_deg=10)
    set_leg(arm, "R", 36, 22, splay_deg=10)
    pose_arm(arm, "R", (-0.12, -0.94, z_mid), (-0.02, -0.96, z_mid + 0.04), 1.62, 1.58, 2.12)
    pose_arm(arm, "L", (0.76, 0.34, 0.24), (0.28, -0.60, 0.68), 1.06, 1.08, 1.32)
    set_lids(arm, 11.0)
    key_all(arm, 17)

    # f19: 2-frame hold
    key_all(arm, 19)

    # f24: crouch gather for meteor leap
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_base + 0.04, up=-0.055)
    set_rot_deg(arm, "hips", (16, 360, 0))
    set_rot_deg(arm, "body", (14, 0, 0))
    set_squash(arm, "body", 0.85)
    set_leg(arm, "L", 28, 44, splay_deg=12)
    set_leg(arm, "R", -24, 42, splay_deg=12)
    pose_arm(arm, "L", (0.58, 0.38, -0.34), (0.34, -0.44, -0.22), 1.08, 1.08, 1.46)
    pose_arm(arm, "R", (-0.58, 0.38, -0.34), (-0.34, -0.44, -0.22), 1.08, 1.08, 1.46)
    set_lids(arm, 10.0)
    key_all(arm, 24)

    # f29: HIGH APEX LEAP with BOTH FISTS RAISED OVERHEAD!
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_base + 0.08, up=leap_up)
    set_rot_deg(arm, "hips", (-12, 360, 0))
    set_rot_deg(arm, "body", (-14, 0, 0))
    set_squash(arm, "body", 1.15)
    set_rot_deg(arm, "hat", (-12, 0, 0))
    set_leg(arm, "L", 34, 60, toe_down_deg=24, splay_deg=12)
    set_leg(arm, "R", 26, 54, toe_down_deg=24, splay_deg=12)
    pose_arm(arm, "L", (0.38, -0.22, 0.92), (0.18, -0.28, 0.96), 1.28, 1.30, 1.82)
    pose_arm(arm, "R", (-0.38, -0.22, 0.92), (-0.18, -0.28, 0.96), 1.28, 1.30, 1.82)
    set_lids(arm, 12.0)
    key_all(arm, 29)

    # f35: TWO-HAND METEOR GROUND SLAM! (Contact 2)
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_base + 0.14, up=-0.045)
    set_rot_deg(arm, "hips", (18, 360, 0))
    set_rot_deg(arm, "body", (18, 0, 0))
    set_squash(arm, "body", 0.84)
    set_rot_deg(arm, "hat", (8, 0, 0))
    set_leg(arm, "L", 34, 46, splay_deg=14)
    set_leg(arm, "R", -32, 40, toe_down_deg=24, splay_deg=14)
    pose_arm(arm, "L", (0.22, -0.88, -0.44), (0.10, -0.88, -0.50), 1.56, 1.56, 2.16)
    pose_arm(arm, "R", (-0.22, -0.88, -0.44), (-0.10, -0.88, -0.50), 1.56, 1.56, 2.16)
    set_lids(arm, 12.0)
    key_all(arm, 35)

    # f38: impact hold
    key_all(arm, 38)

    # f48: stand back into guard
    goopy_guard(arm, tight=False, fwd=0.0, up=-0.01)
    key_all(arm, 48)


# ============================================================
# ENEMY PAIRED REACTION CLIPS (synced 1:1 with Goopy's frames!)
# Always keep hips up >= -0.05 (never underground!) and stay in reach!
# ============================================================
def enemy_stagger_pose(arm, fwd=0.0, left=0.0, up=0.0, rx=-18, ry=0, rz=0, arms_up=True):
    reset_pose(arm)
    set_hips_world(arm, left=left, fwd=fwd, up=up)
    set_rot_deg(arm, "hips", (rx * 0.5, ry * 0.5, rz * 0.5))
    set_rot_deg(arm, "body", (rx * 0.7, ry * 0.7, rz * 0.7))
    set_rot_deg(arm, "hat", (rx * 0.5, ry * 0.4, rz * 0.4))
    set_leg(arm, "L", 16, 22, splay_deg=12)
    set_leg(arm, "R", -16, 22, splay_deg=12)
    if arms_up:
        pose_arm(arm, "L", (0.78, -0.22, 0.54), (0.64, 0.14, 0.72), 1.0, 1.0, 1.0)
        pose_arm(arm, "R", (-0.78, -0.22, 0.54), (-0.64, 0.14, 0.72), 1.0, 1.0, 1.0)
    else:
        pose_arm(arm, "L", (0.64, -0.58, -0.34), (0.42, -0.78, -0.38), 1.0, 1.0, 1.0)
        pose_arm(arm, "R", (-0.64, -0.58, -0.34), (-0.42, -0.78, -0.38), 1.0, 1.0, 1.0)


def build_enemy_spin_toss(arm):
    # f0: dazed facing Goopy
    enemy_stagger_pose(arm, fwd=0.0, up=0.0, rx=-6, ry=0, arms_up=False)
    key_all(arm, 0)

    # f7: grabbed by Goopy & yanked slightly forward!
    enemy_stagger_pose(arm, fwd=0.14, up=0.0, rx=14, ry=-8, arms_up=True)
    key_all(arm, 7)

    # f11: bracing right before punch
    enemy_stagger_pose(arm, fwd=0.12, up=0.0, rx=10, ry=-6, arms_up=True)
    key_all(arm, 11)

    # f12-14: JAW SNAPS BACK from right punch! (Contact 1)
    enemy_stagger_pose(arm, fwd=-0.04, up=0.04, rx=-34, ry=-28, rz=10, arms_up=True)
    set_squash(arm, "body", 0.90)
    key_all(arm, 12)
    key_all(arm, 14)

    # f18: yanked into two-hand grip & lifted slightly off feet
    enemy_stagger_pose(arm, fwd=0.12, up=0.14, rx=16, ry=35, arms_up=True)
    key_all(arm, 18)

    # f22, f26, f30, f34, f38: WHIPPED AROUND IN AIR (always up >= +0.20, NEVER underground!)
    # Enemy orbits cleanly in front/around Goopy as Goopy spins
    orbit_steps = [
        (22,  0.18,  0.04, 0.22,  95),
        (26,  0.04, -0.14, 0.26, 185),
        (30, -0.18,  0.02, 0.28, 275),
        (34,  0.02,  0.14, 0.26, 365),
        (38,  0.12,  0.04, 0.24, 435),
    ]
    for f, left_o, fwd_o, up_o, yaw_deg in orbit_steps:
        reset_pose(arm)
        set_hips_world(arm, left=left_o, fwd=fwd_o, up=up_o)
        set_rot_deg(arm, "hips", (-22, yaw_deg, 18))
        set_rot_deg(arm, "body", (-18, 12, 12))
        set_leg(arm, "L", -28, 42, splay_deg=18)
        set_leg(arm, "R", -20, 48, splay_deg=18)
        pose_arm(arm, "L", (0.86, 0.14, 0.44), (0.72, 0.28, 0.56), 1.0, 1.0, 1.0)
        pose_arm(arm, "R", (-0.86, 0.14, 0.44), (-0.72, 0.28, 0.56), 1.0, 1.0, 1.0)
        key_all(arm, f)

    # f42-45: HURLED BACKWARD into wall-toss launch! (Contact 2)
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.38, up=0.34)
    set_rot_deg(arm, "hips", (-46, 360, 14))
    set_rot_deg(arm, "body", (-24, 0, 8))
    set_leg(arm, "L", 32, 34, splay_deg=16)
    set_leg(arm, "R", 24, 40, splay_deg=16)
    pose_arm(arm, "L", (0.84, 0.34, 0.36), (0.74, 0.46, 0.44), 1.0, 1.0, 1.0)
    pose_arm(arm, "R", (-0.84, 0.34, 0.36), (-0.74, 0.46, 0.44), 1.0, 1.0, 1.0)
    key_all(arm, 42)
    key_all(arm, 45)

    # f52: airborne launch end pose (hands off cleanly to wall_toss physics!)
    set_hips_world(arm, fwd=-0.52, up=0.22)
    set_rot_deg(arm, "hips", (-56, 360, 18))
    key_all(arm, 52)


def build_enemy_flurry_upper(arm):
    enemy_stagger_pose(arm, fwd=0.06, up=0.0, rx=-4, ry=0, arms_up=False)
    key_all(arm, 0)

    # 4 crisp alternating head/body snaps synced to f6(L), f11(R), f16(L), f21(R)
    # Keep enemy close (fwd between +0.06 and -0.04) so every punch connects cleanly!
    snaps = [
        (6,   0.04,  24, -18, -8),
        (11,  0.02, -26, -20,  8),
        (16,  0.00,  30, -24, -10),
        (21, -0.02, -32, -26,  10),
    ]
    for f, fwd_v, ry_v, rx_v, rz_v in snaps:
        enemy_stagger_pose(arm, fwd=fwd_v + 0.04, up=0.0, rx=-6, ry=0, arms_up=False)
        key_all(arm, f - 2)
        enemy_stagger_pose(arm, fwd=fwd_v, up=0.01, rx=rx_v, ry=ry_v, rz=rz_v, arms_up=True)
        set_squash(arm, "body", 0.92)
        key_all(arm, f)

    # f28: folded forward DAZED, chin right in front of Goopy's coiled uppercut!
    enemy_stagger_pose(arm, fwd=0.10, up=-0.03, rx=26, ry=0, arms_up=False)
    key_all(arm, 28)

    # f33-35: LAUNCHED SKYWARD BY RISING UPPERCUT! (Contact 5)
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.16, up=0.46)
    set_rot_deg(arm, "hips", (-44, -16, 10))
    set_rot_deg(arm, "body", (-28, -10, 6))
    set_squash(arm, "body", 1.14)
    set_leg(arm, "L", -24, 38, splay_deg=18)
    set_leg(arm, "R", -18, 44, splay_deg=18)
    pose_arm(arm, "L", (0.86, 0.24, 0.42), (0.76, 0.36, 0.50), 1.0, 1.0, 1.0)
    pose_arm(arm, "R", (-0.86, 0.24, 0.42), (-0.76, 0.36, 0.50), 1.0, 1.0, 1.0)
    key_all(arm, 33)
    key_all(arm, 35)

    # f46: descending cleanly (hands off to uppercut_launch physics!)
    set_hips_world(arm, fwd=-0.34, up=0.32)
    set_rot_deg(arm, "hips", (-58, -20, 14))
    key_all(arm, 46)


def build_enemy_duck_slam(arm):
    enemy_stagger_pose(arm, fwd=0.04, up=0.0, rx=0, ry=0, arms_up=False)
    key_all(arm, 0)

    # f4: enemy winds up wild wide right haymaker
    reset_pose(arm)
    set_hips_world(arm, fwd=0.02, up=-0.02)
    set_rot_deg(arm, "hips", (6, -30, 0))
    set_rot_deg(arm, "body", (8, -26, 0))
    set_leg(arm, "L", 22, 22, splay_deg=10)
    set_leg(arm, "R", -22, 22, splay_deg=10)
    pose_arm(arm, "R", (-0.88, 0.42, 0.34), (-0.64, 0.14, 0.58), 1.0, 1.0, 1.0)
    pose_arm(arm, "L", (0.64, -0.56, 0.22), (0.28, -0.72, 0.52), 1.0, 1.0, 1.0)
    key_all(arm, 4)

    # f8-11: enemy swings WIDE RIGHT OVER Goopy's ducking head!
    reset_pose(arm)
    set_hips_world(arm, fwd=0.14, up=0.0)
    set_rot_deg(arm, "hips", (10, 38, 0))
    set_rot_deg(arm, "body", (12, 34, 0))
    set_leg(arm, "L", -24, 18, splay_deg=10)
    set_leg(arm, "R", 30, 24, splay_deg=10)
    pose_arm(arm, "R", (0.38, -0.78, 0.48), (0.68, -0.52, 0.46), 1.0, 1.0, 1.0)
    pose_arm(arm, "L", (0.72, 0.36, 0.18), (0.54, 0.20, 0.42), 1.0, 1.0, 1.0)
    key_all(arm, 9)
    key_all(arm, 12)

    # f17-19: CRACKED BY SPINNING BACK-FIST! (Contact 1)
    enemy_stagger_pose(arm, fwd=-0.02, up=0.03, rx=-28, ry=-38, rz=12, arms_up=True)
    set_squash(arm, "body", 0.90)
    key_all(arm, 17)
    key_all(arm, 19)

    # f28: stumbling forward dizzy right underneath Goopy's leap!
    enemy_stagger_pose(arm, fwd=0.08, up=-0.02, rx=22, ry=8, arms_up=False)
    key_all(arm, 28)

    # f35-38: CRUSHED FLAT ON FLOOR BY METEOR SLAM! (Contact 2 - clamped >= floor!)
    reset_pose(arm)
    set_hips_world(arm, fwd=0.04, up=-0.04)
    set_rot_deg(arm, "hips", (58, 0, 8))
    set_rot_deg(arm, "body", (24, 0, 0))
    set_squash(arm, "body", 0.64)
    set_leg(arm, "L", 40, 56, splay_deg=24)
    set_leg(arm, "R", 36, 56, splay_deg=24)
    pose_arm(arm, "L", (0.86, -0.28, -0.34), (0.74, -0.44, -0.42), 1.0, 1.0, 1.0)
    pose_arm(arm, "R", (-0.86, -0.28, -0.34), (-0.74, -0.44, -0.42), 1.0, 1.0, 1.0)
    key_all(arm, 35)
    key_all(arm, 48)


# ============================================================
# EXPORT ALL 4 MODELS (preserving ALL existing clips!)
# ============================================================
goopy_path = "/workspace/goopy-game/public/models/goopy.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=goopy_path)
g_arm = get_armature()
ensure_quaternion_mode(g_arm)
make_action(g_arm, "Counter_Seq_SpinToss", 52, lambda a: build_goopy_spin_toss(a, False))
make_action(g_arm, "Counter_Seq_Titan_SpinToss", 52, lambda a: build_goopy_spin_toss(a, True))
make_action(g_arm, "Counter_Seq_FlurryUpper", 46, lambda a: build_goopy_flurry_upper(a, False))
make_action(g_arm, "Counter_Seq_Titan_FlurryUpper", 46, lambda a: build_goopy_flurry_upper(a, True))
make_action(g_arm, "Counter_Seq_DuckSlam", 48, lambda a: build_goopy_duck_slam(a, False))
make_action(g_arm, "Counter_Seq_Titan_DuckSlam", 48, lambda a: build_goopy_duck_slam(a, True))
bpy.ops.export_scene.gltf(
    filepath=goopy_path,
    export_format="GLB",
    export_animations=True,
    export_nla_strips=False,
    export_force_sampling=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="EXPORT",
)
print(f"GOOPY EXPORTED: {len(bpy.data.actions)} actions")

for ename, epath, suffix in [
    ("brute", "/workspace/goopy-game/public/models/enemy.glb", "Enemy_Rig"),
    ("titan", "/workspace/goopy-game/public/models/enemy_heavy.glb", "Heavy_Rig"),
    ("zip", "/workspace/goopy-game/public/models/enemy_trickster.glb", "Trickster_Rig"),
]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=epath)
    arm = get_armature()
    ensure_quaternion_mode(arm)
    make_action(arm, "Countered_SpinToss", 52, build_enemy_spin_toss)
    make_action(arm, "Countered_FlurryUpper", 46, build_enemy_flurry_upper)
    make_action(arm, "Countered_DuckSlam", 48, build_enemy_duck_slam)
    bpy.ops.export_scene.gltf(
        filepath=epath,
        export_format="GLB",
        export_animations=True,
        export_nla_strips=False,
        export_force_sampling=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"{ename.upper()} EXPORTED: {len(bpy.data.actions)} actions")
