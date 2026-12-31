# Goopy Animation Style Guide

## Core Philosophy: Crisp, Snappy, Stylized Action
Inspired by *Ghost of Tsushima* (human-reaction-time readability, instant cancels, weight), *Hades* & *Sifu* (snappy pose-to-pose combat clarity), and Nintendo cartoon locomotion (Kirby / Mario / Splatoon energetic silhouettes on short-legged characters).

### 1. Timing & Spacing (30 FPS Grid)
- **No linear or sine-wave motion.** Every clip is authored pose-to-pose on a 30 FPS timeline with deliberate Bezier spacing and held key poses.
- **Anticipation -> Explosion -> Hold -> Settle:**
  - **Anticipation (1–3 frames for light attacks, 4–6 for heavy):** Compact coil back, weight drops, opposite shoulder loads, body squashes slightly.
  - **Strike Transition (1–3 frames):** Fast ease-out explosion into full extension. Fewest frames possible so the eye reads the *impact silhouette*, not a slow floaty arm travel.
  - **Impact Pose Hold (2–4 frames):** Hold the full-extension hit pose (with tiny micro-settle or 1-frame overshoot) right on the exact `src/config.ts` impact frame, paired with arm stretch (1.35–1.7x) and oversized cartoon fist scale (1.6–2.2x) for instant smear/readability from the 2.5D camera.
  - **Snap-Back / Recovery:** Crisp ease-out back to boxing guard with hat & body overlap (2–3 frames of secondary follow-through).
- **F-Curve Shaping:**
  - Use custom Bezier handles (`FREE` / `ALIGNED` / `VECTOR` / `AUTO_CLAMPED`) per keyframe: fast launch out of anticipation, sharp deceleration into impact holds, crisp overshoot + settle on stops.

### 2. Silhouette & Proportions (Goopy's Ball Body)
- Goopy is a round red ball with a wide slate dome hat, flush eyes, thin black stick arms, and short tapered legs with chunky red wedge feet.
- **Readability from 2.5D camera (~27° pitch):**
  - Keep punches and guards **away from the body silhouette** so black stick arms and red fists pop cleanly against the arena.
  - Use **full-body torque** (hips + body counter-rotation, shoulder lead, forward lunge) so every punch feels like Goopy's whole body weight is behind it, not just a wiggling arm.
  - **Squash & Stretch** on the `body` bone preserves volume (`sx * sy * sz ≈ 1.0`): squash on anticipation/landing/hit-take, stretch on jump/launch/impact.
  - **Hat Overlap (Secondary Motion):** The `hat` bone always lags 1–2 frames behind `body` pitch/roll/yaw and overshoots on sudden stops or impacts, giving lively cartoon snap without muddying the main silhouette.
  - **Flush Eyelids:** Relaxed sleepy lids on Idle/Walk (with crisp 5-frame blink), fierce narrowed battle squint (+7–10°) during attacks/parry/block, wide open (0°) on hit-react/stagger, closed (+18°) on death/exhausted blink.

### 3. Cartoon Locomotion (Short Legs, High Energy)
- **Run Cycle (12 frames = 0.40s at 30 FPS):** Classic 4-beat cartoon run (Contact -> Down -> Passing -> Up/Flight, mirrored for L & R):
  - Clear vertical hip bob (true world Z via `hips.location.y`), forward torso lean (~18°), pelvic yaw & counter-rotating shoulders, high bent-knee tuck on passing, crisp ankle dorsiflexion on heel-strike and plantarflexion on toe-off, pumping bent boxing arms, hat lagging the bounce.
- **Walk Cycle (16 frames = 0.533s):** Jaunty, grounded strut with clear Contact / Down / Passing / Up, softer lean (~8°), loose guard.
- **Strafes (12 frames):** Locked-on boxer footwork—athletic low stance, tight guard facing target, snappy sidestep/backpedal hops.
- **Idle (48 frames = 1.60s):** Rhythmic boxer bounce with weight shift, subtle breathing squash/stretch, hat lag, and one crisp blink.

### 4. Exact Impact Alignment with `src/config.ts` (at 30 FPS)
| Clip | Config Windup | Config Active | Config Recovery | Total Frames | Impact Frame (1-indexed) |
|---|---|---|---|---|---|
| `Jab` | 0.065s (2f) | 0.085s (2.5f) | 0.13s (4f) | 10f (0.33s) | Frame 3 (held 3–5) |
| `Cross` | 0.070s (2.1f) | 0.090s (2.7f) | 0.14s (4.2f) | 11f (0.37s) | Frame 3 (held 3–6) |
| `Hook` | 0.105s (3.15f) | 0.105s (3.15f) | 0.21s (6.3f) | 14f (0.47s) | Frame 4 (held 4–7) |
| `Heavy_Charge` | 0.22s (6.6f) | — | — | 12f loop | Deep coiled tension |
| `Heavy_Release` | — | 0.12s (3.6f) | 0.26s (7.8f) | 13f (0.43s) | Frame 2 (held 2–5) |
| `Counter_Finisher` | 0.06s (1.8f) | 0.11s (3.3f) | 0.20s (6f) | 13f (0.43s) | Frame 3 (held 3–6) |
| `Dodge_Roll` | 0.27s (8.1f) | — | — | 10f (0.33s) | Snappy 360° dive-tuck |
| `Parry` / `Perfect_Parry` | Instant (0f) | 0.27s | — | 10f / 13f | Frame 2 deflect snap |

### 5. In-Engine Playback Rules (`GltfCharacterRig.ts`)
- Combat clips play at `timeScale = 1.0` (authored to exact config timings) with ultra-short crossfades (`0.03–0.05s`).
- Locomotion blends smoothly (`0.10–0.12s`) and scales `timeScale` smoothly with horizontal velocity so feet never slide.
- Every new attack/combo step triggers immediately with `forceRestart` when `attackName` changes or a new attack begins.
- No procedural `modelGroup.scale` fighting keyed squash & stretch on the player rig.
