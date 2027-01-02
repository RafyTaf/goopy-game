"""
Rebuild ONLY the SpinToss paired clips (Counter_Seq_SpinToss, Counter_Seq_Titan_SpinToss,
Countered_SpinToss) in goopy.glb, enemy.glb, enemy_heavy.glb, and enemy_trickster.glb.

Key design:
  - Runtime (CinematicCounter.ts) drives Goopy's planted pivot rotation (1.75 full turns
    with accelerating angular velocity) AND the enemy's root orbit around Goopy's center
    plus centrifugal lift & outward lean and dual-hand collar IK.
  - Therefore, during the spin window (f18..f42), neither clip rotates hips yaw by 360 deg
    in-place; instead:
      * Goopy plants his feet with lively pivot-steps, leans BACK to counterbalance the
        enemy's weight (deeper strain for Titan), and keeps both arms extended forward
        gripping the enemy's collar/shoulders, then whips into a release follow-through at f42.
      * The enemy gets yanked forward (f7), jaw-punched (f12), lifted off their feet with
        legs kicking/trailing outward and arms flailing in panic (f18..f42), then tumbles
        airborne on release (f42..f54).
  - ALL pose bones stay strictly in QUATERNION rotation_mode so every existing clip
    (Run, Dodge_Roll, Punches, all other 38+ clips) remains 100% intact.
"""

import math
import os
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

FPS = 30
REPO_DIR = "/workspace/goopy-game"


def get_armature():
    return next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)


def ensure_quaternion_mode(arm):
    for pb in arm.pose.bones:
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
    pb = arm.pose.bones.get("hips")
    if pb:
        pb.location = Vector((left, up, fwd))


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


def pose_arm(arm, side, upper_dir, lower_dir, u_stretch=1.0, l_stretch=1.0, fist_scale=1.18):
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


def replace_nla_action(arm, action_name, frame_end, build_fn):
    """Replace an existing NLA track/action by name without touching any other clips."""
    if arm.animation_data is None:
        arm.animation_data_create()

    # Remove old track(s) matching action_name
    for tr in list(arm.animation_data.nla_tracks):
        if tr.name == action_name or any(s.action and s.action.name == action_name for s in tr.strips):
            arm.animation_data.nla_tracks.remove(tr)

    old_act = bpy.data.actions.get(action_name)
    if old_act is not None:
        bpy.data.actions.remove(old_act)

    act = bpy.data.actions.new(name=action_name)
    act.use_fake_user = True
    arm.animation_data.action = act

    reset_pose(arm)
    build_fn(arm)
    fix_quaternion_continuity(act)

    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
    act.frame_range = (0, frame_end)

    arm.animation_data.action = None
    tr = arm.animation_data.nla_tracks.new()
    tr.name = action_name
    strip = tr.strips.new(action_name, 0, act)
    strip.action_frame_start = 0
    strip.action_frame_end = frame_end
    return act


def goopy_guard(arm, tight=False, fwd=0.0, up=-0.01):
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd, up=up)
    set_rot_deg(arm, "body", (5, -5, 0))
    set_rot_deg(arm, "hat", (-3, 2, 0))
    set_leg(arm, "L", 14, 16, splay_deg=8)
    set_leg(arm, "R", -14, 16, splay_deg=8)
    if tight:
        pose_arm(arm, "L", (0.46, -0.80, 0.34), (-0.24, -0.60, 0.74), 1.04, 1.06, 1.24)
        pose_arm(arm, "R", (-0.46, -0.80, 0.34), (0.24, -0.60, 0.74), 1.04, 1.06, 1.24)
    else:
        pose_arm(arm, "L", (0.62, -0.64, 0.14), (0.16, -0.78, 0.60), 1.02, 1.04, 1.16)
        pose_arm(arm, "R", (-0.62, -0.56, 0.10), (-0.16, -0.76, 0.62), 1.02, 1.04, 1.16)
    set_lids(arm, 8.0)


def build_goopy_spin_toss(arm, titan_strain=False):
    """
    54f @ 30fps (1.80s; auto-scaled at runtime for Titan 64f / Zip 50f).
    f0: guard
    f7: left-hand collar grab, right fist cocks
    f12-14: right jaw punch while holding collar
    f17: two-hand collar grip, plant feet wide & brace back
    f18-f41: hammer-throw braced spin! Hips yaw stays 0 (runtime spins Goopy's root),
             feet do rapid planted pivot-steps in place, torso leans back to counterbalance,
             arms stay extended forward gripping enemy (locked by dual-hand IK at runtime).
    f42-f45: powerful release whip follow-through!
    f54: settle back into guard.
    """
    z_up = 0.44 if titan_strain else 0.24
    fwd_reach = 0.08 if titan_strain else 0.06
    lean_base = -18.0 if titan_strain else -12.0
    lean_peak = -26.0 if titan_strain else -19.0
    crouch_up = -0.055 if titan_strain else -0.038

    # f0: tight guard
    goopy_guard(arm, tight=True, fwd=0.02, up=-0.01)
    key_all(arm, 0)

    # f7: step in & left-hand grab on enemy's collar while right fist cocks back
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_reach, up=-0.02)
    set_rot_deg(arm, "hips", (8, -16, 0))
    set_rot_deg(arm, "body", (10, -18, 0))
    set_rot_deg(arm, "hat", (-6, 10, 0))
    set_leg(arm, "L", 30, 24, splay_deg=10)
    set_leg(arm, "R", -26, 18, toe_down_deg=18, splay_deg=10)
    pose_arm(arm, "L", (0.16, -0.94, z_up), (0.04, -0.96, z_up), 1.12, 1.10, 1.28)
    pose_arm(arm, "R", (-0.82, 0.44, 0.24), (-0.36, -0.58, 0.52), 1.02, 1.04, 1.28)
    set_lids(arm, 10.0)
    key_all(arm, 7)

    # f9: peak right-fist anticipation
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_reach - 0.02, up=-0.03)
    set_rot_deg(arm, "hips", (8, -28, 0))
    set_rot_deg(arm, "body", (10, -32, 0))
    set_leg(arm, "L", 28, 26, splay_deg=10)
    set_leg(arm, "R", -28, 20, toe_down_deg=20, splay_deg=10)
    pose_arm(arm, "L", (0.16, -0.94, z_up), (0.04, -0.96, z_up), 1.10, 1.08, 1.28)
    pose_arm(arm, "R", (-0.88, 0.54, 0.22), (-0.42, -0.46, 0.48), 1.02, 1.04, 1.32)
    set_lids(arm, 11.0)
    key_all(arm, 9)

    # f12-14: CRISP RIGHT JAW PUNCH while holding collar with left!
    reset_pose(arm)
    set_hips_world(arm, fwd=fwd_reach + 0.04, up=0.0)
    set_rot_deg(arm, "hips", (10, 22, -4))
    set_rot_deg(arm, "body", (12, 26, -5))
    set_squash(arm, "body", 1.08)
    set_rot_deg(arm, "hat", (-8, -14, 4))
    set_leg(arm, "L", -24, 16, toe_down_deg=20, splay_deg=10)
    set_leg(arm, "R", 34, 22, splay_deg=10)
    pose_arm(arm, "L", (0.28, -0.88, z_up - 0.04), (0.10, -0.92, z_up - 0.04), 1.08, 1.06, 1.24)
    pose_arm(arm, "R", (-0.10, -0.94, z_up + 0.10), (-0.02, -0.96, z_up + 0.12), 1.14, 1.12, 1.38)
    set_lids(arm, 11.0)
    key_all(arm, 12)
    key_all(arm, 14)

    # f17: TWO-HAND GRAB & BRACED STANCE (hips yaw = 0, leaning BACK against enemy weight!)
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.04, up=crouch_up)
    set_rot_deg(arm, "hips", (lean_base, 0, 0))
    set_rot_deg(arm, "body", (lean_base * 0.6, 0, 0))
    set_squash(arm, "body", 0.92 if titan_strain else 0.96)
    set_rot_deg(arm, "hat", (-8, 0, 0))
    set_leg(arm, "L", 28, 36, splay_deg=18)
    set_leg(arm, "R", -20, 32, splay_deg=18)
    pose_arm(arm, "L", (0.24, -0.94, z_up), (0.10, -0.96, z_up), 1.08, 1.08, 1.26)
    pose_arm(arm, "R", (-0.24, -0.94, z_up), (-0.10, -0.96, z_up), 1.08, 1.08, 1.26)
    set_lids(arm, 11.0)
    key_all(arm, 17)

    # f21, 25, 29, 33, 37, 40: HAMMER-THROW SPIN CYCLES (lively planted pivot-steps + increasing back-lean!)
    spin_frames = [21, 25, 29, 33, 37, 40]
    for idx, f in enumerate(spin_frames):
        t = idx / max(1, len(spin_frames) - 1)
        lean = lean_base + (lean_peak - lean_base) * t
        step_alt = 1 if (idx % 2 == 0) else -1
        roll_z = step_alt * (5.0 if not titan_strain else 8.0)
        reset_pose(arm)
        set_hips_world(arm, left=step_alt * 0.02, fwd=-0.06 - 0.04 * t, up=crouch_up + (0.015 if step_alt > 0 else -0.01))
        set_rot_deg(arm, "hips", (lean, step_alt * 6.0, roll_z))
        set_rot_deg(arm, "body", (lean * 0.55, step_alt * 5.0, roll_z * 0.6))
        set_squash(arm, "body", (0.90 if titan_strain else 0.96) + 0.04 * t)
        set_rot_deg(arm, "hat", (-12 - 6 * t, -step_alt * 5.0, -roll_z * 0.8))
        # Rapid alternating planted pivot steps!
        if step_alt > 0:
            set_leg(arm, "L", 32, 34, splay_deg=18)
            set_leg(arm, "R", -16, 40, toe_down_deg=16, splay_deg=18)
        else:
            set_leg(arm, "L", -16, 40, toe_down_deg=16, splay_deg=18)
            set_leg(arm, "R", 32, 34, splay_deg=18)
        # Both arms extended straight forward gripping enemy's collar/shoulders
        arm_z = z_up + 0.10 * t
        pose_arm(arm, "L", (0.20, -0.95, arm_z), (0.08, -0.97, arm_z), 1.10, 1.10, 1.28)
        pose_arm(arm, "R", (-0.20, -0.95, arm_z), (-0.08, -0.97, arm_z), 1.10, 1.10, 1.28)
        set_lids(arm, 12.0 if titan_strain else 10.0)
        key_all(arm, f)

    # f42-45: RELEASE WHIP! Goopy snaps forward and flings both arms through!
    reset_pose(arm)
    set_hips_world(arm, fwd=0.14, up=0.01)
    set_rot_deg(arm, "hips", (16, 18, -6))
    set_rot_deg(arm, "body", (18, 22, -6))
    set_squash(arm, "body", 1.10)
    set_rot_deg(arm, "hat", (8, -14, 6))
    set_leg(arm, "L", 36, 22, splay_deg=12)
    set_leg(arm, "R", -32, 16, toe_down_deg=24, splay_deg=12)
    pose_arm(arm, "L", (0.42, -0.82, z_up + 0.16), (0.34, -0.86, z_up + 0.18), 1.12, 1.10, 1.34)
    pose_arm(arm, "R", (-0.42, -0.82, z_up + 0.16), (-0.34, -0.86, z_up + 0.18), 1.12, 1.10, 1.34)
    set_lids(arm, 9.0)
    key_all(arm, 42)
    key_all(arm, 45)

    # f54: clean settle back into guard
    goopy_guard(arm, tight=False, fwd=0.0, up=-0.01)
    key_all(arm, 54)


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
    """
    54f @ 30fps (1.80s; auto-scaled at runtime for Titan / Zip).
    Hips yaw stays 0 during spin (f18..f42) because runtime orbits enemy root around Goopy
    and aims enemy root inward toward Goopy with outward centrifugal lean & lift!
    """
    # f0: dazed facing Goopy
    enemy_stagger_pose(arm, fwd=0.0, up=0.0, rx=-6, ry=0, arms_up=False)
    key_all(arm, 0)

    # f7: yanked forward by collar!
    enemy_stagger_pose(arm, fwd=0.04, up=0.0, rx=14, ry=-6, arms_up=True)
    key_all(arm, 7)

    # f11: bracing right before punch
    enemy_stagger_pose(arm, fwd=0.02, up=0.0, rx=10, ry=-4, arms_up=True)
    key_all(arm, 11)

    # f12-14: JAW SNAPS BACK from right punch!
    enemy_stagger_pose(arm, fwd=-0.14, up=0.03, rx=-34, ry=-26, rz=10, arms_up=True)
    set_squash(arm, "body", 0.90)
    key_all(arm, 12)
    key_all(arm, 14)

    # f17: gripped by both shoulders, lifted off toes!
    reset_pose(arm)
    set_hips_world(arm, fwd=0.02, up=0.08)
    set_rot_deg(arm, "hips", (-12, 0, 4))
    set_rot_deg(arm, "body", (-14, 0, 4))
    set_leg(arm, "L", -14, 28, toe_down_deg=26, splay_deg=14)
    set_leg(arm, "R", -18, 34, toe_down_deg=26, splay_deg=14)
    pose_arm(arm, "L", (0.76, -0.34, 0.44), (0.58, -0.44, 0.56), 1.0, 1.0, 1.0)
    pose_arm(arm, "R", (-0.76, -0.34, 0.44), (-0.58, -0.44, 0.56), 1.0, 1.0, 1.0)
    key_all(arm, 17)

    # f21, 25, 29, 33, 37, 40: WHIPPED AROUND IN AIR!
    # Feet lift off ground & trail outward/back, legs kick in panic, arms flail wide!
    spin_frames = [21, 25, 29, 33, 37, 40]
    for idx, f in enumerate(spin_frames):
        t = idx / max(1, len(spin_frames) - 1)
        kick = 1 if (idx % 2 == 0) else -1
        reset_pose(arm)
        set_hips_world(arm, left=kick * 0.03, fwd=-0.04 - 0.06 * t, up=0.14 + 0.10 * t)
        # Body leans backward/outward away from Goopy (-X pitch) and slightly sideways with tangent
        set_rot_deg(arm, "hips", (-22 - 14 * t, kick * 6.0, 10 + 8 * t))
        set_rot_deg(arm, "body", (-16 - 10 * t, kick * 8.0, 8 + 6 * t))
        set_rot_deg(arm, "hat", (-18, kick * 10.0, 10))
        # Legs trailing outward & kicking frantically off the floor!
        if kick > 0:
            set_leg(arm, "L", -38 - 14 * t, 26, toe_down_deg=35, splay_deg=20)
            set_leg(arm, "R", -20 - 10 * t, 54, toe_down_deg=35, splay_deg=20)
        else:
            set_leg(arm, "L", -20 - 10 * t, 54, toe_down_deg=35, splay_deg=20)
            set_leg(arm, "R", -38 - 14 * t, 26, toe_down_deg=35, splay_deg=20)
        # Arms flailing wide in panic!
        pose_arm(arm, "L", (0.88, 0.20 * kick, 0.44 + 0.12 * t), (0.78, 0.34, 0.56), 1.0, 1.0, 1.0)
        pose_arm(arm, "R", (-0.88, -0.20 * kick, 0.44 + 0.12 * t), (-0.78, 0.34, 0.56), 1.0, 1.0, 1.0)
        key_all(arm, f)

    # f42-45: RELEASED & TUMBLING into wall-toss trajectory!
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.12, up=0.26)
    set_rot_deg(arm, "hips", (-44, 18, 22))
    set_rot_deg(arm, "body", (-26, 12, 14))
    set_leg(arm, "L", -30, 38, toe_down_deg=30, splay_deg=22)
    set_leg(arm, "R", 22, 46, toe_down_deg=30, splay_deg=22)
    pose_arm(arm, "L", (0.84, 0.38, 0.42), (0.74, 0.52, 0.48), 1.0, 1.0, 1.0)
    pose_arm(arm, "R", (-0.84, 0.38, 0.42), (-0.74, 0.52, 0.48), 1.0, 1.0, 1.0)
    key_all(arm, 42)
    key_all(arm, 45)

    # f54: airborne launch end pose
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.18, up=0.22)
    set_rot_deg(arm, "hips", (-56, 26, 28))
    set_rot_deg(arm, "body", (-28, 16, 16))
    set_leg(arm, "L", -24, 40, toe_down_deg=30, splay_deg=24)
    set_leg(arm, "R", 26, 44, toe_down_deg=30, splay_deg=24)
    pose_arm(arm, "L", (0.82, 0.42, 0.46), (0.72, 0.56, 0.50), 1.0, 1.0, 1.0)
    pose_arm(arm, "R", (-0.82, 0.42, 0.46), (-0.72, 0.56, 0.50), 1.0, 1.0, 1.0)
    key_all(arm, 54)


def process_glb(glb_path, jobs):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.context.scene.render.fps_base = 1.0

    bpy.ops.import_scene.gltf(filepath=glb_path)
    arm = get_armature()
    if arm is None:
        raise RuntimeError(f"No armature found in {glb_path}")
    ensure_quaternion_mode(arm)

    before_count = len(arm.animation_data.nla_tracks) if arm.animation_data else 0
    for clip_name, frame_end, fn in jobs:
        replace_nla_action(arm, clip_name, frame_end, fn)
    reset_pose(arm)
    after_count = len(arm.animation_data.nla_tracks) if arm.animation_data else 0

    # Export all objects cleanly (same glb contents, QUATERNION preserved, 30 FPS)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_force_sampling=True,
        export_frame_step=1,
        export_apply=False,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"OK {os.path.basename(glb_path)}: tracks {before_count} -> {after_count}, size={os.path.getsize(glb_path)} bytes")


def main():
    models = os.path.join(REPO_DIR, "public", "models")
    process_glb(
        os.path.join(models, "goopy.glb"),
        [
            ("Counter_Seq_SpinToss", 54, lambda a: build_goopy_spin_toss(a, titan_strain=False)),
            ("Counter_Seq_Titan_SpinToss", 54, lambda a: build_goopy_spin_toss(a, titan_strain=True)),
        ],
    )
    for fname in ("enemy.glb", "enemy_heavy.glb", "enemy_trickster.glb"):
        process_glb(
            os.path.join(models, fname),
            [("Countered_SpinToss", 54, build_enemy_spin_toss)],
        )


if __name__ == "__main__":
    main()
