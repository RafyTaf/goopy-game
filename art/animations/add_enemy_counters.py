"""
Add paired victim reaction clips (Countered_A, Countered_B, Executed_A, Executed_B)
to Brute Goop (enemy.glb), Titan Goop (enemy_heavy.glb), and Zip Goop (enemy_trickster.glb).
- Preserves all existing NLA tracks untouched
- Strips Studio_Floor and any camera/light/studio helpers before GLB export
- Contact frames match Goopy's clips 1:1 at 30 FPS
"""

import math
import os
import bpy
from mathutils import Euler, Quaternion, Vector

REPO_DIR = "/workspace/goopy-game"
FPS = 30

_KEY_MODES = {}


def reset_pose(arm):
    for b in arm.pose.bones:
        b.location = Vector((0.0, 0.0, 0.0))
        b.rotation_mode = "QUATERNION"
        b.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        b.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
        b.scale = Vector((1.0, 1.0, 1.0))
    bpy.context.view_layer.update()


def set_hips_world(arm, left=0.0, fwd=0.0, up=0.0):
    arm.pose.bones["hips"].location = Vector((left, up, fwd))


def set_rot_deg(arm, name, deg_xyz):
    if name not in arm.pose.bones:
        return
    b = arm.pose.bones[name]
    b.rotation_mode = "QUATERNION"
    b.rotation_quaternion = Euler([math.radians(a) for a in deg_xyz], "XYZ").to_quaternion()


def set_squash(arm, name, stretch_z):
    if name not in arm.pose.bones:
        return
    inv = 1.0 / math.sqrt(max(0.25, stretch_z))
    arm.pose.bones[name].scale = Vector((inv, stretch_z, inv))


def key_all(arm, frame, mode="AUTO_CLAMPED"):
    for b in arm.pose.bones:
        b.rotation_mode = "QUATERNION"
        for dp in ("location", "rotation_quaternion", "scale"):
            b.keyframe_insert(data_path=dp, frame=frame)
    _KEY_MODES[frame] = mode


def fix_quat_continuity(act):
    bone_q = {}
    for fc in act.fcurves:
        if fc.data_path.endswith("rotation_quaternion"):
            bone_q.setdefault(fc.data_path, {})[fc.array_index] = fc
    for comps in bone_q.values():
        if len(comps) != 4:
            continue
        n = len(comps[0].keyframe_points)
        if n < 2:
            continue
        prev = Quaternion([comps[c].keyframe_points[0].co.y for c in range(4)])
        for i in range(1, n):
            cur = Quaternion([comps[c].keyframe_points[i].co.y for c in range(4)])
            if prev.dot(cur) < 0.0:
                for c in range(4):
                    comps[c].keyframe_points[i].co.y = -comps[c].keyframe_points[i].co.y
                cur = -cur
            prev = cur


def pose_hit_jolt(arm, back=0.08, up=0.0, left=0.0, pitch=-22, yaw=18, roll=10, sq=0.88, arms_up=45):
    reset_pose(arm)
    set_hips_world(arm, left=left, fwd=-back, up=up)
    set_rot_deg(arm, "hips", (pitch * 0.45, yaw * 0.45, roll * 0.45))
    set_rot_deg(arm, "body", (pitch * 0.65, yaw * 0.55, roll * 0.55))
    set_squash(arm, "body", sq)
    set_rot_deg(arm, "hat", (pitch * 0.5, -yaw * 0.4, -roll * 0.5))
    set_rot_deg(arm, "upper_arm.L", (-arms_up, 0, -24))
    set_rot_deg(arm, "upper_arm.R", (-arms_up, 0, 24))
    set_rot_deg(arm, "thigh.L", (-18, 0, -10))
    set_rot_deg(arm, "thigh.R", (18, 0, 10))


def pose_stagger_base(arm):
    reset_pose(arm)
    set_hips_world(arm, up=-0.025)
    set_rot_deg(arm, "body", (-10, 8, 6))
    set_squash(arm, "body", 0.95)
    set_rot_deg(arm, "upper_arm.L", (-20, 0, -18))
    set_rot_deg(arm, "upper_arm.R", (-20, 0, 18))


def pose_space_launch(arm, f_progress):
    """Tumbling backward/upward launch pose for Space Launch Execution KO."""
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.18 - 0.55 * f_progress, up=0.14 + 0.55 * f_progress)
    set_rot_deg(arm, "hips", (-38 - 110 * f_progress, 24 * f_progress, 18 * f_progress))
    set_rot_deg(arm, "body", (-16, 0, 0))
    set_squash(arm, "body", 1.12)
    set_rot_deg(arm, "hat", (-24, -18, 12))
    set_rot_deg(arm, "upper_arm.L", (-80, 0, -35))
    set_rot_deg(arm, "upper_arm.R", (-80, 0, 35))
    set_rot_deg(arm, "thigh.L", (-36, 0, -18))
    set_rot_deg(arm, "thigh.R", (-20, 0, 18))


def pose_pancake_flatten(arm, bounce=0.0):
    """Hilarious cartoon pancake flatten KO!"""
    reset_pose(arm)
    set_hips_world(arm, fwd=-0.08, up=-0.14 + bounce * 0.05)
    set_rot_deg(arm, "hips", (6, 0, 0))
    set_squash(arm, "body", 0.36 + bounce * 0.12)
    set_rot_deg(arm, "hat", (14, -12, 10))
    set_rot_deg(arm, "upper_arm.L", (0, 0, -72))
    set_rot_deg(arm, "upper_arm.R", (0, 0, 72))
    set_rot_deg(arm, "thigh.L", (24, 0, -40))
    set_rot_deg(arm, "thigh.R", (24, 0, 40))


def make_enemy_action(arm, name, frame_end, build_fn):
    global _KEY_MODES
    _KEY_MODES = {}
    # Remove old track with same name if re-running
    for tr in list(arm.animation_data.nla_tracks):
        if tr.name == name:
            arm.animation_data.nla_tracks.remove(tr)
    if name in bpy.data.actions:
        bpy.data.actions.remove(bpy.data.actions[name])

    act = bpy.data.actions.new(name=name)
    act.use_fake_user = True
    arm.animation_data.action = act
    reset_pose(arm)
    build_fn(arm, frame_end)
    fix_quat_continuity(act)

    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            f = int(round(kp.co.x))
            m = _KEY_MODES.get(f, "AUTO_CLAMPED")
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "VECTOR" if m == "SNAP_IN" else "AUTO_CLAMPED"
            kp.handle_right_type = "VECTOR" if m == "SNAP_OUT" else "AUTO_CLAMPED"
        fc.update()

    tr = arm.animation_data.nla_tracks.new()
    tr.name = name
    strip = tr.strips.new(name, 1, act)
    strip.action_frame_start = 1
    strip.action_frame_end = frame_end
    strip.frame_start = 1
    strip.frame_end = frame_end
    tr.mute = False
    arm.animation_data.action = None


def build_brute_clips(arm):
    # Countered_A (34f): F5 jab, F13 hook, F23 rising uppercut
    def c_a(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.08, pitch=-18, yaw=-20, sq=0.90); key_all(a, 5, "SNAP_IN")
        pose_hit_jolt(a, back=0.06, pitch=-12, yaw=-14, sq=0.94); key_all(a, 9)
        pose_hit_jolt(a, back=0.14, left=-0.04, pitch=-26, yaw=32, roll=-14, sq=0.86); key_all(a, 13, "SNAP_IN")
        pose_hit_jolt(a, back=0.10, pitch=-14, yaw=20, sq=0.94); key_all(a, 19)
        pose_hit_jolt(a, back=0.26, up=0.16, pitch=-42, yaw=-28, roll=16, sq=1.10, arms_up=75); key_all(a, 23, "SNAP_IN")
        pose_hit_jolt(a, back=0.30, up=0.04, pitch=-28, yaw=-18, sq=0.88, arms_up=55); key_all(a, 28)
        pose_stagger_base(a); set_hips_world(a, fwd=-0.16, up=-0.02); key_all(a, end)

    # Countered_B (34f): F5 jab, F10 cross, F16 spin-backfist, F24 haymaker
    def c_b(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.06, pitch=-16, yaw=-18, sq=0.91); key_all(a, 5, "SNAP_IN")
        pose_hit_jolt(a, back=0.11, pitch=-22, yaw=22, sq=0.88); key_all(a, 10, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, pitch=-26, yaw=-32, roll=14, sq=0.86); key_all(a, 16, "SNAP_IN")
        pose_hit_jolt(a, back=0.14, pitch=-16, yaw=-18, sq=0.93); key_all(a, 20)
        pose_hit_jolt(a, back=0.32, up=0.10, pitch=-38, yaw=36, roll=-18, sq=0.84, arms_up=75); key_all(a, 24, "SNAP_IN")
        pose_hit_jolt(a, back=0.30, up=-0.02, pitch=-24, yaw=22, sq=0.90); key_all(a, 29)
        pose_stagger_base(a); set_hips_world(a, fwd=-0.18, up=-0.02); key_all(a, end)

    # Executed_A (50f): F5, F10, F15, F21 flurry -> F34 SPACE LAUNCH!
    def e_a(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.06, yaw=-18); key_all(a, 5, "SNAP_IN")
        pose_hit_jolt(a, back=0.10, yaw=22); key_all(a, 10, "SNAP_IN")
        pose_hit_jolt(a, back=0.14, yaw=-26); key_all(a, 15, "SNAP_IN")
        pose_hit_jolt(a, back=0.18, pitch=18, yaw=18, sq=0.86); key_all(a, 21, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, pitch=20, yaw=8, sq=0.90); key_all(a, 31)
        pose_space_launch(a, 0.12); key_all(a, 34, "SNAP_IN")
        pose_space_launch(a, 0.65); key_all(a, 42)
        pose_space_launch(a, 1.00); key_all(a, end)

    # Executed_B (50f): F5, F12, F19 stagger -> F33 PANCAKE FLATTEN!
    def e_b(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.06, yaw=-18); key_all(a, 5, "SNAP_IN")
        pose_hit_jolt(a, back=0.12, yaw=28); key_all(a, 12, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, pitch=22, yaw=-18, sq=0.86); key_all(a, 19, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, pitch=24, yaw=0, sq=0.90); key_all(a, 31)
        pose_pancake_flatten(a, bounce=0.0); key_all(a, 33, "SNAP_IN")
        pose_pancake_flatten(a, bounce=0.4); key_all(a, 39)
        pose_pancake_flatten(a, bounce=0.0); key_all(a, end)

    make_enemy_action(arm, "Countered_A", 34, c_a)
    make_enemy_action(arm, "Countered_B", 34, c_b)
    make_enemy_action(arm, "Executed_A",  50, e_a)
    make_enemy_action(arm, "Executed_B",  50, e_b)


def build_titan_clips(arm):
    # Heavyweight reactions: deeper recoil, helmet-jolts on high hits, dramatic kneel on execution!
    def c_a(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.06, pitch=24, yaw=-12, sq=0.88); key_all(a, 6, "SNAP_IN")
        pose_hit_jolt(a, back=0.08, pitch=18, yaw=-6, sq=0.92); key_all(a, 12)
        pose_hit_jolt(a, back=0.14, up=-0.04, pitch=-24, yaw=26, roll=-12, sq=0.84); key_all(a, 16, "SNAP_IN")
        pose_hit_jolt(a, back=0.12, pitch=-14, yaw=16, sq=0.92); key_all(a, 21)
        pose_hit_jolt(a, back=0.26, pitch=-32, yaw=-24, roll=14, sq=0.86, arms_up=65); key_all(a, 25, "SNAP_IN")
        pose_stagger_base(a); set_hips_world(a, fwd=-0.16, up=-0.03); key_all(a, end)

    def c_b(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.07, pitch=20, yaw=14, sq=0.90); key_all(a, 6, "SNAP_IN")
        pose_hit_jolt(a, back=0.14, up=0.06, pitch=-30, yaw=-20, sq=1.06, arms_up=60); key_all(a, 15, "SNAP_IN")
        pose_hit_jolt(a, back=0.12, pitch=-14, yaw=-10, sq=0.94); key_all(a, 21)
        pose_hit_jolt(a, back=0.28, pitch=-28, yaw=32, roll=-14, sq=0.85, arms_up=70); key_all(a, 25, "SNAP_IN")
        pose_stagger_base(a); set_hips_world(a, fwd=-0.16, up=-0.03); key_all(a, end)

    def e_a(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.06, up=-0.08, pitch=26, yaw=-12, sq=0.86); key_all(a, 6, "SNAP_IN")
        pose_hit_jolt(a, back=0.10, up=-0.10, pitch=-18, yaw=22, sq=0.85); key_all(a, 14, "SNAP_IN")
        pose_hit_jolt(a, back=0.12, up=-0.10, pitch=-22, yaw=-24, sq=0.84); key_all(a, 20, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, up=-0.12, pitch=22, yaw=16, sq=0.82); key_all(a, 26, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, up=-0.12, pitch=24, yaw=0, sq=0.86); key_all(a, 35)
        pose_space_launch(a, 0.14); key_all(a, 38, "SNAP_IN")
        pose_space_launch(a, 0.65); key_all(a, 46)
        pose_space_launch(a, 1.00); key_all(a, end)

    def e_b(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.06, up=-0.06, pitch=24, yaw=-12); key_all(a, 6, "SNAP_IN")
        pose_hit_jolt(a, back=0.12, up=0.04, pitch=-28, yaw=22); key_all(a, 14, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, up=-0.08, pitch=24, yaw=-20); key_all(a, 22, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, up=-0.10, pitch=26, yaw=0); key_all(a, 35)
        pose_pancake_flatten(a, bounce=0.0); key_all(a, 38, "SNAP_IN")
        pose_pancake_flatten(a, bounce=0.35); key_all(a, 44)
        pose_pancake_flatten(a, bounce=0.0); key_all(a, end)

    make_enemy_action(arm, "Countered_A", 36, c_a)
    make_enemy_action(arm, "Countered_B", 36, c_b)
    make_enemy_action(arm, "Executed_A",  54, e_a)
    make_enemy_action(arm, "Executed_B",  54, e_b)


def build_zip_clips(arm):
    # Lightweight reactions: airborne pop-up juggle & rapid dizzy 360 spins!
    def c_a(a, end):
        pose_stagger_base(a); key_all(a, 1)
        # F5: Popped up into mid-air!
        pose_hit_jolt(a, back=0.08, up=0.32, pitch=-36, yaw=24, sq=1.10, arms_up=80); key_all(a, 5, "SNAP_IN")
        # F11 & F16: Mid-air juggle hits!
        pose_hit_jolt(a, back=0.12, up=0.40, pitch=-24, yaw=-40, roll=22, sq=0.90, arms_up=85); key_all(a, 11, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, up=0.44, pitch=-32, yaw=45, roll=-24, sq=0.90, arms_up=85); key_all(a, 16, "SNAP_IN")
        # F23: Spiked away!
        pose_hit_jolt(a, back=0.34, up=0.12, pitch=-48, yaw=-50, roll=28, sq=0.84, arms_up=85); key_all(a, 23, "SNAP_IN")
        pose_stagger_base(a); set_hips_world(a, fwd=-0.22, up=-0.02); key_all(a, end)

    def c_b(a, end):
        pose_stagger_base(a); key_all(a, 1)
        # Dizzy rapid spin-slaps!
        pose_hit_jolt(a, back=0.08, up=0.06, pitch=-18, yaw=95, roll=16, sq=0.90, arms_up=70); key_all(a, 5, "SNAP_IN")
        pose_hit_jolt(a, back=0.12, up=0.10, pitch=-22, yaw=200, roll=-18, sq=0.88, arms_up=75); key_all(a, 11, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, up=0.12, pitch=-24, yaw=300, roll=18, sq=0.88, arms_up=75); key_all(a, 17, "SNAP_IN")
        pose_hit_jolt(a, back=0.34, up=0.16, pitch=-42, yaw=410, roll=-24, sq=0.84, arms_up=85); key_all(a, 23, "SNAP_IN")
        pose_stagger_base(a); set_hips_world(a, fwd=-0.22, up=-0.02); set_rot_deg(arm, "hips", (0, 360, 0)); key_all(a, end)

    def e_a(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.08, up=0.34, pitch=-36, yaw=40, sq=1.10, arms_up=85); key_all(a, 5, "SNAP_IN")
        pose_hit_jolt(a, back=0.10, up=0.44, pitch=-26, yaw=150, roll=22, arms_up=85); key_all(a, 11, "SNAP_IN")
        pose_hit_jolt(a, back=0.12, up=0.48, pitch=-30, yaw=260, roll=-22, arms_up=85); key_all(a, 16, "SNAP_IN")
        pose_hit_jolt(a, back=0.14, up=0.44, pitch=-24, yaw=350, roll=18, arms_up=85); key_all(a, 21, "SNAP_IN")
        pose_hit_jolt(a, back=0.14, up=0.36, pitch=-18, yaw=360, roll=0, arms_up=80); key_all(a, 30)
        pose_space_launch(a, 0.16); key_all(a, 33, "SNAP_IN")
        pose_space_launch(a, 0.70); key_all(a, 41)
        pose_space_launch(a, 1.00); key_all(a, end)

    def e_b(a, end):
        pose_stagger_base(a); key_all(a, 1)
        pose_hit_jolt(a, back=0.08, up=0.08, yaw=110, roll=18, arms_up=75); key_all(a, 5, "SNAP_IN")
        pose_hit_jolt(a, back=0.12, up=0.14, yaw=220, roll=-18, arms_up=80); key_all(a, 11, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, up=0.28, yaw=350, roll=16, arms_up=85); key_all(a, 17, "SNAP_IN")
        pose_hit_jolt(a, back=0.16, up=0.12, yaw=360, roll=0, arms_up=75); key_all(a, 30)
        pose_pancake_flatten(a, bounce=0.0); key_all(a, 33, "SNAP_IN")
        pose_pancake_flatten(a, bounce=0.42); key_all(a, 39)
        pose_pancake_flatten(a, bounce=0.0); key_all(a, end)

    make_enemy_action(arm, "Countered_A", 32, c_a)
    make_enemy_action(arm, "Countered_B", 32, c_b)
    make_enemy_action(arm, "Executed_A",  48, e_a)
    make_enemy_action(arm, "Executed_B",  48, e_b)


def process_enemy(label, blend_path, arm_name, out_glb, build_fn):
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    bpy.context.scene.render.fps = FPS
    bpy.context.scene.render.fps_base = 1.0
    arm = bpy.data.objects[arm_name]
    if arm.animation_data is None:
        arm.animation_data_create()

    build_fn(arm)
    reset_pose(arm)

    # Select ONLY armature + character meshes (explicitly strip Studio_Floor, cameras, lights!)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.data.objects:
        if obj.type == "ARMATURE":
            obj.select_set(True)
        elif obj.type == "MESH":
            low = obj.name.lower()
            if "studio" in low or "floor" in low or "backdrop" in low or "ground" in low:
                continue
            obj.select_set(True)
    bpy.context.view_layer.objects.active = arm

    bpy.ops.export_scene.gltf(
        filepath=out_glb,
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
    print(f"SUCCESS {label}: {len(arm.animation_data.nla_tracks)} clips -> {out_glb} ({os.path.getsize(out_glb)} bytes)")


def main():
    process_enemy("BRUTE", os.path.join(REPO_DIR, "art/enemy/enemy.blend"), "Enemy_Rig", os.path.join(REPO_DIR, "public/models/enemy.glb"), build_brute_clips)
    process_enemy("TITAN", os.path.join(REPO_DIR, "art/enemies/heavy/enemy_heavy.blend"), "Heavy_Rig", os.path.join(REPO_DIR, "public/models/enemy_heavy.glb"), build_titan_clips)
    process_enemy("ZIP",   os.path.join(REPO_DIR, "art/enemies/trickster/enemy_trickster.blend"), "Trickster_Rig", os.path.join(REPO_DIR, "public/models/enemy_trickster.glb"), build_zip_clips)


if __name__ == "__main__":
    main()
