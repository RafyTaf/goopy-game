export type HandSide = 'left' | 'right';
export type EnemyTypeId = 'brute' | 'heavy' | 'trickster';

export interface EnemyAttackStep {
  readonly hand: HandSide;
  readonly windup: number;
  readonly active: number;
  readonly recovery: number;
  readonly damage: number;
  readonly range: number;
  readonly arcRad: number;
  readonly lungeSpeed: number;
  readonly knockback: number;
  readonly unblockable: boolean;
  /** Seconds after attack_active begins before contact frames open (synced to visible swing extension). */
  readonly hitDelay?: number;
  /** Hit volume shape: standard forward arc, expanding floor shockwave ring, or targeted dive landing. */
  readonly hitShape?: 'arc' | 'shockwave' | 'dive';
  readonly shockwaveOriginForward?: number;
  readonly shockwaveStartRadius?: number;
  readonly shockwaveMaxRadius?: number;
  readonly diveLandingRadius?: number;
  readonly isFeint?: boolean;
  readonly windupClip?: string;
  readonly strikeClip?: string;
}

export interface EnemyPattern {
  readonly name: string;
  readonly weight: number;
  readonly steps: readonly EnemyAttackStep[];
}

export interface EnemyArchetypeConfig {
  readonly id: EnemyTypeId;
  readonly displayName: string;
  readonly modelPath: string;
  readonly modelScale: number;
  readonly radius: number;
  readonly maxHp: number;
  readonly maxGuard: number;
  readonly guardRegenPerSec: number;
  readonly guardRegenDelay: number;

  readonly hitsBeforeAutoBlock: number;
  readonly blockedHitsBeforeCounter: number;
  readonly blockDuration: number;
  readonly hyperArmorDamageScale: number;
  readonly blockedLightGuardDamage: number;
  readonly blockedHeavyGuardDamage: number;

  /** If true, light punches never interrupt even in neutral/recovery (only heavy, counter, or guard break interrupts). */
  readonly poiseAlwaysOnLight: boolean;
  /** If true, has hyper armor during attack wind-up and active frames. */
  readonly windupHyperArmor: boolean;
  /** Multiplier applied to incoming knockback velocity (lower = harder to ring out, higher = easier to ring out). */
  readonly knockbackScale: number;
  /** Guard damage dealt to this enemy on normal parry / perfect parry. */
  readonly parryGuardDamage: number;
  readonly perfectParryGuardDamage: number;

  /** Optional acrobatic hop-back after finishing an attack pattern. */
  readonly hopBackAfterAttack?: boolean;
  readonly hopBackDuration?: number;
  readonly hopBackSpeed?: number;

  readonly moveSpeed: number;
  readonly strafeSpeed: number;
  readonly acceleration: number;
  readonly turnSpeed: number;
  readonly preferredRange: number;
  readonly attackTriggerRange: number;

  readonly hitStunDuration: number;
  readonly parryStaggerDuration: number;
  readonly perfectParryStaggerDuration: number;
  readonly guardBreakStaggerDuration: number;

  readonly respawnDelay: number;
  readonly attackCooldownMin: number;
  readonly attackCooldownMax: number;

  readonly patterns: readonly EnemyPattern[];
}

const ENEMY_ARCHETYPES: Record<EnemyTypeId, EnemyArchetypeConfig> = {
  brute: {
    id: 'brute',
    displayName: 'BRUTE GOOP',
    modelPath: 'models/enemy.glb',
    modelScale: 1.38,
    radius: 0.72,
    maxHp: 100,
    maxGuard: 100,
    guardRegenPerSec: 11,
    guardRegenDelay: 2.0,

    hitsBeforeAutoBlock: 2,
    blockedHitsBeforeCounter: 2,
    blockDuration: 0.9,
    hyperArmorDamageScale: 0.65,
    blockedLightGuardDamage: 14,
    blockedHeavyGuardDamage: 50,

    poiseAlwaysOnLight: false,
    windupHyperArmor: true,
    knockbackScale: 1.0,
    parryGuardDamage: 34,
    perfectParryGuardDamage: 60,

    moveSpeed: 4.5,
    strafeSpeed: 2.9,
    acceleration: 28,
    turnSpeed: 11,
    preferredRange: 2.1,
    attackTriggerRange: 2.55,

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
            hand: 'right',
            windup: 0.50,
            active: 0.14,
            hitDelay: 0.045,
            recovery: 0.14,
            damage: 18,
            range: 1.85,
            arcRad: Math.PI * 0.58,
            lungeSpeed: 5.8,
            knockback: 4.5,
            unblockable: false,
          },
          {
            hand: 'left',
            windup: 0.24,
            active: 0.14,
            hitDelay: 0.045,
            recovery: 0.46,
            damage: 20,
            range: 1.95,
            arcRad: Math.PI * 0.62,
            lungeSpeed: 6.4,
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
            hand: 'left',
            windup: 0.54,
            active: 0.13,
            hitDelay: 0.045,
            recovery: 0.12,
            damage: 16,
            range: 1.85,
            arcRad: Math.PI * 0.58,
            lungeSpeed: 5.5,
            knockback: 3.8,
            unblockable: false,
          },
          {
            hand: 'right',
            windup: 0.23,
            active: 0.13,
            hitDelay: 0.045,
            recovery: 0.12,
            damage: 18,
            range: 1.90,
            arcRad: Math.PI * 0.60,
            lungeSpeed: 6.0,
            knockback: 4.2,
            unblockable: false,
          },
          {
            hand: 'left',
            windup: 0.26,
            active: 0.15,
            hitDelay: 0.05,
            recovery: 0.55,
            damage: 24,
            range: 2.05,
            arcRad: Math.PI * 0.66,
            lungeSpeed: 7.2,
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
            hand: 'right',
            windup: 0.64,
            active: 0.16,
            hitDelay: 0.055,
            recovery: 0.62,
            damage: 34,
            range: 2.15,
            arcRad: Math.PI * 0.64,
            lungeSpeed: 8.2,
            knockback: 11.0,
            unblockable: true,
          },
        ],
      },
    ],
  },

  heavy: {
    id: 'heavy',
    displayName: 'TITAN GOOP',
    modelPath: 'models/enemy_heavy.glb',
    modelScale: 1.50,
    radius: 0.94,
    maxHp: 190,
    maxGuard: 130,
    guardRegenPerSec: 8,
    guardRegenDelay: 2.4,

    hitsBeforeAutoBlock: 4,
    blockedHitsBeforeCounter: 2,
    blockDuration: 1.05,
    hyperArmorDamageScale: 0.60,
    blockedLightGuardDamage: 10,
    blockedHeavyGuardDamage: 46,

    poiseAlwaysOnLight: true,
    windupHyperArmor: true,
    knockbackScale: 0.42,
    parryGuardDamage: 42,
    perfectParryGuardDamage: 82, // Big guard damage on perfect parries!

    moveSpeed: 3.1,
    strafeSpeed: 1.95,
    acceleration: 20,
    turnSpeed: 7.5,
    preferredRange: 2.55,
    attackTriggerRange: 3.15,

    hitStunDuration: 0.18,
    parryStaggerDuration: 0.95,
    perfectParryStaggerDuration: 1.85,
    guardBreakStaggerDuration: 1.85,

    respawnDelay: 1.8,
    attackCooldownMin: 1.15,
    attackCooldownMax: 1.75,

    patterns: [
      {
        name: 'OVERHEAD_SLAM',
        weight: 0.28,
        steps: [
          {
            hand: 'right',
            windup: 0.72,
            active: 0.17,
            hitDelay: 0.06,
            recovery: 0.70,
            damage: 34,
            range: 2.35,
            arcRad: Math.PI * 0.56,
            lungeSpeed: 4.4,
            knockback: 11.5,
            unblockable: false,
            windupClip: 'Overhead_Windup',
            strikeClip: 'Overhead_Slam',
          },
        ],
      },
      {
        name: 'SWEEP_BACKHAND',
        weight: 0.28,
        steps: [
          {
            hand: 'right',
            windup: 0.56,
            active: 0.18,
            hitDelay: 0.06,
            recovery: 0.20,
            damage: 24,
            range: 2.55,
            arcRad: Math.PI * 0.90,
            lungeSpeed: 4.2,
            knockback: 9.0,
            unblockable: false,
            windupClip: 'Sweep_Windup_R',
            strikeClip: 'Sweep_Strike_R',
          },
          {
            hand: 'left',
            windup: 0.40,
            active: 0.17,
            hitDelay: 0.055,
            recovery: 0.64,
            damage: 26,
            range: 2.55,
            arcRad: Math.PI * 0.90,
            lungeSpeed: 4.6,
            knockback: 10.0,
            unblockable: false,
            windupClip: 'Sweep_Windup_L',
            strikeClip: 'Sweep_Strike_L',
          },
        ],
      },
      {
        name: 'DELAYED_CRUSHER',
        weight: 0.22,
        steps: [
          {
            hand: 'right',
            windup: 0.92, // Holds at peak wind-up to bait early parries!
            active: 0.16,
            hitDelay: 0.055,
            recovery: 0.66,
            damage: 32,
            range: 2.40,
            arcRad: Math.PI * 0.64,
            lungeSpeed: 6.8,
            knockback: 10.5,
            unblockable: false,
            windupClip: 'Delayed_Windup',
            strikeClip: 'Delayed_Strike',
          },
        ],
      },
      {
        name: 'UNBLOCKABLE_GROUND_POUND',
        weight: 0.22,
        steps: [
          {
            hand: 'right',
            windup: 0.84,
            active: 0.26,
            hitDelay: 0.05,
            recovery: 0.80,
            damage: 40,
            range: 2.55,
            arcRad: Math.PI * 2,
            lungeSpeed: 2.8,
            knockback: 13.0,
            unblockable: true,
            hitShape: 'shockwave',
            shockwaveOriginForward: 0.85,
            shockwaveStartRadius: 0.55,
            shockwaveMaxRadius: 2.55,
            windupClip: 'Unblockable_Windup',
            strikeClip: 'Unblockable_Pound',
          },
        ],
      },
    ],
  },

  trickster: {
    id: 'trickster',
    displayName: 'ZIP GOOP',
    modelPath: 'models/enemy_trickster.glb',
    modelScale: 1.08,
    radius: 0.56,
    maxHp: 65,
    maxGuard: 60,
    guardRegenPerSec: 12,
    guardRegenDelay: 1.8,

    hitsBeforeAutoBlock: 3,
    blockedHitsBeforeCounter: 3,
    blockDuration: 0.65,
    hyperArmorDamageScale: 0.85,
    blockedLightGuardDamage: 20,
    blockedHeavyGuardDamage: 60,

    poiseAlwaysOnLight: false,
    windupHyperArmor: false, // Low poise: catch him early to interrupt!
    knockbackScale: 1.35, // Easy to ring out!
    parryGuardDamage: 34,
    perfectParryGuardDamage: 60,

    hopBackAfterAttack: true,
    hopBackDuration: 0.36,
    hopBackSpeed: 9.0,

    moveSpeed: 6.4,
    strafeSpeed: 5.2,
    acceleration: 38,
    turnSpeed: 16,
    preferredRange: 2.25,
    attackTriggerRange: 3.35, // Can dash-lunge from mid-range

    hitStunDuration: 0.24,
    parryStaggerDuration: 0.90,
    perfectParryStaggerDuration: 1.65,
    guardBreakStaggerDuration: 1.65,

    respawnDelay: 1.5,
    attackCooldownMin: 0.52,
    attackCooldownMax: 0.92,

    patterns: [
      {
        name: 'RAPID_FLURRY',
        weight: 0.36,
        steps: [
          {
            hand: 'right',
            windup: 0.42,
            active: 0.12,
            hitDelay: 0.035,
            recovery: 0.09,
            damage: 10,
            range: 1.55,
            arcRad: Math.PI * 0.56,
            lungeSpeed: 7.2,
            knockback: 2.8,
            unblockable: false,
            windupClip: 'Flurry_Windup_R',
            strikeClip: 'Flurry_Strike_R',
          },
          {
            hand: 'left',
            windup: 0.22,
            active: 0.12,
            hitDelay: 0.035,
            recovery: 0.09,
            damage: 10,
            range: 1.55,
            arcRad: Math.PI * 0.56,
            lungeSpeed: 6.4,
            knockback: 2.8,
            unblockable: false,
            windupClip: 'Flurry_Windup_L',
            strikeClip: 'Flurry_Strike_L',
          },
          {
            hand: 'right',
            windup: 0.20,
            active: 0.12,
            hitDelay: 0.035,
            recovery: 0.09,
            damage: 10,
            range: 1.60,
            arcRad: Math.PI * 0.58,
            lungeSpeed: 6.4,
            knockback: 3.0,
            unblockable: false,
            windupClip: 'Flurry_Windup_R',
            strikeClip: 'Flurry_Strike_R',
          },
          {
            hand: 'left',
            windup: 0.24,
            active: 0.13,
            hitDelay: 0.04,
            recovery: 0.34,
            damage: 15,
            range: 1.70,
            arcRad: Math.PI * 0.62,
            lungeSpeed: 7.8,
            knockback: 5.5,
            unblockable: false,
            windupClip: 'Flurry_Windup_L',
            strikeClip: 'Flurry_Strike_L',
          },
        ],
      },
      {
        name: 'DASH_LUNGE',
        weight: 0.28,
        steps: [
          {
            hand: 'right',
            windup: 0.48,
            active: 0.15,
            hitDelay: 0.05,
            recovery: 0.42,
            damage: 20,
            range: 1.75,
            arcRad: Math.PI * 0.56,
            lungeSpeed: 12.2,
            knockback: 6.5,
            unblockable: false,
            windupClip: 'Dash_Windup',
            strikeClip: 'Dash_Lunge',
          },
        ],
      },
      {
        name: 'FEINT_STRIKE',
        weight: 0.24,
        steps: [
          {
            hand: 'right',
            windup: 0.32,
            active: 0.06,
            recovery: 0.08,
            damage: 0,
            range: 1.6,
            arcRad: Math.PI * 0.56,
            lungeSpeed: 4.5,
            knockback: 0,
            unblockable: false,
            isFeint: true,
            windupClip: 'Feint_Fake',
            strikeClip: 'Feint_Fake',
          },
          {
            hand: 'left',
            windup: 0.26,
            active: 0.13,
            hitDelay: 0.04,
            recovery: 0.40,
            damage: 22,
            range: 1.70,
            arcRad: Math.PI * 0.60,
            lungeSpeed: 9.0,
            knockback: 6.0,
            unblockable: false,
            windupClip: 'Flurry_Windup_L',
            strikeClip: 'Feint_Strike',
          },
        ],
      },
      {
        name: 'UNBLOCKABLE_DIVE',
        weight: 0.12,
        steps: [
          {
            hand: 'right',
            windup: 0.60,
            active: 0.18,
            hitDelay: 0.055,
            recovery: 0.48,
            damage: 24,
            range: 1.75,
            arcRad: Math.PI * 0.58,
            lungeSpeed: 11.2,
            knockback: 8.5,
            unblockable: true,
            hitShape: 'dive',
            diveLandingRadius: 1.45,
            windupClip: 'Unblockable_Windup',
            strikeClip: 'Unblockable_Dive',
          },
        ],
      },
    ],
  },
};

export function getWaveComposition(waveNum: number): EnemyTypeId[] {
  if (waveNum <= 1) return ['brute'];
  if (waveNum === 2) return ['brute', 'trickster'];
  if (waveNum === 3) return ['brute', 'trickster', 'heavy'];
  if (waveNum === 4) return ['heavy', 'trickster', 'trickster', 'brute'];
  if (waveNum === 5) return ['heavy', 'heavy', 'trickster', 'trickster', 'brute'];
  const mixes: EnemyTypeId[][] = [
    ['heavy', 'heavy', 'trickster', 'trickster', 'brute'],
    ['heavy', 'trickster', 'trickster', 'brute', 'brute'],
    ['heavy', 'heavy', 'trickster', 'brute', 'brute'],
  ];
  return mixes[(waveNum - 5) % mixes.length];
}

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

  cinematicCounter: {
    alignDuration: 0.08, // quick snap/slide into paired choreography offset
    cameraDistance: 4.65, // close side-on two-shot framing (~50-65% frame height)
    cameraHeight: 1.62,   // low heroic side-angle height
    cameraLookAtY: 1.05,  // centered on fighters' torsos/heads
    cameraSideAngleStartDeg: 8, // slight 3/4 side angle off perpendicular at start
    cameraSideAngleEndDeg: -6,   // gentle parallax drift across the sequence
    cameraEaseIn: 0.18,
    cameraEaseOut: 0.26,
    slowPushIn: 0.42,      // continuous subtle push-in over the sequence
    contactPunchIn: 0.34,  // quick punch-in impulse on each hit
    finalBlowPushIn: 0.45, // brief extra push on the climax blow
    spaceLaunchSpeed: 11.5,
    spaceLaunchUpSpeed: 5.5,
    postInvulnGrace: 0.35, // Grace i-frames after a cinematic counter/execution ends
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
    deathHitStop: 0.095,
    deathSlowMoScale: 0.40,
    deathSlowMoDuration: 0.38,
    deathSequenceDuration: 1.35,
  },

  feel: {
    hitStopLight: 0.036,
    hitStopComboFinisher: 0.058,
    hitStopHeavy: 0.108,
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
    heavyHoldThreshold: 0.19,
    heavyMaxChargeTime: 0.55,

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
        knockback: 10.4,
      },
    ],
    comboChainWindow: 0.42,

    // Charged Haymaker — breaks enemy guard & normal attack poise!
    heavyAttack: {
      name: 'HAYMAKER' as const,
      hand: 'right' as const,
      windup: 0.085,
      active: 0.13,
      recovery: 0.26,
      damage: 48,
      guardDamage: 56,
      staminaCost: 26,
      range: 2.9,
      arcRad: Math.PI * 0.85,
      lungeSpeed: 11.4,
      knockback: 15.2,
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

  enemy: ENEMY_ARCHETYPES.brute,
  enemies: ENEMY_ARCHETYPES,
} as const;
