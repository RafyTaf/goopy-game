"""
Goopy Game — Rebuilt Crisp 23-Clip Stylized Action Animation Suite
Follows art/animations/STYLE.md:
- 30 FPS pose-to-pose keyframes (no sine-wave loops, no linear robotic tweens)
- True world-space hip bob (hips local Y = world +Z)
- Quaternion shortest-path continuity pass (zero flip glitches)
- Custom Bezier handle shaping for snappy anticipation, fast strikes, held impacts, and overshoot settles
- Exact impact frame alignment with src/config.ts
Exports: /workspace/goopy-game/public/models/goopy.glb
"""

import math
import os
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

REPO_DIR = "/workspace/goopy-game"
SRC_BLEND = os.path.join(REPO_DIR, "art", "goopy", "goopy.blend")
OUT_GLB = os.path.join(REPO_DIR, "public", "models", "goopy.glb")
FPS = 30

os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)


# ============================================================================
# POSE & KEYFRAME HELPERS
# Armature space: Forward = -Y, Left = +X, Right = -X, Up = +Z
# hips/body/hat local axes: X=(+1,0,0) left, Y=(0,0,+1) up, Z=(0,-1,0) fwd
#   -> rotX>0 pitches FORWARD, rotY>0 yaws LEFT, rotZ>0 rolls LEFT
# thigh/shin local axes: X=(+1,0,0), Y=(0,0,-1) down, Z=(0,+1,0) back
#   -> thigh rotX<0 swings FORWARD, rotX>0 swings BACKWARD
#   -> shin  rotX>0 bends knee BACKWARD (natural flexion)
# ============================================================================

def reset_pose(arm_obj):
    for b in arm_obj.pose.bones:
        b.location = Vector((0.0, 0.0, 0.0))
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        b.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
        b.scale = Vector((1.0, 1.0, 1.0))
    bpy.context.view_layer.update()


def set_hips_world(arm_obj, left=0.0, fwd=0.0, up=0.0):
    """Set hips offset in armature world units: left(+X), fwd(-Y), up(+Z)."""
    arm_obj.pose.bones["hips"].location = Vector((left, up, fwd))


def set_rot_deg(arm_obj, bone_name, deg_xyz):
    b = arm_obj.pose.bones[bone_name]
    b.rotation_mode = "QUATERNION"
    e = Euler([math.radians(a) for a in deg_xyz], "XYZ")
    b.rotation_quaternion = e.to_quaternion()


def set_scale(arm_obj, bone_name, scale_xyz):
    s = (scale_xyz, scale_xyz, scale_xyz) if isinstance(scale_xyz, (int, float)) else scale_xyz
    arm_obj.pose.bones[bone_name].scale = Vector(s)


def set_squash(arm_obj, bone_name, stretch_z):
    """Volume-preserving squash/stretch along bone's vertical axis (local Y = world Z for body)."""
    inv = 1.0 / math.sqrt(max(0.45, stretch_z))
    arm_obj.pose.bones[bone_name].scale = Vector((inv, stretch_z, inv))


def set_lids(arm_obj, deg_l, deg_r=None):
    """Flush eyelids: 0=wide open, 4=relaxed, 8-10=fierce squint, 18=closed blink."""
    if deg_r is None:
        deg_r = deg_l
    set_rot_deg(arm_obj, "eyelid.L", (deg_l, 0.0, 0.0))
    set_rot_deg(arm_obj, "eyelid.R", (deg_r, 0.0, 0.0))


def set_leg(arm_obj, side, hip_fwd_deg, knee_bend_deg, toe_down_deg=0.0, splay_deg=0.0):
    """
    Clean intuitive leg posing:
      hip_fwd_deg > 0  -> swings leg FORWARD
      hip_fwd_deg < 0  -> swings leg BACKWARD
      knee_bend_deg >= 0 -> bends knee naturally BACKWARD
      toe_down_deg > 0 -> plantarflex (toe push-off); < 0 -> dorsiflex (heel strike)
      splay_deg > 0    -> abducts leg outward away from centerline
    """
    sign_z = -1.0 if side == "L" else 1.0
    set_rot_deg(arm_obj, f"thigh.{side}", (-hip_fwd_deg, 0.0, sign_z * splay_deg))
    set_rot_deg(arm_obj, f"shin.{side}", (max(0.0, knee_bend_deg), 0.0, 0.0))
    bpy.context.view_layer.update()
    if abs(toe_down_deg) > 0.01:
        b = arm_obj.pose.bones[f"foot.{side}"]
        b.rotation_mode = "QUATERNION"
        q_world = Quaternion(Vector((1.0, 0.0, 0.0)), math.radians(toe_down_deg))
        rot_m = q_world.to_matrix().to_4x4()
        head_pos = b.matrix.translation.copy()
        b.matrix = Matrix.Translation(head_pos) @ rot_m @ Matrix.Translation(-head_pos) @ b.matrix
        bpy.context.view_layer.update()


def aim_bone_world(arm_obj, bone_name, target_dir_world, stretch=1.0):
    """Aim a bone's tail along target_dir_world in armature space (fwd=-Y, left=+X, up=+Z)."""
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


def pose_arm(arm_obj, side, upper_dir, lower_dir, u_stretch=1.0, l_stretch=1.0, fist_scale=1.22, sh_rot=(0, 0, 0)):
    if sh_rot != (0, 0, 0):
        set_rot_deg(arm_obj, f"shoulder.{side}", sh_rot)
    aim_bone_world(arm_obj, f"upper_arm.{side}", upper_dir, u_stretch)
    aim_bone_world(arm_obj, f"lower_arm.{side}", lower_dir, l_stretch)
    set_scale(arm_obj, f"hand.{side}", fist_scale)


def apply_boxing_guard(arm_obj, tight=False, lean_bias=0.0):
    """Clean, readable 2.5D boxing guard with fists clearly separated from Goopy's red body."""
    if tight:
        pose_arm(arm_obj, "L", (0.48, -0.78, 0.34), (-0.28, -0.58, 0.76), 1.08, 1.12, 1.40)
        pose_arm(arm_obj, "R", (-0.48, -0.78, 0.34), (0.28, -0.58, 0.76), 1.08, 1.12, 1.40)
    else:
        pose_arm(arm_obj, "L", (0.64, -0.62, 0.14 + lean_bias), (0.18, -0.78, 0.60), 1.06, 1.08, 1.26)
        pose_arm(arm_obj, "R", (-0.64, -0.54, 0.10 - lean_bias), (-0.16, -0.76, 0.62), 1.06, 1.08, 1.26)


_CURRENT_KEY_MODES = {}

def key_all(arm_obj, frame, bone_names=None, handle_type="AUTO_CLAMPED"):
    pb = arm_obj.pose.bones
    names = bone_names if bone_names is not None else [b.name for b in pb]
    for name in names:
        b = pb[name]
        b.rotation_mode = "QUATERNION"
        for dp in ("location", "rotation_quaternion", "scale"):
            b.keyframe_insert(data_path=dp, frame=frame)
    _CURRENT_KEY_MODES[frame] = handle_type


def fix_quaternion_continuity(act):
    """Ensure consecutive quaternion keyframes take shortest path (prevents 360-deg flip glitches)."""
    bone_q = {}
    for fc in act.fcurves:
        if fc.data_path.endswith("rotation_quaternion"):
            bone_q.setdefault(fc.data_path, {})[fc.array_index] = fc

    for dp, comps in bone_q.items():
        if len(comps) != 4:
            continue
        n = len(comps[0].keyframe_points)
        if n < 2:
            continue
        prev = Quaternion((
            comps[0].keyframe_points[0].co.y,
            comps[1].keyframe_points[0].co.y,
            comps[2].keyframe_points[0].co.y,
            comps[3].keyframe_points[0].co.y,
        ))
        for i in range(1, n):
            cur = Quaternion((
                comps[0].keyframe_points[i].co.y,
                comps[1].keyframe_points[i].co.y,
                comps[2].keyframe_points[i].co.y,
                comps[3].keyframe_points[i].co.y,
            ))
            if prev.dot(cur) < 0.0:
                for c in range(4):
                    comps[c].keyframe_points[i].co.y = -comps[c].keyframe_points[i].co.y
                cur = -cur
            prev = cur


def apply_curve_shaping(act, key_modes, cyclic=False):
    """Apply crisp Bezier handles per keyframe mode: AUTO_CLAMPED, VECTOR, SNAP_IN, SNAP_OUT."""
    for fc in act.fcurves:
        pts = fc.keyframe_points
        for i, kp in enumerate(pts):
            f = int(round(kp.co.x))
            mode = key_modes.get(f, "AUTO_CLAMPED")
            kp.interpolation = "BEZIER"
            if mode == "VECTOR":
                kp.handle_left_type = "VECTOR"
                kp.handle_right_type = "VECTOR"
            elif mode == "SNAP_IN":
                # Fast arrival from previous key, crisp flat hold out
                kp.handle_left_type = "VECTOR"
                kp.handle_right_type = "AUTO_CLAMPED"
            elif mode == "SNAP_OUT":
                # Flat arrival, fast explosive launch out
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "VECTOR"
            else:
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"
        if cyclic and len(pts) >= 2:
            # Keep cyclic endpoints smooth
            fc.modifiers.new(type="CYCLES")
        fc.update()


def make_action(arm_obj, name, frame_end, build_fn, cyclic=False):
    act = bpy.data.actions.new(name=name)
    act.use_fake_user = True
    global _CURRENT_KEY_MODES
    _CURRENT_KEY_MODES = {}
    key_modes = _CURRENT_KEY_MODES
    arm_obj.animation_data.action = act
    reset_pose(arm_obj)
    build_fn(arm_obj, frame_end)

    fix_quaternion_continuity(act)
    apply_curve_shaping(act, key_modes, cyclic=cyclic)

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
# 1. LOCOMOTION & IDLE (True pose-to-pose cartoon cycles)
# ============================================================================

def anim_idle(arm, end):
    """48f (1.60s) Rhythmic boxer bounce with weight shift, breathing, hat lag & crisp blink."""
    poses = [
        # (frame, left, up, body_pitch, body_yaw, body_roll, hat_pitch, hat_roll, stretch, guard_bias)
        (1,   0.008,  0.000,  5.0,  -6.0,  2.5, -3.0, -2.0, 1.00,  0.02),
        (7,   0.012, -0.018,  7.0,  -8.0,  3.5, -1.5, -3.0, 0.96, -0.02),  # settle down left
        (13,  0.000,  0.010,  3.5,   0.0,  0.0, -5.5,  1.0, 1.03,  0.04),  # up rebound
        (19, -0.012, -0.016,  6.5,   8.0, -3.5, -1.5,  3.0, 0.96, -0.02),  # settle down right
        (25, -0.008,  0.002,  4.5,   6.0, -2.5, -3.5,  2.0, 1.01,  0.02),
        (31, -0.012, -0.018,  7.0,   7.5, -3.0, -1.5,  2.5, 0.96, -0.02),
        (37,  0.000,  0.012,  3.0,   0.0,  0.0, -6.0, -1.0, 1.035, 0.04),
        (43,  0.012, -0.016,  6.5,  -7.5,  3.0, -1.5, -2.5, 0.96, -0.02),
        (49,  0.008,  0.000,  5.0,  -6.0,  2.5, -3.0, -2.0, 1.00,  0.02),
    ]
    for f, lx, uz, bp, by, br, hp, hr, st, gb in poses:
        reset_pose(arm)
        set_hips_world(arm, left=lx, fwd=0.0, up=uz)
        set_rot_deg(arm, "hips", (2.0, by * 0.5, br * 0.4))
        set_rot_deg(arm, "body", (bp, by * 0.5, br * 0.6))
        set_squash(arm, "body", st)
        set_rot_deg(arm, "hat", (hp, -by * 0.35, hr))
        set_leg(arm, "L", 8.0, 8.0 - uz * 280, toe_down_deg=0.0, splay_deg=6.0)
        set_leg(arm, "R", -8.0, 8.0 - uz * 280, toe_down_deg=0.0, splay_deg=6.0)
        apply_boxing_guard(arm, tight=False, lean_bias=gb)
        set_lids(arm, 2.0)
        key_all(arm, f)

    # Crisp 5-frame blink at 34..39
    for f, lid in [(33, 2.0), (35, 18.0), (36, 18.0), (39, 2.0)]:
        set_lids(arm, lid)
        key_all(arm, f, ["eyelid.L", "eyelid.R"])


def anim_walk(arm, end):
    """16f (0.533s) Jaunty grounded cartoon walk: Contact -> Down -> Passing -> Up (L & R)."""
    # Half-cycle 8 frames per step; frame 17 == frame 1
    def pose_walk_step(f, mirror, phase):
        # mirror=+1 => L leg leads; mirror=-1 => R leg leads
        m = mirror
        lead = "L" if m > 0 else "R"
        trail = "R" if m > 0 else "L"
        reset_pose(arm)

        if phase == "contact":
            set_hips_world(arm, left=0.006 * m, fwd=0.0, up=-0.012)
            set_rot_deg(arm, "hips", (4.0, -10.0 * m, -3.0 * m))
            set_rot_deg(arm, "body", (8.0, 12.0 * m, 4.0 * m))
            set_squash(arm, "body", 1.01)
            set_rot_deg(arm, "hat", (-5.0, -8.0 * m, -3.0 * m))
            set_leg(arm, lead,   32.0,  6.0, toe_down_deg=-18.0, splay_deg=3.0)
            set_leg(arm, trail, -26.0, 14.0, toe_down_deg=24.0,  splay_deg=3.0)
            # Opposite arm forward!
            pose_arm(arm, trail, (-0.56 * m, -0.78, 0.24), (-0.18 * m, -0.82, 0.54), 1.06, 1.08, 1.24)
            pose_arm(arm, lead,  (0.68 * m,  -0.18, -0.22), (0.34 * m, -0.78, 0.36), 1.04, 1.06, 1.20)
        elif phase == "down":
            set_hips_world(arm, left=0.014 * m, fwd=0.006, up=-0.032)
            set_rot_deg(arm, "hips", (6.0, -6.0 * m, -5.0 * m))
            set_rot_deg(arm, "body", (10.0, 8.0 * m, 6.0 * m))
            set_squash(arm, "body", 0.93)
            set_rot_deg(arm, "hat", (-2.0, -10.0 * m, -5.0 * m))
            set_leg(arm, lead,   16.0, 26.0, toe_down_deg=2.0,  splay_deg=4.0)
            set_leg(arm, trail, -20.0, 42.0, toe_down_deg=30.0, splay_deg=3.0)
            pose_arm(arm, trail, (-0.52 * m, -0.82, 0.28), (-0.14 * m, -0.80, 0.58), 1.06, 1.08, 1.24)
            pose_arm(arm, lead,  (0.70 * m,  -0.10, -0.28), (0.36 * m, -0.72, 0.30), 1.04, 1.06, 1.20)
        elif phase == "passing":
            set_hips_world(arm, left=0.010 * m, fwd=0.004, up=0.006)
            set_rot_deg(arm, "hips", (4.0, 0.0, -2.0 * m))
            set_rot_deg(arm, "body", (7.0, 0.0, 2.0 * m))
            set_squash(arm, "body", 1.02)
            set_rot_deg(arm, "hat", (-7.0, -4.0 * m, -2.0 * m))
            set_leg(arm, lead,   -4.0,  8.0, toe_down_deg=0.0,  splay_deg=3.0)
            set_leg(arm, trail,  18.0, 62.0, toe_down_deg=10.0, splay_deg=4.0)
            pose_arm(arm, trail, (-0.64 * m, -0.50, 0.06), (-0.22 * m, -0.80, 0.48), 1.05, 1.06, 1.22)
            pose_arm(arm, lead,  (0.64 * m,  -0.46, 0.06), (0.22 * m,  -0.80, 0.48), 1.05, 1.06, 1.22)
        elif phase == "up":
            set_hips_world(arm, left=0.002 * m, fwd=0.008, up=0.026)
            set_rot_deg(arm, "hips", (3.0, 7.0 * m, 2.0 * m))
            set_rot_deg(arm, "body", (6.0, -8.0 * m, -2.5 * m))
            set_squash(arm, "body", 1.06)
            set_rot_deg(arm, "hat", (-10.0, 3.0 * m, 2.0 * m))
            set_leg(arm, lead,  -24.0, 10.0, toe_down_deg=26.0,  splay_deg=3.0)
            set_leg(arm, trail,  34.0, 30.0, toe_down_deg=-12.0, splay_deg=3.0)
            pose_arm(arm, trail, (-0.68 * m, -0.24, -0.14), (-0.30 * m, -0.78, 0.36), 1.04, 1.06, 1.20)
            pose_arm(arm, lead,  (0.56 * m,  -0.76,  0.22), (0.18 * m,  -0.80, 0.56), 1.06, 1.08, 1.24)

        set_lids(arm, 2.0)
        key_all(arm, f)

    pose_walk_step(1,  +1, "contact")
    pose_walk_step(3,  +1, "down")
    pose_walk_step(5,  +1, "passing")
    pose_walk_step(7,  +1, "up")
    pose_walk_step(9,  -1, "contact")
    pose_walk_step(11, -1, "down")
    pose_walk_step(13, -1, "passing")
    pose_walk_step(15, -1, "up")
    pose_walk_step(17, +1, "contact")


def anim_run(arm, end):
    """
    12f (0.40s) Energetic Nintendo-style cartoon sprint!
    Moderate forward lean (face stays readable), wide pumping boxing arms,
    crisp Contact -> Down -> Passing -> Flight legs, snug hat overlap.
    """
    def pose_run_step(f, mirror, phase):
        m = mirror
        lead = "L" if m > 0 else "R"
        trail = "R" if m > 0 else "L"
        reset_pose(arm)

        if phase == "contact":
            set_hips_world(arm, left=0.010 * m, fwd=0.010, up=-0.012)
            set_rot_deg(arm, "hips", (4.0, -10.0 * m, -4.0 * m))
            set_rot_deg(arm, "body", (10.0, 12.0 * m,  5.0 * m))
            set_squash(arm, "body", 1.02)
            set_rot_deg(arm, "hat", (-6.0, -8.0 * m, -4.0 * m))
            set_leg(arm, lead,   46.0, 14.0, toe_down_deg=-24.0, splay_deg=6.0)
            set_leg(arm, trail, -42.0, 32.0, toe_down_deg=34.0,  splay_deg=5.0)
            # Wide pumping arms clearly outside red ball silhouette!
            pose_arm(arm, trail, (-0.72 * m, -0.66,  0.34), (-0.30 * m, -0.70, 0.72), 1.12, 1.14, 1.38)
            pose_arm(arm, lead,  (0.84 * m,   0.46, -0.10), (0.62 * m,  -0.36, 0.42), 1.10, 1.10, 1.30)
            key_mode = "SNAP_IN"
        elif phase == "down":
            set_hips_world(arm, left=0.016 * m, fwd=0.014, up=-0.038)
            set_rot_deg(arm, "hips", (6.0, -5.0 * m, -6.0 * m))
            set_rot_deg(arm, "body", (13.0, 7.0 * m,  7.0 * m))
            set_squash(arm, "body", 0.90)
            set_rot_deg(arm, "hat", (3.0, -10.0 * m, -6.0 * m))
            set_leg(arm, lead,   22.0, 44.0, toe_down_deg=4.0,  splay_deg=7.0)
            set_leg(arm, trail, -18.0, 74.0, toe_down_deg=32.0, splay_deg=5.0)
            pose_arm(arm, trail, (-0.68 * m, -0.70,  0.38), (-0.26 * m, -0.68, 0.76), 1.12, 1.14, 1.38)
            pose_arm(arm, lead,  (0.86 * m,   0.52, -0.06), (0.64 * m,  -0.30, 0.46), 1.10, 1.10, 1.30)
            key_mode = "AUTO_CLAMPED"
        elif phase == "passing":
            set_hips_world(arm, left=0.006 * m, fwd=0.016, up=0.018)
            set_rot_deg(arm, "hips", (5.0, 4.0 * m, 2.0 * m))
            set_rot_deg(arm, "body", (11.0, -4.0 * m, -2.0 * m))
            set_squash(arm, "body", 1.06)
            set_rot_deg(arm, "hat", (-7.0, -2.0 * m, -2.0 * m))
            set_leg(arm, lead,  -22.0, 16.0, toe_down_deg=30.0, splay_deg=5.0)
            set_leg(arm, trail,  38.0, 82.0, toe_down_deg=4.0,  splay_deg=6.0)
            pose_arm(arm, trail, (-0.82 * m, -0.28,  0.14), (-0.48 * m, -0.74, 0.54), 1.08, 1.10, 1.32)
            pose_arm(arm, lead,  (0.82 * m,  -0.28,  0.16), (0.48 * m,  -0.74, 0.56), 1.08, 1.10, 1.32)
            key_mode = "SNAP_OUT"
        elif phase == "flight":
            set_hips_world(arm, left=-0.004 * m, fwd=0.020, up=0.048)
            set_rot_deg(arm, "hips", (3.0, 10.0 * m, 4.0 * m))
            set_rot_deg(arm, "body", (9.0, -11.0 * m, -5.0 * m))
            set_squash(arm, "body", 1.09)
            set_rot_deg(arm, "hat", (-10.0, 7.0 * m, 5.0 * m))
            set_leg(arm, lead,  -44.0, 34.0, toe_down_deg=38.0,  splay_deg=5.0)
            set_leg(arm, trail,  50.0, 42.0, toe_down_deg=-18.0, splay_deg=6.0)
            pose_arm(arm, trail, (-0.84 * m,  0.42, -0.06), (-0.60 * m, -0.34, 0.44), 1.10, 1.10, 1.30)
            pose_arm(arm, lead,  (0.70 * m,  -0.68,  0.36), (0.28 * m,  -0.68, 0.74), 1.12, 1.14, 1.38)
            key_mode = "AUTO_CLAMPED"

        set_lids(arm, 5.0)
        key_all(arm, f, handle_type=key_mode)

    pose_run_step(1,  +1, "contact")
    pose_run_step(2,  +1, "down")
    pose_run_step(4,  +1, "passing")
    pose_run_step(5,  +1, "flight")
    pose_run_step(7,  -1, "contact")
    pose_run_step(8,  -1, "down")
    pose_run_step(10, -1, "passing")
    pose_run_step(11, -1, "flight")
    pose_run_step(13, +1, "contact")


def anim_strafe(arm, end, direction):
    """12f (0.40s) Snappy locked-on boxer footwork (left / right / back)."""
    # direction: "L" (+X), "R" (-X), "B" (+Y)
    poses = [
        # (frame, phase)
        (1, "plant"),
        (3, "push"),
        (6, "hop"),
        (8, "land"),
        (10, "gather"),
        (13, "plant"),
    ]
    for f, ph in poses:
        reset_pose(arm)
        if direction in ("L", "R"):
            d = 1.0 if direction == "L" else -1.0
            if ph == "plant":
                set_hips_world(arm, left=0.015 * d, fwd=0.0, up=-0.032)
                set_rot_deg(arm, "body", (10.0, -8.0 * d, 10.0 * d))
                set_squash(arm, "body", 0.93)
                set_rot_deg(arm, "hat", (-6.0, 6.0 * d, -8.0 * d))
                set_leg(arm, "L", 10.0, 26.0, splay_deg=18.0 if d > 0 else 4.0)
                set_leg(arm, "R", -8.0, 26.0, splay_deg=18.0 if d < 0 else 4.0)
            elif ph == "push":
                set_hips_world(arm, left=0.032 * d, fwd=0.005, up=-0.018)
                set_rot_deg(arm, "body", (12.0, -12.0 * d, 14.0 * d))
                set_squash(arm, "body", 0.98)
                set_rot_deg(arm, "hat", (-8.0, 8.0 * d, -12.0 * d))
                set_leg(arm, "L", 16.0, 18.0, toe_down_deg=18.0, splay_deg=24.0 if d > 0 else 2.0)
                set_leg(arm, "R", 12.0, 32.0, toe_down_deg=10.0, splay_deg=24.0 if d < 0 else 2.0)
            elif ph == "hop":
                set_hips_world(arm, left=0.020 * d, fwd=0.0, up=0.028)
                set_rot_deg(arm, "body", (8.0, -6.0 * d, 8.0 * d))
                set_squash(arm, "body", 1.07)
                set_rot_deg(arm, "hat", (-14.0, 4.0 * d, -10.0 * d))
                set_leg(arm, "L", 22.0, 44.0, splay_deg=10.0)
                set_leg(arm, "R", -14.0, 44.0, splay_deg=10.0)
            elif ph == "land":
                set_hips_world(arm, left=-0.010 * d, fwd=0.0, up=-0.038)
                set_rot_deg(arm, "body", (12.0, -4.0 * d, 4.0 * d))
                set_squash(arm, "body", 0.91)
                set_rot_deg(arm, "hat", (-3.0, 4.0 * d, -4.0 * d))
                set_leg(arm, "L", 8.0, 34.0, splay_deg=14.0)
                set_leg(arm, "R", -8.0, 34.0, splay_deg=14.0)
            else:  # gather
                set_hips_world(arm, left=0.005 * d, fwd=0.0, up=-0.012)
                set_rot_deg(arm, "body", (9.0, -6.0 * d, 7.0 * d))
                set_squash(arm, "body", 1.01)
                set_rot_deg(arm, "hat", (-7.0, 5.0 * d, -6.0 * d))
                set_leg(arm, "L", 14.0, 22.0, splay_deg=10.0)
                set_leg(arm, "R", -10.0, 22.0, splay_deg=10.0)
        else:
            # Backpedal
            if ph == "plant":
                set_hips_world(arm, left=0.008, fwd=-0.015, up=-0.026)
                set_rot_deg(arm, "body", (14.0, -8.0, 3.0))
                set_squash(arm, "body", 0.94)
                set_rot_deg(arm, "hat", (-8.0, 6.0, -2.0))
                set_leg(arm, "L", -28.0, 20.0, toe_down_deg=18.0, splay_deg=6.0)
                set_leg(arm, "R",  28.0, 24.0, toe_down_deg=-12.0, splay_deg=6.0)
            elif ph == "push":
                set_hips_world(arm, left=0.0, fwd=-0.025, up=0.016)
                set_rot_deg(arm, "body", (12.0, 0.0, 0.0))
                set_squash(arm, "body", 1.05)
                set_rot_deg(arm, "hat", (-14.0, 0.0, 0.0))
                set_leg(arm, "L",  10.0, 52.0, splay_deg=5.0)
                set_leg(arm, "R", -16.0, 26.0, toe_down_deg=20.0, splay_deg=5.0)
            elif ph == "hop":
                set_hips_world(arm, left=-0.008, fwd=-0.015, up=-0.028)
                set_rot_deg(arm, "body", (14.0, 8.0, -3.0))
                set_squash(arm, "body", 0.93)
                set_rot_deg(arm, "hat", (-7.0, -6.0, 2.0))
                set_leg(arm, "L",  28.0, 24.0, toe_down_deg=-12.0, splay_deg=6.0)
                set_leg(arm, "R", -28.0, 20.0, toe_down_deg=18.0, splay_deg=6.0)
            elif ph == "land":
                set_hips_world(arm, left=0.0, fwd=-0.025, up=0.018)
                set_rot_deg(arm, "body", (12.0, 0.0, 0.0))
                set_squash(arm, "body", 1.05)
                set_rot_deg(arm, "hat", (-14.0, 0.0, 0.0))
                set_leg(arm, "L", -16.0, 26.0, toe_down_deg=20.0, splay_deg=5.0)
                set_leg(arm, "R",  10.0, 52.0, splay_deg=5.0)
            else:
                set_hips_world(arm, left=0.004, fwd=-0.018, up=-0.010)
                set_rot_deg(arm, "body", (13.0, -4.0, 1.5))
                set_squash(arm, "body", 0.99)
                set_rot_deg(arm, "hat", (-10.0, 3.0, -1.0))
                set_leg(arm, "L", -14.0, 22.0, splay_deg=6.0)
                set_leg(arm, "R",  16.0, 28.0, splay_deg=6.0)

        apply_boxing_guard(arm, tight=True)
        set_lids(arm, 5.0)
        key_all(arm, f)


# ============================================================================
# 2. PUNCH COMBO & HEAVY / COUNTER (Crisp 1-3f windup, held impact, snap-back)
# ============================================================================

def anim_jab(arm, end):
    """10f (0.333s) Crisp lead LEFT snap jab. Config windup=0.065s -> Impact at Frame 3, held 3-5."""
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (5, -5, 0))
    set_leg(arm, "L", 12, 14, splay_deg=6)
    set_leg(arm, "R", -12, 14, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 7.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F2: Crisp 1-frame coil
    reset_pose(arm)
    set_hips_world(arm, left=0.014, fwd=-0.025, up=-0.032)
    set_rot_deg(arm, "hips", (4, 10, 3))
    set_rot_deg(arm, "body", (6, 12, 4))
    set_squash(arm, "body", 0.92)
    set_rot_deg(arm, "hat", (-3, -8, -3))
    set_leg(arm, "L", 18, 26, splay_deg=8)
    set_leg(arm, "R", -18, 22, splay_deg=8)
    pose_arm(arm, "L", (0.82, 0.24, 0.26), (0.38, -0.74, 0.56), 1.00, 1.04, 1.38)
    pose_arm(arm, "R", (-0.64, -0.68, 0.36), (0.16, -0.66, 0.74), 1.08, 1.10, 1.32)
    set_lids(arm, 9.0)
    key_all(arm, 2, handle_type="SNAP_OUT")

    # F3-F5: CHEST-LEVEL SNAP JAB IMPACT!
    for f, st_arm, fist_s, fwd_l, hat_lag in [
        (3, 1.38, 1.72, 0.105, -8.0),
        (4, 1.42, 1.76, 0.112, -10.0),
        (5, 1.34, 1.64, 0.098, -6.0),
    ]:
        reset_pose(arm)
        set_hips_world(arm, left=-0.016, fwd=fwd_l, up=-0.010)
        set_rot_deg(arm, "hips", (6, -14, -4))
        set_rot_deg(arm, "body", (10, -16, -4))
        set_squash(arm, "body", 1.06 if f == 3 else 1.02)
        set_rot_deg(arm, "hat", (hat_lag, 10, 4))
        set_leg(arm, "L",  32, 22, toe_down_deg=0, splay_deg=8)
        set_leg(arm, "R", -34, 14, toe_down_deg=26, splay_deg=8)
        pose_arm(arm, "L", (0.20, -0.92, 0.34), (0.08, -0.94, 0.30), st_arm, st_arm * 0.96, fist_s)
        pose_arm(arm, "R", (-0.76, -0.22, 0.32), (0.12, -0.66, 0.74), 1.06, 1.08, 1.30)
        set_lids(arm, 10.0)
        key_all(arm, f, handle_type="SNAP_IN" if f == 3 else "AUTO_CLAMPED")

    # F7: Snap-back
    reset_pose(arm)
    set_hips_world(arm, left=0.005, fwd=0.012, up=-0.020)
    set_rot_deg(arm, "body", (7, -4, 1))
    set_squash(arm, "body", 0.97)
    set_rot_deg(arm, "hat", (-2, 4, -2))
    set_leg(arm, "L", 14, 18, splay_deg=6)
    set_leg(arm, "R", -14, 18, splay_deg=6)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 6.0)
    key_all(arm, 7, handle_type="SNAP_IN")

    # F10: Guard
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (5, -5, 0))
    set_rot_deg(arm, "hat", (-3, 2, 0))
    set_leg(arm, "L", 10, 12, splay_deg=6)
    set_leg(arm, "R", -10, 12, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 3.0)
    key_all(arm, end)


def anim_cross(arm, end):
    """11f (0.367s) Power RIGHT straight cross! Config windup=0.070s -> Impact at Frame 3, held 3-6."""
    reset_pose(arm)
    set_hips_world(arm, left=-0.012, fwd=0.015, up=-0.016)
    set_rot_deg(arm, "body", (6, -12, -3))
    set_leg(arm, "L", 16, 18, splay_deg=7)
    set_leg(arm, "R", -16, 18, splay_deg=7)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 8.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F2: Right hip/shoulder load
    reset_pose(arm)
    set_hips_world(arm, left=-0.020, fwd=-0.036, up=-0.040)
    set_rot_deg(arm, "hips", (5, -16, -5))
    set_rot_deg(arm, "body", (7, -18, -5))
    set_squash(arm, "body", 0.90)
    set_rot_deg(arm, "hat", (-3, 10, 5))
    set_leg(arm, "L", 22, 30, splay_deg=8)
    set_leg(arm, "R", -24, 26, toe_down_deg=14, splay_deg=8)
    pose_arm(arm, "R", (-0.82, 0.36, 0.24), (-0.38, -0.66, 0.56), 1.00, 1.04, 1.44)
    pose_arm(arm, "L", (0.58, -0.78, 0.34), (-0.12, -0.70, 0.70), 1.08, 1.10, 1.32)
    set_lids(arm, 9.0)
    key_all(arm, 2, handle_type="SNAP_OUT")

    # F3-F6: DRIVING RIGHT CROSS IMPACT!
    for f, st_arm, fist_s, fwd_l, yaw, hat_lag in [
        (3, 1.44, 1.86, 0.135, 30.0, -9.0),
        (4, 1.48, 1.90, 0.145, 34.0, -11.0),
        (6, 1.38, 1.74, 0.125, 28.0, -6.0),
    ]:
        reset_pose(arm)
        set_hips_world(arm, left=0.020, fwd=fwd_l, up=-0.012)
        set_rot_deg(arm, "hips", (7, yaw * 0.45, 5))
        set_rot_deg(arm, "body", (11, yaw * 0.55, 6))
        set_squash(arm, "body", 1.08 if f == 3 else 1.03)
        set_rot_deg(arm, "hat", (hat_lag, -10, -6))
        set_leg(arm, "L",  38, 26, toe_down_deg=0, splay_deg=8)
        set_leg(arm, "R", -42, 12, toe_down_deg=32, splay_deg=8)
        pose_arm(arm, "R", (-0.16, -0.92, 0.36), (-0.06, -0.94, 0.30), st_arm, st_arm * 0.96, fist_s)
        pose_arm(arm, "L", (0.78, 0.24, 0.28), (-0.16, -0.62, 0.76), 1.06, 1.08, 1.30)
        set_lids(arm, 10.0)
        key_all(arm, f, handle_type="SNAP_IN" if f == 3 else "AUTO_CLAMPED")

    # F8: Snap-back
    reset_pose(arm)
    set_hips_world(arm, left=-0.008, fwd=0.018, up=-0.022)
    set_rot_deg(arm, "body", (7, 5, 2))
    set_squash(arm, "body", 0.96)
    set_rot_deg(arm, "hat", (-2, -6, -2))
    set_leg(arm, "L", 14, 18, splay_deg=6)
    set_leg(arm, "R", -14, 18, splay_deg=6)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 6.0)
    key_all(arm, 8, handle_type="SNAP_IN")

    # F11: Guard
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (5, -4, 0))
    set_rot_deg(arm, "hat", (-3, 2, 0))
    set_leg(arm, "L", 10, 12, splay_deg=6)
    set_leg(arm, "R", -10, 12, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 3.0)
    key_all(arm, end)


def anim_hook(arm, end):
    """14f (0.467s) Sweeping LEFT finisher hook! Config windup=0.105s -> Impact at Frame 4, held 4-7."""
    reset_pose(arm)
    set_hips_world(arm, left=0.012, fwd=0.015, up=-0.016)
    set_rot_deg(arm, "body", (6, 14, 3))
    set_leg(arm, "L", 18, 20, splay_deg=7)
    set_leg(arm, "R", -18, 20, splay_deg=7)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 8.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F2-F3: Wide coiled left wind-up (face still readable!)
    for f, yaw, up_z, sq in [(2, 20, -0.036, 0.92), (3, 28, -0.048, 0.88)]:
        reset_pose(arm)
        set_hips_world(arm, left=0.030, fwd=-0.040, up=up_z)
        set_rot_deg(arm, "hips", (6, yaw * 0.45, 6))
        set_rot_deg(arm, "body", (8, yaw * 0.55, 7))
        set_squash(arm, "body", sq)
        set_rot_deg(arm, "hat", (-3, -10, -7))
        set_leg(arm, "L", 24, 32, splay_deg=10)
        set_leg(arm, "R", -22, 28, splay_deg=10)
        pose_arm(arm, "L", (0.90, 0.34, 0.36), (0.48, -0.76, 0.44), 1.12, 1.14, 1.52)
        pose_arm(arm, "R", (-0.60, -0.72, 0.36), (0.20, -0.62, 0.76), 1.06, 1.08, 1.32)
        set_lids(arm, 10.0)
        key_all(arm, f, handle_type="SNAP_OUT" if f == 3 else "AUTO_CLAMPED")

    # F4-F7: WHIPPING HOOK IMPACT across chest level!
    for f, yaw, fwd_l, u_dir, l_dir, st, fist_s, hat_y in [
        (4, -26, 0.135, (0.34, -0.88, 0.38), (-0.68, -0.66, 0.36), 1.44, 1.98, 10),
        (5, -34, 0.145, (-0.12, -0.92, 0.38), (-0.86, -0.36, 0.34), 1.48, 2.02, 12),
        (7, -30, 0.125, (-0.22, -0.88, 0.34), (-0.84, -0.40, 0.30), 1.38, 1.84, 8),
    ]:
        reset_pose(arm)
        set_hips_world(arm, left=-0.026, fwd=fwd_l, up=-0.010)
        set_rot_deg(arm, "hips", (8, yaw * 0.45, -6))
        set_rot_deg(arm, "body", (11, yaw * 0.55, -7))
        set_squash(arm, "body", 1.09 if f == 4 else 1.03)
        set_rot_deg(arm, "hat", (-9, hat_y, 8))
        set_leg(arm, "L",  38, 26, toe_down_deg=0, splay_deg=10)
        set_leg(arm, "R", -40, 14, toe_down_deg=34, splay_deg=10)
        pose_arm(arm, "L", u_dir, l_dir, st, st * 0.98, fist_s)
        pose_arm(arm, "R", (-0.80, 0.32, 0.28), (0.24, -0.62, 0.74), 1.06, 1.08, 1.30)
        set_lids(arm, 10.0)
        key_all(arm, f, handle_type="SNAP_IN" if f == 4 else "AUTO_CLAMPED")

    # F10: Recoil
    reset_pose(arm)
    set_hips_world(arm, left=0.010, fwd=0.025, up=-0.026)
    set_rot_deg(arm, "body", (7, -6, -2))
    set_squash(arm, "body", 0.95)
    set_rot_deg(arm, "hat", (-2, 6, 3))
    set_leg(arm, "L", 16, 20, splay_deg=7)
    set_leg(arm, "R", -16, 20, splay_deg=7)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 6.0)
    key_all(arm, 10, handle_type="SNAP_IN")

    # F14: Guard
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (5, -5, 0))
    set_rot_deg(arm, "hat", (-3, 2, 0))
    set_leg(arm, "L", 10, 12, splay_deg=6)
    set_leg(arm, "R", -10, 12, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 3.0)
    key_all(arm, end)


def anim_heavy_charge(arm, end):
    """12f (0.40s) Coiled heavy haymaker charge — face stays readable, right fist cocked high-back!"""
    for f, vib, sq in [(1, 0.0, 0.88), (3, 1.0, 0.86), (6, -1.0, 0.89), (9, 1.0, 0.86), (13, 0.0, 0.88)]:
        reset_pose(arm)
        set_hips_world(arm, left=-0.026 + vib * 0.005, fwd=-0.055, up=-0.048 + vib * 0.004)
        set_rot_deg(arm, "hips", (5, -16 + vib * 2.0, -5))
        set_rot_deg(arm, "body", (7, -18 + vib * 2.5, -6))
        set_squash(arm, "body", sq)
        set_rot_deg(arm, "hat", (-5 + vib * 1.5, 10, 6))
        set_leg(arm, "L",  28, 38, toe_down_deg=0, splay_deg=12)
        set_leg(arm, "R", -28, 34, toe_down_deg=18, splay_deg=12)
        pose_arm(arm, "R", (-0.82, 0.52, 0.44), (-0.44, 0.34, 0.78), 1.14, 1.16, 1.72)
        pose_arm(arm, "L", (0.42, -0.86, 0.36), (0.12, -0.92, 0.34), 1.16, 1.16, 1.38)
        set_lids(arm, 10.0)
        key_all(arm, f)


def anim_heavy_release(arm, end):
    """13f (0.433s) Devastating right haymaker! Impact at Frame 2, held 2-5."""
    reset_pose(arm)
    set_hips_world(arm, left=-0.026, fwd=-0.048, up=-0.046)
    set_rot_deg(arm, "hips", (5, -16, -5))
    set_rot_deg(arm, "body", (7, -18, -6))
    set_squash(arm, "body", 0.88)
    set_rot_deg(arm, "hat", (-5, 10, 6))
    set_leg(arm, "L", 28, 38, splay_deg=12)
    set_leg(arm, "R", -28, 34, toe_down_deg=20, splay_deg=12)
    pose_arm(arm, "R", (-0.82, 0.52, 0.44), (-0.44, 0.34, 0.78), 1.14, 1.16, 1.74)
    pose_arm(arm, "L", (0.42, -0.86, 0.36), (0.12, -0.92, 0.34), 1.16, 1.16, 1.38)
    set_lids(arm, 10.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F2-F5: MEGA HAYMAKER IMPACT at chest/face height!
    for f, yaw, fwd_l, up_z, st, fist_s, hat_p in [
        (2, 34, 0.165,  0.008, 1.50, 2.04, -10),
        (3, 38, 0.175,  0.012, 1.54, 2.08, -11),
        (5, 34, 0.155, -0.006, 1.44, 1.92, -7),
    ]:
        reset_pose(arm)
        set_hips_world(arm, left=0.028, fwd=fwd_l, up=up_z)
        set_rot_deg(arm, "hips", (9, yaw * 0.45, 7))
        set_rot_deg(arm, "body", (12, yaw * 0.55, 8))
        set_squash(arm, "body", 1.11 if f == 2 else 1.04)
        set_rot_deg(arm, "hat", (hat_p, -10, -8))
        set_leg(arm, "L",  44, 30, toe_down_deg=0, splay_deg=10)
        set_leg(arm, "R", -50, 14, toe_down_deg=40, splay_deg=10)
        pose_arm(arm, "R", (-0.12, -0.92, 0.38), (0.04, -0.94, 0.34), st, st * 0.98, fist_s)
        pose_arm(arm, "L", (0.82, 0.42, 0.28), (0.42, 0.44, 0.64), 1.10, 1.10, 1.32)
        set_lids(arm, 10.0)
        key_all(arm, f, handle_type="SNAP_IN" if f == 2 else "AUTO_CLAMPED")

    # F9: Heavy recovery
    reset_pose(arm)
    set_hips_world(arm, left=0.008, fwd=0.045, up=-0.032)
    set_rot_deg(arm, "body", (9, 10, 3))
    set_squash(arm, "body", 0.93)
    set_rot_deg(arm, "hat", (3, -8, -3))
    set_leg(arm, "L", 22, 26, splay_deg=8)
    set_leg(arm, "R", -20, 22, splay_deg=8)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 7.0)
    key_all(arm, 9, handle_type="SNAP_IN")

    # F13: Guard
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (5, -5, 0))
    set_rot_deg(arm, "hat", (-3, 2, 0))
    set_leg(arm, "L", 10, 12, splay_deg=6)
    set_leg(arm, "R", -10, 12, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 3.0)
    key_all(arm, end)


def anim_counter_finisher(arm, end):
    """13f (0.433s) Lethal lunging Counter Finisher! Config windup=0.06s -> Impact at Frame 3, held 3-6."""
    for f, fwd_l, up_z, sq in [(1, -0.035, -0.048, 0.88), (2, 0.025, -0.056, 0.85)]:
        reset_pose(arm)
        set_hips_world(arm, left=-0.022, fwd=fwd_l, up=up_z)
        set_rot_deg(arm, "hips", (8, -18, -6))
        set_rot_deg(arm, "body", (10, -18, -6))
        set_squash(arm, "body", sq)
        set_rot_deg(arm, "hat", (-6, 10, 6))
        set_leg(arm, "L",  30, 42, splay_deg=10)
        set_leg(arm, "R", -30, 38, toe_down_deg=24, splay_deg=10)
        pose_arm(arm, "R", (-0.78, 0.48, 0.14), (-0.34, -0.34, 0.62), 1.08, 1.12, 1.72)
        pose_arm(arm, "L", (0.52, -0.82, 0.30), (0.16, -0.84, 0.46), 1.10, 1.10, 1.36)
        set_lids(arm, 10.0)
        key_all(arm, f, handle_type="SNAP_OUT")

    # F3-F6: RISING DRAGON COUNTER PUNCH!
    for f, yaw, fwd_l, up_z, st, fist_s, hat_p in [
        (3, 36, 0.175, 0.052, 1.54, 2.10, -10),
        (4, 40, 0.185, 0.062, 1.58, 2.14, -11),
        (6, 36, 0.165, 0.032, 1.48, 1.96, -7),
    ]:
        reset_pose(arm)
        set_hips_world(arm, left=0.028, fwd=fwd_l, up=up_z)
        set_rot_deg(arm, "hips", (6, yaw * 0.45, 7))
        set_rot_deg(arm, "body", (8, yaw * 0.55, 8))
        set_squash(arm, "body", 1.12 if f == 3 else 1.06)
        set_rot_deg(arm, "hat", (hat_p, -10, -8))
        set_leg(arm, "L",  44, 34, toe_down_deg=18, splay_deg=10)
        set_leg(arm, "R", -52, 18, toe_down_deg=42, splay_deg=10)
        pose_arm(arm, "R", (-0.10, -0.86, 0.52), (0.04, -0.84, 0.54), st, st * 0.98, fist_s)
        pose_arm(arm, "L", (0.82, 0.46, 0.14), (0.44, 0.48, 0.52), 1.10, 1.10, 1.34)
        set_lids(arm, 10.0)
        key_all(arm, f, handle_type="SNAP_IN" if f == 3 else "AUTO_CLAMPED")

    # F9: Crisp squash landing
    reset_pose(arm)
    set_hips_world(arm, left=0.010, fwd=0.050, up=-0.042)
    set_rot_deg(arm, "body", (9, 12, 3))
    set_squash(arm, "body", 0.90)
    set_rot_deg(arm, "hat", (3, -8, -3))
    set_leg(arm, "L", 24, 32, splay_deg=9)
    set_leg(arm, "R", -22, 28, splay_deg=9)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 8.0)
    key_all(arm, 9, handle_type="SNAP_IN")

    # F13: Guard
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (5, -5, 0))
    set_rot_deg(arm, "hat", (-3, 2, 0))
    set_leg(arm, "L", 10, 12, splay_deg=6)
    set_leg(arm, "R", -10, 12, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 3.0)
    key_all(arm, end)


def anim_block_start(arm, end):
    """5f (0.167s) Ultra-crisp 2-frame snap into high tight guard."""
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (5, -4, 0))
    set_leg(arm, "L", 10, 14, splay_deg=6)
    set_leg(arm, "R", -10, 14, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 6.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F3: Tight brace overshoot
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.025, up=-0.052)
    set_rot_deg(arm, "body", (14, -8, 0))
    set_squash(arm, "body", 0.90)
    set_rot_deg(arm, "hat", (6, 4, 0))
    set_leg(arm, "L", 22, 34, splay_deg=14)
    set_leg(arm, "R", -22, 34, splay_deg=14)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 9.0)
    key_all(arm, 3, handle_type="SNAP_IN")

    # F5: Settled tight guard
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.018, up=-0.040)
    set_rot_deg(arm, "body", (11, -6, 0))
    set_squash(arm, "body", 0.94)
    set_rot_deg(arm, "hat", (2, 2, 0))
    set_leg(arm, "L", 20, 28, splay_deg=12)
    set_leg(arm, "R", -20, 28, splay_deg=12)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 9.0)
    key_all(arm, end)


def anim_block_hold(arm, end):
    """24f (0.80s) Tense breathing high guard."""
    for f, up_z, sq, bp in [(1, -0.040, 0.94, 11), (12, -0.048, 0.92, 13), (25, -0.040, 0.94, 11)]:
        reset_pose(arm)
        set_hips_world(arm, fwd=-0.018, up=up_z)
        set_rot_deg(arm, "body", (bp, -6, 0))
        set_squash(arm, "body", sq)
        set_rot_deg(arm, "hat", (2 - (bp - 11), 2, 0))
        set_leg(arm, "L", 20, 28, splay_deg=12)
        set_leg(arm, "R", -20, 28, splay_deg=12)
        apply_boxing_guard(arm, tight=True)
        set_lids(arm, 9.0)
        key_all(arm, f)


def anim_block_hit(arm, end):
    """8f (0.267s) Sharp heavy impact absorbed on guard."""
    # F1: Guard
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.018, up=-0.040)
    set_rot_deg(arm, "body", (11, -6, 0))
    set_squash(arm, "body", 0.94)
    set_leg(arm, "L", 20, 28, splay_deg=12)
    set_leg(arm, "R", -20, 28, splay_deg=12)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 9.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F2-F3: Jolt back + squash
    for f, fwd_l, sq in [(2, -0.088, 0.84), (3, -0.078, 0.86)]:
        reset_pose(arm)
        set_hips_world(arm, fwd=fwd_l, up=-0.060)
        set_rot_deg(arm, "body", (-8, -10, -4))
        set_squash(arm, "body", sq)
        set_rot_deg(arm, "hat", (-16, 8, 6))
        set_leg(arm, "L", 26, 40, splay_deg=15)
        set_leg(arm, "R", -26, 36, splay_deg=15)
        pose_arm(arm, "L", (0.42, -0.76, 0.42), (-0.34, -0.46, 0.82), 1.05, 1.12, 1.50)
        pose_arm(arm, "R", (-0.42, -0.76, 0.42), (0.34, -0.46, 0.82), 1.05, 1.12, 1.50)
        set_lids(arm, 13.0)
        key_all(arm, f, handle_type="SNAP_IN" if f == 2 else "AUTO_CLAMPED")

    # F6-F8: Snap back into steady guard
    for f in (6, end):
        reset_pose(arm)
        set_hips_world(arm, fwd=-0.018, up=-0.040)
        set_rot_deg(arm, "body", (11, -6, 0))
        set_squash(arm, "body", 0.94)
        set_rot_deg(arm, "hat", (2, 2, 0))
        set_leg(arm, "L", 20, 28, splay_deg=12)
        set_leg(arm, "R", -20, 28, splay_deg=12)
        apply_boxing_guard(arm, tight=True)
        set_lids(arm, 9.0)
        key_all(arm, f)


def anim_parry(arm, end):
    """10f (0.333s) Crisp outward forearm deflection sweep! Instant snap on F2, held 2-5."""
    # F1: Coiled entry
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.015, up=-0.036)
    set_rot_deg(arm, "body", (10, 14, 4))
    set_squash(arm, "body", 0.93)
    set_leg(arm, "L", 18, 26, splay_deg=10)
    set_leg(arm, "R", -18, 26, splay_deg=10)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 10.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F2-F5: Explosive right-arm sweeping deflect!
    for f, yaw, hat_y in [(2, -34, 24), (3, -38, 28), (5, -34, 16)]:
        reset_pose(arm)
        set_hips_world(arm, left=-0.022, fwd=0.045, up=-0.012)
        set_rot_deg(arm, "hips", (8, yaw * 0.5, -6))
        set_rot_deg(arm, "body", (10, yaw * 0.6, -8))
        set_squash(arm, "body", 1.07 if f == 2 else 1.03)
        set_rot_deg(arm, "hat", (-14, hat_y, 8))
        set_leg(arm, "L",  26, 22, splay_deg=10)
        set_leg(arm, "R", -28, 18, toe_down_deg=18, splay_deg=10)
        pose_arm(arm, "R", (-0.82, -0.44, 0.42), (-0.64, -0.34, 0.72), 1.32, 1.34, 1.65)
        pose_arm(arm, "L", (0.58, -0.66, 0.24), (-0.10, -0.74, 0.66), 1.08, 1.10, 1.35)
        set_lids(arm, 10.0)
        key_all(arm, f, handle_type="SNAP_IN" if f == 2 else "AUTO_CLAMPED")

    # F8-F10: Clean settle to guard
    reset_pose(arm)
    set_hips_world(arm, up=-0.014)
    set_rot_deg(arm, "body", (6, -4, 0))
    set_rot_deg(arm, "hat", (-4, 2, 0))
    set_leg(arm, "L", 12, 14, splay_deg=6)
    set_leg(arm, "R", -12, 14, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 5.0)
    key_all(arm, end)


def anim_perfect_parry(arm, end):
    """13f (0.433s) Iconic wide sweeping Perfect Parry hero pose! Readable from 2.5D camera."""
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.020, up=-0.042)
    set_rot_deg(arm, "body", (8, 12, 4))
    set_squash(arm, "body", 0.90)
    set_leg(arm, "L", 22, 30, splay_deg=12)
    set_leg(arm, "R", -22, 30, splay_deg=12)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 10.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F2-F7: Wide heroic deflection silhouette — both arms pop outside body!
    for f, yaw, up_z, hat_p in [
        (2, -22, 0.024, -10),
        (3, -26, 0.030, -11),
        (7, -22, 0.016, -7),
    ]:
        reset_pose(arm)
        set_hips_world(arm, left=-0.020, fwd=0.055, up=up_z)
        set_rot_deg(arm, "hips", (0, yaw * 0.45, -5))
        set_rot_deg(arm, "body", (-8, yaw * 0.55, -6))
        set_squash(arm, "body", 1.10 if f == 2 else 1.05)
        set_rot_deg(arm, "hat", (hat_p, 8, 6))
        set_leg(arm, "L",  32, 22, splay_deg=14)
        set_leg(arm, "R", -32, 16, toe_down_deg=24, splay_deg=14)
        pose_arm(arm, "R", (-0.78, -0.52, 0.54), (-0.64, -0.36, 0.78), 1.38, 1.40, 1.76)
        pose_arm(arm, "L", (0.88, -0.18, 0.14), (0.82, -0.10, 0.24), 1.24, 1.24, 1.48)
        set_lids(arm, 10.0)
        key_all(arm, f, handle_type="SNAP_IN" if f == 2 else "AUTO_CLAMPED")

    # F10: Ready coil
    reset_pose(arm)
    set_hips_world(arm, fwd=0.010, up=-0.024)
    set_rot_deg(arm, "body", (8, -8, -2))
    set_squash(arm, "body", 0.96)
    set_rot_deg(arm, "hat", (-3, 6, 2))
    set_leg(arm, "L", 16, 20, splay_deg=8)
    set_leg(arm, "R", -16, 20, splay_deg=8)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 9.0)
    key_all(arm, 10, handle_type="SNAP_IN")

    # F13: Ready guard
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (5, -5, 0))
    set_rot_deg(arm, "hat", (-3, 2, 0))
    set_leg(arm, "L", 10, 14, splay_deg=6)
    set_leg(arm, "R", -10, 14, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 5.0)
    key_all(arm, end)


def anim_dodge_roll(arm, end):
    """10f (0.333s) Snappy cartoon 360-deg dive-tuck roll! Config dodge=0.27s."""
    # F1: Low spring launch
    reset_pose(arm)
    set_hips_world(arm, fwd=0.02, up=-0.055)
    set_rot_deg(arm, "hips", (30, 0, 0))
    set_rot_deg(arm, "body", (24, 0, 0))
    set_squash(arm, "body", 0.88)
    set_rot_deg(arm, "hat", (-12, 0, 0))
    set_leg(arm, "L", -28, 40, toe_down_deg=26, splay_deg=6)
    set_leg(arm, "R", -28, 40, toe_down_deg=26, splay_deg=6)
    pose_arm(arm, "L", (0.50, -0.78, -0.24), (0.20, -0.82, -0.34), 1.12, 1.10, 1.25)
    pose_arm(arm, "R", (-0.50, -0.78, -0.24), (-0.20, -0.82, -0.34), 1.12, 1.10, 1.25)
    set_lids(arm, 9.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F3, F5, F7: Compact tucked 360-deg ball roll (90 -> 180 -> 270 deg forward pitch on hips!)
    for f, pitch, up_z in [(3, 105, 0.28), (5, 195, 0.42), (7, 290, 0.22)]:
        reset_pose(arm)
        set_hips_world(arm, fwd=0.04, up=up_z)
        set_rot_deg(arm, "hips", (pitch, 0, 0))
        set_rot_deg(arm, "body", (12, 0, 0))
        set_squash(arm, "body", 0.92)
        set_rot_deg(arm, "hat", (-6, 0, 0))
        set_leg(arm, "L", 52, 84, splay_deg=8)
        set_leg(arm, "R", 52, 84, splay_deg=8)
        set_rot_deg(arm, "upper_arm.L", (35, 0, -25))
        set_rot_deg(arm, "lower_arm.L", (65, 0, 0))
        set_rot_deg(arm, "upper_arm.R", (35, 0, 25))
        set_rot_deg(arm, "lower_arm.R", (65, 0, 0))
        set_lids(arm, 14.0)
        key_all(arm, f)

    # F8: Crisp squash landing
    reset_pose(arm)
    set_hips_world(arm, fwd=0.02, up=-0.052)
    set_rot_deg(arm, "hips", (360, 0, 0))
    set_rot_deg(arm, "body", (16, 0, 0))
    set_squash(arm, "body", 0.87)
    set_rot_deg(arm, "hat", (10, 0, 0))
    set_leg(arm, "L", 26, 38, splay_deg=12)
    set_leg(arm, "R", -20, 34, splay_deg=12)
    apply_boxing_guard(arm, tight=True)
    set_lids(arm, 8.0)
    key_all(arm, 8, handle_type="SNAP_IN")

    # F10: Spring up to guard
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "hips", (360, 0, 0))
    set_rot_deg(arm, "body", (5, -5, 0))
    set_rot_deg(arm, "hat", (-4, 0, 0))
    set_leg(arm, "L", 10, 12, splay_deg=6)
    set_leg(arm, "R", -10, 12, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 3.0)
    key_all(arm, end)


# ============================================================================
# 4. DAMAGE, STAGGER, EXHAUSTED, DEATH, VICTORY
# ============================================================================

def anim_hit_react(arm, end):
    """9f (0.30s) Snappy cartoon hit flinch with wide eyes & hat pop."""
    reset_pose(arm)
    set_hips_world(arm, up=-0.015)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 2.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F2-F4: Whipped backward!
    for f, pitch, fwd_l, hat_p in [(2, -26, -0.095, -24), (4, -22, -0.080, -18)]:
        reset_pose(arm)
        set_hips_world(arm, left=0.014, fwd=fwd_l, up=-0.032)
        set_rot_deg(arm, "hips", (pitch * 0.4, 10, 6))
        set_rot_deg(arm, "body", (pitch * 0.7, 14, 8))
        set_squash(arm, "body", 0.88 if f == 2 else 0.92)
        set_rot_deg(arm, "hat", (hat_p, -14, -10))
        set_leg(arm, "L",  24, 24, toe_down_deg=-14, splay_deg=10)
        set_leg(arm, "R", -20, 32, splay_deg=10)
        pose_arm(arm, "L", (0.86, -0.34, 0.42), (0.80, -0.22, 0.56), 1.15, 1.15, 1.30)
        pose_arm(arm, "R", (-0.86, -0.34, 0.36), (-0.80, -0.22, 0.52), 1.15, 1.15, 1.30)
        set_lids(arm, 0.0)  # wide shocked eyes!
        key_all(arm, f, handle_type="SNAP_IN" if f == 2 else "AUTO_CLAMPED")

    # F7-F9: Recover to guard
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (6, -4, 0))
    set_rot_deg(arm, "hat", (-3, 2, 0))
    set_leg(arm, "L", 10, 14, splay_deg=6)
    set_leg(arm, "R", -10, 14, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 4.0)
    key_all(arm, end)


def anim_stagger(arm, end):
    """20f (0.667s) Woozy dizzy figure-8 sway."""
    poses = [
        (1,   0.040, -0.020, -10,  14,  18, -12, -16, 0.94),
        (6,   0.000, -0.036,  12,   0,   0,  14,   0, 0.90),
        (11, -0.040, -0.020, -10, -14, -18, -12,  16, 0.94),
        (16,  0.000, -0.010, -14,   0,   0, -16,   0, 0.98),
        (21,  0.040, -0.020, -10,  14,  18, -12, -16, 0.94),
    ]
    for f, lx, up_z, bp, by, br, hp, hr, sq in poses:
        reset_pose(arm)
        set_hips_world(arm, left=lx, fwd=-0.02, up=up_z)
        set_rot_deg(arm, "hips", (bp * 0.3, by * 0.4, br * 0.4))
        set_rot_deg(arm, "body", (bp * 0.7, by * 0.6, br * 0.6))
        set_squash(arm, "body", sq)
        set_rot_deg(arm, "hat", (hp, -by * 0.6, hr))
        set_leg(arm, "L", 16, 26, splay_deg=14)
        set_leg(arm, "R", -14, 26, splay_deg=14)
        pose_arm(arm, "L", (0.82, -0.20, -0.40 + br * 0.01), (0.68, -0.34, -0.56), 1.06, 1.06, 1.18)
        pose_arm(arm, "R", (-0.82, -0.20, -0.40 - br * 0.01), (-0.68, -0.34, -0.56), 1.06, 1.06, 1.18)
        set_lids(arm, 0.0, 6.0)  # asymmetric woozy eyes
        key_all(arm, f)


def anim_exhausted(arm, end):
    """30f (1.00s) Heavy panting slump with drooping hat and tired lids."""
    for f, up_z, bp, sq, lid in [
        (1,  -0.056, 22, 0.89, 10.0),
        (10, -0.042, 16, 0.96,  8.0),  # deep inhale up
        (16, -0.062, 25, 0.87, 13.0),  # heavy exhale slump
        (24, -0.046, 18, 0.94,  9.0),
        (31, -0.056, 22, 0.89, 10.0),
    ]:
        reset_pose(arm)
        set_hips_world(arm, fwd=0.015, up=up_z)
        set_rot_deg(arm, "body", (bp, 0, 0))
        set_squash(arm, "body", sq)
        set_rot_deg(arm, "hat", (10 + (bp - 20) * 0.6, 0, 0))
        set_leg(arm, "L", 14, 34, splay_deg=12)
        set_leg(arm, "R", -14, 34, splay_deg=12)
        pose_arm(arm, "L", (0.58, -0.34, -0.74), (0.34, -0.30, -0.88), 1.06, 1.06, 1.16)
        pose_arm(arm, "R", (-0.58, -0.34, -0.74), (-0.34, -0.30, -0.88), 1.06, 1.06, 1.16)
        set_lids(arm, lid)
        key_all(arm, f)


def anim_death(arm, end):
    """20f (0.667s) Dramatic cartoon KO knock-up, splat squash, and settle."""
    # F1: Initial impact
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.04, up=0.01)
    set_rot_deg(arm, "hips", (-22, 0, 0))
    set_squash(arm, "body", 1.08)
    set_lids(arm, 0.0)
    key_all(arm, 1, handle_type="SNAP_OUT")

    # F5: Airborne knock-back apex
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.16, up=0.11)
    set_rot_deg(arm, "hips", (-58, 12, 8))
    set_rot_deg(arm, "body", (-16, 0, 0))
    set_squash(arm, "body", 1.06)
    set_rot_deg(arm, "hat", (-24, -14, -10))
    set_leg(arm, "L", 44, 36, splay_deg=18)
    set_leg(arm, "R", 26, 48, splay_deg=18)
    pose_arm(arm, "L", (0.86, -0.20, 0.50), (0.80, -0.10, 0.58), 1.14, 1.14, 1.22)
    pose_arm(arm, "R", (-0.86, -0.20, 0.50), (-0.80, -0.10, 0.58), 1.14, 1.14, 1.22)
    set_lids(arm, 0.0)
    key_all(arm, 5)

    # F11: SPLAT on back with big cartoon squash!
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.30, up=-0.13)
    set_rot_deg(arm, "hips", (-92, 10, 6))
    set_rot_deg(arm, "body", (4, 0, 0))
    set_squash(arm, "body", 0.80)
    set_rot_deg(arm, "hat", (18, -18, 14))
    set_leg(arm, "L", 28, 14, splay_deg=24)
    set_leg(arm, "R", 20, 18, splay_deg=24)
    pose_arm(arm, "L", (0.94, 0.24, -0.10), (0.90, 0.30, -0.12), 1.12, 1.12, 1.18)
    pose_arm(arm, "R", (-0.94, 0.24, -0.10), (-0.90, 0.30, -0.12), 1.12, 1.12, 1.18)
    set_lids(arm, 18.0)
    key_all(arm, 11, handle_type="SNAP_IN")

    # F14: Little rebound bounce
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.31, up=-0.10)
    set_rot_deg(arm, "hips", (-88, 10, 6))
    set_squash(arm, "body", 1.03)
    set_rot_deg(arm, "hat", (12, -16, 12))
    set_leg(arm, "L", 24, 16, splay_deg=22)
    set_leg(arm, "R", 18, 18, splay_deg=22)
    pose_arm(arm, "L", (0.92, 0.26, -0.05), (0.88, 0.32, -0.08), 1.10, 1.10, 1.16)
    pose_arm(arm, "R", (-0.92, 0.26, -0.05), (-0.88, 0.32, -0.08), 1.10, 1.10, 1.16)
    set_lids(arm, 18.0)
    key_all(arm, 14)

    # F20: Flat KO rest
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.32, up=-0.13)
    set_rot_deg(arm, "hips", (-92, 10, 6))
    set_squash(arm, "body", 0.94)
    set_rot_deg(arm, "hat", (20, -18, 14))
    set_leg(arm, "L", 22, 10, splay_deg=24)
    set_leg(arm, "R", 16, 12, splay_deg=24)
    pose_arm(arm, "L", (0.94, 0.28, -0.12), (0.90, 0.34, -0.14), 1.10, 1.10, 1.16)
    pose_arm(arm, "R", (-0.94, 0.28, -0.12), (-0.90, 0.34, -0.14), 1.10, 1.10, 1.16)
    set_lids(arm, 18.0)
    key_all(arm, end)


def anim_victory(arm, end):
    """28f (0.933s) Joyful cartoon victory hop & double fist pump!"""
    # F1-F3: Anticipation crouch
    reset_pose(arm)
    set_hips_world(arm, up=-0.015)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 2.0)
    key_all(arm, 1)

    reset_pose(arm)
    set_hips_world(arm, up=-0.068)
    set_rot_deg(arm, "body", (14, 0, 0))
    set_squash(arm, "body", 0.85)
    set_rot_deg(arm, "hat", (8, 0, 0))
    set_leg(arm, "L", 26, 44, splay_deg=10)
    set_leg(arm, "R", 26, 44, splay_deg=10)
    pose_arm(arm, "L", (0.64, -0.40, -0.52), (0.34, -0.60, -0.40), 1.06, 1.06, 1.32)
    pose_arm(arm, "R", (-0.64, -0.40, -0.52), (-0.34, -0.60, -0.40), 1.06, 1.06, 1.32)
    set_lids(arm, 4.0)
    key_all(arm, 4, handle_type="SNAP_OUT")

    # F8-F11: Joyful airborne V-pump apex!
    for f, up_z, sq, hat_p in [(8, 0.165, 1.14, -18), (11, 0.155, 1.08, -12)]:
        reset_pose(arm)
        set_hips_world(arm, up=up_z)
        set_rot_deg(arm, "body", (-10, 0, 0))
        set_squash(arm, "body", sq)
        set_rot_deg(arm, "hat", (hat_p, 0, 0))
        set_leg(arm, "L", -20, 48, toe_down_deg=32, splay_deg=14)
        set_leg(arm, "R", -20, 48, toe_down_deg=32, splay_deg=14)
        pose_arm(arm, "L", (0.52, -0.22, 0.86), (0.36, -0.18, 0.94), 1.24, 1.24, 1.62)
        pose_arm(arm, "R", (-0.52, -0.22, 0.86), (-0.36, -0.18, 0.94), 1.24, 1.24, 1.62)
        set_lids(arm, 0.0)
        key_all(arm, f)

    # F14: Bouncy squash landing
    reset_pose(arm)
    set_hips_world(arm, up=-0.060)
    set_rot_deg(arm, "body", (10, 0, 0))
    set_squash(arm, "body", 0.86)
    set_rot_deg(arm, "hat", (12, 0, 0))
    set_leg(arm, "L", 22, 40, splay_deg=12)
    set_leg(arm, "R", -16, 36, splay_deg=12)
    pose_arm(arm, "L", (0.64, -0.44, 0.44), (0.28, -0.50, 0.78), 1.10, 1.10, 1.44)
    pose_arm(arm, "R", (-0.64, -0.44, 0.44), (-0.28, -0.50, 0.78), 1.10, 1.10, 1.44)
    set_lids(arm, 2.0)
    key_all(arm, 14, handle_type="SNAP_IN")

    # F19: Second proud fist pump
    reset_pose(arm)
    set_hips_world(arm, up=0.022)
    set_rot_deg(arm, "body", (-6, 10, 4))
    set_squash(arm, "body", 1.06)
    set_rot_deg(arm, "hat", (-10, -8, -4))
    set_leg(arm, "L", 10, 10, splay_deg=8)
    set_leg(arm, "R", -10, 10, splay_deg=8)
    pose_arm(arm, "L", (0.58, -0.32, 0.76), (0.30, -0.26, 0.92), 1.18, 1.18, 1.54)
    pose_arm(arm, "R", (-0.58, -0.32, 0.76), (-0.30, -0.26, 0.92), 1.18, 1.18, 1.54)
    set_lids(arm, 0.0)
    key_all(arm, 19)

    # F28: Confident guard settle
    reset_pose(arm)
    set_hips_world(arm, up=-0.012)
    set_rot_deg(arm, "body", (5, -5, 0))
    set_rot_deg(arm, "hat", (-4, 2, 0))
    set_leg(arm, "L", 10, 12, splay_deg=6)
    set_leg(arm, "R", -10, 12, splay_deg=6)
    apply_boxing_guard(arm, tight=False)
    set_lids(arm, 2.0)
    key_all(arm, end)


# ============================================================================
# MAIN BUILD & EXPORT
# ============================================================================

def main():
    bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0

    arm = bpy.data.objects["Goopy_Rig"]
    if arm.animation_data is None:
        arm.animation_data_create()

    # Clear existing NLA tracks & actions
    for tr in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(tr)
    arm.animation_data.action = None
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    clips = [
        ("Idle",             48, anim_idle,             True),
        ("Walk",             16, anim_walk,             True),
        ("Run",              12, anim_run,              True),
        ("Strafe_L",         12, lambda a, e: anim_strafe(a, e, "L"), True),
        ("Strafe_R",         12, lambda a, e: anim_strafe(a, e, "R"), True),
        ("Strafe_Back",      12, lambda a, e: anim_strafe(a, e, "B"), True),
        ("Jab",              10, anim_jab,              False),
        ("Cross",            11, anim_cross,            False),
        ("Hook",             14, anim_hook,             False),
        ("Heavy_Charge",     12, anim_heavy_charge,     True),
        ("Heavy_Release",    13, anim_heavy_release,    False),
        ("Counter_Finisher", 13, anim_counter_finisher, False),
        ("Block_Start",       5, anim_block_start,      False),
        ("Block_Hold",       24, anim_block_hold,       True),
        ("Block_Hit",         8, anim_block_hit,        False),
        ("Parry",            10, anim_parry,            False),
        ("Perfect_Parry",    13, anim_perfect_parry,    False),
        ("Dodge_Roll",       10, anim_dodge_roll,       False),
        ("Hit_React",         9, anim_hit_react,        False),
        ("Stagger",          20, anim_stagger,          True),
        ("Exhausted",        30, anim_exhausted,        True),
        ("Death",            20, anim_death,            False),
        ("Victory",          28, anim_victory,          False),
    ]

    import sys
    sys.path.insert(0, os.path.join(REPO_DIR, "art", "animations"))
    import goopy_cinematic_clips as cin_clips
    cin_helpers = {
        "reset_pose": reset_pose,
        "set_hips_world": set_hips_world,
        "set_rot_deg": set_rot_deg,
        "set_squash": set_squash,
        "set_leg": set_leg,
        "pose_arm": pose_arm,
        "apply_boxing_guard": apply_boxing_guard,
        "set_lids": set_lids,
        "key_all": key_all,
    }
    for cname, cend, cfn in cin_clips.CINEMATIC_CLIPS:
        clips.append((cname, cend, lambda a, e, _fn=cfn: _fn(a, e, cin_helpers), False))

    for name, frame_end, fn, cyclic in clips:
        make_action(arm, name, frame_end, fn, cyclic=cyclic)

    reset_pose(arm)

    # Save animated blend for preview rendering
    anim_blend = os.path.join(REPO_DIR, "art", "animations", "goopy_animated.blend")
    bpy.ops.wm.save_as_mainfile(filepath=anim_blend)

    # Select armature + meshes for clean glTF export (no camera/lights)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.data.objects:
        if obj.type in ("ARMATURE", "MESH"):
            obj.select_set(True)
    bpy.context.view_layer.objects.active = arm

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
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
    print(f"SUCCESS: Exported {len(clips)} rebuilt animations to {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")


if __name__ == "__main__":
    main()
