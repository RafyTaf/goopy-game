// ============================================================================
// GOOPY GAME — COMBAT v2 CONFIG
// All tunable timing windows, stamina costs, poise/anti-spam rules, damage,
// lock-on, and 2.5D camera parameters live here.
// ============================================================================

export const CONFIG = {
  arena: {
    radius: 15,
    edgeWarningMargin: 2.6,
    enemyEdgeAvoidMargin: 2.0,
    spawnEdgeMargin: 3.2,
    ringOutGrace: 0.2,
    driftOutwardSpeed: 3.4,
    driftVerticalSpeed: -0.55,
    driftTumbleSpeed: 2.4,
    driftDuration: 2.4,
    playerRingOutDeathDelay: 1.15,
    obstacles: [
      { x: -5.8, z: -4.8, radius: 1.05, height: 2.3 },
      { x: 6.0, z: -4.5, radius: 1.05, height: 2.3 },
      { x: -5.5, z: 5.2, radius: 1.05, height: 2.3 },
      { x: 5.8, z: 5.0, radius: 1.05, height: 2.3 },
    ],
  },

  camera: {
    // Lower, closer ~25° pitch (lookAtY=1.05) for a heroic 2.5D action camera
    distance: 8.6,
    height: 5.05, // atan2(5.05 - 1.05, 8.6) ≈ 24.9° pitch
    lookAtY: 1.05,
    fov: 42,
    followDamping: 9.0,
    lockOnMidpointBias: 0.40, // how much camera shifts toward enemy when locked on
    lockOnDistanceScale: 0.30, // gently pulls back when locked fighters spread apart
    perfectParryZoom: 0.95,
    shakeDecay: 14.0,
  },

  waves: {
    maxEnemiesPerWave: 5, // Wave 1=1, Wave 2=2, Wave 3=3, Wave 4=4, Wave 5+=5 (mobile perf cap)
    betweenWaveDelay: 1.85,
    waveHealAmount: 35,
    baseMaxAttackers: 1, // GoT-style fair 1-at-a-time attack token on waves 1-3
    highWaveMaxAttackers: 2, // up to 2 simultaneous attackers on wave 4+
    highWaveThreshold: 4,
    waitingOrbitRange: 4.6, // non-token enemies circle politely at outer ring
    spawnMinDist: 5.8,
    spawnMaxDist: 7.4,
  },

  lockOn: {
    tapHitRadius: 1.85, // generous world-space tap/click radius around enemy
    maxRange: 18,
  },

  hitFeedback: {
    playerHitStopLight: 0.055,
    playerHitStopHeavy: 0.072,
    hitFlashBaseAlpha: 0.44,
    hitFlashMaxAlpha: 0.80,
    hitFlashDecay: 6.2,
    blockFlashAlpha: 0.30,
    blockFlashDecay: 9.5,
    cameraJoltStrength: 0.56,
    cameraJoltDecay: 15.0,
    lowHpSubtleThreshold: 0.60,
    lowHpStrongThreshold: 0.30,
    lowHpCriticalThreshold: 0.25,
    maxDesaturate: 0.30,
    heartbeatMinBpm: 72,
    heartbeatMaxBpm: 138,
    muffleDuration: 0.24,
  },

  feel: {
    hitStopLight: 0.036,
    hitStopComboFinisher: 0.058,
    hitStopHeavy: 0.085,
    hitStopBlock: 0.034,
    hitStopEnemyBlock: 0.032,
    hitStopParry: 0.045,
    hitStopPerfectParry: 0.075,
    hitStopCounter: 0.095,
    hitStopPlayerHit: 0.065,

    perfectParrySlowMoScale: 0.34,
    perfectParrySlowMoDuration: 0.30,
    counterWindowDuration: 1.45,

    shakeLight: 0.14,
    shakeComboFinisher: 0.25,
    shakeHeavy: 0.36,
    shakeBlock: 0.16,
    shakeParry: 0.08,
    shakePerfectParry: 0.11,
    shakeCounter: 0.34,
    shakePlayerHit: 0.42,
  },

  player: {
    radius: 0.62,
    maxHp: 100,

    // Unified Stamina resource (replaces separate Guard bar)
    maxStamina: 100,
    staminaRegenPerSec: 30,
    staminaBlockRegenPerSec: 8,
    staminaRegenDelay: 0.65,
    exhaustedDuration: 0.85,
    staminaBreakStagger: 0.85,
    lightAttackStamina: 14,
    heavyAttackStamina: 26,
    dodgeStamina: 22,
    blockHitStaminaCost: 28,
    parryStaminaRestore: 25,
    perfectParryStaminaRestore: 50,

    moveSpeed: 7.4,
    lockOnStrafeSpeed: 6.4,
    blockMoveSpeed: 3.1,
    acceleration: 44,
    turnSpeed: 18,
    softTargetRange: 4.6,

    attackBufferTime: 0.24,
    heavyHoldThreshold: 0.24,

    // Light 3-hit punch combo (all < 0.25s to impact)
    lightCombo: [
      {
        name: 'JAB' as const,
        hand: 'left' as const,
        windup: 0.065,
        active: 0.085,
        recovery: 0.13,
        damage: 22,
        guardDamage: 16,
        staminaCost: 14,
        range: 2.3,
        arcRad: Math.PI * 0.68,
        lungeSpeed: 6.5,
        knockback: 3.0,
      },
      {
        name: 'CROSS' as const,
        hand: 'right' as const,
        windup: 0.07,
        active: 0.09,
        recovery: 0.14,
        damage: 24,
        guardDamage: 20,
        staminaCost: 14,
        range: 2.45,
        arcRad: Math.PI * 0.72,
        lungeSpeed: 7.4,
        knockback: 3.8,
      },
      {
        name: 'HOOK' as const,
        hand: 'left' as const,
        windup: 0.105,
        active: 0.105,
        recovery: 0.21,
        damage: 32,
        guardDamage: 30,
        staminaCost: 16,
        range: 2.6,
        arcRad: Math.PI * 0.88,
        lungeSpeed: 8.2,
        knockback: 6.8,
      },
    ],
    comboChainWindow: 0.42,

    // Charged Haymaker — breaks enemy guard & normal attack poise!
    heavyAttack: {
      name: 'HAYMAKER' as const,
      hand: 'right' as const,
      windup: 0.22,
      active: 0.12,
      recovery: 0.26,
      damage: 44,
      guardDamage: 52,
      staminaCost: 26,
      range: 2.8,
      arcRad: Math.PI * 0.85,
      lungeSpeed: 10.2,
      knockback: 10.0,
    },

    // Deadly finishing punch triggered after Perfect Parry or Guard Break (0 stamina!)
    counterAttack: {
      name: 'COUNTER' as const,
      hand: 'right' as const,
      windup: 0.06,
      active: 0.11,
      recovery: 0.20,
      damage: 72,
      guardDamage: 100,
      staminaCost: 0,
      range: 3.7,
      arcRad: Math.PI * 0.9,
      lungeSpeed: 18.0,
      knockback: 13.0,
    },

    dodge: {
      duration: 0.27,
      iFrameDuration: 0.22,
      speed: 14.5,
      cooldown: 0.34,
    },

    parry: {
      perfectWindow: 0.115, // 115ms
      normalWindow: 0.27, // 270ms
      activePoseDuration: 0.27,
      blockChipDamage: 0,

      // Anti-mash protection
      mashWindow: 0.85,
      mashMaxPresses: 3,
      whiffPenaltyWindow: 0.24,
      mashLockoutDuration: 0.58,
    },
  },

  enemy: {
    radius: 0.72,
    maxHp: 100,
    maxGuard: 100, // Guard/Stagger meter — breaks at 100!
    guardRegenPerSec: 11,
    guardRegenDelay: 2.0,

    // Anti-spam & Poise rules (inspired by Ghost of Tsushima)
    hitsBeforeAutoBlock: 2, // raises guard after eating 2 consecutive light hits
    blockedHitsBeforeCounter: 2, // shoves & counter-swings if player keeps mashing into guard
    blockDuration: 0.9,
    hyperArmorDamageScale: 0.65, // light hits during enemy windup/swing deal chip & DO NOT interrupt!
    blockedLightGuardDamage: 14,
    blockedHeavyGuardDamage: 50,

    moveSpeed: 4.5,
    strafeSpeed: 2.9,
    acceleration: 28,
    turnSpeed: 11,
    preferredRange: 2.55,
    attackTriggerRange: 3.15,

    hitStunDuration: 0.20,
    parryStaggerDuration: 0.85,
    perfectParryStaggerDuration: 1.65,
    guardBreakStaggerDuration: 1.65,

    respawnDelay: 1.65,
    attackCooldownMin: 0.62,
    attackCooldownMax: 1.1,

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
