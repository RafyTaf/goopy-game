// ============================================================================
// GOOPY GAME — COMBAT & GAMEPLAY CONFIG
// All tunable timing windows, damage values, movement speeds, and camera
// parameters live here so feel can be iterated quickly.
// ============================================================================

export const CONFIG = {
  arena: {
    radius: 15,
    obstacles: [
      { x: -5.8, z: -4.8, radius: 1.15, height: 2.2 },
      { x: 6.0, z: -4.5, radius: 1.15, height: 2.2 },
      { x: -5.5, z: 5.2, radius: 1.15, height: 2.2 },
      { x: 5.8, z: 5.0, radius: 1.15, height: 2.2 },
    ],
  },

  camera: {
    // ~50 degree angled top-down Hades-style camera
    distance: 11.8,
    height: 13.8, // atan2(13.8, 11.8) ≈ 49.5°
    followDamping: 8.5,
    lookAheadFactor: 1.1,
    perfectParryZoom: 2.4, // camera pulls in briefly on perfect parry
    shakeDecay: 14.0,
  },

  feel: {
    // Hit-stop durations in seconds (real time)
    hitStopLight: 0.036,
    hitStopComboFinisher: 0.058,
    hitStopHeavy: 0.082,
    hitStopBlock: 0.032,
    hitStopParry: 0.062,
    hitStopPerfectParry: 0.105,
    hitStopCounter: 0.115,
    hitStopPlayerHit: 0.065,

    // Perfect parry slow-motion
    perfectParrySlowMoScale: 0.18,
    perfectParrySlowMoDuration: 0.44, // real seconds
    counterWindowDuration: 1.35, // game seconds enemy stays open for deadly counter

    // Camera shake amplitudes
    shakeLight: 0.14,
    shakeComboFinisher: 0.26,
    shakeHeavy: 0.36,
    shakeBlock: 0.16,
    shakeParry: 0.28,
    shakePerfectParry: 0.52,
    shakeCounter: 0.58,
    shakePlayerHit: 0.42,
  },

  player: {
    radius: 0.62,
    maxHp: 100,
    maxGuard: 100,
    guardRegenPerSec: 22,
    guardRegenDelay: 1.1,
    guardBreakStagger: 0.9,

    moveSpeed: 7.4,
    blockMoveSpeed: 3.0,
    acceleration: 44,
    turnSpeed: 18,
    softTargetRange: 4.8,

    // Input buffering
    attackBufferTime: 0.24,
    heavyHoldThreshold: 0.24, // hold Attack >= 240ms to unleash Haymaker

    // Light 3-hit punch combo (all < 0.25s to impact!)
    lightCombo: [
      {
        name: 'JAB' as const,
        hand: 'left' as const,
        windup: 0.065,
        active: 0.085,
        recovery: 0.13,
        damage: 24,
        postureDamage: 18,
        range: 2.25,
        arcRad: Math.PI * 0.68,
        lungeSpeed: 6.5,
        knockback: 3.2,
      },
      {
        name: 'CROSS' as const,
        hand: 'right' as const,
        windup: 0.07,
        active: 0.09,
        recovery: 0.14,
        damage: 26,
        postureDamage: 22,
        range: 2.4,
        arcRad: Math.PI * 0.72,
        lungeSpeed: 7.5,
        knockback: 4.2,
      },
      {
        name: 'HOOK' as const,
        hand: 'left' as const,
        windup: 0.105,
        active: 0.105,
        recovery: 0.21,
        damage: 34,
        postureDamage: 32,
        range: 2.55,
        arcRad: Math.PI * 0.88,
        lungeSpeed: 8.5,
        knockback: 7.5,
      },
    ],
    comboChainWindow: 0.42, // time after recovery to keep combo alive

    // Heavy charged haymaker / uppercut
    heavyAttack: {
      name: 'HAYMAKER' as const,
      hand: 'right' as const,
      windup: 0.22,
      active: 0.12,
      recovery: 0.26,
      damage: 46,
      postureDamage: 48,
      range: 2.75,
      arcRad: Math.PI * 0.85,
      lungeSpeed: 10.5,
      knockback: 10.5,
    },

    // Deadly finishing punch triggered after a Perfect Parry
    counterAttack: {
      name: 'COUNTER' as const,
      hand: 'right' as const,
      windup: 0.06,
      active: 0.11,
      recovery: 0.20,
      damage: 72,
      postureDamage: 100,
      range: 3.6,
      arcRad: Math.PI * 0.9,
      lungeSpeed: 18.0,
      knockback: 13.0,
    },

    // Dodge / roll
    dodge: {
      duration: 0.27,
      iFrameDuration: 0.22,
      speed: 14.5,
      cooldown: 0.34,
    },

    // Ghost of Tsushima style one-button parry / block
    parry: {
      // Pressing within this window before enemy impact = PERFECT PARRY
      perfectWindow: 0.115, // 115ms
      // Pressing within this window before impact (outside perfect) = NORMAL PARRY
      normalWindow: 0.27, // 270ms
      // Active slap/deflect pose duration when tapping parry
      activePoseDuration: 0.27,
      // Chip damage & guard drain when simply holding block
      blockChipDamage: 0,
      blockGuardCost: 26,

      // Anti-mash protection
      mashWindow: 0.85, // rolling window to count rapid presses
      mashMaxPresses: 3, // 3rd rapid press triggers lockout
      whiffPenaltyWindow: 0.24, // pressing again too soon after a whiffed tap
      mashLockoutDuration: 0.58, // during lockout, presses only block (no parry)
    },
  },

  enemy: {
    radius: 0.72,
    maxHp: 100, // dies in 3–4 light hits, or 1–2 hits + counter
    maxPosture: 100,
    postureRegenPerSec: 10,
    postureRegenDelay: 2.2,

    moveSpeed: 4.5,
    strafeSpeed: 2.8,
    acceleration: 28,
    turnSpeed: 11,
    preferredRange: 2.55,
    attackTriggerRange: 3.1,

    hitStunDuration: 0.22,
    parryStaggerDuration: 0.82,
    perfectParryStaggerDuration: 1.65,
    postureBreakStaggerDuration: 1.65,

    respawnDelay: 1.65,
    attackCooldownMin: 0.65,
    attackCooldownMax: 1.15,

    // Patterns: slow readable first swing (0.48–0.56s) -> fast follow-ups (0.23–0.26s)
    // Plus occasional crimson-telegraphed unblockable heavy smash (must dodge!)
    patterns: [
      {
        name: 'ONE_TWO',
        weight: 0.42,
        steps: [
          {
            hand: 'right' as const,
            windup: 0.50,
            active: 0.11,
            recovery: 0.14,
            damage: 18,
            range: 2.85,
            arcRad: Math.PI * 0.72,
            lungeSpeed: 6.8,
            knockback: 4.5,
            unblockable: false,
          },
          {
            hand: 'left' as const,
            windup: 0.24,
            active: 0.11,
            recovery: 0.46,
            damage: 20,
            range: 2.95,
            arcRad: Math.PI * 0.78,
            lungeSpeed: 7.5,
            knockback: 6.2,
            unblockable: false,
          },
        ],
      },
      {
        name: 'TRIPLE_FLURRY',
        weight: 0.34,
        steps: [
          {
            hand: 'left' as const,
            windup: 0.54,
            active: 0.10,
            recovery: 0.12,
            damage: 16,
            range: 2.85,
            arcRad: Math.PI * 0.72,
            lungeSpeed: 6.5,
            knockback: 3.8,
            unblockable: false,
          },
          {
            hand: 'right' as const,
            windup: 0.23,
            active: 0.10,
            recovery: 0.12,
            damage: 18,
            range: 2.9,
            arcRad: Math.PI * 0.76,
            lungeSpeed: 7.2,
            knockback: 4.2,
            unblockable: false,
          },
          {
            hand: 'left' as const,
            windup: 0.26,
            active: 0.12,
            recovery: 0.55,
            damage: 24,
            range: 3.05,
            arcRad: Math.PI * 0.85,
            lungeSpeed: 8.6,
            knockback: 7.8,
            unblockable: false,
          },
        ],
      },
      {
        name: 'UNBLOCKABLE_SMASH',
        weight: 0.24,
        steps: [
          {
            hand: 'right' as const,
            windup: 0.62,
            active: 0.13,
            recovery: 0.62,
            damage: 34,
            range: 3.3,
            arcRad: Math.PI * 0.88,
            lungeSpeed: 10.5,
            knockback: 11.0,
            unblockable: true,
          },
        ],
      },
    ],
  },
} as const;

export type HandSide = 'left' | 'right';
