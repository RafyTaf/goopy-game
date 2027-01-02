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

export interface SpinTossRuntimeState {
  active: boolean;
  isGrabbing: boolean;
  isSpinning: boolean;
  isReleased: boolean;
  spinProgress: number;
  angularSpeed01: number;
  orbitRadius: number;
  radX: number;
  radZ: number;
  exitDirX: number;
  exitDirZ: number;
  enemyLiftY: number;
  enemyLeanRad: number;
  goopyLeanRad: number;
  leanAxisX: number;
  leanAxisZ: number;
}

export interface FistFlameWeights {
  left: number;
  right: number;
  heavyL: boolean;
  heavyR: boolean;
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
      // (a) Grab -> Punch -> Two-Handed Orbit Spin (1.75 turns) & Tangent Wall-Toss!
      {
        id: `${enemyType}_counter_spintoss`,
        enemyType,
        isExecution: false,
        goopyClip: gPrefix + 'SpinToss',
        enemyClip: 'Countered_SpinToss',
        frames: isTitan ? 64 : enemyType === 'trickster' ? 50 : 54,
        duration: (isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) / FPS,
        pairDist: isTitan ? 1.50 : enemyType === 'trickster' ? 1.12 : 1.24,
        finishType: 'wall_toss',
        slowMoStart: ((isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) / FPS) * 0.75,
        slowMoEnd: ((isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) / FPS) * 0.88,
        slowMoScale: 0.44,
        contacts: [
          { frame: Math.round((isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) * (12 / 54)), hand: 'right', damageFrac: 0.36, strength: 'heavy',   hitStop: 0.058, shake: 0.20, sparkColor: 0xffd166, boneCrack: true },
          { frame: Math.round((isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) * (42 / 54)), hand: 'right', damageFrac: 0.64, strength: 'counter', hitStop: 0.088, shake: 0.34, sparkColor: 0xfb923c },
        ],
      },
      {
        id: `${enemyType}_exec_spintoss`,
        enemyType,
        isExecution: true,
        goopyClip: gPrefix + 'SpinToss',
        enemyClip: 'Countered_SpinToss',
        frames: isTitan ? 64 : enemyType === 'trickster' ? 50 : 54,
        duration: (isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) / FPS,
        pairDist: isTitan ? 1.50 : enemyType === 'trickster' ? 1.12 : 1.24,
        finishType: 'wall_toss',
        slowMoStart: ((isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) / FPS) * 0.74,
        slowMoEnd: ((isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) / FPS) * 0.90,
        slowMoScale: 0.38,
        contacts: [
          { frame: Math.round((isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) * (12 / 54)), hand: 'right', damageFrac: 0.35, strength: 'heavy',   hitStop: 0.060, shake: 0.22, sparkColor: 0xffd166, boneCrack: true },
          { frame: Math.round((isTitan ? 64 : enemyType === 'trickster' ? 50 : 54) * (42 / 54)), hand: 'right', damageFrac: 0.65, strength: 'counter', hitStop: 0.098, shake: 0.38, sparkColor: 0xef4444, boneCrack: true },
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
  firedSpinEvents: Set<string>;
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
  private readonly spinStateTmp: SpinTossRuntimeState = {
    active: false, isGrabbing: false, isSpinning: false, isReleased: false,
    spinProgress: 0, angularSpeed01: 0, orbitRadius: 1.24,
    radX: 0, radZ: 1, exitDirX: 0, exitDirZ: 1,
    enemyLiftY: 0, enemyLeanRad: 0, goopyLeanRad: 0, leanAxisX: 1, leanAxisZ: 0,
  };
  private readonly fistFlameTmp: FistFlameWeights = {
    left: 0, right: 0, heavyL: false, heavyR: false,
  };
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
      const extraOrbitPad = spec.id.includes('_spintoss') ? (enemyType === 'heavy' ? 1.35 : 1.05) : 0;
      const padX = Math.min(half + 0.85 + extraOrbitPad, roomW * 0.44);
      const padZ = Math.min(half + 0.85 + extraOrbitPad, roomD * 0.44);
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
      firedSpinEvents: new Set<string>(),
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

    // SpinToss grab & full two-hand orbit spin window (normalized 54f timeline)
    if (id.includes('_spintoss')) {
      const normF = (act.elapsed / Math.max(0.01, act.spec.duration)) * 54;
      // Right jaw punch at normF ~12 while left holds collar
      if (Math.abs(normF - 12) <= 3.2) {
        const w = Math.max(0, 1 - Math.abs(normF - 12) / 3.2);
        const smoothW = w * w * (3 - 2 * w);
        return { hand: 'right', weight: smoothW, isGrab: false, isFinal: false, heightBias: 0.16 };
      }
      // Left collar grab f5.5..f10
      if (normF >= 5.0 && normF <= 10.5) {
        const w = Math.min(1, (normF - 5.0) / 1.5, (10.5 - normF) / 1.5);
        return { hand: 'left', weight: Math.max(0, w) * 0.95, isGrab: true, isFinal: false, heightBias: 0.10 };
      }
      // Two-hand locked collar grip through ENTIRE spin f15.5..f41.8!
      if (normF >= 15.5 && normF <= 41.8) {
        const fadeIn = Math.min(1, (normF - 15.5) / 1.8);
        const fadeOut = Math.min(1, (41.8 - normF) / 1.2);
        return { hand: 'both', weight: Math.max(0, Math.min(fadeIn, fadeOut)), isGrab: true, isFinal: false, heightBias: 0.10 };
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

  /** Live runtime orbit + centrifugal tilt state for SpinToss (zero allocations). */
  public getSpinTossState(): SpinTossRuntimeState | null {
    const act = this.active;
    if (!act || !act.spec.id.includes('_spintoss')) return null;

    const isTitan = act.spec.enemyType === 'heavy';
    const isZip = act.spec.enemyType === 'trickster';
    const normF = (act.elapsed / Math.max(0.01, act.spec.duration)) * 54;
    const spinStartF = 16.5;
    const releaseF = 42.0;

    const baseYaw = act.playerRot;
    const TOTAL_SPIN = 3.5 * Math.PI; // 1.75 full turns (630 deg) -> exit tangent aligns with (act.dirX, act.dirZ)!
    const power = isTitan ? 1.72 : 1.48;

    let spinProgress = 0;
    let angularSpeed01 = 0;
    let isSpinning = false;
    let isReleased = false;

    if (normF >= spinStartF && normF <= releaseF) {
      isSpinning = true;
      const u = THREE.MathUtils.clamp((normF - spinStartF) / (releaseF - spinStartF), 0, 1);
      spinProgress = Math.pow(u, power);
      angularSpeed01 = Math.pow(u, power - 1);
    } else if (normF > releaseF) {
      isReleased = true;
      spinProgress = 1;
      angularSpeed01 = Math.max(0, 1 - (normF - releaseF) / 8);
    }

    const theta = baseYaw + spinProgress * TOTAL_SPIN;
    const radX = Math.sin(theta);
    const radZ = Math.cos(theta);

    // At release (spinProgress = 1, theta = baseYaw + 3.5*PI), tangent (radZ, -radX) equals (act.dirX, act.dirZ)
    const exitDirX = act.dirX;
    const exitDirZ = act.dirZ;

    // Orbit radius of enemy's FEET (trailing outward!): as enemy leans horizontally outward (+lean),
    // their collar stays right in Goopy's outstretched hands (~0.80-0.95m from Goopy) while their
    // torso & kicking feet sweep wide in a huge circle off the ground!
    const baseR = isTitan ? 1.48 : isZip ? 1.10 : 1.24;
    const peakExtraR = isTitan ? 0.26 : isZip ? 0.34 : 0.34;
    const orbitRadius = baseR + peakExtraR * angularSpeed01;

    // Centrifugal lift off the floor & outward-trailing feet lean (+lean tilts head/collar into Goopy's hands, feet outward!)
    const liftAmp = isTitan ? 0.30 : isZip ? 0.52 : 0.46;
    const leanAmp = isTitan ? 0.48 : isZip ? 0.82 : 0.72;
    const goopyLeanAmp = isTitan ? 0.16 : isZip ? 0.08 : 0.10;

    const spinEnv = isSpinning
      ? Math.pow(angularSpeed01, 0.85)
      : isReleased
        ? Math.max(0, 1 - (normF - releaseF) / 10) * 0.75
        : 0;

    const s = this.spinStateTmp;
    s.active = true;
    s.isGrabbing = normF >= 5.5 && normF < spinStartF;
    s.isSpinning = isSpinning;
    s.isReleased = isReleased;
    s.spinProgress = spinProgress;
    s.angularSpeed01 = angularSpeed01;
    s.orbitRadius = orbitRadius;
    s.radX = radX;
    s.radZ = radZ;
    s.exitDirX = exitDirX;
    s.exitDirZ = exitDirZ;
    s.enemyLiftY = liftAmp * spinEnv;
    s.enemyLeanRad = leanAmp * spinEnv;
    s.goopyLeanRad = isSpinning ? -goopyLeanAmp * Math.min(1, 0.35 + angularSpeed01 * 0.65) : 0;
    // Right-hand axis (radZ, 0, -radX): +angle tilts +Y toward +rad (outward away from Goopy)
    s.leanAxisX = radZ;
    s.leanAxisZ = -radX;
    return s;
  }

  /** Smooth left/right fist flame ribbon intensity weights for active cinematic strikes (zero allocations). */
  public getFistFlameWeights(): FistFlameWeights {
    const out = this.fistFlameTmp;
    out.left = 0;
    out.right = 0;
    out.heavyL = false;
    out.heavyR = false;

    const act = this.active;
    if (!act) return out;
    const f = act.elapsed * FPS;
    const id = act.spec.id;
    const contacts = act.spec.contacts;

    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      const df = f - c.frame;
      const pre = 5.2;
      const post = 3.4;
      if (df < -pre || df > post) continue;
      const norm = df < 0 ? 1 + df / pre : 1 - df / post;
      const bell = norm * norm * (3 - 2 * norm);
      const isFinal = i === contacts.length - 1;
      const isHeavy = isFinal || c.strength === 'heavy' || c.strength === 'counter';
      const peak = isFinal ? 1.15 : isHeavy ? 0.92 : 0.72;
      const val = bell * peak;

      const isSlam = isFinal && (id.endsWith('_exec_b') || id.includes('_duckslam') || id.includes('_spintoss'));
      if (isSlam) {
        if (val > out.left) { out.left = val; out.heavyL = isHeavy; }
        if (val > out.right) { out.right = val; out.heavyR = isHeavy; }
      } else if (c.hand === 'left') {
        if (val > out.left) { out.left = val; out.heavyL = isHeavy; }
      } else {
        if (val > out.right) { out.right = val; out.heavyR = isHeavy; }
      }
    }

    // Subtle kinetic heat build on both hands during peak SpinToss revolution right before release
    if (id.includes('_spintoss')) {
      const normF = (act.elapsed / Math.max(0.01, act.spec.duration)) * 54;
      if (normF >= 30 && normF <= 43.5) {
        const ramp = THREE.MathUtils.smoothstep(normF, 30, 41) * (1 - THREE.MathUtils.smoothstep(normF, 41.5, 44));
        const glow = ramp * 0.52;
        if (glow > out.left) out.left = glow;
        if (glow > out.right) out.right = glow;
      }
    }
    return out;
  }

  public step(
    dt: number,
    onPose: (px: number, pz: number, pRot: number, ex: number, ez: number, eRot: number) => void,
    onContact: (contact: CinematicContact, damageAmount: number, isFinal: boolean, contactIndex: number) => void,
    onFinish: (spec: CinematicSeqSpec, buffered: BufferedPostInput) => void,
    onWindup?: (contact: CinematicContact, isFinal: boolean, contactIndex: number) => void,
    onSpinEvent?: (kind: 'grab' | 'spin_whoosh' | 'release', intensity: number, pitch: number) => void,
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

    const spin = this.getSpinTossState();
    if (spin) {
      const isTitan = act.spec.enemyType === 'heavy';
      const normF = (act.elapsed / Math.max(0.01, act.spec.duration)) * 54;
      const pivotX = THREE.MathUtils.lerp(act.startPlayerX, act.targetPlayerX, ease);
      const pivotZ = THREE.MathUtils.lerp(act.startPlayerZ, act.targetPlayerZ, ease);

      let pRot = act.playerRot;
      let ex: number;
      let ez: number;
      let eRot = act.enemyRot;

      if (spin.isSpinning) {
        const theta = act.playerRot + spin.spinProgress * 3.5 * Math.PI;
        pRot = theta;
        eRot = theta + Math.PI;
        ex = pivotX + spin.radX * spin.orbitRadius;
        ez = pivotZ + spin.radZ * spin.orbitRadius;
      } else if (spin.isReleased) {
        // Post-release: enemy flies cleanly along the exact exit tangent (dirX, dirZ) while Goopy follows through!
        const releaseTheta = act.playerRot + 3.5 * Math.PI;
        const postT = THREE.MathUtils.clamp((normF - 42) / 12, 0, 1);
        pRot = releaseTheta + Math.sin(postT * Math.PI * 0.5) * 0.65;
        const flyDist = postT * (isTitan ? 1.85 : 2.55);
        const relR = spin.orbitRadius;
        ex = pivotX + spin.radX * relR + spin.exitDirX * flyDist;
        ez = pivotZ + spin.radZ * relR + spin.exitDirZ * flyDist;
        if (!act.roomCtx.isOutdoor) {
          const b = act.roomCtx.bounds;
          ex = THREE.MathUtils.clamp(ex, b.minX + 0.68, b.maxX - 0.68);
          ez = THREE.MathUtils.clamp(ez, b.minZ + 0.68, b.maxZ - 0.68);
        }
        eRot = releaseTheta + Math.PI + postT * 1.4;
      } else {
        // Pre-spin grab & jaw punch phase (f0..f16.5)
        const baseX = act.targetPlayerX + act.dirX * spin.orbitRadius;
        const baseZ = act.targetPlayerZ + act.dirZ * spin.orbitRadius;
        ex = THREE.MathUtils.lerp(act.startEnemyX, baseX, ease);
        ez = THREE.MathUtils.lerp(act.startEnemyZ, baseZ, ease);
      }

      onPose(pivotX, pivotZ, pRot, ex, ez, eRot);

      // Fire aligned SpinToss audio cues: grab grunt, rising whooshes per revolution, release whoosh!
      if (onSpinEvent) {
        if (normF >= 6.5 && !act.firedSpinEvents.has('grab')) {
          act.firedSpinEvents.add('grab');
          onSpinEvent('grab', isTitan ? 1.0 : 0.85, isTitan ? 0.78 : 1.0);
        }
        const spinRad = spin.spinProgress * 3.5 * Math.PI;
        const marks = [0.45 * Math.PI, 1.15 * Math.PI, 1.85 * Math.PI, 2.55 * Math.PI, 3.15 * Math.PI];
        for (let m = 0; m < marks.length; m++) {
          const key = 'whoosh_' + m;
          if (spin.isSpinning && spinRad >= marks[m] && !act.firedSpinEvents.has(key)) {
            act.firedSpinEvents.add(key);
            const tM = m / (marks.length - 1);
            const pitch = isTitan ? 0.58 + tM * 0.56 : 0.78 + tM * 0.76;
            const vol = 0.19 + tM * 0.15;
            onSpinEvent('spin_whoosh', vol, pitch);
          }
        }
        if (normF >= 41.5 && !act.firedSpinEvents.has('release')) {
          act.firedSpinEvents.add('release');
          onSpinEvent('release', 0.36, isTitan ? 0.56 : 0.68);
        }
      }
    } else {
      const px = THREE.MathUtils.lerp(act.startPlayerX, act.targetPlayerX - act.dirX * phaseExtraHalf, ease);
      const pz = THREE.MathUtils.lerp(act.startPlayerZ, act.targetPlayerZ - act.dirZ * phaseExtraHalf, ease);
      const ex = THREE.MathUtils.lerp(act.startEnemyX, act.targetEnemyX + act.dirX * phaseExtraHalf, ease);
      const ez = THREE.MathUtils.lerp(act.startEnemyZ, act.targetEnemyZ + act.dirZ * phaseExtraHalf, ease);
      onPose(px, pz, act.playerRot, ex, ez, act.enemyRot);
    }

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

    const spinCam = this.getSpinTossState();
    const midX = spinCam
      ? THREE.MathUtils.lerp((act.targetPlayerX + act.targetEnemyX) * 0.5, act.targetPlayerX + spinCam.radX * spinCam.orbitRadius * 0.25, THREE.MathUtils.smoothstep(progress, 0.24, 0.38))
      : (act.targetPlayerX + act.targetEnemyX) * 0.5;
    const midZ = spinCam
      ? THREE.MathUtils.lerp((act.targetPlayerZ + act.targetEnemyZ) * 0.5, act.targetPlayerZ + spinCam.radZ * spinCam.orbitRadius * 0.25, THREE.MathUtils.smoothstep(progress, 0.24, 0.38))
      : (act.targetPlayerZ + act.targetEnemyZ) * 0.5;

    // Archetype-adapted framing: ensure BOTH fighters (including Titan 1.5x, full SpinToss orbit, and high launches) stay 100% in frame
    const launchExpand = act.spec.isExecution ? THREE.MathUtils.smoothstep(progress, 0.55, 0.95) * 0.95 : 0;
    const spinExpand = spinCam ? Math.sin(THREE.MathUtils.clamp((progress - 0.22) / 0.64, 0, 1) * Math.PI) * 1.25 : 0;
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
    const spinElev = spinCam ? Math.sin(THREE.MathUtils.clamp((progress - 0.22) / 0.64, 0, 1) * Math.PI) * 0.72 : 0;
    let finalCamY = camY + act.camElevBoost + spinElev - (act.contactPunch + finalPush) * 0.14;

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
