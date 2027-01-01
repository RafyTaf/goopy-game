"""
12 Choreographed Goopy Cinematic Perfect-Parry Counter & Execution Clips (30 FPS).
Imported by art/animations/animate_goopy.py.
Every contact frame is synced 1:1 with art/animations/add_enemy_counters.py.
"""

def _pose_guard(arm, h, tight=False):
    h["reset_pose"](arm)
    h["set_hips_world"](arm, up=-0.012)
    h["set_rot_deg"](arm, "body", (5, -5, 0))
    h["set_rot_deg"](arm, "hat", (-3, 2, 0))
    h["set_leg"](arm, "L", 12, 14, splay_deg=7)
    h["set_leg"](arm, "R", -12, 14, splay_deg=7)
    h["apply_boxing_guard"](arm, tight=tight)
    h["set_lids"](arm, 8.0)


def _pose_strike(arm, h, hand, fwd=0.14, up=0.0, pitch=12, yaw=28, z_aim=0.34, stretch=1.46, fist=1.88, hook=False):
    """Reusable crisp punch impact pose for flowing multi-hit sequences."""
    h["reset_pose"](arm)
    s = 1.0 if hand == "L" else -1.0
    other = "R" if hand == "L" else "L"
    signed_yaw = -yaw * s  # L punch twists right (-yaw); R punch twists left (+yaw)
    h["set_hips_world"](arm, left=-0.022 * s, fwd=fwd, up=up)
    h["set_rot_deg"](arm, "hips", (pitch * 0.45, signed_yaw * 0.45, -5 * s))
    h["set_rot_deg"](arm, "body", (pitch * 0.65, signed_yaw * 0.55, -6 * s))
    h["set_squash"](arm, "body", 1.09)
    h["set_rot_deg"](arm, "hat", (-9, -signed_yaw * 0.35, 6 * s))
    h["set_leg"](arm, "L", 36 if s > 0 else -34, 24 if s > 0 else 14, toe_down_deg=0 if s > 0 else 28, splay_deg=9)
    h["set_leg"](arm, "R", -36 if s > 0 else 36, 14 if s > 0 else 24, toe_down_deg=28 if s > 0 else 0, splay_deg=9)
    if hook:
        h["pose_arm"](arm, hand, (0.28 * s, -0.88, z_aim), (-0.72 * s, -0.60, z_aim), stretch, stretch * 0.96, fist)
    else:
        h["pose_arm"](arm, hand, (0.14 * s, -0.92, z_aim), (0.04 * s, -0.94, z_aim), stretch, stretch * 0.96, fist)
    h["pose_arm"](arm, other, (-0.76 * s, 0.24, 0.28), (0.18 * s, -0.64, 0.72), 1.06, 1.08, 1.30)
    h["set_lids"](arm, 10.0)


def _pose_coil(arm, h, hand, fwd=-0.03, up=-0.045, yaw=22):
    h["reset_pose"](arm)
    s = 1.0 if hand == "L" else -1.0
    other = "R" if hand == "L" else "L"
    signed_yaw = yaw * s
    h["set_hips_world"](arm, left=0.022 * s, fwd=fwd, up=up)
    h["set_rot_deg"](arm, "hips", (6, signed_yaw * 0.45, 5 * s))
    h["set_rot_deg"](arm, "body", (8, signed_yaw * 0.55, 6 * s))
    h["set_squash"](arm, "body", 0.89)
    h["set_rot_deg"](arm, "hat", (-4, -signed_yaw * 0.4, -5 * s))
    h["set_leg"](arm, "L", 22, 32, splay_deg=9)
    h["set_leg"](arm, "R", -22, 28, splay_deg=9)
    h["pose_arm"](arm, hand, (0.82 * s, 0.42, 0.26), (0.40 * s, -0.58, 0.56), 1.02, 1.06, 1.46)
    h["pose_arm"](arm, other, (-0.58 * s, -0.76, 0.34), (0.14 * s, -0.68, 0.72), 1.08, 1.10, 1.30)
    h["set_lids"](arm, 10.0)


def _pose_meteor_leap(arm, h, up=0.46, fwd=0.14):
    h["reset_pose"](arm)
    h["set_hips_world"](arm, fwd=fwd, up=up)
    h["set_rot_deg"](arm, "hips", (-12, 0, 0))
    h["set_rot_deg"](arm, "body", (-14, 0, 0))
    h["set_squash"](arm, "body", 1.14)
    h["set_rot_deg"](arm, "hat", (-10, 0, 0))
    h["set_leg"](arm, "L", 34, 62, toe_down_deg=24, splay_deg=12)
    h["set_leg"](arm, "R", 26, 56, toe_down_deg=24, splay_deg=12)
    h["pose_arm"](arm, "L", (0.42, -0.20, 0.92), (0.20, -0.26, 0.96), 1.24, 1.26, 1.72)
    h["pose_arm"](arm, "R", (-0.42, -0.20, 0.92), (-0.20, -0.26, 0.96), 1.24, 1.26, 1.72)
    h["set_lids"](arm, 11.0)


def _pose_meteor_slam(arm, h, fwd=0.22):
    h["reset_pose"](arm)
    h["set_hips_world"](arm, fwd=fwd, up=-0.052)
    h["set_rot_deg"](arm, "hips", (18, 0, 0))
    h["set_rot_deg"](arm, "body", (16, 0, 0))
    h["set_squash"](arm, "body", 0.84)
    h["set_rot_deg"](arm, "hat", (8, 0, 0))
    h["set_leg"](arm, "L", 34, 46, splay_deg=14)
    h["set_leg"](arm, "R", -32, 40, toe_down_deg=26, splay_deg=14)
    h["pose_arm"](arm, "L", (0.26, -0.82, -0.52), (0.14, -0.82, -0.58), 1.48, 1.48, 2.05)
    h["pose_arm"](arm, "R", (-0.26, -0.82, -0.52), (-0.14, -0.82, -0.58), 1.48, 1.48, 2.05)
    h["set_lids"](arm, 11.0)


# ============================================================================
# BRUTE / STANDARD COUNTER SEQUENCES (34f) & EXECUTIONS (50f)
# ============================================================================

def anim_counter_seq_a(arm, end, h):
    """34f (1.133s) 3-hit flowing counter: Body Jab (F5) -> Hook (F13) -> Rising Uppercut (F23)."""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "L", fwd=0.02, up=-0.04); h["key_all"](arm, 3, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.14, z_aim=0.26, yaw=24, fist=1.82); h["key_all"](arm, 5, handle_type="SNAP_IN")
    _pose_strike(arm, h, "L", fwd=0.15, z_aim=0.26, yaw=26, fist=1.80); h["key_all"](arm, 7)
    _pose_coil(arm, h, "R", fwd=0.04, up=-0.05, yaw=28); h["key_all"](arm, 11, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.17, z_aim=0.38, yaw=36, fist=1.96, hook=True); h["key_all"](arm, 13, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.16, z_aim=0.38, yaw=38, fist=1.90, hook=True); h["key_all"](arm, 15)
    _pose_coil(arm, h, "L", fwd=0.02, up=-0.062, yaw=26); h["key_all"](arm, 20, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.20, up=0.075, pitch=6, yaw=38, z_aim=0.62, stretch=1.56, fist=2.14); h["key_all"](arm, 23, handle_type="SNAP_IN")
    _pose_strike(arm, h, "L", fwd=0.21, up=0.085, pitch=5, yaw=40, z_aim=0.64, stretch=1.58, fist=2.14); h["key_all"](arm, 26)
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.04, up=-0.036); h["key_all"](arm, 30, handle_type="SNAP_IN")
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


def anim_counter_seq_b(arm, end, h):
    """34f (1.133s) 4-hit rapid combo: Jab (F5) -> Cross (F10) -> Spin-Backfist (F16) -> Haymaker (F24)."""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "L", fwd=0.01); h["key_all"](arm, 3, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.14, z_aim=0.34, yaw=22, fist=1.78); h["key_all"](arm, 5, handle_type="SNAP_IN")
    _pose_coil(arm, h, "R", fwd=0.04, up=-0.038); h["key_all"](arm, 8, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.16, z_aim=0.36, yaw=30, fist=1.88); h["key_all"](arm, 10, handle_type="SNAP_IN")
    # Spin-backfist (L)
    _pose_coil(arm, h, "L", fwd=0.06, up=-0.025, yaw=36); h["key_all"](arm, 14, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.17, z_aim=0.42, yaw=34, fist=1.96, hook=True); h["key_all"](arm, 16, handle_type="SNAP_IN")
    _pose_coil(arm, h, "R", fwd=-0.02, up=-0.060, yaw=30); h["key_all"](arm, 21, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.22, up=0.025, pitch=12, yaw=40, z_aim=0.40, stretch=1.58, fist=2.16); h["key_all"](arm, 24, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.21, up=0.018, pitch=12, yaw=42, z_aim=0.40, stretch=1.54, fist=2.08); h["key_all"](arm, 27)
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 31)
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


def anim_execution_a(arm, end, h):
    """50f (1.667s) 5-Hit Flurry -> Charged Home-Run Space Launch KO! Contacts: F5, F10, F15, F21, F34."""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "L", fwd=0.01); h["key_all"](arm, 3, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.14, z_aim=0.34, yaw=24, fist=1.80); h["key_all"](arm, 5, handle_type="SNAP_IN")
    _pose_coil(arm, h, "R", fwd=0.04); h["key_all"](arm, 8, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.16, z_aim=0.36, yaw=28, fist=1.86); h["key_all"](arm, 10, handle_type="SNAP_IN")
    _pose_coil(arm, h, "L", fwd=0.04); h["key_all"](arm, 13, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.17, z_aim=0.40, yaw=32, fist=1.94, hook=True); h["key_all"](arm, 15, handle_type="SNAP_IN")
    _pose_coil(arm, h, "R", fwd=0.05); h["key_all"](arm, 19, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.18, z_aim=0.32, yaw=32, fist=1.96); h["key_all"](arm, 21, handle_type="SNAP_IN")
    # Dramatic slow-mo mega coil (F26..F31)
    _pose_coil(arm, h, "R", fwd=-0.06, up=-0.072, yaw=36); h["key_all"](arm, 27)
    _pose_coil(arm, h, "R", fwd=-0.07, up=-0.078, yaw=40); h["key_all"](arm, 31, handle_type="SNAP_OUT")
    # F34: HOME-RUN LAUNCH UPPERCUT INTO SPACE!
    _pose_strike(arm, h, "R", fwd=0.25, up=0.120, pitch=4, yaw=46, z_aim=0.72, stretch=1.64, fist=2.30); h["key_all"](arm, 34, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.26, up=0.135, pitch=2, yaw=48, z_aim=0.74, stretch=1.66, fist=2.30); h["key_all"](arm, 38)
    _pose_strike(arm, h, "R", fwd=0.22, up=0.065, pitch=6, yaw=42, z_aim=0.66, stretch=1.50, fist=2.00); h["key_all"](arm, 42)
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.04, up=-0.040); h["key_all"](arm, 46, handle_type="SNAP_IN")
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


def anim_execution_b(arm, end, h):
    """50f (1.667s) 3-Hit Stagger -> High Leap Meteor Drop-Slam Flatten KO! Contacts: F5, F12, F19, F33."""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "L"); h["key_all"](arm, 3, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.14, z_aim=0.34, yaw=24, fist=1.82); h["key_all"](arm, 5, handle_type="SNAP_IN")
    _pose_coil(arm, h, "R"); h["key_all"](arm, 10, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.17, z_aim=0.38, yaw=32, fist=1.94, hook=True); h["key_all"](arm, 12, handle_type="SNAP_IN")
    _pose_coil(arm, h, "L", up=-0.055); h["key_all"](arm, 17, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.18, z_aim=0.26, yaw=30, fist=1.98); h["key_all"](arm, 19, handle_type="SNAP_IN")
    # Crouch spring -> HIGH LEAP OVERHEAD!
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.04, up=-0.070); h["set_squash"](arm, "body", 0.84); h["key_all"](arm, 24, handle_type="SNAP_OUT")
    _pose_meteor_leap(arm, h, up=0.48, fwd=0.16); h["key_all"](arm, 29)
    _pose_meteor_leap(arm, h, up=0.52, fwd=0.20); h["key_all"](arm, 31, handle_type="SNAP_OUT")
    # F33: METEOR DROP-SLAM FLATTEN!
    _pose_meteor_slam(arm, h, fwd=0.24); h["key_all"](arm, 33, handle_type="SNAP_IN")
    _pose_meteor_slam(arm, h, fwd=0.24); h["key_all"](arm, 39)
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.04, up=-0.024); h["key_all"](arm, 45)
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


# ============================================================================
# TITAN GOOP VARIANTS (HEAVIER — Goopy leaps/climbs up to Titan's tall helmet!)
# ============================================================================

def anim_counter_seq_titan_a(arm, end, h):
    """36f (1.20s) Low Gut-Check (F6) -> Leap up to Titan's Helmet Double-Punch (F16) -> Push-Off Kick (F25)."""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "L", up=-0.055); h["key_all"](arm, 4, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.16, up=-0.02, z_aim=0.20, yaw=26, fist=1.90); h["key_all"](arm, 6, handle_type="SNAP_IN")
    # Spring up high to Titan's head level (up=+0.42!)
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.06, up=-0.065); h["set_squash"](arm, "body", 0.85); h["key_all"](arm, 11, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.20, up=0.44, pitch=14, yaw=32, z_aim=0.46, stretch=1.50, fist=2.04, hook=True); h["key_all"](arm, 16, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.20, up=0.46, pitch=14, yaw=34, z_aim=0.46, stretch=1.48, fist=2.00, hook=True); h["key_all"](arm, 19)
    # Push-off air strike at F25
    _pose_strike(arm, h, "L", fwd=0.22, up=0.34, pitch=-8, yaw=36, z_aim=0.38, stretch=1.56, fist=2.12); h["key_all"](arm, 25, handle_type="SNAP_IN")
    _pose_strike(arm, h, "L", fwd=0.16, up=0.26, pitch=-12, yaw=30, z_aim=0.34, stretch=1.40, fist=1.90); h["key_all"](arm, 28)
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=-0.04, up=-0.052); h["set_squash"](arm, "body", 0.86); h["key_all"](arm, 32, handle_type="SNAP_IN")
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


def anim_counter_seq_titan_b(arm, end, h):
    """36f (1.20s) Step-In Shove (F6) -> High Vaulting Jaw Uppercut (F15) -> Driving Hook (F25)."""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "R", up=-0.05); h["key_all"](arm, 4, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.16, z_aim=0.28, yaw=28, fist=1.88); h["key_all"](arm, 6, handle_type="SNAP_IN")
    _pose_coil(arm, h, "L", fwd=0.04, up=-0.068); h["key_all"](arm, 11, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.20, up=0.36, pitch=4, yaw=34, z_aim=0.66, stretch=1.56, fist=2.08); h["key_all"](arm, 15, handle_type="SNAP_IN")
    _pose_strike(arm, h, "L", fwd=0.20, up=0.38, pitch=4, yaw=36, z_aim=0.66, stretch=1.52, fist=2.02); h["key_all"](arm, 18)
    _pose_coil(arm, h, "R", fwd=0.08, up=0.14, yaw=34); h["key_all"](arm, 22, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.22, up=0.12, pitch=12, yaw=40, z_aim=0.46, stretch=1.58, fist=2.16, hook=True); h["key_all"](arm, 25, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.20, up=0.06, pitch=12, yaw=40, z_aim=0.44, stretch=1.48, fist=2.00, hook=True); h["key_all"](arm, 28)
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.02, up=-0.045); h["key_all"](arm, 32, handle_type="SNAP_IN")
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


def anim_execution_titan_a(arm, end, h):
    """54f (1.80s) Climb-Up Helmet Pummel (F6, F14, F20, F26) -> Mega Uppercut Space Launch (F38)!"""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "L", up=-0.055); h["key_all"](arm, 4, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.16, z_aim=0.22, yaw=24, fist=1.88); h["key_all"](arm, 6, handle_type="SNAP_IN")
    # Leap high up to Titan's helmet & rain 3 rapid blows!
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.08, up=-0.068); h["set_squash"](arm, "body", 0.84); h["key_all"](arm, 10, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.20, up=0.44, z_aim=0.46, yaw=30, fist=1.96); h["key_all"](arm, 14, handle_type="SNAP_IN")
    _pose_strike(arm, h, "L", fwd=0.22, up=0.48, z_aim=0.48, yaw=32, fist=2.00, hook=True); h["key_all"](arm, 20, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.22, up=0.44, z_aim=0.44, yaw=34, fist=2.04); h["key_all"](arm, 26, handle_type="SNAP_IN")
    # Drop & coil deep for slow-mo launch!
    _pose_coil(arm, h, "R", fwd=-0.05, up=-0.075, yaw=38); h["key_all"](arm, 32)
    _pose_coil(arm, h, "R", fwd=-0.06, up=-0.080, yaw=42); h["key_all"](arm, 35, handle_type="SNAP_OUT")
    # F38: MEGA RISING UPPERCUT LAUNCH INTO SPACE!
    _pose_strike(arm, h, "R", fwd=0.26, up=0.24, pitch=2, yaw=48, z_aim=0.76, stretch=1.68, fist=2.36); h["key_all"](arm, 38, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.28, up=0.26, pitch=0, yaw=50, z_aim=0.78, stretch=1.68, fist=2.36); h["key_all"](arm, 43)
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.04, up=-0.050); h["key_all"](arm, 49, handle_type="SNAP_IN")
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


def anim_execution_titan_b(arm, end, h):
    """54f (1.80s) Knee-Buckle (F6) -> Chin (F14) -> Stagger (F22) -> High-Leap Meteor Slam Flatten (F38)!"""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "L"); h["key_all"](arm, 4, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.16, z_aim=0.20, yaw=26, fist=1.88); h["key_all"](arm, 6, handle_type="SNAP_IN")
    _pose_coil(arm, h, "R"); h["key_all"](arm, 11, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.18, up=0.16, z_aim=0.58, yaw=32, fist=2.00); h["key_all"](arm, 14, handle_type="SNAP_IN")
    _pose_coil(arm, h, "L"); h["key_all"](arm, 19, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.20, z_aim=0.38, yaw=34, fist=2.02, hook=True); h["key_all"](arm, 22, handle_type="SNAP_IN")
    # Giant leap high above Titan!
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.04, up=-0.074); h["set_squash"](arm, "body", 0.83); h["key_all"](arm, 27, handle_type="SNAP_OUT")
    _pose_meteor_leap(arm, h, up=0.72, fwd=0.18); h["key_all"](arm, 33)
    _pose_meteor_leap(arm, h, up=0.76, fwd=0.22); h["key_all"](arm, 35, handle_type="SNAP_OUT")
    # F38: METEOR SLAM!
    _pose_meteor_slam(arm, h, fwd=0.26); h["key_all"](arm, 38, handle_type="SNAP_IN")
    _pose_meteor_slam(arm, h, fwd=0.26); h["key_all"](arm, 44)
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.04, up=-0.026); h["key_all"](arm, 49)
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


# ============================================================================
# ZIP GOOP VARIANTS (LIGHTER — snappy mid-air juggle & dizzy spin!)
# ============================================================================

def anim_counter_seq_zip_a(arm, end, h):
    """32f (1.067s) Pop-Up Uppercut (F5) -> Air Jab (F11) -> Air Cross (F16) -> Spike Away (F23)."""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "R", up=-0.052); h["key_all"](arm, 3, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.15, up=0.04, z_aim=0.64, yaw=30, fist=1.92); h["key_all"](arm, 5, handle_type="SNAP_IN")
    _pose_coil(arm, h, "L", fwd=0.06, up=0.04); h["key_all"](arm, 9, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.16, up=0.14, z_aim=0.58, yaw=24, fist=1.84); h["key_all"](arm, 11, handle_type="SNAP_IN")
    _pose_coil(arm, h, "R", fwd=0.06, up=0.10); h["key_all"](arm, 14, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.17, up=0.18, z_aim=0.60, yaw=30, fist=1.92); h["key_all"](arm, 16, handle_type="SNAP_IN")
    _pose_coil(arm, h, "L", fwd=0.04, up=0.16, yaw=34); h["key_all"](arm, 20, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.21, up=0.10, pitch=14, yaw=38, z_aim=0.32, stretch=1.56, fist=2.12, hook=True); h["key_all"](arm, 23, handle_type="SNAP_IN")
    _pose_strike(arm, h, "L", fwd=0.20, up=0.04, pitch=14, yaw=38, z_aim=0.30, stretch=1.46, fist=1.96, hook=True); h["key_all"](arm, 26)
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


def anim_counter_seq_zip_b(arm, end, h):
    """32f (1.067s) Spin-Slap (F5) -> Whip Hook (F11) -> Cross (F17) -> Spinning Backfist (F23)."""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "L"); h["key_all"](arm, 3, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.14, z_aim=0.38, yaw=32, fist=1.86, hook=True); h["key_all"](arm, 5, handle_type="SNAP_IN")
    _pose_coil(arm, h, "R"); h["key_all"](arm, 9, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.16, z_aim=0.40, yaw=34, fist=1.92, hook=True); h["key_all"](arm, 11, handle_type="SNAP_IN")
    _pose_coil(arm, h, "L"); h["key_all"](arm, 15, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.17, z_aim=0.36, yaw=28, fist=1.90); h["key_all"](arm, 17, handle_type="SNAP_IN")
    _pose_coil(arm, h, "R", yaw=38); h["key_all"](arm, 20, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.21, up=0.04, z_aim=0.44, yaw=42, stretch=1.56, fist=2.14, hook=True); h["key_all"](arm, 23, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.20, up=0.02, z_aim=0.42, yaw=42, stretch=1.48, fist=2.00, hook=True); h["key_all"](arm, 26)
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


def anim_execution_zip_a(arm, end, h):
    """48f (1.60s) Sky-Pop Juggle (F5, F11, F16, F21) -> Golf-Swing Home-Run Launch into Space (F33)!"""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "R", up=-0.055); h["key_all"](arm, 3, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "R", fwd=0.15, up=0.05, z_aim=0.66, yaw=30, fist=1.92); h["key_all"](arm, 5, handle_type="SNAP_IN")
    _pose_strike(arm, h, "L", fwd=0.17, up=0.16, z_aim=0.60, yaw=26, fist=1.88); h["key_all"](arm, 11, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.18, up=0.20, z_aim=0.62, yaw=30, fist=1.94); h["key_all"](arm, 16, handle_type="SNAP_IN")
    _pose_strike(arm, h, "L", fwd=0.18, up=0.18, z_aim=0.58, yaw=32, fist=1.96, hook=True); h["key_all"](arm, 21, handle_type="SNAP_IN")
    # Slow-mo golf-swing windup (F26..F30)
    _pose_coil(arm, h, "R", fwd=-0.06, up=-0.072, yaw=40); h["key_all"](arm, 26)
    _pose_coil(arm, h, "R", fwd=-0.07, up=-0.078, yaw=44); h["key_all"](arm, 30, handle_type="SNAP_OUT")
    # F33: HOME-RUN SPACE LAUNCH!
    _pose_strike(arm, h, "R", fwd=0.25, up=0.11, pitch=2, yaw=48, z_aim=0.72, stretch=1.64, fist=2.30, hook=True); h["key_all"](arm, 33, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.26, up=0.12, pitch=0, yaw=50, z_aim=0.74, stretch=1.64, fist=2.30, hook=True); h["key_all"](arm, 38)
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.04, up=-0.036); h["key_all"](arm, 44)
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


def anim_execution_zip_b(arm, end, h):
    """48f (1.60s) Dizzy Spin-Flurry (F5, F11, F17) -> Aerial Pile-Driver Spike Flatten KO (F33)!"""
    _pose_guard(arm, h, tight=True); h["key_all"](arm, 1, handle_type="SNAP_OUT")
    _pose_coil(arm, h, "L"); h["key_all"](arm, 3, handle_type="SNAP_OUT")
    _pose_strike(arm, h, "L", fwd=0.14, z_aim=0.38, yaw=30, fist=1.88, hook=True); h["key_all"](arm, 5, handle_type="SNAP_IN")
    _pose_strike(arm, h, "R", fwd=0.17, z_aim=0.40, yaw=34, fist=1.94, hook=True); h["key_all"](arm, 11, handle_type="SNAP_IN")
    _pose_strike(arm, h, "L", fwd=0.18, up=0.06, z_aim=0.58, yaw=32, fist=1.98); h["key_all"](arm, 17, handle_type="SNAP_IN")
    # Leap high & spike Zip into the floor!
    _pose_guard(arm, h, tight=True); h["set_hips_world"](arm, fwd=0.04, up=-0.066); h["key_all"](arm, 22, handle_type="SNAP_OUT")
    _pose_meteor_leap(arm, h, up=0.54, fwd=0.16); h["key_all"](arm, 28)
    _pose_meteor_leap(arm, h, up=0.58, fwd=0.20); h["key_all"](arm, 30, handle_type="SNAP_OUT")
    # F33: SPIKE FLATTEN!
    _pose_meteor_slam(arm, h, fwd=0.24); h["key_all"](arm, 33, handle_type="SNAP_IN")
    _pose_meteor_slam(arm, h, fwd=0.24); h["key_all"](arm, 39)
    _pose_guard(arm, h, tight=False); h["key_all"](arm, end)


CINEMATIC_CLIPS = [
    ("Counter_Seq_A",       34, anim_counter_seq_a),
    ("Counter_Seq_B",       34, anim_counter_seq_b),
    ("Execution_A",         50, anim_execution_a),
    ("Execution_B",         50, anim_execution_b),
    ("Counter_Seq_Titan_A", 36, anim_counter_seq_titan_a),
    ("Counter_Seq_Titan_B", 36, anim_counter_seq_titan_b),
    ("Execution_Titan_A",   54, anim_execution_titan_a),
    ("Execution_Titan_B",   54, anim_execution_titan_b),
    ("Counter_Seq_Zip_A",   32, anim_counter_seq_zip_a),
    ("Counter_Seq_Zip_B",   32, anim_counter_seq_zip_b),
    ("Execution_Zip_A",     48, anim_execution_zip_a),
    ("Execution_Zip_B",     48, anim_execution_zip_b),
]
