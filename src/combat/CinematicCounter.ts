import * as THREE from 'three';
import { CONFIG, type EnemyTypeId, type HandSide } from '../config';

export type CinematicFinishType = 'pushback' | 'space_launch' | 'flatten' | 'wall_toss' | 'uppercut_launch';

export interface CinematicContact {
  frame: number;
  hand: HandSide;
  damageFrac: number;
  strength: 'light' | 'finisher' | 'heavy' | 'counter';
  hitStop: number;
  shake: number;
  sparkColor: number;
  boneCrack?: boolean;
  decapitate?: boolean;
}

export interface CinematicSeqSpec {
  id: string;
  enemyType: EnemyTypeId;
  isExecution: boolean;
  goopyClip: string;
  enemyClip: string;
  frames: number;
  duration: number; // frames / 30
  pairDist: number;
  finishType: CinematicFinishType;
  slowMoStart: number; // seconds
  slowMoEnd: number;   // seconds
  slowMoScale: number;
  contacts: CinematicContact[];
}

export interface BufferedPostInput {
  attack: boolean;
  parry: boolean;
  dodge: boolean;
}

export interface CinematicObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface CinematicBoundsContext {
  isOutdoor: boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  obstacles: readonly CinematicObstacle[];
  resolveCollision?: (pos: { x: number; z: number }, radius: number) => void;
}

const DEFAULT_OUTDOOR_CTX: CinematicBoundsContext = {
  isOutdoor: true,
  bounds: {
    minX: -CONFIG.arena.radius,
    maxX: CONFIG.arena.radius,
    minZ: -CONFIG.arena.radius,
    maxZ: CONFIG.arena.radius,
  },
  obstacles: CONFIG.arena.obstacles,
};

export interface CinematicCameraPose {
  blend: number; // 0..1 smooth blend weight
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fov: number;
}

const FPS = 30;

const SEQUENCES: CinematicSeqSpec[] = [
  // ---- BRUTE GOOP ----
  {
    id: 'brute_counter_a',
    enemyType: 'brute',
    isExecution: false,
    goopyClip: 'Counter_Seq_A',
    enemyClip: 'Countered_A',
    frames: 34,
    duration: 34 / FPS,
    pairDist: 1.34,
    finishType: 'pushback',
    slowMoStart: 0.72,
    slowMoEnd: 0.88,
    slowMoScale: 0.44,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.22, strength: 'light',    hitStop: 0.048, shake: 0.10, sparkColor: 0xffffff },
      { frame: 13, hand: 'right', damageFrac: 0.30, strength: 'finisher', hitStop: 0.048, shake: 0.16, sparkColor: 0xffd166 },
      { frame: 23, hand: 'left',  damageFrac: 0.48, strength: 'counter',  hitStop: 0.082, shake: 0.28, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'brute_counter_b',
    enemyType: 'brute',
    isExecution: false,
    goopyClip: 'Counter_Seq_B',
    enemyClip: 'Countered_B',
    frames: 34,
    duration: 34 / FPS,
    pairDist: 1.34,
    finishType: 'pushback',
    slowMoStart: 0.75,
    slowMoEnd: 0.92,
    slowMoScale: 0.44,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.16, strength: 'light',    hitStop: 0.048, shake: 0.09, sparkColor: 0xffffff },
      { frame: 10, hand: 'right', damageFrac: 0.18, strength: 'light',    hitStop: 0.048, shake: 0.10, sparkColor: 0xffffff },
      { frame: 16, hand: 'left',  damageFrac: 0.24, strength: 'finisher', hitStop: 0.048, shake: 0.15, sparkColor: 0xffd166 },
      { frame: 24, hand: 'right', damageFrac: 0.42, strength: 'counter',  hitStop: 0.085, shake: 0.30, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'brute_exec_a',
    enemyType: 'brute',
    isExecution: true,
    goopyClip: 'Execution_A',
    enemyClip: 'Executed_A',
    frames: 50,
    duration: 50 / FPS,
    pairDist: 1.34,
    finishType: 'space_launch',
    slowMoStart: 1.04,
    slowMoEnd: 1.32,
    slowMoScale: 0.36,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.12, strength: 'light',    hitStop: 0.048, shake: 0.08, sparkColor: 0xffffff },
      { frame: 10, hand: 'right', damageFrac: 0.12, strength: 'light',    hitStop: 0.048, shake: 0.09, sparkColor: 0xffffff },
      { frame: 15, hand: 'left',  damageFrac: 0.15, strength: 'finisher', hitStop: 0.048, shake: 0.13, sparkColor: 0xffd166 },
      { frame: 21, hand: 'right', damageFrac: 0.16, strength: 'finisher', hitStop: 0.048, shake: 0.15, sparkColor: 0xffd166 },
      { frame: 34, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.098, shake: 0.34, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'brute_exec_b',
    enemyType: 'brute',
    isExecution: true,
    goopyClip: 'Execution_B',
    enemyClip: 'Executed_B',
    frames: 50,
    duration: 50 / FPS,
    pairDist: 1.34,
    finishType: 'flatten',
    slowMoStart: 1.00,
    slowMoEnd: 1.28,
    slowMoScale: 0.36,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.16, strength: 'light',    hitStop: 0.048, shake: 0.09, sparkColor: 0xffffff },
      { frame: 12, hand: 'right', damageFrac: 0.19, strength: 'finisher', hitStop: 0.048, shake: 0.14, sparkColor: 0xffd166 },
      { frame: 19, hand: 'left',  damageFrac: 0.20, strength: 'finisher', hitStop: 0.048, shake: 0.16, sparkColor: 0xffd166 },
      { frame: 33, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.098, shake: 0.36, sparkColor: 0xfb923c },
    ],
  },

  // ---- TITAN GOOP (HEAVY) ----
  {
    id: 'titan_counter_a',
    enemyType: 'heavy',
    isExecution: false,
    goopyClip: 'Counter_Seq_Titan_A',
    enemyClip: 'Countered_A',
    frames: 36,
    duration: 36 / FPS,
    pairDist: 1.68,
    finishType: 'pushback',
    slowMoStart: 0.78,
    slowMoEnd: 0.94,
    slowMoScale: 0.42,
    contacts: [
      { frame: 6,  hand: 'left',  damageFrac: 0.22, strength: 'light',    hitStop: 0.048, shake: 0.12, sparkColor: 0xffffff },
      { frame: 16, hand: 'right', damageFrac: 0.34, strength: 'heavy',    hitStop: 0.058, shake: 0.20, sparkColor: 0xffd166 },
      { frame: 25, hand: 'left',  damageFrac: 0.44, strength: 'counter',  hitStop: 0.088, shake: 0.32, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'titan_counter_b',
    enemyType: 'heavy',
    isExecution: false,
    goopyClip: 'Counter_Seq_Titan_B',
    enemyClip: 'Countered_B',
    frames: 36,
    duration: 36 / FPS,
    pairDist: 1.68,
    finishType: 'pushback',
    slowMoStart: 0.78,
    slowMoEnd: 0.94,
    slowMoScale: 0.42,
    contacts: [
      { frame: 6,  hand: 'right', damageFrac: 0.22, strength: 'light',    hitStop: 0.048, shake: 0.12, sparkColor: 0xffffff },
      { frame: 15, hand: 'left',  damageFrac: 0.34, strength: 'heavy',    hitStop: 0.058, shake: 0.20, sparkColor: 0xffd166 },
      { frame: 25, hand: 'right', damageFrac: 0.44, strength: 'counter',  hitStop: 0.088, shake: 0.32, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'titan_exec_a',
    enemyType: 'heavy',
    isExecution: true,
    goopyClip: 'Execution_Titan_A',
    enemyClip: 'Executed_A',
    frames: 54,
    duration: 54 / FPS,
    pairDist: 1.68,
    finishType: 'space_launch',
    slowMoStart: 1.18,
    slowMoEnd: 1.46,
    slowMoScale: 0.35,
    contacts: [
      { frame: 6,  hand: 'left',  damageFrac: 0.12, strength: 'light',    hitStop: 0.048, shake: 0.10, sparkColor: 0xffffff },
      { frame: 14, hand: 'right', damageFrac: 0.14, strength: 'finisher', hitStop: 0.048, shake: 0.14, sparkColor: 0xffd166 },
      { frame: 20, hand: 'left',  damageFrac: 0.14, strength: 'finisher', hitStop: 0.048, shake: 0.14, sparkColor: 0xffd166 },
      { frame: 26, hand: 'right', damageFrac: 0.15, strength: 'heavy',    hitStop: 0.048, shake: 0.18, sparkColor: 0xfb923c },
      { frame: 38, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.105, shake: 0.38, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'titan_exec_b',
    enemyType: 'heavy',
    isExecution: true,
    goopyClip: 'Execution_Titan_B',
    enemyClip: 'Executed_B',
    frames: 54,
    duration: 54 / FPS,
    pairDist: 1.68,
    finishType: 'flatten',
    slowMoStart: 1.18,
    slowMoEnd: 1.46,
    slowMoScale: 0.35,
    contacts: [
      { frame: 6,  hand: 'left',  damageFrac: 0.16, strength: 'light',    hitStop: 0.048, shake: 0.11, sparkColor: 0xffffff },
      { frame: 14, hand: 'right', damageFrac: 0.19, strength: 'finisher', hitStop: 0.048, shake: 0.16, sparkColor: 0xffd166 },
      { frame: 22, hand: 'left',  damageFrac: 0.20, strength: 'heavy',    hitStop: 0.048, shake: 0.18, sparkColor: 0xffd166 },
      { frame: 38, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.105, shake: 0.40, sparkColor: 0xfb923c },
    ],
  },

  // ---- ZIP GOOP (TRICKSTER) ----
  {
    id: 'zip_counter_a',
    enemyType: 'trickster',
    isExecution: false,
    goopyClip: 'Counter_Seq_Zip_A',
    enemyClip: 'Countered_A',
    frames: 32,
    duration: 32 / FPS,
    pairDist: 1.24,
    finishType: 'pushback',
    slowMoStart: 0.70,
    slowMoEnd: 0.86,
    slowMoScale: 0.45,
    contacts: [
      { frame: 5,  hand: 'right', damageFrac: 0.20, strength: 'light',    hitStop: 0.048, shake: 0.08, sparkColor: 0xffffff },
      { frame: 11, hand: 'left',  damageFrac: 0.18, strength: 'light',    hitStop: 0.048, shake: 0.09, sparkColor: 0xffffff },
      { frame: 16, hand: 'right', damageFrac: 0.20, strength: 'finisher', hitStop: 0.048, shake: 0.13, sparkColor: 0xffd166 },
      { frame: 23, hand: 'left',  damageFrac: 0.42, strength: 'counter',  hitStop: 0.078, shake: 0.26, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'zip_counter_b',
    enemyType: 'trickster',
    isExecution: false,
    goopyClip: 'Counter_Seq_Zip_B',
    enemyClip: 'Countered_B',
    frames: 32,
    duration: 32 / FPS,
    pairDist: 1.24,
    finishType: 'pushback',
    slowMoStart: 0.70,
    slowMoEnd: 0.86,
    slowMoScale: 0.45,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.18, strength: 'light',    hitStop: 0.048, shake: 0.08, sparkColor: 0xffffff },
      { frame: 11, hand: 'right', damageFrac: 0.20, strength: 'light',    hitStop: 0.048, shake: 0.10, sparkColor: 0xffffff },
      { frame: 17, hand: 'left',  damageFrac: 0.20, strength: 'finisher', hitStop: 0.048, shake: 0.13, sparkColor: 0xffd166 },
      { frame: 23, hand: 'right', damageFrac: 0.42, strength: 'counter',  hitStop: 0.078, shake: 0.26, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'zip_exec_a',
    enemyType: 'trickster',
    isExecution: true,
    goopyClip: 'Execution_Zip_A',
    enemyClip: 'Executed_A',
    frames: 48,
    duration: 48 / FPS,
    pairDist: 1.24,
    finishType: 'space_launch',
    slowMoStart: 1.00,
    slowMoEnd: 1.26,
    slowMoScale: 0.36,
    contacts: [
      { frame: 5,  hand: 'right', damageFrac: 0.14, strength: 'light',    hitStop: 0.048, shake: 0.08, sparkColor: 0xffffff },
      { frame: 11, hand: 'left',  damageFrac: 0.13, strength: 'light',    hitStop: 0.048, shake: 0.09, sparkColor: 0xffffff },
      { frame: 16, hand: 'right', damageFrac: 0.14, strength: 'finisher', hitStop: 0.048, shake: 0.12, sparkColor: 0xffd166 },
      { frame: 21, hand: 'left',  damageFrac: 0.14, strength: 'finisher', hitStop: 0.048, shake: 0.14, sparkColor: 0xffd166 },
      { frame: 33, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.094, shake: 0.32, sparkColor: 0xfde047 },
    ],
  },
  {
    id: 'zip_exec_b',
    enemyType: 'trickster',
    isExecution: true,
    goopyClip: 'Execution_Zip_B',
    enemyClip: 'Executed_B',
    frames: 48,
    duration: 48 / FPS,
    pairDist: 1.24,
    finishType: 'flatten',
    slowMoStart: 1.00,
    slowMoEnd: 1.26,
    slowMoScale: 0.36,
    contacts: [
      { frame: 5,  hand: 'left',  damageFrac: 0.18, strength: 'light',    hitStop: 0.048, shake: 0.09, sparkColor: 0xffffff },
      { frame: 11, hand: 'right', damageFrac: 0.18, strength: 'finisher', hitStop: 0.048, shake: 0.13, sparkColor: 0xffd166 },
      { frame: 17, hand: 'left',  damageFrac: 0.19, strength: 'finisher', hitStop: 0.048, shake: 0.15, sparkColor: 0xffd166 },
      { frame: 33, hand: 'right', damageFrac: 0.45, strength: 'counter',  hitStop: 0.094, shake: 0.34, sparkColor: 0xfb923c },
    ],
  },

  // ---- NEW BRUTAL PAIRED SEQUENCES (SpinToss, FlurryUpper, DuckSlam) across Brute, Titan & Zip ----
  ...(['brute', 'heavy', 'trickster'] as EnemyTypeId[]).flatMap((enemyType): CinematicSeqSpec[] => {
    const isTitan = enemyType === 'heavy';
    const pairDist = isTitan ? 1.72 : enemyType === 'trickster' ? 1.26 : 1.38;
    const gPrefix = isTitan ? 'Counter_Seq_Titan_' : 'Counter_Seq_';
    return [
      // (a) Grab -> Punch -> Two-Handed Spin & Toss (tossed enemy uses wall-bounce physics!)
      {
        id: `${enemyType}_counter_spintoss`,
        enemyType,
        isExecution: false,
        goopyClip: gPrefix + 'SpinToss',
        enemyClip: 'Countered_SpinToss',
        frames: 52,
        duration: 52 / FPS,
        pairDist,
        finishType: 'wall_toss',
        slowMoStart: 1.32,
        slowMoEnd: 1.54,
        slowMoScale: 0.42,
        contacts: [
          { frame: 12, hand: 'right', damageFrac: 0.36, strength: 'heavy',   hitStop: 0.058, shake: 0.20, sparkColor: 0xffd166, boneCrack: true },
          { frame: 42, hand: 'right', damageFrac: 0.64, strength: 'counter', hitStop: 0.088, shake: 0.34, sparkColor: 0xfb923c },
        ],
      },
      {
        id: `${enemyType}_exec_spintoss`,
        enemyType,
        isExecution: true,
        goopyClip: gPrefix + 'SpinToss',
        enemyClip: 'Countered_SpinToss',
        frames: 52,
        duration: 52 / FPS,
        pairDist,
        finishType: 'wall_toss',
        slowMoStart: 1.30,
        slowMoEnd: 1.58,
        slowMoScale: 0.36,
        contacts: [
          { frame: 12, hand: 'right', damageFrac: 0.35, strength: 'heavy',   hitStop: 0.060, shake: 0.22, sparkColor: 0xffd166, boneCrack: true },
          { frame: 42, hand: 'right', damageFrac: 0.65, strength: 'counter', hitStop: 0.098, shake: 0.38, sparkColor: 0xef4444, boneCrack: true },
        ],
      },
      // (b) Rapid 4-hit Flurry -> Bone-Crack Uppercut Launch (Executions DECAPITATE!)
      {
        id: `${enemyType}_counter_flurryupper`,
        enemyType,
        isExecution: false,
        goopyClip: gPrefix + 'FlurryUpper',
        enemyClip: 'Countered_FlurryUpper',
        frames: 46,
        duration: 46 / FPS,
        pairDist,
        finishType: 'uppercut_launch',
        slowMoStart: 1.02,
        slowMoEnd: 1.28,
        slowMoScale: 0.40,
        contacts: [
          { frame: 6,  hand: 'left',  damageFrac: 0.13, strength: 'light',    hitStop: 0.048, shake: 0.09, sparkColor: 0xffffff },
          { frame: 11, hand: 'right', damageFrac: 0.13, strength: 'light',    hitStop: 0.048, shake: 0.10, sparkColor: 0xffffff },
          { frame: 16, hand: 'left',  damageFrac: 0.14, strength: 'finisher', hitStop: 0.048, shake: 0.13, sparkColor: 0xffd166 },
          { frame: 21, hand: 'right', damageFrac: 0.16, strength: 'finisher', hitStop: 0.048, shake: 0.15, sparkColor: 0xffd166 },
          { frame: 33, hand: 'right', damageFrac: 0.44, strength: 'counter',  hitStop: 0.095, shake: 0.36, sparkColor: 0xfde047, boneCrack: true },
        ],
      },
      {
        id: `${enemyType}_exec_flurryupper`,
        enemyType,
        isExecution: true,
        goopyClip: gPrefix + 'FlurryUpper',
        enemyClip: 'Countered_FlurryUpper',
        frames: 46,
        duration: 46 / FPS,
        pairDist,
        finishType: 'uppercut_launch',
        slowMoStart: 1.00,
        slowMoEnd: 1.32,
        slowMoScale: 0.34,
        contacts: [
          { frame: 6,  hand: 'left',  damageFrac: 0.12, strength: 'light',    hitStop: 0.048, shake: 0.09, sparkColor: 0xffffff },
          { frame: 11, hand: 'right', damageFrac: 0.12, strength: 'light',    hitStop: 0.048, shake: 0.10, sparkColor: 0xffffff },
          { frame: 16, hand: 'left',  damageFrac: 0.14, strength: 'finisher', hitStop: 0.048, shake: 0.13, sparkColor: 0xffd166 },
          { frame: 21, hand: 'right', damageFrac: 0.16, strength: 'finisher', hitStop: 0.048, shake: 0.15, sparkColor: 0xffd166 },
          { frame: 33, hand: 'right', damageFrac: 0.46, strength: 'counter',  hitStop: 0.105, shake: 0.40, sparkColor: 0xef4444, boneCrack: true, decapitate: true },
        ],
      },
      // (c) Duck-Under -> Back-Hand Spin Fist -> Ground Slam (Executions DECAPITATE!)
      {
        id: `${enemyType}_counter_duckslam`,
        enemyType,
        isExecution: false,
        goopyClip: gPrefix + 'DuckSlam',
        enemyClip: 'Countered_DuckSlam',
        frames: 48,
        duration: 48 / FPS,
        pairDist,
        finishType: 'flatten',
        slowMoStart: 1.08,
        slowMoEnd: 1.34,
        slowMoScale: 0.40,
        contacts: [
          { frame: 17, hand: 'right', damageFrac: 0.40, strength: 'heavy',   hitStop: 0.062, shake: 0.24, sparkColor: 0xffd166, boneCrack: true },
          { frame: 35, hand: 'right', damageFrac: 0.60, strength: 'counter', hitStop: 0.095, shake: 0.36, sparkColor: 0xfb923c, boneCrack: true },
        ],
      },
      {
        id: `${enemyType}_exec_duckslam`,
        enemyType,
        isExecution: true,
        goopyClip: gPrefix + 'DuckSlam',
        enemyClip: 'Countered_DuckSlam',
        frames: 48,
        duration: 48 / FPS,
        pairDist,
        finishType: 'flatten',
        slowMoStart: 1.06,
        slowMoEnd: 1.36,
        slowMoScale: 0.34,
        contacts: [
          { frame: 17, hand: 'right', damageFrac: 0.38, strength: 'heavy',   hitStop: 0.065, shake: 0.26, sparkColor: 0xffd166, boneCrack: true },
          { frame: 35, hand: 'right', damageFrac: 0.62, strength: 'counter', hitStop: 0.108, shake: 0.42, sparkColor: 0xef4444, boneCrack: true, decapitate: true },
        ],
      },
    ];
  }),
];

export interface ActiveCinematicCounter {
  spec: CinematicSeqSpec;
  enemyId: number;
  elapsed: number;
  totalDamage: number;
  firedContacts: Set<number>;
  firedWindups: Set<number>;
  // Alignment lerp (0.08s quick slide)
  startPlayerX: number;
  startPlayerZ: number;
  startEnemyX: number;
  startEnemyZ: number;
  targetPlayerX: number;
  targetPlayerZ: number;
  targetEnemyX: number;
  targetEnemyZ: number;
  playerRot: number;
  enemyRot: number;
  // Camera orbit direction (+1 or -1)
  dirX: number;
  dirZ: number;
  sideSign: number;
  /** Chosen unobstructed camera direction unit vector (from midpoint toward camera) */
  camDirX: number;
  camDirZ: number;
  /** Extra elevation (m) if tight corner / prop occlusion required a higher 3/4 angle */
  camElevBoost: number;
  /** Distance multiplier for tight-corner candidate */
  camDistScale: number;
  contactPunch: number;
  roomCtx: CinematicBoundsContext;
  buffered: BufferedPostInput;
}

export class CinematicCounterManager {
  public active: ActiveCinematicCounter | null = null;
  private lastPickedByKey = new Map<string, string>();

  public isActive(): boolean {
    return this.active !== null;
  }

  public clear(): void {
    this.active = null;
  }

  public pickSpec(enemyType: EnemyTypeId, isExecution: boolean, forceVariant?: string): CinematicSeqSpec {
    const candidates = SEQUENCES.filter(
      (s) => s.enemyType === enemyType && s.isExecution === isExecution,
    );
    const pool = candidates.length > 0 ? candidates : SEQUENCES.filter((s) => s.isExecution === isExecution);
    if (forceVariant === 'A') return pool[0];
    if (forceVariant === 'B' && pool.length > 1) return pool[1];
    if (forceVariant) {
      const bySub = pool.find((s) => s.id.toLowerCase().includes(forceVariant.toLowerCase()));
      if (bySub) return bySub;
    }

    // Random pick avoiding immediate repeat when 2+ variants exist
    const key = enemyType + ':' + (isExecution ? 'exec' : 'cnt');
    const lastId = this.lastPickedByKey.get(key);
    const fresh = pool.length > 1 ? pool.filter((s) => s.id !== lastId) : pool;
    const chosen = fresh[Math.floor(Math.random() * fresh.length)] ?? pool[0];
    this.lastPickedByKey.set(key, chosen.id);
    return chosen;
  }

  /** Returns minimum distance from obstacle center to segment (ax,az)->(bx,bz). */
  private static distPointToSegment(
    px: number,
    pz: number,
    ax: number,
    az: number,
    bx: number,
    bz: number,
  ): number {
    const sx = bx - ax;
    const sz = bz - az;
    const lenSq = sx * sx + sz * sz || 1e-6;
    const t = Math.max(0, Math.min(1, ((px - ax) * sx + (pz - az) * sz) / lenSq));
    const cx = ax + sx * t;
    const cz = az + sz * t;
    return Math.hypot(px - cx, pz - cz);
  }

  /** Analytical ray-AABB max distance from origin (ox,oz) along unit (dx,dz) staying inside [minX,maxX]x[minZ,maxZ]. */
  private static rayBoxMaxDist(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
  ): number {
    let tMax = Infinity;
    if (Math.abs(dx) > 1e-5) {
      const tx = dx > 0 ? (maxX - ox) / dx : (minX - ox) / dx;
      if (tx >= 0) tMax = Math.min(tMax, tx);
      else return 0;
    }
    if (Math.abs(dz) > 1e-5) {
      const tz = dz > 0 ? (maxZ - oz) / dz : (minZ - oz) / dz;
      if (tz >= 0) tMax = Math.min(tMax, tz);
      else return 0;
    }
    return Math.max(0, tMax);
  }

  /**
   * Evaluates multiple candidate camera angles around the fighters (side-on preferred, then
   * front-3/4, elevated 3/4, and high gameplay-side fallback) and picks the highest-scoring
   * angle that stays inside room bounds, avoids walls/props, and never sits behind Goopy.
   */
  private selectBestCameraCandidate(
    midX: number,
    midZ: number,
    pX: number,
    pZ: number,
    eX: number,
    eZ: number,
    dirX: number,
    dirZ: number,
    probeDist: number,
    roomCtx: CinematicBoundsContext,
  ): { sideSign: 1 | -1; camDirX: number; camDirZ: number; camElevBoost: number; camDistScale: number } {
    const rightX = -dirZ;
    const rightZ = dirX;

    interface CandSpec {
      sideSign: 1 | -1;
      yawOffsetDeg: number;
      elevBoost: number;
      distScale: number;
      basePref: number;
      fixedDir?: [number, number];
    }

    const candidates: CandSpec[] = [
      // 1. Preferred dead-on perpendicular side-on views (right & left)
      { sideSign: 1, yawOffsetDeg: 0, elevBoost: 0, distScale: 1.0, basePref: 14 },
      { sideSign: -1, yawOffsetDeg: 0, elevBoost: 0, distScale: 1.0, basePref: 14 },
      // 2. Slight front-3/4 toward enemy side (shows Goopy's punch clearly, never behind Goopy)
      { sideSign: 1, yawOffsetDeg: 24, elevBoost: 0.15, distScale: 1.0, basePref: 10 },
      { sideSign: -1, yawOffsetDeg: 24, elevBoost: 0.15, distScale: 1.0, basePref: 10 },
      // 3. Slight 3/4 toward Goopy side (still well off Goopy's back)
      { sideSign: 1, yawOffsetDeg: -22, elevBoost: 0.25, distScale: 1.0, basePref: 8.5 },
      { sideSign: -1, yawOffsetDeg: -22, elevBoost: 0.25, distScale: 1.0, basePref: 8.5 },
      // 4. Elevated closer 3/4 side angles for tight walls & corners
      { sideSign: 1, yawOffsetDeg: 14, elevBoost: 1.45, distScale: 0.80, basePref: 5.5 },
      { sideSign: -1, yawOffsetDeg: 14, elevBoost: 1.45, distScale: 0.80, basePref: 5.5 },
      { sideSign: 1, yawOffsetDeg: -14, elevBoost: 1.45, distScale: 0.80, basePref: 4.5 },
      { sideSign: -1, yawOffsetDeg: -14, elevBoost: 1.45, distScale: 0.80, basePref: 4.5 },
      // 5. High gameplay-camera (+Z) fallback — guaranteed clear in almost any corner
      { sideSign: 1, yawOffsetDeg: 0, elevBoost: 2.1, distScale: 0.85, basePref: 2.0, fixedDir: [0, 1] },
    ];

    let bestScore = -Infinity;
    let bestResult = {
      sideSign: 1 as 1 | -1,
      camDirX: rightX,
      camDirZ: rightZ,
      camElevBoost: 0,
      camDistScale: 1.0,
    };

    const wallPad = 0.78;
    const b = roomCtx.bounds;

    for (const c of candidates) {
      let cxDir: number;
      let czDir: number;
      if (c.fixedDir) {
        cxDir = c.fixedDir[0];
        czDir = c.fixedDir[1];
      } else {
        const px = rightX * c.sideSign;
        const pz = rightZ * c.sideSign;
        const rad = THREE.MathUtils.degToRad(c.yawOffsetDeg);
        const cosA = Math.cos(rad);
        const sinA = Math.sin(rad);
        cxDir = px * cosA + dirX * sinA;
        czDir = pz * cosA + dirZ * sinA;
        const len = Math.hypot(cxDir, czDir) || 1;
        cxDir /= len;
        czDir /= len;
      }

      const desiredDist = probeDist * c.distScale;
      let score = c.basePref;

      // 1. Check wall clearance / available ray distance inside room bounds
      if (roomCtx.isOutdoor) {
        const camX = midX + cxDir * desiredDist;
        const camZ = midZ + czDir * desiredDist;
        const camR = Math.hypot(camX, camZ);
        const safeR = CONFIG.arena.radius - 1.1;
        if (camR > safeR) {
          score -= (camR - safeR) * 20;
        } else {
          score += Math.min(3, (safeR - camR) * 0.45);
        }
      } else {
        const maxRay = CinematicCounterManager.rayBoxMaxDist(
          midX,
          midZ,
          cxDir,
          czDir,
          b.minX + wallPad,
          b.maxX - wallPad,
          b.minZ + wallPad,
          b.maxZ - wallPad * 0.65,
        );
        if (maxRay < desiredDist) {
          const shortfall = desiredDist - maxRay;
          score -= shortfall * 38;
          if (maxRay < 2.6) {
            score -= (2.6 - maxRay) * 90;
          }
        } else {
          score += Math.min(3.5, (maxRay - desiredDist) * 0.6);
        }
      }

      const testDist = roomCtx.isOutdoor
        ? desiredDist
        : Math.min(
            desiredDist,
            CinematicCounterManager.rayBoxMaxDist(
              midX,
              midZ,
              cxDir,
              czDir,
              b.minX + wallPad,
              b.maxX - wallPad,
              b.minZ + wallPad,
              b.maxZ - wallPad * 0.65,
            ),
          );
      const camX = midX + cxDir * testDist;
      const camZ = midZ + czDir * testDist;

      // 2. Check prop/obstacle occlusion along sightlines to Goopy, midpoint, and enemy
      const obsPenaltyScale = c.elevBoost > 1.0 ? 0.45 : 1.0;
      for (const obs of roomCtx.obstacles) {
        const clearR = obs.radius + 0.72;
        const dCam = Math.hypot(camX - obs.x, camZ - obs.z);
        if (dCam < clearR) {
          score -= (clearR - dCam) * 45 * obsPenaltyScale;
        }
        const dMid = CinematicCounterManager.distPointToSegment(obs.x, obs.z, camX, camZ, midX, midZ);
        const dP = CinematicCounterManager.distPointToSegment(obs.x, obs.z, camX, camZ, pX, pZ);
        const dE = CinematicCounterManager.distPointToSegment(obs.x, obs.z, camX, camZ, eX, eZ);
        const dMin = Math.min(dMid, dP, dE);
        if (dMin < obs.radius + 0.52) {
          score -= (obs.radius + 0.52 - dMin) * 55 * obsPenaltyScale;
        }
      }

      // 3. Never sit behind Goopy (camera offset pointing in -dir) or directly behind enemy (+dir)
      const dotWithFightAxis = cxDir * dirX + czDir * dirZ;
      const absDot = Math.abs(dotWithFightAxis);
      if (dotWithFightAxis < -0.35) {
        score -= (-dotWithFightAxis - 0.35) * 48;
      } else if (absDot > 0.55) {
        score -= (absDot - 0.55) * 28;
      }
      const crossSep = Math.abs(cxDir * dirZ - czDir * dirX);
      score += crossSep * 3.2;

      // 4. Gentle tie-breaker favoring gameplay camera (+Z) side for smooth ease-in
      score += czDir * (roomCtx.isOutdoor ? 1.4 : 2.1);

      if (score > bestScore) {
        bestScore = score;
        bestResult = {
          sideSign: c.sideSign,
          camDirX: cxDir,
          camDirZ: czDir,
          camElevBoost: c.elevBoost,
          camDistScale: c.distScale,
        };
      }
    }

    return bestResult;
  }

  public start(
    enemyId: number,
    enemyType: EnemyTypeId,
    isExecution: boolean,
    playerX: number,
    playerZ: number,
    enemyX: number,
    enemyZ: number,
    totalDamage: number,
    forceVariant?: string,
    roomCtx: CinematicBoundsContext = DEFAULT_OUTDOOR_CTX,
  ): ActiveCinematicCounter {
    const spec = this.pickSpec(enemyType, isExecution, forceVariant);
    const dx = enemyX - playerX;
    const dz = enemyZ - playerZ;
    const dist = Math.hypot(dx, dz) || 1;
    let dirX = dx / dist;
    let dirZ = dz / dist;

    // Anchor around the midpoint, slightly biased toward the enemy so Goopy steps cleanly into range
    let midX = playerX * 0.44 + enemyX * 0.56;
    let midZ = playerZ * 0.44 + enemyZ * 0.56;
    const half = spec.pairDist * 0.5;

    if (roomCtx.isOutdoor) {
      const maxMidR = CONFIG.arena.radius - half - 0.9;
      const midR = Math.hypot(midX, midZ);
      if (midR > maxMidR && midR > 0.001) {
        midX = (midX / midR) * maxMidR;
        midZ = (midZ / midR) * maxMidR;
      }
    } else {
      const b = roomCtx.bounds;
      const roomW = b.maxX - b.minX;
      const roomD = b.maxZ - b.minZ;
      const padX = Math.min(half + 0.85, roomW * 0.42);
      const padZ = Math.min(half + 0.85, roomD * 0.42);
      midX = THREE.MathUtils.clamp(midX, b.minX + padX, b.maxX - padX);
      midZ = THREE.MathUtils.clamp(midZ, b.minZ + padZ, b.maxZ - padZ);
    }

    const pTarget = { x: midX - dirX * half, z: midZ - dirZ * half };
    const eTarget = { x: midX + dirX * half, z: midZ + dirZ * half };

    if (!roomCtx.isOutdoor) {
      const b = roomCtx.bounds;
      const wallPad = 0.72;
      pTarget.x = THREE.MathUtils.clamp(pTarget.x, b.minX + wallPad, b.maxX - wallPad);
      pTarget.z = THREE.MathUtils.clamp(pTarget.z, b.minZ + wallPad, b.maxZ - wallPad);
      eTarget.x = THREE.MathUtils.clamp(eTarget.x, b.minX + wallPad, b.maxX - wallPad);
      eTarget.z = THREE.MathUtils.clamp(eTarget.z, b.minZ + wallPad, b.maxZ - wallPad);
    }

    if (roomCtx.resolveCollision) {
      roomCtx.resolveCollision(pTarget, CONFIG.player.radius);
      roomCtx.resolveCollision(eTarget, 0.62);
      if (!roomCtx.isOutdoor) {
        const b = roomCtx.bounds;
        const wallPad = 0.68;
        pTarget.x = THREE.MathUtils.clamp(pTarget.x, b.minX + wallPad, b.maxX - wallPad);
        pTarget.z = THREE.MathUtils.clamp(pTarget.z, b.minZ + wallPad, b.maxZ - wallPad);
        eTarget.x = THREE.MathUtils.clamp(eTarget.x, b.minX + wallPad, b.maxX - wallPad);
        eTarget.z = THREE.MathUtils.clamp(eTarget.z, b.minZ + wallPad, b.maxZ - wallPad);
      }
    }

    // Recompute clean facing axis from collision-safe target positions
    const fdx = eTarget.x - pTarget.x;
    const fdz = eTarget.z - pTarget.z;
    const fDist = Math.hypot(fdx, fdz);
    if (fDist > 0.05) {
      dirX = fdx / fDist;
      dirZ = fdz / fDist;
    }

    const finalMidX = (pTarget.x + eTarget.x) * 0.5;
    const finalMidZ = (pTarget.z + eTarget.z) * 0.5;
    const playerRot = Math.atan2(dirX, dirZ);
    const enemyRot = Math.atan2(-dirX, -dirZ);

    // Pick the best unobstructed candidate angle (side-on preferred, then 3/4, elevated 3/4, fallback)
    const probeDist =
      enemyType === 'heavy' ? 7.15 : enemyType === 'trickster' ? 5.05 : CONFIG.cinematicCounter.cameraDistance + 0.55;
    const camChoice = this.selectBestCameraCandidate(
      finalMidX,
      finalMidZ,
      pTarget.x,
      pTarget.z,
      eTarget.x,
      eTarget.z,
      dirX,
      dirZ,
      probeDist,
      roomCtx,
    );

    this.active = {
      spec,
      enemyId,
      elapsed: 0,
      totalDamage,
      firedContacts: new Set<number>(),
      firedWindups: new Set<number>(),
      startPlayerX: playerX,
      startPlayerZ: playerZ,
      startEnemyX: enemyX,
      startEnemyZ: enemyZ,
      targetPlayerX: pTarget.x,
      targetPlayerZ: pTarget.z,
      targetEnemyX: eTarget.x,
      targetEnemyZ: eTarget.z,
      playerRot,
      enemyRot,
      dirX,
      dirZ,
      sideSign: camChoice.sideSign,
      camDirX: camChoice.camDirX,
      camDirZ: camChoice.camDirZ,
      camElevBoost: camChoice.camElevBoost,
      camDistScale: camChoice.camDistScale,
      contactPunch: 0,
      roomCtx,
      buffered: { attack: false, parry: false, dodge: false },
    };
    return this.active;
  }

  public recordBufferedInput(attack: boolean, parry: boolean, dodge: boolean): void {
    if (!this.active) return;
    // Allow buffering one next action in the second half of the sequence
    if (this.active.elapsed < this.active.spec.duration * 0.45) return;
    if (dodge) {
      this.active.buffered = { attack: false, parry: false, dodge: true };
    } else if (parry) {
      this.active.buffered = { attack: false, parry: true, dodge: false };
    } else if (attack) {
      this.active.buffered = { attack: true, parry: false, dodge: false };
    }
  }

  /** Returns the active slow-mo scale (1.0 outside final-blow window). */
  public getTimeScale(): number {
    if (!this.active) return 1.0;
    const { elapsed, spec } = this.active;
    if (elapsed >= spec.slowMoStart && elapsed <= spec.slowMoEnd) {
      return spec.slowMoScale;
    }
    return 1.0;
  }

  /** Returns smooth strike/grab contact weight for runtime fist-to-surface aiming. */
  public getActiveStrikeContact(): {
    hand: 'left' | 'right' | 'both';
    weight: number;
    isGrab: boolean;
    isFinal: boolean;
    heightBias: number;
  } | null {
    const act = this.active;
    if (!act) return null;
    const f = act.elapsed * FPS;
    const id = act.spec.id;

    // SpinToss grab & two-hand spin window (f5..f39): hands stay ON the enemy, then release on toss f42!
    if (id.includes('_spintoss')) {
      // Check contact punch f12 first (right fist lands on jaw while left grips)
      const c0 = act.spec.contacts[0];
      if (c0 && Math.abs(f - c0.frame) <= 3.5) {
        const w = Math.max(0, 1 - Math.abs(f - c0.frame) / 3.5);
        const smoothW = w * w * (3 - 2 * w);
        return { hand: 'right', weight: smoothW, isGrab: false, isFinal: false, heightBias: 0.16 };
      }
      // Toss release f42: both hands push through enemy
      const c1 = act.spec.contacts[1];
      if (c1 && Math.abs(f - c1.frame) <= 3.5) {
        const w = Math.max(0, 1 - Math.abs(f - c1.frame) / 3.5);
        const smoothW = w * w * (3 - 2 * w);
        return { hand: 'both', weight: smoothW, isGrab: false, isFinal: true, heightBias: 0.12 };
      }
      // Collar grab f6..f9 and two-hand spin f16..f38
      if (f >= 5.5 && f <= 9.5) {
        const w = Math.min(1, (f - 5.5) / 1.5, (9.5 - f) / 1.5);
        return { hand: 'left', weight: Math.max(0, w) * 0.92, isGrab: true, isFinal: false, heightBias: 0.10 };
      }
      if (f >= 16 && f <= 38) {
        const w = Math.min(1, (f - 16) / 2.0, (38 - f) / 2.0);
        return { hand: 'both', weight: Math.max(0, w) * 0.88, isGrab: true, isFinal: false, heightBias: 0.08 };
      }
      return null;
    }

    // All other sequences: smooth bell around every contact frame (peaking at 1.0 right on c.frame)
    let best: { hand: 'left' | 'right' | 'both'; weight: number; isGrab: boolean; isFinal: boolean; heightBias: number } | null = null;
    const contacts = act.spec.contacts;
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      const df = f - c.frame;
      const winPre = 2.8;
      const winPost = 2.2;
      if (df >= -winPre && df <= winPost) {
        const norm = df < 0 ? 1 + df / winPre : 1 - df / winPost;
        const w = norm * norm * (3 - 2 * norm);
        const isFinal = i === contacts.length - 1;
        const isSlam = isFinal && (id.endsWith('_exec_b') || id.includes('_duckslam'));
        const isUpper = isFinal && id.includes('_flurryupper');
        const hand: 'left' | 'right' | 'both' = isSlam ? 'both' : c.hand;
        const heightBias = isSlam ? -0.08 : isUpper ? 0.22 : isFinal ? 0.14 : 0.06;
        if (!best || w > best.weight) {
          best = { hand, weight: w, isGrab: false, isFinal, heightBias };
        }
      }
    }
    return best;
  }

  public step(
    dt: number,
    onPose: (px: number, pz: number, pRot: number, ex: number, ez: number, eRot: number) => void,
    onContact: (contact: CinematicContact, damageAmount: number, isFinal: boolean, contactIndex: number) => void,
    onFinish: (spec: CinematicSeqSpec, buffered: BufferedPostInput) => void,
    onWindup?: (contact: CinematicContact, isFinal: boolean, contactIndex: number) => void,
  ): void {
    const act = this.active;
    if (!act) return;

    act.elapsed += dt;
    act.contactPunch *= Math.exp(-8.5 * dt);
    if (act.contactPunch < 0.005) act.contactPunch = 0;

    // Quick 0.08s alignment slide into exact paired spacing
    const alignT = Math.min(1, act.elapsed / CONFIG.cinematicCounter.alignDuration);
    const ease = 1 - Math.pow(1 - alignT, 3);
    const currentFrame = act.elapsed * FPS;
    const prog = Math.min(1, act.elapsed / act.spec.duration);

    // Phase-aware spacing:
    //  - Subtle forward lunge step-in on each strike window (keeps torsos clean, brings fist right in!)
    //  - Close pull-in during SpinToss grab/spin
    //  - Smooth separation AFTER meteor slams (Exec_B / DuckSlam) and tosses so fallen bodies never merge
    let phaseExtraHalf = 0;

    // 1. Strike step-in pulse (negative = step slightly closer during the punch, never merging torsos)
    let strikeStepIn = 0;
    for (const c of act.spec.contacts) {
      const df = Math.abs(currentFrame - c.frame);
      if (df < 3.5) {
        const w = 1 - df / 3.5;
        strikeStepIn = Math.max(strikeStepIn, w * w * (3 - 2 * w));
      }
    }
    const maxStepInHalf = act.spec.enemyType === 'heavy' ? 0.09 : act.spec.enemyType === 'trickster' ? 0.07 : 0.085;
    phaseExtraHalf -= strikeStepIn * maxStepInHalf;

    // 2. SpinToss: keep clean non-merging torso space during spin (f16..f38) while both arms stay ON enemy, then toss sep
    if (act.spec.id.includes('_spintoss')) {
      const spinPad = THREE.MathUtils.smoothstep(currentFrame, 14, 22) * (1 - THREE.MathUtils.smoothstep(currentFrame, 40, 46));
      phaseExtraHalf += spinPad * (act.spec.enemyType === 'heavy' ? 0.14 : 0.10);
      const tossSep = THREE.MathUtils.smoothstep(currentFrame, 43, 49);
      phaseExtraHalf += tossSep * 0.22;
    }

    // 3. Exec_B & DuckSlam: open clean torso breathing room as Goopy leaps up for the meteor slam so torsos NEVER merge,
    //    while Goopy's runtime arm IK slams both fists directly onto the enemy's surface!
    if (act.spec.id.endsWith('_exec_b')) {
      const finalF = act.spec.contacts[act.spec.contacts.length - 1]?.frame ?? 33;
      const slamSpan = act.spec.enemyType === 'heavy' ? 0.26 : act.spec.enemyType === 'trickster' ? 0.16 : 0.22;
      phaseExtraHalf += THREE.MathUtils.smoothstep(currentFrame, finalF + 3, finalF + 11) * slamSpan;
    } else if (act.spec.id.includes('_duckslam')) {
      const finalF = act.spec.contacts[act.spec.contacts.length - 1]?.frame ?? 35;
      const slamSpan = act.spec.enemyType === 'heavy' ? 0.24 : act.spec.enemyType === 'trickster' ? 0.16 : 0.22;
      phaseExtraHalf += THREE.MathUtils.smoothstep(currentFrame, finalF + 3, finalF + 10) * slamSpan;
    } else if (act.spec.id.includes('_flurryupper') || act.spec.id.endsWith('_exec_a')) {
      const finalF = act.spec.contacts[act.spec.contacts.length - 1]?.frame ?? 33;
      phaseExtraHalf += THREE.MathUtils.smoothstep(currentFrame, finalF + 3, finalF + 11) * 0.18;
    }

    const px = THREE.MathUtils.lerp(act.startPlayerX, act.targetPlayerX - act.dirX * phaseExtraHalf, ease);
    const pz = THREE.MathUtils.lerp(act.startPlayerZ, act.targetPlayerZ - act.dirZ * phaseExtraHalf, ease);
    const ex = THREE.MathUtils.lerp(act.startEnemyX, act.targetEnemyX + act.dirX * phaseExtraHalf, ease);
    const ez = THREE.MathUtils.lerp(act.startEnemyZ, act.targetEnemyZ + act.dirZ * phaseExtraHalf, ease);
    onPose(px, pz, act.playerRot, ex, ez, act.enemyRot);

    // Fire anticipation windups (3 frames before contact) and exact-frame contacts (<= 0.5 frame error!)
    const contacts = act.spec.contacts;
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      const isFinal = i === contacts.length - 1;
      const windupFrame = Math.max(0.5, c.frame - 3.0);
      if (onWindup && !act.firedWindups.has(i) && currentFrame >= windupFrame) {
        act.firedWindups.add(i);
        onWindup(c, isFinal, i);
      }
      if (!act.firedContacts.has(i) && currentFrame >= c.frame - 0.15) {
        act.firedContacts.add(i);
        act.contactPunch = Math.max(
          act.contactPunch,
          isFinal ? CONFIG.cinematicCounter.contactPunchIn * 1.55 : CONFIG.cinematicCounter.contactPunchIn * 1.1,
        );
        const dmg = Math.max(1, Math.round(act.totalDamage * c.damageFrac));
        onContact(c, dmg, isFinal, i);
      }
    }

    // Keep prog used to avoid unused-local warning
    void prog;

    if (act.elapsed >= act.spec.duration) {
      const doneSpec = act.spec;
      const buffered = { ...act.buffered };
      this.active = null;
      onFinish(doneSpec, buffered);
    }
  }

  public getCameraPose(aspect = 16 / 9, baseFov = CONFIG.camera.fov): CinematicCameraPose | null {
    const act = this.active;
    if (!act) return null;

    const cc = CONFIG.cinematicCounter;
    const t = act.elapsed;
    const dur = act.spec.duration;
    const progress = Math.min(1, t / dur);

    // Smooth ease-in from gameplay camera and ease-out back to gameplay camera
    const inW = THREE.MathUtils.smoothstep(t, 0, cc.cameraEaseIn);
    const outW = 1 - THREE.MathUtils.smoothstep(t, dur - cc.cameraEaseOut, dur);
    const blend = Math.max(0, Math.min(1, inW * outW));

    const midX = (act.targetPlayerX + act.targetEnemyX) * 0.5;
    const midZ = (act.targetPlayerZ + act.targetEnemyZ) * 0.5;

    // Archetype-adapted framing: ensure BOTH fighters (including Titan 1.5x and high launches) stay 100% in frame
    const launchExpand = act.spec.isExecution ? THREE.MathUtils.smoothstep(progress, 0.55, 0.95) * 0.95 : 0;
    const spinExpand = act.spec.id.includes('_spintoss') ? Math.sin(THREE.MathUtils.clamp((progress - 0.30) / 0.52, 0, 1) * Math.PI) * 0.65 : 0;
    let baseDist: number = cc.cameraDistance + 0.55;
    let camY: number = cc.cameraHeight;
    let lookY: number = cc.cameraLookAtY;
    let spanW = act.spec.pairDist + 3.45 + launchExpand;
    let spanH = 2.65 + launchExpand * 0.45;

    if (act.spec.enemyType === 'heavy') {
      baseDist = 7.15;
      camY = 1.92;
      lookY = 1.44;
      spanW = act.spec.pairDist + 5.10 + launchExpand * 1.35;
      spanH = 3.95 + launchExpand * 0.65;
    } else if (act.spec.enemyType === 'trickster') {
      baseDist = 5.05;
      camY = 1.32;
      lookY = 1.04;
      spanW = act.spec.pairDist + 3.15 + launchExpand;
      spanH = 2.55 + launchExpand * 0.45;
    }

    // Subtle heroic push-in across sequence + crisp contact punch-in without cropping fighters
    const slowPush = progress * (cc.slowPushIn * 0.65);
    const finalRampIn = THREE.MathUtils.smoothstep(t, act.spec.slowMoStart - 0.06, act.spec.slowMoStart + 0.08);
    const finalRampOut = 1 - THREE.MathUtils.smoothstep(t, act.spec.slowMoEnd + 0.04, act.spec.slowMoEnd + 0.24);
    const finalPush = (cc.finalBlowPushIn * 0.6) * finalRampIn * finalRampOut;

    let dist = baseDist + spinExpand - slowPush - act.contactPunch * 0.55 - finalPush;

    // Adapt FOV & distance for BOTH width AND height across desktop (16:9), iPad (1180x820), and phone (844x390)
    const safeAspect = Math.max(0.4, aspect);
    const fov = safeAspect < 1.05 ? Math.min(54, baseFov + (1.05 - safeAspect) * 18) : baseFov;
    const tanHalfV = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
    const minDistForWidth = (spanW * 0.5) / (tanHalfV * safeAspect);
    const minDistForHeight = (spanH * 0.5) / tanHalfV;
    const minDist = Math.max(minDistForWidth, minDistForHeight);
    if (dist < minDist) {
      dist = minDist;
    }

    // Use the winning unobstructed candidate direction with subtle parallax drift
    const driftDeg = THREE.MathUtils.lerp(cc.cameraSideAngleStartDeg, cc.cameraSideAngleEndDeg, progress);
    const driftRad = THREE.MathUtils.degToRad(driftDeg);
    const cosD = Math.cos(driftRad);
    const sinD = Math.sin(driftRad);
    const sideX = act.camDirX * cosD - act.camDirZ * sinD;
    const sideZ = act.camDirX * sinD + act.camDirZ * cosD;

    let finalDist = dist * act.camDistScale;
    let finalCamY = camY + act.camElevBoost - (act.contactPunch + finalPush) * 0.14;

    if (!act.roomCtx.isOutdoor) {
      const b = act.roomCtx.bounds;
      const wallMargin = 0.72;
      // Analytical ray-AABB clamp along the exact camera ray so the camera NEVER enters a wall
      // and NEVER slides sideways behind Goopy!
      const maxRay = CinematicCounterManager.rayBoxMaxDist(
        midX,
        midZ,
        sideX,
        sideZ,
        b.minX + wallMargin,
        b.maxX - wallMargin,
        b.minZ + wallMargin,
        b.maxZ - wallMargin * 0.65,
      );
      if (maxRay < finalDist) {
        const clamped = Math.max(2.15, maxRay);
        const squeeze01 = Math.max(0, Math.min(1, (finalDist - clamped) / Math.max(1.2, finalDist * 0.55)));
        finalDist = clamped;
        finalCamY += squeeze01 * 1.65;
      }
    }

    const camX = midX + sideX * finalDist;
    const camZ = midZ + sideZ * finalDist;

    return {
      blend,
      camX,
      camY: finalCamY,
      camZ,
      lookX: midX,
      lookY,
      lookZ: midZ,
      fov,
    };
  }
}
